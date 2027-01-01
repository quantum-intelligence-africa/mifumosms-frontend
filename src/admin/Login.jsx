import { useEffect, useState } from 'react';
import { AlertTriangle, Eye, EyeOff } from 'lucide-react';
import { BASE_URL, BRAND, LS_KEY, Spinner, useBreakpoint } from './core';

// ─── Login: emailed code step (accounts with two-factor on) ──────────────────
function AdminOtpStep({ challenge, onBack, onLogin, isMobile }) {
  const [id, setId]           = useState(challenge.challenge_id);
  const [code, setCode]       = useState('');
  const [busy, setBusy]       = useState('');
  const [error, setError]     = useState(challenge.delivery === 'failed' ? 'We could not send the code. Press "Resend code" to try again.' : '');
  const [notice, setNotice]   = useState('');
  const [cooldown, setCooldown] = useState(challenge.delivery === 'failed' ? 0 : (challenge.resend_after || 60));
  const [expires, setExpires]   = useState(challenge.delivery === 'failed' ? 0 : (challenge.expires_in || 300));

  useEffect(() => {
    const t = setInterval(() => { setCooldown(v => Math.max(v - 1, 0)); setExpires(v => Math.max(v - 1, 0)); }, 1000);
    return () => clearInterval(t);
  }, []);

  const post = async (path, body) => {
    try {
      const res = await fetch(`${BASE_URL}/auth/admin/${path}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify(body),
      });
      return { status: res.status, data: await res.json().catch(() => ({})) };
    } catch { return { status: 0, data: {} }; }
  };

  const verify = async (e) => {
    e.preventDefault();
    if (code.length !== 6 || busy) return;
    setBusy('verify'); setError(''); setNotice('');
    const { status, data } = await post('verify-otp', { challenge_id: id, code });
    setBusy('');
    if (data.success && data.data?.access_token) {
      localStorage.setItem(LS_KEY, JSON.stringify({
        token: data.data.access_token, expires_at: Date.now() + data.data.expires_in * 1000, admin: data.data.admin, loginAt: Date.now(),
      }));
      onLogin(data.data.admin);
      return;
    }
    setCode('');
    setError(status === 429 ? 'Too many attempts. Please wait a while and try again.' : (data.error?.message || 'That code is not correct.'));
  };

  const resend = async () => {
    if (cooldown > 0 || busy) return;
    setBusy('resend'); setError(''); setNotice('');
    const { status, data } = await post('resend-otp', { challenge_id: id });
    setBusy('');
    if (data.success && data.data?.challenge_id) {
      setId(data.data.challenge_id); setCode('');
      setCooldown(data.data.delivery === 'failed' ? 0 : (data.data.resend_after || 60)); setExpires(data.data.expires_in || 300);
      if (data.data.delivery === 'failed') setError('We could not send the code. Press "Resend code" to try again.'); else setNotice('A new code was sent.');
    } else {
      if (status === 429) setCooldown(60);
      setError(data.error?.message || 'Could not send a new code.');
    }
  };

  return (
    <div style={{minHeight:'100vh',display:'flex',alignItems:'center',justifyContent:'center',
      background:'#F5F6F8',padding:'24px 16px',fontFamily:'inherit'}}>
      <form onSubmit={verify} 
        style={{width:'100%',maxWidth:420,background:'#fff',borderRadius:8,padding:isMobile?'32px 24px':'40px 38px',border:'1px solid #E3E7EE'}}>
        <h2 style={{fontSize:22,fontWeight:700,color:'#141A26',margin:0,marginBottom:10}}>Verify it's you</h2>
        <p style={{fontSize:13.5,color:'#475569',marginBottom:20}}>We sent a 6-digit code to <b>{challenge.masked_email}</b>. Enter it to finish signing in.</p>
        {error && <div role="alert" style={{background:'#fee2e2',border:'1px solid #fecaca',borderRadius:6,padding:'10px 13px',marginBottom:14,fontSize:13,color:'#b91c1c'}}>{error}</div>}
        {notice && <div role="status" style={{background:'#d1fae5',borderRadius:6,padding:'10px 13px',marginBottom:14,fontSize:13,color:'#065f46'}}>{notice}</div>}
        <input value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,6))} inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={6}
          placeholder="••••••" aria-label="Verification code"
          style={{width:'100%',height:52,borderRadius:6,border:'1px solid #e2e8f0',background:'#e9ebee',textAlign:'center',fontSize:24,letterSpacing:'.5em',outline:'none',marginBottom:8}}/>
        <p style={{fontSize:12,color:expires>0?'#94a3b8':'#dc2626',marginBottom:16}}>
          {expires > 0 ? `The code expires in ${Math.floor(expires/60)}:${String(expires%60).padStart(2,'0')}` : 'This code has expired. Request a new one.'}
        </p>
        <button type="submit" className="senda-btn senda-btn-primary" disabled={code.length !== 6 || !!busy || expires === 0} style={{width:'100%',height:46,justifyContent:'center'}}>
          {busy === 'verify' ? 'Verifying…' : 'Verify'}
        </button>
        <div style={{display:'flex',justifyContent:'space-between',marginTop:16,fontSize:13}}>
          <button type="button" onClick={onBack} style={{border:'none',background:'none',color:'#64748b',cursor:'pointer',padding:0}}>Back to login</button>
          <button type="button" onClick={resend} disabled={cooldown > 0 || !!busy}
            style={{border:'none',background:'none',color:cooldown>0?'#94a3b8':BRAND,fontWeight:600,cursor:cooldown>0?'default':'pointer',padding:0}}>
            {busy === 'resend' ? 'Sending…' : cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
          </button>
        </div>
      </form>
    </div>
  );
}

// ─── Login Page ───────────────────────────────────────────────────────────────
export default function LoginPage({ onLogin }) {
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');
  const [challenge, setChallenge] = useState(null); // set when this account also needs an emailed code
  const bp = useBreakpoint();

  useEffect(() => { document.title = 'SENDA Admin | Login'; }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch(`${BASE_URL}/auth/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json();
      if (data.success && data.data?.requires_2fa) {
        setChallenge(data.data);
      } else if (data.success) {
        localStorage.setItem(LS_KEY, JSON.stringify({
          token: data.data.access_token,
          expires_at: Date.now() + data.data.expires_in * 1000,
          admin: data.data.admin,
          loginAt: Date.now(),
        }));
        onLogin(data.data.admin);
      } else {
        setError(data.error?.message || 'Invalid credentials.');
      }
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const isMobile = bp === 'mobile';

  if (challenge) {
    return <AdminOtpStep challenge={challenge} onBack={()=>setChallenge(null)} onLogin={onLogin} isMobile={isMobile}/>;
  }

  // Plain gray field styling, focus lifts to white + blue ring
  const fieldStyle = {
    width:'100%', height:46, borderRadius:6, border:'1px solid transparent',
    background:'#e9ebee', color:'#1e293b', fontSize:14, fontFamily:'inherit',
    outline:'none', transition:'background .18s, border-color .18s, box-shadow .18s',
  };
  const focusIn  = e => { e.target.style.background = '#fff'; e.target.style.borderColor = BRAND; e.target.style.boxShadow = `0 0 0 3px ${BRAND}22`; };
  const focusOut = e => { e.target.style.background = '#e9ebee'; e.target.style.borderColor = 'transparent'; e.target.style.boxShadow = 'none'; };
  const labelStyle = { display:'block', fontSize:12, fontWeight:700, color:'#64748b', marginBottom:7};

  return (
    <div style={{
      minHeight:'100vh', display:'flex', alignItems:'center', justifyContent:'center',
      background:'#F5F6F8',
      padding:'24px 16px', fontFamily:'inherit',
    }}>
      <div  style={{position:'relative', width:'100%', maxWidth:420}}>
        {/* Card */}
        <div style={{
          position:'relative', zIndex:1, background:'#fff', borderRadius:8,
          padding: isMobile ? '32px 24px' : '40px 38px',
          border:'1px solid #E3E7EE',
        }}>
          <h2 style={{fontSize:22, fontWeight:700, color:'#141A26', margin:0, marginBottom:6}}>
            SENDA admin
          </h2>
          <p style={{fontSize:13.5, color:'#4B5565', margin:0, marginBottom:24}}>Sign in with your staff account.</p>

          {/* Error */}
          {error && (
            <div role="alert" style={{
              background:'#fee2e2', border:'1px solid #fecaca', borderRadius:6,
              padding:'10px 13px', marginBottom:18, display:'flex', alignItems:'center', gap:8,
            }}>
              <AlertTriangle size={15} strokeWidth={2} color='#dc2626' style={{flexShrink:0}}/>
              <span style={{fontSize:13, color:'#b91c1c', fontWeight:500}}>{error}</span>
            </div>
          )}

          <form onSubmit={handleLogin}>
            {/* Email */}
            <div style={{marginBottom:18}}>
              <label style={labelStyle}>Email</label>
              <input
                type="email" value={email} onChange={e=>{setEmail(e.target.value); setError('');}} required
                placeholder="admin@senda.co.tz" autoComplete="username"
                style={{...fieldStyle, padding:'0 14px'}}
                onFocus={focusIn} onBlur={focusOut}
              />
            </div>

            {/* Password */}
            <div style={{marginBottom:16}}>
              <label style={labelStyle}>Password</label>
              <div style={{position:'relative'}}>
                <input
                  type={showPass?'text':'password'} value={password} onChange={e=>{setPassword(e.target.value); setError('');}} required
                  placeholder="••••••••" autoComplete="current-password"
                  style={{...fieldStyle, padding:'0 42px 0 14px'}}
                  onFocus={focusIn} onBlur={focusOut}
                />
                <button type="button" onClick={()=>setShowPass(v=>!v)} aria-label={showPass?'Hide password':'Show password'} style={{
                  position:'absolute', right:8, top:'50%', transform:'translateY(-50%)',
                  background:'none', border:'none', cursor:'pointer', color:'#64748b',
                  padding:6, display:'flex', alignItems:'center', borderRadius:6,
                }}>
                  {showPass ? <EyeOff size={16} strokeWidth={2}/> : <Eye size={16} strokeWidth={2}/>}
                </button>
              </div>
            </div>

            <div style={{textAlign:'right', marginBottom:20}}>
              <a href="/forgot-password" className="sa-link">Forgot password?</a>
            </div>

            {/* Submit */}
            <button type="submit" className="senda-btn senda-btn-primary" disabled={loading}
              style={{width:'100%', height:46, fontSize:14, fontWeight:700, borderRadius:6,
                background: BRAND,
                opacity: loading ? .85 : 1,
              }}>
              {loading ? (<><Spinner size={17} color="#fff"/> Signing in…</>) : 'Sign in'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

