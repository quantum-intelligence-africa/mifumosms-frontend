import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Routes, Route, useLocation } from "react-router-dom";
import React, { useEffect, lazy, Suspense, type ReactNode } from "react";
import { AuthProvider } from "@/contexts/AuthContext";
import { DialerProvider } from "@/contexts/DialerContext";
import { CallCenterProvider } from "@/contexts/CallCenterContext";
import { WhatsAppCallingProvider } from "@/contexts/WhatsAppCallingContext";
import { useServices } from "@/hooks/useServices";
import { useAuth } from "@/contexts/AuthContext";
import { getCallCenterRole, hasIvrAccess, hasSmsAccess } from "@/utils/roleUtils";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { BrandingProvider, useHostBranding } from "@/contexts/BrandingContext";
import { ThemeProvider } from "next-themes";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { useGlobalAuthErrorHandler } from "@/hooks/useGlobalAuthErrorHandler";
import { useBehaviourTracker } from "@/hooks/useBehaviourTracker";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { PullToRefreshIndicator } from "@/components/layout/PullToRefreshIndicator";
import { useIsMobile } from "@/hooks/use-mobile";
import { PWAManager } from "@/components/pwa/PWAManager";
// Call screens and the unpaid-invoice reminder are only ever shown to a signed-in user, so they load
// after the first paint instead of inside the script every public visitor must download first.
const CallOverlay = lazy(() => import("@/components/whatsapp-calls/CallOverlay").then((m) => ({ default: m.CallOverlay })));
const CallCenterOverlay = lazy(() => import("@/components/callcenter/CallCenterOverlay").then((m) => ({ default: m.CallCenterOverlay })));
const PendingPaymentReminder = lazy(() => import("@/components/sms/PendingPaymentReminder").then((m) => ({ default: m.PendingPaymentReminder })));
import { isPreviewMode } from "@/utils/previewMode";

/** Renders its children only for a signed-in user, so a public visitor never downloads their code. */
const SignedInOnly = ({ children }: { children: ReactNode }) => {
  const { isAuthenticated } = useAuth();
  return isAuthenticated ? <Suspense fallback={null}>{children}</Suspense> : null;
};

// In the analytics heatmap replay iframe, suppress floating overlays so they
// don't cover the page the overlay is measuring against.
const PREVIEW = isPreviewMode();

// Pages are lazily loaded so each route ships as its own chunk. This keeps the
// initial bundle small — heavy deps (charts, xlsx, pdf) only download when a
// route that uses them is visited.
// Redesigned public website (website-redesign branch)
const SiteHome = lazy(() => import("./website/pages/Home"));
const SiteProduct = lazy(() => import("./website/pages/Product"));
const SiteBulkSms = lazy(() => import("./website/pages/BulkSms"));
const SiteWhatsApp = lazy(() => import("./website/pages/WhatsApp"));
const SiteTransport = lazy(() => import("./website/pages/Transport"));
const SiteUseCase = lazy(() => import("./website/pages/UseCase"));
const SitePricing = lazy(() => import("./website/pages/Pricing"));
const SiteBookDemo = lazy(() => import("./website/pages/BookDemo"));
const SiteDevelopers = lazy(() => import("./website/pages/Developers"));

/** Signed-in visitors to the homepage go to their dashboard, as before. */
const HomeOrDashboard = () =>
  localStorage.getItem("access_token") ? <Navigate to="/dashboard" replace /> : <SiteHome />;
const Login = lazy(() => import("./pages/Login"));
const OAuthCallback = lazy(() => import("./pages/OAuthCallback"));
const Signup = lazy(() => import("./pages/Signup"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const Smsactivation = lazy(() => import("./pages/Smsactivation"));
const VerifyEmail = lazy(() => import("./pages/VerifyEmail"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
// A returning visitor who opens the dashboard: start fetching its code now, in parallel with the profile
// refresh and the rest of the boot, instead of only after the route renders.
if (typeof window !== "undefined" && window.location.pathname === "/dashboard") {
  try {
    if (localStorage.getItem("access_token")) void import("./pages/Dashboard");
  } catch {
    /* storage unavailable */
  }
}
const Conversations = lazy(() => import("./pages/TeamInbox"));
const Contacts = lazy(() => import("./pages/Contacts"));
const Campaigns = lazy(() => import("./pages/Campaigns"));
const Templates = lazy(() => import("./pages/Templates"));
const Analytics = lazy(() => import("./pages/Analytics"));
const Settings = lazy(() => import("./pages/Settings"));
const Notifications = lazy(() => import("./pages/Notifications"));
// const NotificationSettings = lazy(() => import("./pages/NotificationSettings"));
const SendSMS = lazy(() => import("./pages/sms/SendSMS"));
const SendHub = lazy(() => import("./pages/SendHub"));
const PurchaseSMS = lazy(() => import("./pages/sms/PurchaseSMS"));
const SenderNames = lazy(() => import("./pages/sms/SenderNames"));
const PurchaseHistory = lazy(() => import("./pages/sms/PurchaseHistory"));
const Outbox = lazy(() => import("./pages/sms/Outbox"));
const Sent = lazy(() => import("./pages/sms/Sent"));
const Scheduled = lazy(() => import("./pages/sms/Scheduled"));
const IntegrationGuide = lazy(() => import("./pages/IntegrationGuide"));
const PertinaIntegration = lazy(() => import("./pages/PertinaIntegration"));
const NotFound = lazy(() => import("./pages/NotFound"));
const InviteAccept = lazy(() => import("./pages/InviteAccept"));
const PortalUnavailable = lazy(() => import("./pages/PortalUnavailable"));
const Terms = lazy(() => import("./pages/Terms"));
const Privacy = lazy(() => import("./pages/Privacy"));
const DeleteAccount = lazy(() => import("./pages/DeleteAccount"));
const DownloadApp = lazy(() => import("./pages/DownloadApp"));
const PertinaInsights = lazy(() => import("./pages/PertinaInsights"));
const AIAgents = lazy(() => import("./pages/AIAgents"));
const VoiceAgents = lazy(() => import("./pages/VoiceAgents"));
const IvrFlowList = lazy(() => import("./pages/voice/IvrFlowList"));
const VoiceNumbers = lazy(() => import("./pages/voice/VoiceNumbers"));
const WebCall = lazy(() => import("./pages/WebCall"));
const PayCallCenterTopUp = lazy(() => import("./pages/PayCallCenterTopUp"));
const CallHistory = lazy(() => import("./pages/voice/CallHistory"));
const Voicemail = lazy(() => import("./pages/voice/Voicemail"));
const Recordings = lazy(() => import("./pages/voice/Recordings"));
const VoiceAgentDirectory = lazy(() => import("./pages/voice/Agents"));
const AudioPrompts = lazy(() => import("./pages/voice/AudioPrompts"));
const AISettings = lazy(() => import("./pages/voice/AISettings"));
const RecordingEnhancement = lazy(() => import("./pages/voice/RecordingEnhancement"));
const VoiceOverview = lazy(() => import("./pages/voice/VoiceOverview"));
const IvrFlowBuilder = lazy(() => import("./pages/voice/IvrFlowBuilder"));
const VoiceCampaigns = lazy(() => import("./pages/voice/VoiceCampaigns"));
const CallCenterHome = lazy(() => import("./pages/callcenter/Home"));
const MobilePhone = lazy(() => import("./pages/MobilePhone"));
const CallCenterAnalytics = lazy(() => import("./pages/callcenter/Analytics"));
const CallCenterTeams = lazy(() => import("./pages/callcenter/Teams"));
const CallCenterAgents = lazy(() => import("./pages/callcenter/CallCenterAgents"));
const CallCenterMissed = lazy(() => import("./pages/callcenter/MissedCalls"));
const CallCenterHistory = lazy(() => import("./pages/callcenter/History"));
const CallCenterAIAssistant = lazy(() => import("./pages/callcenter/AIAssistant"));
const CallCenterTickets = lazy(() => import("./pages/callcenter/Tickets"));
const CallCenterBilling = lazy(() => import("./pages/callcenter/Billing"));
const CallCenterPlans = lazy(() => import("./pages/callcenter/Plans"));
const WhatsAppCloud = lazy(() => import("./pages/WhatsAppCloud"));
const CreateWhatsAppTemplate = lazy(() => import("./pages/CreateWhatsAppTemplate"));
const WhatsAppCampaigns = lazy(() => import("./pages/WhatsAppCampaigns"));
// @ts-ignore — standalone JSX admin dashboard
const SendaAdmin = lazy(() => import("../senda-dashboard.jsx"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 10 * 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
    },
  },
});

const CANONICAL_BASE_URL = "https://sms.mifumolabs.com";
const CHUNK_RELOAD_KEY = "senda_chunk_reload_attempted";

// Shown while a lazily-loaded route chunk is being fetched.
// Always light, whatever the theme: a dark flash between pages looked broken.
const RouteFallback = () => (
  <div className="fixed inset-0 flex items-center justify-center bg-white">
    <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#D5DAE3] border-t-[#0A5CDB]" />
  </div>
);

// Component to handle route-based key for forcing remounts and SEO canonicals
const RouteAnimator = ({ children }: { children: React.ReactNode }) => {
  const location = useLocation();

  useEffect(() => {
    // Clear any stuck states when route changes (not over the static copy of a public page, where
    // the visitor may already have scrolled; see main.tsx).
    if (!(window as { __SENDA_PRERENDERED?: boolean }).__SENDA_PRERENDERED) {
      window.scrollTo(0, 0);
      // Reset document scrollbar
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    }

    // Update canonical URL per route for better SEO
    const path = location.pathname || "/";

    // Explicit canonicals for key marketing routes
    const canonicalPath =
      path === "/"
        ? "/"
        : path === "/pricing"
        ? "/pricing"
        : path === "/features"
        ? "/features"
        : path === "/watch-tutorial"
        ? "/watch-tutorial"
        : path === "/tutorial"
        ? "/tutorial"
        : path === "/developer"
        ? "/developer"
        : path;

    const canonicalUrl = `${CANONICAL_BASE_URL}${canonicalPath}`;

    let link: HTMLLinkElement | null = document.querySelector(
      "link[rel='canonical']"
    );
    if (!link) {
      link = document.createElement("link");
      link.setAttribute("rel", "canonical");
      document.head.appendChild(link);
    }
    if (link.href !== canonicalUrl) {
      link.href = canonicalUrl;
    }
  }, [location.pathname]);

  // No key prop — letting React Router reconcile naturally is significantly
  // faster than force-remounting the whole tree on every route change.
  return <>{children}</>;
};

// export default function sitemap(): MetadataRoute.Sitemap {
//   return [
//     {
//       url: "https://sms.mifumolabs.com/",
//       lastModified: new Date(),
//     },
//     {
//       url: "https://sms.mifumolabs.com/developer",
//       lastModified: new Date(),
//     },
//   ];
// }

// Main app content component that initializes global auth error handling
/** Agents are provisioned for calls only (no SMS access), so their home is the call
 *  center — not an SMS dashboard full of things they can't use. */
/** One list of every call: people with voice access use the fuller page (AI summaries, bulk analysis); agents use their own view. */
const HistoryEntry = () => {
  const { user } = useAuth();
  return hasIvrAccess(user) ? <Navigate to="/voice/calls" replace /> : <CallCenterHistory />;
};

const DashboardGate = () => {
  const { user } = useAuth();
  const { inboxOnly } = useServices();
  // Someone with only the shared inbox has no SMS dashboard: their home is the inbox.
  if (inboxOnly) return <Navigate to="/conversations" replace />;
  // Only agents are sent away; owners/admins without SMS see the call center version of this dashboard (/call-center sends them back here).
  if (getCallCenterRole(user) === "agent" && !hasSmsAccess(user)) {
    return <Navigate to="/call-center" replace />;
  }
  return <Dashboard />;
};

/** Marketing and sign-up pages are SENDA's own site. On a customer's white-label domain they are
 *  replaced by the sign-in screen (or the dashboard when already signed in). */
const PublicOnly = ({ children }: { children: ReactNode }) => {
  const { branded } = useHostBranding();
  const { isAuthenticated } = useAuth();
  if (!branded) return <>{children}</>;
  return <Navigate to={isAuthenticated ? "/dashboard" : "/login"} replace />;
};

const AppContent = () => {
  useEffect(() => {
    const reloadOnStaleChunk = (event: PromiseRejectionEvent) => {
      const message = String(event.reason?.message || event.reason || "");
      if (
        !/dynamically imported module|Failed to fetch dynamically imported module/i.test(
          message
        ) ||
        sessionStorage.getItem(CHUNK_RELOAD_KEY)
      ) {
        return;
      }
      sessionStorage.setItem(CHUNK_RELOAD_KEY, "1");
      window.location.reload();
    };

    window.addEventListener("unhandledrejection", reloadOnStaleChunk);
    const clearReloadGuard = window.setTimeout(
      () => sessionStorage.removeItem(CHUNK_RELOAD_KEY),
      10000
    );
    return () => {
      window.removeEventListener("unhandledrejection", reloadOnStaleChunk);
      window.clearTimeout(clearReloadGuard);
    };
  }, []);

  // Initialize global authentication error handler
  // This listens for auth errors across ALL endpoints and redirects to login
  useGlobalAuthErrorHandler();

  // First-party product analytics: page views + clicks + engagement + perf.
  // Fully self-contained and failure-swallowing; never blocks the app.
  useBehaviourTracker();

  // On an unknown hostname we first learn whether it is a white-label domain, so a customer never
  // sees a flash of the SENDA marketing page before the sign-in screen.
  const { loaded: hostLoaded, unavailable: portalUnavailable } = useHostBranding();

  // Pull-to-refresh on every route, mobile only. The installed PWA strips the
  // browser's native gesture, so users have no built-in way to reload — this
  // restores it uniformly across Dashboard, marketing, auth, etc.
  const isMobile = useIsMobile();
  const pull = usePullToRefresh({ enabled: isMobile });

  return (
    <>
      <PullToRefreshIndicator
        pulled={pull.pulled}
        refreshing={pull.refreshing}
        threshold={pull.threshold}
      />
      {!PREVIEW && <Suspense fallback={null}><PWAManager /></Suspense>}
      {!PREVIEW && <SignedInOnly><PendingPaymentReminder /></SignedInOnly>}
      <RouteAnimator>
      <Suspense fallback={<RouteFallback />}>
      {!hostLoaded ? <RouteFallback /> : portalUnavailable ? <PortalUnavailable /> : (
      <Routes>
        <Route path="/" element={<PublicOnly><HomeOrDashboard /></PublicOnly>} />
        <Route path="/products/bulk-sms" element={<PublicOnly><SiteBulkSms /></PublicOnly>} />
        <Route path="/products/whatsapp" element={<PublicOnly><SiteWhatsApp /></PublicOnly>} />
        <Route path="/products/call-center" element={<PublicOnly><SiteProduct /></PublicOnly>} />
        <Route path="/products" element={<Navigate to="/" replace />} />
        <Route path="/product" element={<Navigate to="/products/call-center" replace />} />
        <Route path="/use-cases" element={<Navigate to="/use-cases/transport" replace />} />
        <Route path="/use-cases/transport" element={<PublicOnly><SiteTransport /></PublicOnly>} />
        <Route path="/use-cases/:slug" element={<PublicOnly><SiteUseCase /></PublicOnly>} />
        <Route path="/pricing" element={<PublicOnly><SitePricing /></PublicOnly>} />
        <Route path="/book-demo" element={<PublicOnly><SiteBookDemo /></PublicOnly>} />
        <Route path="/features" element={<Navigate to="/" replace />} />
        <Route path="/whatsapp-broadcast" element={<Navigate to="/products/whatsapp" replace />} />
        <Route path="/watch-tutorial" element={<Navigate to="/" replace />} />
        <Route path="/tutorial" element={<Navigate to="/" replace />} />
        <Route path="/login" element={<Login />} />
        {/* Team invitations: open on the inviting organization's own portal, never gated as marketing. */}
        <Route path="/invite/:token" element={<InviteAccept />} />
        <Route path="/invitations/accept/:token" element={<InviteAccept />} />
        <Route path="/oauth/callback" element={<OAuthCallback />} />
        <Route path="/signup" element={<PublicOnly><Signup /></PublicOnly>} />
        {/* The link to give people who want the call center service: the normal sign-up, flagged for call center access. */}
        <Route path="/call-center/signup" element={<Navigate to="/signup?service=call-center" replace />} />
        {/* A business shares this link so customers can call its number from the browser; public on purpose. */}
        <Route path="/call/:key" element={<WebCall />} />
        {/* Call Center minute top-up payment link: an admin sends this to a customer to pay; public on purpose. */}
        <Route path="/pay/cc-topup/:token" element={<PayCallCenterTopUp />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/verify-email" element={<VerifyEmail />} />
              <Route path="/smsactivation" element={<PublicOnly><Smsactivation /></PublicOnly>} />
              <Route path="/terms" element={<PublicOnly><Terms /></PublicOnly>} />
              <Route path="/privacy" element={<PublicOnly><Privacy /></PublicOnly>} />
              <Route path="/delete-account" element={<DeleteAccount />} />
              <Route path="/download" element={<PublicOnly><DownloadApp /></PublicOnly>} />
              <Route path="/developer" element={<PublicOnly><SiteDevelopers /></PublicOnly>} />
              <Route path="/dashboard" element={
                <ProtectedRoute>
                  <DashboardGate />
                </ProtectedRoute>
              } />
              <Route path="/call-center" element={
                <ProtectedRoute requireCallCenter="member" comingSoonKey="voice_ivr">
                  <CallCenterHome />
                </ProtectedRoute>
              } />
              {/* Lean full-screen phone for the mobile app's WebView (the browser softphone runs here where it works). */}
              <Route path="/m/phone" element={
                <ProtectedRoute requireCallCenter="member" comingSoonKey="voice_ivr">
                  <MobilePhone />
                </ProtectedRoute>
              } />
              <Route path="/call-center/live" element={
                <ProtectedRoute requireCallCenter="supervisor" comingSoonKey="voice_ivr">
                  <Navigate to="/dashboard" replace />
                </ProtectedRoute>
              } />
              <Route path="/call-center/analytics" element={
                <ProtectedRoute requireCallCenter="supervisor" comingSoonKey="voice_ivr">
                  <CallCenterAnalytics />
                </ProtectedRoute>
              } />
              <Route path="/call-center/teams" element={
                <ProtectedRoute requireCallCenter="supervisor" comingSoonKey="voice_ivr">
                  <CallCenterTeams />
                </ProtectedRoute>
              } />
              <Route path="/call-center/agents" element={
                <ProtectedRoute requireCallCenter="admin" comingSoonKey="voice_ivr">
                  <CallCenterAgents />
                </ProtectedRoute>
              } />
              <Route path="/call-center/billing" element={
                <ProtectedRoute requireCallCenter="admin" comingSoonKey="voice_ivr">
                  <CallCenterBilling />
                </ProtectedRoute>
              } />
              {/* Links in the low-credit messages the server has sent */}
              <Route path="/billing/sms/purchase" element={<Navigate to="/sms/purchase" replace />} />
              <Route path="/call-center/plans" element={
                <ProtectedRoute requireCallCenter="admin" comingSoonKey="voice_ivr">
                  <CallCenterPlans />
                </ProtectedRoute>
              } />
              <Route path="/call-center/missed" element={
                <ProtectedRoute requireCallCenter="member" comingSoonKey="voice_ivr">
                  <CallCenterMissed />
                </ProtectedRoute>
              } />
              <Route path="/call-center/history" element={
                <ProtectedRoute requireCallCenter="member" comingSoonKey="voice_ivr">
                  {/* Same list as Calls > All calls: people with voice access use the fuller page. */}
                  <HistoryEntry />
                </ProtectedRoute>
              } />
              <Route path="/call-center/ai-assistant" element={
                <ProtectedRoute requireCallCenter="admin" comingSoonKey="voice_ivr">
                  <CallCenterAIAssistant />
                </ProtectedRoute>
              } />
              <Route path="/call-center/tickets" element={
                <ProtectedRoute requireCallCenter="member" comingSoonKey="voice_ivr">
                  <CallCenterTickets />
                </ProtectedRoute>
              } />
              <Route path="/conversations" element={
                <ProtectedRoute requireFeature="team_inbox">
                  <Conversations />
                </ProtectedRoute>
              } />
              <Route path="/contacts" element={
                <ProtectedRoute>
                  <Contacts />
                </ProtectedRoute>
              } />
              <Route path="/campaigns" element={
                <ProtectedRoute>
                  <Campaigns />
                </ProtectedRoute>
              } />
              <Route path="/templates" element={
                <ProtectedRoute>
                  <Templates />
                </ProtectedRoute>
              } />
              <Route path="/analytics" element={
                <ProtectedRoute>
                  <Analytics />
                </ProtectedRoute>
              } />
              {/* User behaviour analytics is a platform tool (SENDA Admin > Analytics). This old customer address shows nothing:
                  it sends a signed-in customer home, and its code and data addresses are no longer part of the customer app. */}
              <Route path="/behaviour-analytics/*" element={
                <ProtectedRoute>
                  <Navigate to="/dashboard" replace />
                </ProtectedRoute>
              } />
              <Route path="/settings" element={
                <ProtectedRoute>
                  <Settings />
                </ProtectedRoute>
              } />
              <Route path="/integration-guide" element={
                <ProtectedRoute>
                  <IntegrationGuide />
                </ProtectedRoute>
              } />
              <Route path="/partner-integration" element={
                <ProtectedRoute requirePartner>
                  <PertinaIntegration />
                </ProtectedRoute>
              } />
              <Route path="/partner-insights" element={
                <ProtectedRoute requirePartner>
                  <PertinaInsights />
                </ProtectedRoute>
              } />
              <Route path="/notifications" element={
                <ProtectedRoute>
                  <Notifications />
                </ProtectedRoute>
              } />
              {/* <Route path="/notification-settings" element={
                <ProtectedRoute>
                  <NotificationSettings />
                </ProtectedRoute>
              } /> */}
              <Route path="/send" element={
                <ProtectedRoute>
                  <SendHub />
                </ProtectedRoute>
              } />
              <Route path="/sms/send" element={
                <ProtectedRoute requireSmsAccess>
                  <SendSMS />
                </ProtectedRoute>
              } />
              <Route path="/sms/purchase" element={
                <ProtectedRoute requireSmsAccess>
                  <PurchaseSMS />
                </ProtectedRoute>
              } />
              <Route path="/sms/sender-names" element={
                <ProtectedRoute requireSmsAccess>
                  <SenderNames />
                </ProtectedRoute>
              } />
              <Route path="/sms/purchase-history" element={
                <ProtectedRoute requireSmsAccess>
                  <PurchaseHistory />
                </ProtectedRoute>
              } />
              {/* ── Messaging module routes (map to existing SMS components) ── */}
              <Route path="/messaging/send" element={
                <ProtectedRoute requireSmsAccess>
                  <SendSMS />
                </ProtectedRoute>
              } />
              <Route path="/messaging/outbox" element={
                <ProtectedRoute requireSmsAccess>
                  <Outbox />
                </ProtectedRoute>
              } />
              <Route path="/messaging/sent" element={
                <ProtectedRoute requireSmsAccess>
                  <Sent />
                </ProtectedRoute>
              } />
              <Route path="/messaging/scheduled" element={
                <ProtectedRoute requireSmsAccess>
                  <Scheduled />
                </ProtectedRoute>
              } />
              <Route path="/messaging/campaigns" element={
                <ProtectedRoute requireSmsAccess>
                  <Campaigns />
                </ProtectedRoute>
              } />
              <Route path="/messaging/contacts" element={
                <ProtectedRoute requireSmsAccess>
                  <Contacts />
                </ProtectedRoute>
              } />
              <Route path="/messaging/sender-names" element={
                <ProtectedRoute requireSmsAccess>
                  <SenderNames />
                </ProtectedRoute>
              } />
              <Route path="/messaging/purchase" element={
                <ProtectedRoute requireSmsAccess>
                  <PurchaseSMS />
                </ProtectedRoute>
              } />
              <Route path="/messaging/history" element={
                <ProtectedRoute requireSmsAccess>
                  <PurchaseHistory />
                </ProtectedRoute>
              } />
              {/* ── New channel modules ── */}
              <Route path="/whatsapp" element={
                <ProtectedRoute comingSoonKey="whatsapp" requireSmsAccess>
                  <WhatsAppCloud />
                </ProtectedRoute>
              } />
              <Route path="/whatsapp/campaigns" element={
                <ProtectedRoute comingSoonKey="whatsapp" requireSmsAccess>
                  <WhatsAppCampaigns />
                </ProtectedRoute>
              } />
              <Route path="/whatsapp/templates/new" element={
                <ProtectedRoute comingSoonKey="whatsapp" requireSmsAccess>
                  <CreateWhatsAppTemplate />
                </ProtectedRoute>
              } />
              <Route path="/ai-copilots" element={
                <ProtectedRoute>
                  <AIAgents />
                </ProtectedRoute>
              } />
              <Route path="/voice-copilots" element={
                <ProtectedRoute requireIvrAccess>
                  <VoiceAgents />
                </ProtectedRoute>
              } />
              <Route path="/voice" element={
                <ProtectedRoute requireIvrAccess comingSoonKey="voice_ivr">
                  <VoiceOverview />
                </ProtectedRoute>
              } />
              <Route path="/voice/ivr" element={
                <ProtectedRoute requireIvrAccess comingSoonKey="voice_ivr">
                  <IvrFlowList />
                </ProtectedRoute>
              } />
              <Route path="/voice/quiz" element={
                <Navigate to="/call-center/ai-assistant?tab=questions" replace />
              } />
              <Route path="/voice/numbers" element={
                <ProtectedRoute requireIvrAccess comingSoonKey="voice_ivr">
                  <VoiceNumbers />
                </ProtectedRoute>
              } />
              <Route path="/voice/campaigns" element={
                <ProtectedRoute requireIvrAccess comingSoonKey="voice_ivr">
                  <VoiceCampaigns />
                </ProtectedRoute>
              } />
              <Route path="/voice/calls" element={
                <ProtectedRoute requireIvrAccess comingSoonKey="voice_ivr">
                  <CallHistory key="all" />
                </ProtectedRoute>
              } />
              <Route path="/voice/calls/answered" element={
                <ProtectedRoute requireIvrAccess comingSoonKey="voice_ivr">
                  <CallHistory key="answered" initialTab="answered" />
                </ProtectedRoute>
              } />
              <Route path="/voice/agents" element={
                <ProtectedRoute requireIvrAccess comingSoonKey="voice_ivr">
                  <VoiceAgentDirectory />
                </ProtectedRoute>
              } />
              <Route path="/voice/prompts" element={
                <ProtectedRoute requireIvrAccess comingSoonKey="voice_ivr">
                  <AudioPrompts />
                </ProtectedRoute>
              } />
              <Route path="/voice/voicemail" element={
                <ProtectedRoute requireIvrAccess comingSoonKey="voice_ivr">
                  <Voicemail />
                </ProtectedRoute>
              } />
              <Route path="/voice/recordings" element={
                <ProtectedRoute requireIvrAccess comingSoonKey="voice_ivr">
                  <Recordings />
                </ProtectedRoute>
              } />
              <Route path="/voice/ai-settings" element={
                <ProtectedRoute requireIvrAccess comingSoonKey="voice_ivr">
                  <AISettings />
                </ProtectedRoute>
              } />
              <Route path="/voice/recording-enhancement" element={
                <ProtectedRoute requireIvrAccess comingSoonKey="voice_ivr">
                  <RecordingEnhancement />
                </ProtectedRoute>
              } />
              <Route path="/voice/ivr/:flowId" element={
                <ProtectedRoute requireIvrAccess comingSoonKey="voice_ivr">
                  <IvrFlowBuilder />
                </ProtectedRoute>
              } />
        {/* ── SENDA Admin Dashboard (standalone, no auth guard) ── */}
        {/* Wildcard so /admin/<tab> (e.g. /admin/netprofit) resolves to the
            same component — SendaAdmin reads the tab from the URL itself. */}
        <Route path="/admin/*" element={<SendaAdmin />} />
        <Route path="*" element={<PublicOnly><NotFound /></PublicOnly>} />
      </Routes>
      )}
      </Suspense>
    </RouteAnimator>
    </>
  );
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider
      attribute="class"
      defaultTheme="light"
      enableSystem
      storageKey="theme-preference"
      enableColorScheme
    >
      <AuthProvider>
        <BrandingProvider>
        <LanguageProvider>
          <TooltipProvider>
            <Toaster />
            <Sonner />
            <DialerProvider>
              <CallCenterProvider>
                <BrowserRouter
                  future={{
                    v7_startTransition: true,
                    v7_relativeSplatPath: true,
                  }}
                >
                  {/* WhatsApp voice calls: polls only for organizations that were given the feature; renders nothing otherwise. */}
                  <WhatsAppCallingProvider>
                    <AppContent />
                    {!PREVIEW && <SignedInOnly><CallOverlay /></SignedInOnly>}
                  </WhatsAppCallingProvider>
                </BrowserRouter>
                {/* Ringing / active-call / wrap-up UI: above every page, so a call interrupts whatever the agent is doing. */}
                {!PREVIEW && <SignedInOnly><CallCenterOverlay /></SignedInOnly>}
              </CallCenterProvider>
            </DialerProvider>
          </TooltipProvider>
        </LanguageProvider>
        </BrandingProvider>
      </AuthProvider>
    </ThemeProvider>
  </QueryClientProvider>
);

export default App;
