// Every admin page is its own file, fetched when it is first opened (or when the pointer rests on its menu entry).
import { lazy } from 'react';

const LOADERS = {
  overview: () => import('./pages/Overview'),
  insights: () => import('./pages/Insights'),
  smsintelligence: () => import('./pages/SmsIntelligence'),
  engagement: () => import('./pages/Engagement'),
  broadcast: () => import('./pages/Broadcast'),
  smstemplates: () => import('./pages/SmsTemplates'),
  users: () => import('./pages/Users'),
  transactions: () => import('./pages/Transactions'),
  senderids: () => import('./pages/SenderIds'),
  kyc: () => import('./pages/Kyc'),
  textifysendernames: () => import('./pages/TextifySenderNames'),
  partners: () => import('./pages/Partners'),
  partnersenders: () => import('./pages/PartnerSenders'),
  freesmspool: () => import('./pages/FreeSmsPool'),
  approvedsenders: () => import('./pages/ApprovedSenders'),
  idleusers: () => import('./pages/RegisteredIdle'),
  whatsapp: () => import('./pages/WhatsApp'),
  loginactivity: () => import('./pages/LoginActivity'),
  trash: () => import('./pages/Trash'),
  deletionrequests: () => import('./pages/DeletionRequests'),
  demorequests: () => import('./pages/DemoRequests'),
  callcenterplans: () => import('./pages/CallCenterPlans'),
  cctopups: () => import('./pages/CallCenterTopUpAdmin'),
  ccbilling: () => import('./pages/VoiceBilling'),
  comingsoon: () => import('./pages/ComingSoon'),
  mobileapp: () => import('./pages/MobileApp'),
  waotp: () => import('./pages/WaOtp'),
  packages: () => import('./pages/Packages'),
  creditalerts: () => import('./pages/CreditAlerts'),
  netprofit: () => import('./pages/NetProfit'),
  emailreports: () => import('./pages/EmailReports'),
  notifications: () => import('./pages/PushNotifications'),
  systemsms: () => import('./pages/SystemSmsLog'),
  smslogstextify: () => import('./pages/SmsLogsTextify'),
  smsbysender: () => import('./pages/SmsBySender'),
  apiaccounts: () => import('./pages/ApiAccounts'),
  settings: () => import('./pages/Settings'),
  operations: () => import('./pages/Operations'),
  ivrflows: () => import('./pages/IvrFlows'),
  voicenumbers: () => import('./pages/VoiceNumbers'),
  agentaccounts: () => import('./pages/AgentAccounts'),
  calllogs: () => import('./pages/VoiceCallLogs'),
  voicerecordings: () => import('./pages/VoiceRecordings'),
  callerbackfill: () => import('./pages/CallerBackfill'),
  voiceasr: () => import('./pages/VoiceAsr'),
  voicetts: () => import('./pages/VoiceTts'),
  voicehealth: () => import('./pages/VoiceCallHealth'),
  voicespeech: () => import('./pages/VoiceSpeechServices'),
  voiceusage: () => import('./pages/VoiceUsage'),
  voicealerts: () => import('./pages/VoiceAlerts'),
  analysisemails: () => import('./pages/AnalysisEmails'),
  analysiswhatsapp: () => import('./pages/AnalysisWhatsApp'),
  analysisalerts: () => import('./pages/AnalysisAlerts'),
  featureaccess: () => import('./pages/FeatureAccess'),
  voiceproviders: () => import('./pages/VoiceProviders'),
  aiproviders: () => import('./pages/AIProviders'),
  senderidpayments: () => import('./pages/SenderIdPayments'),
  auditlog: () => import('./pages/AuditLog'),
  systemhealth: () => import('./pages/SystemHealth'),
  monitoring: () => import('./monitoring/MonitoringPage'),
  // The behaviour screens; the older reports page is one of its sections.
  userbehaviour: () => import('./behaviour/BehaviourPage'),
};

const loading = {};
function load(id) {
  loading[id] ??= LOADERS[id]().catch((e) => { delete loading[id]; throw e; });
  return loading[id];
}

export const PAGES = Object.fromEntries(Object.keys(LOADERS).map((id) => [id, lazy(() => load(id))]));
/** Fetch a page's code ahead of the click. A failure is silent: opening the page tries again and reports it. */
export const prefetch = (id) => { LOADERS[id.split('/')[0]] && load(id.split('/')[0]).catch(() => {}); };
