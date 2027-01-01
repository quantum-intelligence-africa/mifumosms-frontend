// The staff portal (/admin). This file only signs staff in and hands over to the frame in src/admin/Shell.jsx;
// every page lives in src/admin/pages and is fetched when it is opened.
import { useCallback, useEffect, useRef, useState } from 'react';
import css from './src/admin/admin.css?inline';
import { adminFetch, forgetAnswers, LS_KEY } from './src/admin/api';
import { Toast } from './src/admin/core';
import LoginPage from './src/admin/Login';
import Shell from './src/admin/Shell';

function injectCSS() {
  if (document.getElementById('senda-styles')) return;
  const s = document.createElement('style');
  s.id = 'senda-styles';
  s.textContent = css;
  document.head.appendChild(s);
}

// ─── Root App ─────────────────────────────────────────────────────────────────
export default function SendaAdmin() {
  injectCSS();
  // The admin's stylesheet sets page-wide rules (font, colours, a margin reset). Take it away when the admin
  // closes, so those rules do not carry over to the rest of the app.
  useEffect(() => {
    injectCSS();
    return () => { document.getElementById('senda-styles')?.remove(); };
  }, []);

  const [isLoggedIn, setIsLoggedIn] = useState(() => {
    try {
      const saved = localStorage.getItem(LS_KEY);
      if (!saved) return false;
      const { token, expires_at } = JSON.parse(saved);
      return !!token && Date.now() < expires_at;
    } catch { return false; }
  });

  const [adminInfo, setAdminInfo] = useState(() => {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}').admin || null; }
    catch { return null; }
  });

  const [toast, setToast] = useState(null);
  const toastId = useRef(0);
  const clearToast = useCallback(() => setToast(null), []);

  const showToast = useCallback((message, type='success') => {
    const id = ++toastId.current;
    setToast({ id, message, type });
  }, []);

  const handleLogin = useCallback((admin) => {
    setAdminInfo(admin || null);
    setIsLoggedIn(true);
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await adminFetch('/auth/admin/logout', { method: 'POST' }, null);
    } catch {}
    localStorage.removeItem(LS_KEY);
    forgetAnswers();
    setIsLoggedIn(false);
    setAdminInfo(null);
    document.title = 'SENDA';
    // Send the admin back to the public user-login page rather than the
    // hidden admin LoginPage. /admin is intentionally not advertised in the UI;
    // admins re-enter by appending ".admin" to their email on /login.
    if (typeof window !== 'undefined') {
      window.location.replace('/login');
    }
  }, []);

  return (
    <>
      {toast && <Toast key={toast.id} message={toast.message} type={toast.type} onDone={clearToast}/>}
      {isLoggedIn
        ? <Shell onLogout={handleLogout} adminInfo={adminInfo} showToast={showToast}/>
        : <LoginPage onLogin={handleLogin}/>}
    </>
  );
}
