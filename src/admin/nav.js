// The admin menu, in one place. A menu entry holds one page, or a few pages of the same subject shown as tabs on top.
// The ids are the addresses (/admin/<id>) and never change: bookmarks and links in emails keep working.
import {
  Activity, AlertTriangle, BadgeCheck, BarChart3, Bell, Building2, Clock, Coins, CreditCard, Eye, FileCheck, FileText, Gift, Handshake, Headphones,
  Gauge, HeartPulse, Inbox, Key, LayoutDashboard, Megaphone, MessageSquare, MousePointerClick, Package, Phone, PhoneCall, Receipt, ScrollText, Settings,
  SlidersHorizontal, Tag, TrendingUp, Trash2, UserCheck, Users, Wallet,
} from 'lucide-react';

export const NAV_GROUPS = [
  { title: 'Overview', Icon: LayoutDashboard, entries: [
    { Icon: LayoutDashboard, label: 'Dashboard', pages: [['overview', 'Dashboard'], ['overview/figures', 'All figures']] },
  ]},
  { title: 'Analytics', Icon: BarChart3, entries: [
    { Icon: BarChart3, label: 'Platform Analytics', pages: [['insights', 'Platform Analytics']] },
    // User behaviour is given to each staff member separately (platform.analytics.* on the server); the menu only follows it.
    { Icon: Eye, label: 'User Behaviour', needs: 'behaviour', pages: [['userbehaviour', 'User Behaviour']] },
    { Icon: Building2, label: 'Tenant Usage', needs: 'behaviour', pages: [['userbehaviour/tenants', 'Tenant Usage']] },
    { Icon: MousePointerClick, label: 'Click Heatmap', needs: 'heatmap', pages: [['userbehaviour/heatmap', 'Click Heatmap']] },
    { Icon: Activity, label: 'Service Analytics', pages: [['smsintelligence', 'SMS analytics'], ['engagement', 'Customer engagement']] },
  ]},
  { title: 'Customers', Icon: Users, entries: [
    { Icon: Users, label: 'All Customers', pages: [['users', 'Customers'], ['idleusers', 'Never requested a sender ID'], ['trash', 'Trash']] },
    { Icon: UserCheck, label: 'Customer Accounts', pages: [['featureaccess', 'Customer Accounts']] },
    { Icon: FileCheck, label: 'Verification', pages: [['kyc', 'Verification']] },
    { Icon: Inbox, label: 'Demo Requests', pages: [['demorequests', 'Demo Requests']] },
    { Icon: Trash2, label: 'Data Deletion', pages: [['deletionrequests', 'Data Deletion']], superOnly: true },
  ]},
  { title: 'Messaging', Icon: MessageSquare, entries: [
    { Icon: MessageSquare, label: 'SMS', pages: [['smsbysender', 'By sender'], ['smslogstextify', 'Textify log'], ['systemsms', 'System messages'], ['smstemplates', 'Templates']] },
    { Icon: Phone, label: 'WhatsApp', pages: [['whatsapp', 'Accounts'], ['waotp', 'Sign-in codes']] },
    { Icon: Megaphone, label: 'Campaigns', pages: [['broadcast', 'SMS broadcasts'], ['notifications', 'Push notifications']] },
    { Icon: Tag, label: 'Sender IDs', pages: [['approvedsenders', 'Approved'], ['textifysendernames', 'Names on Textify']] },
    { Icon: BadgeCheck, label: 'Sender ID Requests', pages: [['senderids', 'Sender ID Requests']] },
  ]},
  { title: 'Voice', Icon: PhoneCall, entries: [
    { Icon: Headphones, label: 'Call Center', pages: [['ivrflows', 'Call flows'], ['agentaccounts', 'Agents'], ['voicerecordings', 'Recordings'], ['callerbackfill', 'Caller names']] },
    { Icon: Phone, label: 'Phone Numbers', pages: [['voicenumbers', 'Phone Numbers']] },
    { Icon: PhoneCall, label: 'Call Logs', pages: [['calllogs', 'Call Logs']] },
    { Icon: TrendingUp, label: 'Voice Analytics', pages: [['voiceusage', 'Usage'], ['voicehealth', 'Call health']] },
    { Icon: FileText, label: 'Call Reports', pages: [['analysisemails', 'Email'], ['analysiswhatsapp', 'WhatsApp']] },
    { Icon: AlertTriangle, label: 'Voice Alerts', pages: [['analysisalerts', 'Call analysis'], ['voicealerts', 'Failed calls']] },
    { Icon: SlidersHorizontal, label: 'Voice Setup', pages: [['voiceproviders', 'Phone providers'], ['aiproviders', 'AI providers'], ['voicespeech', 'Speech services'], ['voiceasr', 'Transcription test'], ['voicetts', 'Voice test']] },
  ]},
  { title: 'Finance', Icon: Wallet, entries: [
    { Icon: CreditCard, label: 'Transactions', pages: [['transactions', 'Transactions']] },
    { Icon: Receipt, label: 'Sender ID Payments', pages: [['senderidpayments', 'Sender ID Payments']] },
    { Icon: Wallet, label: 'Customer Balances', pages: [['creditalerts', 'Customer Balances']] },
    { Icon: Clock, label: 'Minute Top-ups', pages: [['cctopups', 'Minute Top-ups']] },
    { Icon: Package, label: 'Plans & Packages', pages: [['packages', 'SMS packages'], ['callcenterplans', 'Call center plans']] },
    { Icon: Coins, label: 'Net Profit', pages: [['netprofit', 'Net Profit']] },
  ]},
  { title: 'Partners', Icon: Handshake, entries: [
    { Icon: Handshake, label: 'Partners', pages: [['partners', 'Partners']] },
    { Icon: Building2, label: 'Partner Clients', pages: [['partnersenders', 'Partner Clients']] },
    { Icon: Gift, label: 'Free SMS Pool', pages: [['freesmspool', 'Free SMS Pool']] },
  ]},
  { title: 'Platform', Icon: Settings, entries: [
    { Icon: HeartPulse, label: 'System Health', pages: [['systemhealth', 'System Health']] },
    { Icon: Gauge, label: 'System Monitoring', needs: 'monitoring', pages: [['monitoring', 'Overview'], ['monitoring/servers', 'Servers'], ['monitoring/applications', 'Applications'], ['monitoring/services', 'Services'], ['monitoring/database', 'Database'],
      ['monitoring/api', 'API Performance'], ['monitoring/logs', 'Live Logs'], ['monitoring/errors', 'Errors'], ['monitoring/alerts', 'Alerts'], ['monitoring/storage', 'Storage']] },
    { Icon: Key, label: 'API Management', pages: [['apiaccounts', 'API Management']] },
    { Icon: ScrollText, label: 'Audit Logs', pages: [['auditlog', 'Staff changes'], ['loginactivity', 'Sign-ins']] },
    { Icon: Bell, label: 'Email Reports', pages: [['emailreports', 'Email Reports']] },
    { Icon: Settings, label: 'Settings', pages: [['settings', 'Platform'], ['comingsoon', 'Feature launch'], ['mobileapp', 'Mobile app'], ['operations', 'Tools']] },
  ]},
];

/** What this member of staff may open. The server checks every request again; this only keeps dead ends out of the menu. */
export function navFor(role, granted = {}) {
  const may = (e) => (!e.superOnly || role === 'super_admin') && (!e.needs || !!granted[e.needs]);
  return NAV_GROUPS.map((g) => ({ ...g, entries: g.entries.filter(may) })).filter((g) => g.entries.length);
}

/** Where an address belongs: its group, menu entry, page name and id. */
export function placeOf(path, groups = NAV_GROUPS) {
  let best = null;
  for (const group of groups) for (const entry of group.entries) for (const [id, label] of entry.pages) {
    if ((path === id || path.startsWith(`${id}/`)) && (!best || id.length > best.id.length)) best = { group, entry, id, label };
  }
  return best;
}
