// Standalone API client for the SENDA Voice/IVR backend (senda_voice_backend).
// Deliberately separate from `src/lib/api.ts`'s ApiClient: that class's request
// internals are private and hardwired to one base URL, so a second backend gets
// its own small client instead of being bolted onto it.
import { notePollAnswer } from '@/lib/pollPause';
import { appLanguage } from '@/utils/appLocale';
import { apiClient, type ApiResponse } from '@/lib/api';

// DRF serializer errors come back as {"field_name": ["message"], ...} with
// no "detail"/"message" wrapper — without this, a validation error (e.g.
// "this flow hasn't been published yet") silently collapsed into the
// generic "An error occurred" fallback below, with the actual reason
// thrown away. Picks the first message off the first field that has one.
function extractDrfFieldError(data: unknown): string | undefined {
  if (!data || typeof data !== 'object') return undefined;
  for (const value of Object.values(data as Record<string, unknown>)) {
    if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
    if (typeof value === 'string') return value;
  }
  return undefined;
}

// In dev, go through Vite's proxy (see vite.config.ts) so requests stay
// same-origin on localhost:8080 and never hit the live server's CORS check.
const VOICE_API_URL = import.meta.env.DEV
  ? '/voice-api'
  : 'https://voice-app.duckdns.org/api';

const READ_TIMEOUT_MS = 60_000;
const WRITE_TIMEOUT_MS = 180_000;

export interface VoiceRequestOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

export type VoiceApiResponse<T = unknown> = ApiResponse<T> & { cancelled?: boolean };

class VoiceApiClient {
  constructor(private baseURL: string) {}

  /** The absolute base URL (e.g. for building file-download links like CSV exports). */
  get baseUrl(): string {
    return this.baseURL;
  }

  private getHeaders(includeContentType = true): Record<string, string> {
    const token = localStorage.getItem('access_token');
    const headers: Record<string, string> = { 'Accept-Language': appLanguage() };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    if (includeContentType) {
      headers['Content-Type'] = 'application/json';
    }

    return headers;
  }

  private async request<T = unknown>(
    endpoint: string,
    options: RequestInit = {},
    isRetry = false,
    reqOpts: VoiceRequestOptions = {}
  ): Promise<VoiceApiResponse<T>> {
    const method = (options.method || 'GET').toUpperCase();
    const timeoutMs = reqOpts.timeoutMs ?? (method === 'GET' ? READ_TIMEOUT_MS : WRITE_TIMEOUT_MS);
    const controller = new AbortController();
    let timedOut = false;
    let cancelled = false;
    const onOuterAbort = () => {
      cancelled = true;
      controller.abort();
    };
    if (reqOpts.signal?.aborted) {
      return { success: false, cancelled: true, error: 'Request cancelled', status: 0 };
    }
    reqOpts.signal?.addEventListener('abort', onOuterAbort);
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    try {
      const response = await fetch(`${this.baseURL}${endpoint}`, {
        ...options,
        signal: controller.signal,
        headers: {
          ...this.getHeaders(!(options.body instanceof FormData)),
          ...options.headers,
        },
      });

      // On a 401, refresh the shared access token via the core API client and
      // retry the request once before giving up.
      if (response.status === 401 && !isRetry) {
        clearTimeout(timer);
        reqOpts.signal?.removeEventListener('abort', onOuterAbort);
        const refreshResult = await apiClient.refreshTokenFromStorage();
        if (refreshResult.success) {
          return this.request<T>(endpoint, options, true, reqOpts);
        }
      }

      if (response.status === 204 || response.headers.get('content-length') === '0') {
        return { success: response.ok, status: response.status };
      }

      const contentType = response.headers.get('content-type');
      if (!contentType || !contentType.includes('application/json')) {
        return { success: response.ok, status: response.status };
      }

      const data = await response.json();

      if (response.ok) {
        return { success: true, data, status: response.status };
      }
      notePollAnswer(response.status, data);

      return {
        success: false,
        error: typeof data === 'string' ? data : data?.detail || data?.message || extractDrfFieldError(data) || 'An error occurred',
        errors: data?.errors,
        status: response.status,
      };
    } catch (error) {
      if (cancelled || (reqOpts.signal?.aborted && error instanceof Error && error.name === 'AbortError')) {
        return { success: false, cancelled: true, error: 'Request cancelled', status: 0 };
      }
      if (timedOut || (error instanceof Error && error.name === 'AbortError')) {
        return { success: false, error: 'Request timeout - please check your connection', status: 0 };
      }
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0,
      };
    } finally {
      clearTimeout(timer);
      reqOpts.signal?.removeEventListener('abort', onOuterAbort);
    }
  }

  async get<T = unknown>(endpoint: string, reqOpts?: VoiceRequestOptions): Promise<VoiceApiResponse<T>> {
    return this.request<T>(endpoint, { method: 'GET' }, false, reqOpts);
  }

  async post<T = unknown>(endpoint: string, body?: unknown, reqOpts?: VoiceRequestOptions): Promise<VoiceApiResponse<T>> {
    return this.request<T>(endpoint, {
      method: 'POST',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }, false, reqOpts);
  }

  async patch<T = unknown>(endpoint: string, body?: unknown, reqOpts?: VoiceRequestOptions): Promise<VoiceApiResponse<T>> {
    return this.request<T>(endpoint, {
      method: 'PATCH',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }, false, reqOpts);
  }

  async put<T = unknown>(endpoint: string, body?: unknown, reqOpts?: VoiceRequestOptions): Promise<VoiceApiResponse<T>> {
    return this.request<T>(endpoint, {
      method: 'PUT',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }, false, reqOpts);
  }

  async delete<T = unknown>(endpoint: string, reqOpts?: VoiceRequestOptions): Promise<VoiceApiResponse<T>> {
    return this.request<T>(endpoint, { method: 'DELETE' }, false, reqOpts);
  }

  /** POST that answers with audio (the voice preview). Returns the audio as a Blob, or the server's message. */
  async postAudio(endpoint: string, body: unknown, reqOpts: VoiceRequestOptions = {}): Promise<{ blob?: Blob; error?: string }> {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, reqOpts.timeoutMs ?? READ_TIMEOUT_MS);
    try {
      const response = await fetch(`${this.baseURL}${endpoint}`, {
        method: 'POST',
        signal: reqOpts.signal ?? controller.signal,
        headers: this.getHeaders(true),
        body: JSON.stringify(body),
      });
      if (response.ok) return { blob: await response.blob() };
      const data = await response.json().catch(() => null);
      return { error: data?.detail || `Error ${response.status}` };
    } catch (error) {
      if (timedOut) return { error: 'Request timeout - please check your connection' };
      return { error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error') };
    } finally {
      clearTimeout(timer);
    }
  }

  /** Multipart upload (a file plus fields) — `post()` always JSON-encodes
   * its body, which would mangle a File, so uploads go through this
   * instead. `getHeaders` already skips the JSON content-type header for a
   * FormData body, letting the browser set its own multipart boundary. */
  async postForm<T = unknown>(endpoint: string, form: FormData, reqOpts?: VoiceRequestOptions): Promise<VoiceApiResponse<T>> {
    return this.request<T>(endpoint, { method: 'POST', body: form }, false, reqOpts);
  }
}

export const voiceApi = new VoiceApiClient(VOICE_API_URL);
