import React, { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { forgetLists } from "@/lib/recentLists";
import { apiClient, User, AuthTokens, LoginRequest } from '@/lib/api';
import { API_CONFIG } from '@/config/api';
import { emitAuthenticationError } from '@/utils/authErrorHandler';
import {
  setRememberMe,
  markSessionActive,
  recordActivity,
  isIdleExpired,
  shouldForceLogoutOnLoad,
  clearAuthSession,
} from '@/lib/authSession';
import {
  isPartina,
  isOwnerInAnyTenant,
  isAdminInAnyTenant,
  isAgentInAnyTenant,
  hasActiveMembership,
  canManageUsers,
  canAccessAdmin,
  getPartinaStatus,
  getHighestRole,
  getRoleInTenant,
  getActiveMemberships
} from '@/utils/roleUtils';

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (credentials: LoginRequest) => Promise<{ success: boolean; error?: string; user?: User; requiresActivation?: boolean; requires2FA?: boolean; challengeId?: string; channel?: 'sms' | 'email'; email?: string; phoneNumber?: string; maskedEmail?: string; delivery?: string; expiresIn?: number; resendAfter?: number; requiresVerification?: boolean; pendingToken?: string; phoneOnFile?: boolean; maskedPhone?: string }>;
  logout: () => Promise<void>;
  refreshToken: () => Promise<boolean>;
  completeOAuthLogin: (user: User) => void;
  /** Start a session with tokens the server just gave (phone code accepted, password changed). */
  startSession: (tokens: AuthTokens, user?: User) => void;
  updateProfile: (userData: Partial<User>) => Promise<{ success: boolean; error?: string }>;
  generateApiKey: (keyData: { name: string; permissions?: string[] }) => Promise<{ success: boolean; error?: string; data?: any }>;
  listApiKeys: () => Promise<{ success: boolean; error?: string; data?: any[] }>;
  revokeApiKey: (keyId: string) => Promise<{ success: boolean; error?: string }>;
  // Role checking methods
  isPartina: () => boolean;
  isOwnerInAnyTenant: () => boolean;
  isAdminInAnyTenant: () => boolean;
  isAgentInAnyTenant: () => boolean;
  hasActiveMembership: () => boolean;
  canManageUsers: () => boolean;
  canAccessAdmin: () => boolean;
  getPartinaStatus: () => { isPartina: boolean; status: 'approved' | 'none' };
  getHighestRole: () => 'owner' | 'admin' | 'supervisor' | 'agent' | null;
  getRoleInTenant: (tenantId: string) => 'owner' | 'admin' | 'supervisor' | 'agent' | null;
  getActiveMemberships: () => any[];
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

interface AuthProviderProps {
  children: ReactNode;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const isAuthenticated = !!user;

  const persistUser = (data: User | null) => {
    if (data) {
      localStorage.setItem('user', JSON.stringify(data));
    } else {
      localStorage.removeItem('user');
    }
  };

  const mergeUserData = (next: User, prev?: User | null): User => {
    if (!prev) {
      return next;
    }
    return {
      ...prev,
      ...next,
      email: next.email || prev.email,
      phone_number: next.phone_number || prev.phone_number,
      full_name: next.full_name || prev.full_name,
      first_name: next.first_name || prev.first_name,
      last_name: next.last_name || prev.last_name,
    };
  };

  const updateUserState = (data: User) => {
    setUser(prev => {
      const merged = mergeUserData(data, prev);
      persistUser(merged);
      return merged;
    });
  };

  const completeOAuthLogin = (data: User) => {
    markSessionActive();
    recordActivity();
    updateUserState(data);
  };

  const startSession = (tokens: AuthTokens, data?: User) => {
    apiClient.setToken(tokens.access);
    localStorage.setItem('refresh_token', tokens.refresh);
    markSessionActive();
    recordActivity();
    if (data) {
      localStorage.setItem('user_profile', JSON.stringify(data));
      updateUserState(data);
    }
  };

  const clearUserState = () => {
    forgetLists(); // lists remembered for quick return visits belong to the person who just left
    setUser(null);
    persistUser(null);
  };

  // Initialize auth state on app load
  useEffect(() => {
    // Enforce "remember me" (session ended on browser close) and the idle timeout
    // before restoring any session. If either applies, clear everything and bail.
    if (shouldForceLogoutOnLoad()) {
      localStorage.removeItem('access_token');
      localStorage.removeItem('refresh_token');
      localStorage.removeItem('user');
      localStorage.removeItem('user_profile');
      clearAuthSession();
      apiClient.setToken(null);
      setIsLoading(false);
      return;
    }
    // Valid session continuing into this browser launch: re-arm the sentinel and
    // count the load itself as activity.
    if (localStorage.getItem('access_token')) {
      markSessionActive();
      recordActivity();
    }

    const storedUser = localStorage.getItem('user');
    let restoredSession = false;
    if (storedUser) {
      try {
        setUser(JSON.parse(storedUser));
        restoredSession = !!localStorage.getItem('access_token');
      } catch (error) {
        console.warn('Failed to parse stored user from storage:', error);
        localStorage.removeItem('user');
      }
    }

    // A returning visitor already has a stored user: show the app right away and refresh the profile in
    // the background, instead of holding every protected page behind a profile round trip. This is a
    // display shortcut only: the backend authorizes every request, and if the token turns out to be
    // invalid the refresh below clears the session and the user is sent to sign in, as before.
    if (restoredSession) setIsLoading(false);

    const initializeAuth = async () => {
      const token = localStorage.getItem('access_token');
      if (token) {
        try {
          const response = await apiClient.getProfile();
          if (response.data) {
            updateUserState(response.data);
          } else if (response.status === 401 || response.status === 403) {
            // Token is invalid, try to refresh via the shared single-flight helper
            // (it persists the new access + rotated refresh token itself).
            const refresh = await apiClient.refreshAccessToken();
            if (refresh.ok) {
              const profileResponse = await apiClient.getProfile();
              if (profileResponse.data) {
                updateUserState(profileResponse.data);
              } else if (profileResponse.status === 401 || profileResponse.status === 403) {
                // Fresh token and still refused: the account/session is invalid.
                localStorage.removeItem('access_token');
                localStorage.removeItem('refresh_token');
                apiClient.setToken(null);
                clearUserState();
              } else {
                // Network/server trouble right after a successful refresh — keep the session.
                console.warn('Profile fetch failed after refresh (status', profileResponse.status, '), keeping tokens');
              }
            } else if (refresh.sessionExpired) {
              // The refresh endpoint itself refused the token (or none is stored):
              // the session is over, clear everything.
              localStorage.removeItem('access_token');
              localStorage.removeItem('refresh_token');
              apiClient.setToken(null);
              clearUserState();
            } else {
              // Refresh endpoint unreachable (network error / timeout / 5xx):
              // NOT a dead session — keep tokens so a flaky connection or a
              // backend blip never logs the user out on app load.
              console.warn('Token refresh unavailable during auth init, keeping tokens');
            }
          } else {
            // Unexpected response but not auth error, keep tokens
            console.warn('Auth initialization returned unexpected status:', response.status);
          }
        } catch (error) {
          console.error('Auth initialization error:', error);

          // Never clear tokens on network errors - user might just have poor connection
          const isNetworkError = error instanceof TypeError && error.message.includes('fetch');

          if (isNetworkError) {
            // Network error - keep tokens and let user try again or stay logged in
            console.warn('Network error during auth init, keeping tokens');
            // Don't clear tokens, user stays logged in
          } else {
            // Other error - could be server issue, don't log user out
            console.warn('Auth initialization failed, but keeping tokens for now');
            // Only clear if we're absolutely sure it's auth-related
            // Keep tokens to prevent unnecessary logouts
          }
        }
      }
      setIsLoading(false);
    };

    initializeAuth();
  }, []);

  // Inactivity (idle) auto-logout: sign the user out after 3 hours without activity.
  useEffect(() => {
    if (!isAuthenticated) return;

    // Baseline the activity clock when a session becomes active (login/signup/restore).
    recordActivity();

    let throttleUntil = 0;
    const onActivity = () => {
      const now = Date.now();
      if (now < throttleUntil) return;
      throttleUntil = now + 5000; // record at most once every 5s
      recordActivity();
    };

    const events: (keyof WindowEventMap)[] = [
      'mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'click',
    ];
    events.forEach(e => window.addEventListener(e, onActivity, { passive: true }));

    const checkIdle = () => {
      if (isIdleExpired()) {
        // Clears tokens and triggers the global handler → logout + redirect to /login.
        emitAuthenticationError('inactivity');
      }
    };
    const interval = window.setInterval(checkIdle, 60 * 1000); // every minute

    const onVisible = () => {
      if (document.visibilityState === 'visible') checkIdle();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', checkIdle);

    // Catch a session that was already idle when this effect mounted.
    checkIdle();

    return () => {
      events.forEach(e => window.removeEventListener(e, onActivity));
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', checkIdle);
    };
  }, [isAuthenticated]);

  const login = async (credentials: LoginRequest): Promise<{ success: boolean; error?: string; user?: User; requiresActivation?: boolean; requires2FA?: boolean; challengeId?: string; channel?: 'sms' | 'email'; email?: string; phoneNumber?: string; maskedEmail?: string; delivery?: string; expiresIn?: number; resendAfter?: number; requiresVerification?: boolean; pendingToken?: string; phoneOnFile?: boolean; maskedPhone?: string }> => {
    try {
      const response = await apiClient.login(credentials);
      if (response.status === 202 && response.data?.requires_verification) {
        return {
          success: false,
          requiresVerification: true,
          pendingToken: response.data.pending_token,
          phoneOnFile: !!response.data.phone_on_file,
          maskedPhone: response.data.masked_phone,
          maskedEmail: response.data.masked_email,
          email: credentials.email,
        };
      }
      if (response.status === 202 && response.data?.requires_2fa) {
        return {
          success: false,
          requires2FA: true,
          challengeId: response.data.challenge_id,
          channel: response.data.channel,
          email: credentials.email,
          maskedEmail: response.data.masked_email,
          delivery: response.data.delivery,
          expiresIn: response.data.expires_in,
          resendAfter: response.data.resend_after,
        };
      }

      if (response.data && (response.data as any).user) {
        const userData = (response.data as any).user as User;
        const access = (response.data as any).access || (response.data as any).tokens?.access;
        const refresh = (response.data as any).refresh || (response.data as any).tokens?.refresh;

        // Set token first so profile request is authenticated
        if (access) {
          apiClient.setToken(access);
        }
        if (refresh) {
          localStorage.setItem('refresh_token', refresh);
        }

        // Persist the "remember me" choice and start the activity clock.
        setRememberMe(credentials.rememberMe ?? false);

        // Fetch complete profile to get all role/Partina information
        try {
          const profileResponse = await apiClient.getProfile();
          if (profileResponse.data) {
            // Use the complete profile data which includes is_partina, partina_approved_at, etc.
            updateUserState(profileResponse.data);
            localStorage.setItem('user_profile', JSON.stringify(profileResponse.data));
            return { success: true, user: profileResponse.data };
          }
        } catch (profileError) {
          // Profile fetch failed, but login succeeded - use initial user data
          console.warn('Failed to fetch complete profile after login:', profileError);
          updateUserState(userData);
          localStorage.setItem('user_profile', JSON.stringify(userData));
          return { success: true, user: userData };
        }
      } else {
        // Extract error message from response
        // API returns errors in non_field_errors array or error/message fields
        let errorMessage = response.error || 'Login failed';

        // Check for non_field_errors (common in Django REST Framework)
        if (response.errors && typeof response.errors === 'object') {
          const nonFieldErrors = (response.errors as any).non_field_errors;
          if (nonFieldErrors && Array.isArray(nonFieldErrors) && nonFieldErrors.length > 0) {
            errorMessage = nonFieldErrors[0];
          } else if (typeof response.errors === 'string') {
            errorMessage = response.errors;
          } else if ((response.errors as any).detail) {
            errorMessage = (response.errors as any).detail;
          }
        }

        // Check if error indicates account needs activation
        const needsActivation = errorMessage.toLowerCase().includes('not been activated') ||
                                errorMessage.toLowerCase().includes('activation') ||
                                errorMessage.toLowerCase().includes('verification code') ||
                                errorMessage.toLowerCase().includes('6-digit');

        if (needsActivation) {
          // Backend automatically sends a new 6-digit code when login fails for unverified account
          // Try to get phone number from response data, stored data, or fetch from backend
          let phoneNumber: string | undefined = undefined;

          // Check if response includes user data with phone number
          if (response.data && (response.data as any).user) {
            phoneNumber = (response.data as any).user.phone_number;
          }

          return {
            success: false,
            error: errorMessage,
            requiresActivation: true,
            email: credentials.email,
            phoneNumber: phoneNumber
          };
        }

        return { success: false, error: errorMessage };
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Login failed'
      };
    }
  };

  const logout = async (): Promise<void> => {
    try {
      await apiClient.logout();
    } catch (error) {
      console.error('Logout error:', error);
    } finally {
      clearAuthSession();
      clearUserState();
    }
  };

  const refreshToken = async (): Promise<boolean> => {
    try {
      // Shared single-flight refresh: concurrent callers share one request, and
      // the new access + rotated refresh token are persisted by the helper.
      // Tokens are only cleared when the refresh endpoint itself refuses (400/401),
      // never on a network error / timeout / 5xx.
      const outcome = await apiClient.refreshAccessToken();
      return outcome.ok;
    } catch (error) {
      console.error('Token refresh error:', error);
      return false;
    }
  };

  const updateProfile = async (userData: Partial<User>): Promise<{ success: boolean; error?: string }> => {
    try {
      const response = await apiClient.updateProfile(userData);

      if (response.data) {
        updateUserState(response.data);
        return { success: true };
      } else {
        return { success: false, error: response.error || 'Profile update failed' };
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Profile update failed'
      };
    }
  };

  const generateApiKey = async (keyData: { name: string; permissions?: string[] }): Promise<{ success: boolean; error?: string; data?: any }> => {
    try {
      const response = await apiClient.generateApiKey(keyData);
      if (response.success !== false && response.data) {
        return { success: true, data: response.data };
      } else {
        return { success: false, error: response.error || 'Failed to generate API key' };
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to generate API key'
      };
    }
  };

  const listApiKeys = async (): Promise<{ success: boolean; error?: string; data?: any[] }> => {
    try {
      const response = await apiClient.listApiKeys();
      if (response.success !== false && response.data) {
        return { success: true, data: response.data };
      } else {
        return { success: false, error: response.error || 'Failed to list API keys' };
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to list API keys'
      };
    }
  };

  const revokeApiKey = async (keyId: string): Promise<{ success: boolean; error?: string }> => {
    try {
      const response = await apiClient.revokeApiKey(keyId);
      if (response.success !== false) {
        return { success: true };
      } else {
        return { success: false, error: response.error || 'Failed to revoke API key' };
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to revoke API key'
      };
    }
  };

  const value: AuthContextType = {
    user,
    isAuthenticated,
    isLoading,
    login,
    logout,
    refreshToken,
    completeOAuthLogin,
    startSession,
    updateProfile,
      generateApiKey,
    listApiKeys,
    revokeApiKey,
    // Role checking methods
    isPartina: () => isPartina(user),
    isOwnerInAnyTenant: () => isOwnerInAnyTenant(user),
    isAdminInAnyTenant: () => isAdminInAnyTenant(user),
    isAgentInAnyTenant: () => isAgentInAnyTenant(user),
    hasActiveMembership: () => hasActiveMembership(user),
    canManageUsers: () => canManageUsers(user),
    canAccessAdmin: () => canAccessAdmin(user),
    getPartinaStatus: () => getPartinaStatus(user),
    getHighestRole: () => getHighestRole(user),
    getRoleInTenant: (tenantId: string) => getRoleInTenant(user, tenantId),
    getActiveMemberships: () => getActiveMemberships(user),
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};
