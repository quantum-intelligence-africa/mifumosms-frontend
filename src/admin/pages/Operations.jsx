import React from 'react';
import { AlertTriangle, ExternalLink } from 'lucide-react';
import { AMBER, BRAND, BRAND2 } from '../core';
import { DefaultWhatsAppCredentials } from '../shared/DefaultWhatsAppCredentials';

// ─── Operations Tab ───────────────────────────────────────────────────────────
const OPS_LINKS = [
  {
    title: 'Revenue Overview',
    url: 'https://mifumosms.mifumolabs.com/api/revenue-overview/',
    kind: 'HTML Page',
    desc: 'Aggregated completed revenue from all sources — PaymentTransaction, Purchase, CustomSMSPurchase, SenderIDRequestPayment, and ManualActivityLog. Requires staff/superuser session.',
  },
  {
    title: 'User Accounts Admin',
    url: 'https://mifumosms.mifumolabs.com/sys-admin-control-v3/accounts/user/',
    kind: 'Django Admin',
    desc: 'Full Django admin interface for the accounts app — view, search, and manage all registered user accounts.',
  },
  {
    title: 'User Analysis',
    url: 'https://mifumosms.mifumolabs.com/sys-admin-control-v3/user-analysis/',
    kind: 'Django Admin',
    desc: 'Inactive user tracking and analysis tooling for churn monitoring and engagement insights.',
  },
  {
    title: 'SMS Dashboard',
    url: 'https://mifumosms.mifumolabs.com/sys-admin-control-v3/sms-dashboard/',
    kind: 'Django Admin',
    desc: 'SMS delivery statistics, channel performance, and related stats under the sms-dashboard admin app.',
  },
];

export function OperationsTab() {
  return (
    <div className="senda-fade-in">
      <div style={{marginBottom:18}}>
        <h2 style={{fontSize:18,fontWeight:700,color:'#0f172a',margin:0}}>Operations</h2>
        <p style={{fontSize:12.5,color:'#64748b',margin:'4px 0 0'}}>External admin and config links</p>
      </div>
      <DefaultWhatsAppCredentials />
      <div className="senda-card" style={{
        padding:'14px 18px', marginBottom:20,
        borderLeft:`4px solid ${AMBER}`, background:'#fffbeb',
      }}>
        <div style={{display:'flex',alignItems:'flex-start',gap:10}}>
          <AlertTriangle size={15} strokeWidth={2} color={AMBER} style={{marginTop:2,flexShrink:0}}/>
          <div>
            <p style={{fontSize:13,fontWeight:600,color:'#92400e',margin:0}}>Session Cookie Authentication Required</p>
            <p style={{fontSize:12,color:'#b45309',margin:'3px 0 0',lineHeight:1.5}}>
              These pages use session login, not tokens. Sign in as staff on sys-admin-control-v3 first.
            </p>
          </div>
        </div>
      </div>

      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(320px,1fr))',gap:16}}>
        {OPS_LINKS.map(l => (
          <div key={l.url} className="senda-card" style={{padding:24,display:'flex',flexDirection:'column',gap:12}}>
            <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',gap:8}}>
              <div>
                <p style={{fontSize:12,fontWeight:700,color:'#64748b',margin:0}}>{l.kind}</p>
                <h3 style={{fontSize:15,fontWeight:700,color:'#0f172a',margin:'3px 0 0'}}>{l.title}</h3>
              </div>
            </div>
            <p style={{fontSize:13,color:'#64748b',lineHeight:1.55,margin:0,flex:1}}>{l.desc}</p>
            <div style={{borderTop:'1px solid #f1f5f9',paddingTop:12}}>
              <code style={{fontSize:12,color:'#64748b',wordBreak:'break-all',display:'block',marginBottom:10,lineHeight:1.4}}>{l.url}</code>
              <a
                href={l.url}
                target="_blank"
                rel="noreferrer"
                style={{
                  display:'inline-flex',alignItems:'center',gap:6,
                  padding:'0 14px',height:34,borderRadius:8,
                  background:BRAND,color:'#fff',
                  fontSize:13,fontWeight:600,textDecoration:'none',
                }}
                onMouseEnter={e=>{e.currentTarget.style.background=BRAND2;}}
                onMouseLeave={e=>{e.currentTarget.style.background=BRAND;}}
              >
                <ExternalLink size={13} strokeWidth={2.2}/>
                Open
              </a>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default OperationsTab;
