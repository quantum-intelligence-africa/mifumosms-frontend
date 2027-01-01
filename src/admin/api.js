// Requests of the admin portal: one way to reach the main server and one to reach the voice server.
//  - the same GET asked for twice at the same moment is sent once
//  - reads belong to the page that asked: they are cancelled when the page is left
//  - an expired session is renewed once, and once only, however many requests were waiting
//  - answers may be kept in memory for a short while (cachedGet). Nothing is written to browser storage.

export const LS_KEY = 'senda_admin_auth';
export const BASE_URL = 'https://mifumosms.mifumolabs.com';
// The voice/IVR backend is a separate service that shares the sign-in token.
export const VOICE_BASE_URL = import.meta.env?.VITE_VOICE_API_URL || 'https://voice-app.duckdns.org/api';

export function getToken() {
  try {
    const s = localStorage.getItem(LS_KEY);
    return s ? JSON.parse(s).token : null;
  } catch { return null; }
}

let renewing = null;
function renewSession() {
  renewing ??= fetch(`${BASE_URL}/auth/admin/refresh`, { method: 'POST', credentials: 'include' })
    .then(async (res) => {
      if (!res.ok) return false;
      const { data } = await res.json();
      const existing = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
      localStorage.setItem(LS_KEY, JSON.stringify({ ...existing, token: data.access_token, expires_at: Date.now() + data.expires_in * 1000 }));
      return true;
    })
    .catch(() => false)
    .finally(() => { renewing = null; });
  return renewing;
}

let page = new AbortController();
/** Called by the shell when another page opens: what the old page was still loading is dropped. */
export function leavePage() {
  page.abort();
  page = new AbortController();
  waiting.clear();
}
// A cancelled read never answers: the page that asked is gone, and an error would show up on the next one.
const never = () => new Promise(() => {});

async function send(url, { keep: _keep, ...options }, credentials) {
  const call = () => {
    const token = getToken();
    return fetch(url, {
      ...options,
      credentials,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers },
    });
  };
  const res = await call();
  if (res.status !== 401) return res;
  return (await renewSession()) ? call() : res;
}

const waiting = new Map();
/** One GET at a time per address, tied to the open page unless `keep` is set. Anything else goes straight out. */
function request(key, options, run) {
  const isRead = (options.method || 'GET').toUpperCase() === 'GET';
  // After a change, a list that was still loading is out of date: the next read must be a new one.
  if (!isRead) return run(options).finally(() => waiting.clear());
  if (options.signal || options.headers) return run(options);
  const shared = waiting.get(key);
  if (shared) return shared;
  const signal = options.keep ? undefined : page.signal;
  const job = run({ ...options, signal })
    .catch((e) => { if (signal?.aborted) return never(); throw e; })
    .then((v) => (signal?.aborted ? never() : v))
    .finally(() => { if (waiting.get(key) === job) waiting.delete(key); });
  waiting.set(key, job);
  return job;
}

const expired = (onLogout) => {
  if (onLogout) onLogout();
  return { success: false, error: { code: 'TOKEN_EXPIRED', message: 'Session expired. Please log in again.' } };
};

export function adminFetch(path, options = {}, onLogout) {
  return request(`main ${path}`, options, async (o) => {
    const res = await send(`${BASE_URL}${path}`, o, 'include');
    if (res.status === 401) return expired(onLogout);
    try {
      return await res.json();
    } catch (e) {
      // A proxy's own error page (502, 503, 504) is HTML, not an answer.
      if (e?.name === 'AbortError' || res.ok) throw e;
      return { success: false, error: { code: 'NO_ANSWER', message: `The server did not answer (${res.status}). Try again in a moment.` } };
    }
  });
}

// The voice server answers plain JSON, not {success, data}. This gives every caller the same shape.
export function voiceAdminFetch(path, options = {}, onLogout) {
  return request(`voice ${path}`, options, async (o) => {
    const res = await send(`${VOICE_BASE_URL}${path}`, o);
    if (res.status === 401) return expired(onLogout);
    if (res.status === 204 || res.headers.get('content-length') === '0') return { success: res.ok };
    // A server that has not been updated yet (or a proxy error page) answers with HTML, not JSON.
    let body;
    try {
      body = await res.json();
    } catch (e) {
      if (e?.name === 'AbortError') throw e;
      return {
        success: false, status: res.status,
        error: res.status === 404
          ? 'The voice server does not have this feature yet. Update the voice server (pull, migrate, restart) and try again.'
          : `The voice server sent an unexpected reply (${res.status}).`,
      };
    }
    if (res.ok) return { success: true, data: body, status: res.status };
    const error = typeof body?.detail === 'string' ? body.detail
      : Object.values(body || {}).flat().join(' ') || 'Request failed.';
    return { success: false, error, errors: body, status: res.status };
  });
}

/** Downloads a file the server makes (an export). Throws an Error with a readable message when it refuses. */
export async function saveFile(path, name) {
  const res = await send(`${BASE_URL}${path}`, {}, 'include');
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.error?.message || body?.message || `The file could not be made (${res.status}).`);
  }
  saveBlob(await res.blob(), name);
}

/** A protected file as a Blob, read with the staff sign-in. The Error it throws carries the server's `code`. */
export async function fetchFile(path, signal) {
  const res = await send(`${BASE_URL}${path}`, { signal }, 'include');
  if (res.ok) return res.blob();
  const body = await res.json().catch(() => null);
  const error = new Error(body?.error?.message || (res.status === 403 ? 'Your account may not open this document.' : `The server did not answer (${res.status}). Try again in a moment.`));
  error.code = body?.error?.code || (res.status === 401 || res.status === 403 ? 'NOT_ALLOWED' : 'NO_ANSWER');
  throw error;
}

/** Saves a file made in the browser. The memory it takes is given back once the download has started. */
export function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Opens a file in a new tab. Its memory is given back after a minute; the open tab keeps what it shows. */
export function openBlob(blob) {
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

const kept = new Map();
const KEEP_MAX = 40;
/** The last answer for an address, if it is younger than `ms`. Lives in memory and ends with the tab or the session. */
export function lastAnswer(path, ms = 5 * 60 * 1000) {
  const hit = kept.get(path);
  return hit && Date.now() - hit.t <= ms ? hit : null;
}
/** Like adminFetch, and remembers a good answer for `lastAnswer`. `from` reads another address (a forced refresh) under the same name. */
export async function rememberedFetch(path, onLogout, from) {
  const res = await adminFetch(from || path, {}, onLogout);
  if (res?.success) {
    kept.delete(path);
    kept.set(path, { t: Date.now(), v: res });
    if (kept.size > KEEP_MAX) kept.delete(kept.keys().next().value);
  }
  return res;
}
export const forgetAnswers = () => kept.clear();
