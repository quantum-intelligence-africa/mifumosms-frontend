import { useState, useEffect, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { logger } from "@/utils/logger";
import {
  User,
  Bell,
  Shield,
  Key,
  Globe,
  CreditCard,
  Users,
  Webhook,
  Database,
  Settings as SettingsIcon,
  Save,
  Eye,
  EyeOff,
  Copy,
  Plus,
  Trash2,
  Loader2,
  Edit,
  MoreVertical,
  ArrowLeft,
  ChevronRight,
  ChevronDown,
  Mail,
  Phone,
  MapPin,
  Calendar,
  RefreshCw,
  CheckCircle,
  MessageCircle,
  ExternalLink,
} from "lucide-react";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { AppHeader } from "@/components/layout/AppHeader";
import { useIsMobile } from "@/hooks/use-mobile";
import { Button } from "@/components/ui/button";
import { EmailTwoFactorCard } from "@/components/settings/EmailTwoFactorCard";
import { useServices } from "@/hooks/useServices";
import { DeleteInboxDataCard } from "@/components/settings/DeleteInboxDataCard";
import { PasskeysCard } from "@/components/settings/PasskeysCard";
import { EmailVerificationCard } from "@/components/settings/EmailVerificationCard";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { AvatarPicker } from "@/components/settings/AvatarPicker";
import { OrganizationNameCard } from "@/components/settings/OrganizationNameCard";
import { BrandingDomainsCard } from "@/components/settings/BrandingDomainsCard";
import { useUserAvatar } from "@/hooks/useUserAvatar";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { getToastVariant, getToastTitle } from "@/utils/toastUtils";
import { useAuth } from "@/contexts/AuthContext";
import { apiClient, User as UserType } from "@/lib/api";
import { getAnalyticsOptOut, setAnalyticsOptOut } from "@/lib/behaviourTracker";
import { useSecurity } from "@/hooks/useSecurity";
import { generate2FAQRCode, generateRandomSecretKey, QRCodeData } from "@/utils/qrCodeUtils";
import { SettingsAPI } from "./SettingsAPI";
import WhatsAppCredentialsAdmin from "@/components/settings/WhatsAppCredentialsAdmin";
import { useSMSVerification } from "@/hooks/useSMSVerification";
import { useTenants } from "@/hooks/useTenants";
import { useTeam, TeamMember, TeamRole } from "@/hooks/useTeam";
import { usePartinaRequest } from "@/hooks/usePartinaRequest";
import { useLanguage } from "@/hooks/useLanguage";
import { usePreferences } from "@/hooks/usePreferences";
import { useTheme } from "next-themes";
import { buildApiUrl, API_CONFIG } from "@/config/api";

import { appLocale } from "@/utils/appLocale";
interface SettingsCategory {
  id: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
}

interface ApiAccount {
  id: string;
  account_id: string;
  name: string;
  status: string;
  is_active: boolean;
  created_at: string;
}

interface ApiKey {
  id: string;
  key_name: string;
  api_key: string;
  secret_key: string;
  status: string;
  permissions: Record<string, string[]>;
  total_uses: number;
  last_used: string | null;
  expires_at: string | null;
  created_at: string;
}

interface Webhook {
  id: string;
  url: string;
  events: string[];
  is_active: boolean;
  total_calls: number;
  successful_calls: number;
  failed_calls: number;
  last_triggered: string | null;
  last_error: string;
  created_at: string;
}

interface ApiSettings {
  api_account?: ApiAccount;
  api_keys?: ApiKey[];
  webhooks?: Webhook[];
  last_updated?: string;
}

interface ExtendedUser extends UserType {
  profile_photo?: string;
  profile?: {
    phone_number?: string;
    phone?: string;
  };
  phone?: string;
  phone_e164?: string;
}

interface ProfileUpdateData {
  first_name?: string;
  last_name?: string;
  phone_number?: string;
  email?: string;
}

const Settings = () => {
  // Hooks must come first
  const isMobile = useIsMobile();
  const [searchParams] = useSearchParams();

  // State declarations - must come before useEffects that use them
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [currentCategory, setCurrentCategory] = useState<string | null>(searchParams.get('tab'));
  // WhatsApp Credentials state
  const [waCopilotId, setWaCopilotId] = useState("");
  const [waPhoneNumberId, setWaPhoneNumberId] = useState("");
  const [waAccessToken, setWaAccessToken] = useState("");
  const [waVerifyToken, setWaVerifyToken] = useState("");
  const [waWabaId, setWaWabaId] = useState("");
  const [waGraphApiBase, setWaGraphApiBase] = useState("");
  const [waCredsBusy, setWaCredsBusy] = useState(false);
  const [waCredsError, setWaCredsError] = useState<string | null>(null);
  const [waCredsResult, setWaCredsResult] = useState<{ hint: string; callbackUrl: string } | null>(null);
  const [showWaToken, setShowWaToken] = useState(false);
  // WhatsApp existing channel status (loaded via GET)
  const [waLinkedCopilotId, setWaLinkedCopilotId] = useState<string | null>(null);
  const [waChannelStatus, setWaChannelStatus] = useState<{ phoneNumberId: string; wabaId: string; tokenHint: string; callbackUrl: string } | null>(null);
  const [waStatusLoading, setWaStatusLoading] = useState(false);
  // WhatsApp provider: Ghala (API-key self-service, default) vs Meta Cloud API (advanced)
  const [waProvider, setWaProvider] = useState<"ghala" | "meta">("ghala");
  const [waGhalaApiKey, setWaGhalaApiKey] = useState("");
  const [waGhalaWebhookSecret, setWaGhalaWebhookSecret] = useState("");
  const [showWaGhalaKey, setShowWaGhalaKey] = useState(false);
  const [waGhalaInfo, setWaGhalaInfo] = useState<{ webhookUrl: string; number: string; keyHint: string; connected: boolean } | null>(null);
  const [showApiKey, setShowApiKey] = useState<Record<string, boolean>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [isUpdatingProfile, setIsUpdatingProfile] = useState(false);
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [profileData, setProfileData] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
  });
  const [passwordData, setPasswordData] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [showPasswords, setShowPasswords] = useState({
    current: false,
    new: false,
    confirm: false,
  });
  const [twoFactorData, setTwoFactorData] = useState({
    totpCode: "",
    password: "",
    backupCode: "",
  });
  const [show2FAPassword, setShow2FAPassword] = useState(false);
  const [show2FASetup, setShow2FASetup] = useState(false);
  const [show2FADisable, setShow2FADisable] = useState(false);
  const [showBackupCodes, setShowBackupCodes] = useState(false);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [showSessions, setShowSessions] = useState(false);
  const [showSecurityEvents, setShowSecurityEvents] = useState(false);
  const [fallbackQRCode, setFallbackQRCode] = useState<QRCodeData | null>(null);
  const [isGeneratingQR, setIsGeneratingQR] = useState(false);

  // useEffects come after all state declarations
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  // Load WhatsApp credentials when entering whatsapp settings
  useEffect(() => {
    if (currentCategory === "whatsapp") {
      const loadWaCredentials = async () => {
        setWaStatusLoading(true);
        try {
          const token = localStorage.getItem("access_token");
          const url = buildApiUrl(API_CONFIG.ENDPOINTS.EARLY_ACCESS.AI_AGENTS.WHATSAPP_CREDENTIALS_AUTO);
          const res = await fetch(url, {
            headers: {
              Accept: "application/json",
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
          });
          const data = await res.json().catch(() => null);
          if (data?.success && data?.data) {
            if (data.data.chatbot_id) {
              setWaLinkedCopilotId(data.data.chatbot_id);
              setWaCopilotId(data.data.chatbot_id);
            }
            if (data.data.WHATSAPP_BUSINESS_ACCOUNT_ID) {
              setWaWabaId(data.data.WHATSAPP_BUSINESS_ACCOUNT_ID);
            }
            const ch = data.data.whatsapp_channel;
            if (ch) {
              setWaChannelStatus({
                phoneNumberId: ch.phone_number_id ?? "",
                wabaId: ch.whatsapp_business_account_id ?? "",
                tokenHint: ch.access_token_hint ?? "",
                callbackUrl: data.data.meta_webhook_callback_url ?? "",
              });
            }
          }
        } catch (err) {
          logger.error("Failed to load WhatsApp credentials:", err);
        } finally {
          setWaStatusLoading(false);
        }
      };
      void loadWaCredentials();
    }
  }, [currentCategory]);
  const { toast } = useToast();
  const { user, updateProfile } = useAuth();
  // Every authenticated tenant user can update their own phone number.
  const canEditPhone = Boolean(user);
  const { avatar: selectedAvatar } = useUserAvatar();
  const { language, setLanguage, t } = useLanguage();
  const { theme: currentTheme, setTheme } = useTheme();

  // First-party behaviour analytics: per-device opt-out (no third-party trackers).
  const [analyticsOptOut, setAnalyticsOptOutState] = useState<boolean>(() => getAnalyticsOptOut());

  // Use the new preferences hook
  const {
    preferences,
    isLoading: preferencesLoading,
    isSaving: preferencesSaving,
    updateTheme,
    updateLanguage,
    updateTimezone,
    updateNotifications,
    fetchPreferences,
    updateAllPreferences,
  } = usePreferences();

  // API Settings State
  const [apiSettings, setApiSettings] = useState<ApiSettings | null>(null);
  const [showApiKeyDialog, setShowApiKeyDialog] = useState(false);
  const [showWebhookDialog, setShowWebhookDialog] = useState(false);
  const [newApiKeyForm, setNewApiKeyForm] = useState({ key_name: "", permissions: {} as Record<string, string[]> });
  const [newWebhookForm, setNewWebhookForm] = useState({ url: "", events: [] as string[] });
  const [newlyCreatedKey, setNewlyCreatedKey] = useState<{
    api_key: string;
    secret_key: string;
  } | null>(null);
  const [showCreatedKeyDialog, setShowCreatedKeyDialog] = useState(false);
  const [createdKeyDialogMode, setCreatedKeyDialogMode] = useState<'created' | 'regenerated' | 'revealed'>('created');

  // Notification settings state (separate for backwards compatibility)
  const [notificationSettings, setNotificationSettings] = useState({
    email_notifications: true,
    sms_notifications: false,
    push_notifications: true,
    marketing_emails: false,
  });

  const {
    securitySummary,
    twoFactorStatus,
    activeSessions,
    securityEvents,
    isLoading: securityLoading,
    changePassword: changePasswordSecurity,
    enable2FA,
    disable2FA,
    terminateSession,
    terminateAllOtherSessions,
    fetch2FAStatus,
  } = useSecurity();

  // SMS Verification state
  const { sendAccountVerification, verifyAccount, isSendingCode, isVerifying } = useSMSVerification();
  const [smsVerificationCode, setSmsVerificationCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);

  // Team state
  const { currentTenant } = useTenants();
  const accessToken = typeof window !== 'undefined' ? localStorage.getItem('access_token') || undefined : undefined;
  const team = useTeam(currentTenant?.id || null, accessToken);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<TeamRole>("agent");

  // Billing state
  const [billingData, setBillingData] = useState<{
    balance: {
      credits: number;
      total_purchased: number;
      total_used: number;
      last_purchase?: string;
    } | null;
    packages: Array<{
      id: number;
      name: string;
      credits: number;
      price: number;
      currency: string;
      savings_percentage: number;
    }>;
    isLoading: boolean;
  }>({
    balance: null,
    packages: [],
    isLoading: false,
  });

  useEffect(() => {
    if (currentCategory === 'team' && currentTenant?.id) {
      logger.debug('Loading team members for tenant');
      team.listMembers().catch(() => {
        if (import.meta.env.DEV) logger.warn('Failed to load team members');
      });
      team.getStats().catch(() => {
        if (import.meta.env.DEV) logger.warn('Failed to load team stats');
      });
    }
    // `team` is intentionally omitted: its returned object identity is unstable
    // across renders, which previously triggered an infinite fetch loop. The
    // functions inside (listMembers/getStats) are themselves useCallback-stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentCategory, currentTenant?.id]);

  const fetchBillingData = useCallback(async () => {
    try {
      setBillingData(prev => ({ ...prev, isLoading: true }));

      // Fetch balance using the new endpoint
      const balanceResponse = await apiClient.getBillingBalance();
      const packagesResponse = await apiClient.getBillingPackages();

      if (balanceResponse.success && balanceResponse.data) {
        setBillingData(prev => ({
          ...prev,
          balance: balanceResponse.data,
        }));
      }

      if (packagesResponse.success && packagesResponse.data) {
        let packagesList: Array<{
          id: number;
          name: string;
          credits: number;
          price: number;
          currency: string;
          savings_percentage: number;
        }> = [];

        if (Array.isArray(packagesResponse.data)) {
          packagesList = packagesResponse.data;
        } else if (typeof packagesResponse.data === 'object' && packagesResponse.data !== null && 'packages' in packagesResponse.data) {
          const dataWithPackages = packagesResponse.data as { packages?: typeof packagesList };
          packagesList = Array.isArray(dataWithPackages.packages) ? dataWithPackages.packages : [];
        }

        setBillingData(prev => ({
          ...prev,
          packages: packagesList,
        }));
      }
    } catch (error) {
      console.error('Failed to fetch billing data:', error);
      toast({
        title: t("pg.Settings.0001"),
        description: t("pg.Settings.0002"),
        variant: "destructive",
      });
    } finally {
      setBillingData(prev => ({ ...prev, isLoading: false }));
    }
  }, [toast]);

  // Fetch billing data when billing category is selected
  useEffect(() => {
    if (currentCategory === 'billing') {
      fetchBillingData();
    }
  }, [currentCategory, fetchBillingData]);

  const handleInviteMember = async () => {
    if (!inviteEmail) return;
    const res = await team.inviteMember(inviteEmail, inviteRole);
    if (res.success) {
      toast({
        title: t("pg.Settings.0003"),
        description: t("pg.Settings.0422", { inviteEmail, inviteRole }),
        duration: 5000
      });
      setInviteOpen(false);
      setInviteEmail("");
      setInviteRole("agent");
    } else {
      // Parse detailed error messages from backend
      let errorMessage = res.error || "Please try again";
      let showAction = false;
      let actionText = "";

      if (res.errors && res.errors.email) {
        errorMessage = Array.isArray(res.errors.email) ? res.errors.email[0] : res.errors.email;
      }

      // Check for specific error patterns and suggest actions
      if (errorMessage.toLowerCase().includes("pending invitation")) {
        showAction = true;
        actionText = "Resend Invitation";
        // Find the member in the list
        const pendingMember = team.members.find(m =>
          m.user_email.toLowerCase() === inviteEmail.toLowerCase() &&
          m.status === 'pending'
        );

        if (pendingMember) {
          errorMessage += `\n\nWould you like to resend the invitation?`;
        }
      } else if (errorMessage.toLowerCase().includes("already an active member")) {
        // Just show info, they're already added
        toast({
          title: t("pg.Settings.0004"),
          description: errorMessage,
          duration: 7000
        });
        return;
      } else if (errorMessage.toLowerCase().includes("suspended")) {
        showAction = true;
        actionText = "Activate Member";
        const suspendedMember = team.members.find(m =>
          m.user_email.toLowerCase() === inviteEmail.toLowerCase() &&
          m.status === 'suspended'
        );

        if (suspendedMember) {
          errorMessage += `\n\nWould you like to activate them?`;
        }
      }

      toast({
        title: showAction ? "Action needed" : "Failed to send invitation",
        description: errorMessage,
        variant: "destructive",
        duration: 10000
      });
    }
  };

  const handleChangeMemberRole = async (member: TeamMember, role: TeamRole) => {
    // Don't allow changing role for pending members
    if (member.status === 'pending') {
      toast({
        title: t("pg.Settings.0005"),
        description: t("pg.Settings.0006"),
        variant: "destructive"
      });
      return;
    }
    const res = await team.updateMember(member.id, { role });
    if (res.success) {
      toast({ title: t("pg.Settings.0007"), description: t("pg.Settings.0423", { role }) });
    } else {
      toast({ title: t("pg.Settings.0008"), description: res.error || "", variant: "destructive" });
    }
  };

  const handleToggleMemberStatus = async (member: TeamMember) => {
    const action = member.status === 'active' ? team.suspendMember : team.activateMember;
    const res = await action(member.id);
    if (!res.success) toast({ title: t("pg.Settings.0009"), description: res.error || "", variant: "destructive" });
  };

  const handleRemoveMember = async (member: TeamMember) => {
    const res = await team.removeMember(member.id);
    if (!res.success) toast({ title: t("pg.Settings.0010"), description: res.error || "", variant: "destructive" });
  };

  const [resendingId, setResendingId] = useState<string | null>(null);
  const handleResendInvitation = async (member: TeamMember) => {
    if (resendingId) return;
    setResendingId(member.id);
    const res = await team.resendInvitation(member.id);
    setResendingId(null);
    if (res.success) { toast({ title: t("pg.Settings.0011"), description: member.user_email }); return; }
    // The email could not be sent: say so, and put the invitation link on the clipboard so it can be shared another way.
    const link = res.data?.invitation_url;
    let copied = false;
    if (link) { try { await navigator.clipboard.writeText(link); copied = true; } catch { /* clipboard blocked: the message still says what happened */ } }
    toast({
      title: t("pg.Settings.0012"),
      description: `${res.error || ""}${copied ? (language === "sw" ? " Kiungo cha mwaliko kimenakiliwa: kitume wewe mwenyewe." : " The invitation link was copied: send it yourself.") : ""}`,
      variant: "destructive",
    });
  };

  const { inboxOnly, inbox: inboxOn } = useServices();
  const allCategories: SettingsCategory[] = [
    {
      id: "profile",
      title: language === "sw" ? "Wasifu" : "Profile",
      description: language === "sw" ? "Dhibiti taarifa zako binafsi" : "Manage your personal information",
      icon: User,
      color: "bg-blue-500"
    },
    {
      id: "preferences",
      title: language === "sw" ? "Mapendeleo" : "Preferences",
      description: language === "sw"
        ? "Mandhari, lugha, eneo la saa na mapendeleo ya arifa"
        : "Theme, language, timezone, and notification preferences",
      icon: Globe,
      color: "bg-green-500"
    },
    {
      id: "notifications",
      title: language === "sw" ? "Arifa" : "Notifications",
      description: language === "sw" ? "Mapendeleo ya barua pepe na arifa" : "Email and push notification preferences",
      icon: Bell,
      color: "bg-yellow-500"
    },
    {
      id: "security",
      title: language === "sw" ? "Usalama" : "Security",
      description: language === "sw" ? "Mipangilio ya nenosiri na usalama wa akaunti" : "Password and account security settings",
      icon: Shield,
      color: "bg-red-500"
    },
    {
      id: "api",
      title: language === "sw" ? "API na Webhooks" : "API & Webhooks",
      description: language === "sw" ? "API keys na mipangilio ya webhook" : "API keys and webhook configurations",
      icon: Key,
      color: "bg-purple-500"
    },
    {
      id: "team",
      title: language === "sw" ? "Timu" : "Team",
      description: language === "sw" ? "Dhibiti wanatimu na ruhusa" : "Manage team members and permissions",
      icon: Users,
      color: "bg-indigo-500"
    },
    {
      id: "billing",
      title: "Billing",
      description: "Subscription and payment information",
      icon: CreditCard,
      color: "bg-emerald-500"
    },
    {
      id: "partina",
      title: "Partner",
      description: "Request to become a Partner",
      icon: Users,
      color: "bg-orange-500"
    },
    {
      id: "whatsapp",
      title: "WhatsApp",
      description: "Store Meta Cloud API credentials for AI Copilots",
      icon: MessageCircle,
      color: "bg-emerald-500"
    },
    {
      id: "delete_inbox_data",
      title: language === "sw" ? "Futa data ya sanduku" : "Delete inbox data",
      description: language === "sw" ? "Futa data ya sanduku la pamoja la timu" : "Delete the shared Team Inbox data",
      icon: Trash2,
      color: "bg-rose-600"
    },
    // Platform-admin only: manage default + per-partner WhatsApp send credentials.
    ...((user?.is_staff || user?.is_superuser)
      ? [{
          id: "wa_admin",
          title: "WhatsApp Credentials (Admin)",
          description: "Platform default + per-partner Meta WhatsApp credentials",
          icon: MessageCircle,
          color: "bg-teal-600"
        } as SettingsCategory]
      : [])
  ];

  // Someone with only the shared inbox sees only the settings that belong to it, plus the everyday ones (profile, preferences, security) and the team
  // (invitations). The delete-inbox-data request appears only where the inbox exists.
  const inboxSettings = ["profile", "preferences", "notifications", "security", "team", "whatsapp", "delete_inbox_data"];
  const settingsCategories = allCategories
    .filter((c) => c.id !== "delete_inbox_data" || inboxOn)
    .filter((c) => !inboxOnly || inboxSettings.includes(c.id));

  // Initialize profile data from user context
  useEffect(() => {
    if (user) {
      const extendedUser = user as ExtendedUser;
      const resolvedPhone =
        user.phone_number ||
        extendedUser?.profile?.phone_number ||
        extendedUser?.profile?.phone ||
        extendedUser?.phone ||
        extendedUser?.phone_e164 ||
        "";

      setProfileData({
        firstName: user.first_name || "",
        lastName: user.last_name || "",
        email: user.email || "",
        phone: resolvedPhone,
      });
    }
  }, [user]);

  // Load notification settings separately (preferences are loaded by usePreferences hook)
  useEffect(() => {
    const loadNotificationSettings = async () => {
      try {
        const notifResponse = await apiClient.getNotificationSettings();

        if (notifResponse.success && notifResponse.data) {
          setNotificationSettings({
            email_notifications: notifResponse.data.email_notifications,
            sms_notifications: notifResponse.data.sms_notifications,
            push_notifications: notifResponse.data.push_notifications,
            marketing_emails: notifResponse.data.marketing_emails,
          });
        }
      } catch (error) {
        console.error('Failed to load notification settings:', error);
      }
    };

    loadNotificationSettings();
  }, []);

  // Sync category with URL ?tab= param whenever searchParams changes
  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam) {
      setCurrentCategory(tabParam);
    }
  }, [searchParams]);

  // Default to profile on desktop when no category is selected
  useEffect(() => {
    if (currentCategory === null && !isMobile) {
      setCurrentCategory('profile');
    }
  }, [currentCategory, isMobile]);

  // Load API Settings
  const loadAPISettings = useCallback(async () => {
    setIsLoading(true);
    try {
      const response = await apiClient.getAPISettings();
      if (response.success && response.data) {
        setApiSettings(response.data as typeof apiSettings);
      } else {
        toast({
          title: t("pg.Settings.0013"),
          description: response.error || "Could not fetch API keys.",
          variant: "destructive"
        });
      }
    } catch (error) {
      console.error('Failed to load API settings:', error);
      toast({
        title: t("pg.Settings.0013"),
        description: error instanceof Error ? error.message : "Could not fetch API keys.",
        variant: "destructive"
      });
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  // Load API settings when API category is selected
  useEffect(() => {
    if (currentCategory === 'api' && !apiSettings) {
      loadAPISettings();
    }
  }, [currentCategory, apiSettings, loadAPISettings]);

  // Load existing WhatsApp credentials when the whatsapp category is opened
  useEffect(() => {
    if (currentCategory !== 'whatsapp') return;
    const load = async () => {
      try {
        setWaStatusLoading(true);
        const token = localStorage.getItem("access_token");
        const res = await fetch(
          buildApiUrl(API_CONFIG.ENDPOINTS.EARLY_ACCESS.AI_AGENTS.WHATSAPP_CREDENTIALS_AUTO),
          { headers: { Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) } }
        );
        const data = await res.json().catch(() => null);
        if (res.ok && data?.data) {
          setWaLinkedCopilotId(data.data.chatbot_id ?? null);
          const ch = data.data.whatsapp_channel;
          if (ch) {
            setWaChannelStatus({
              phoneNumberId: ch.phone_number_id ?? "",
              wabaId: ch.whatsapp_business_account_id ?? "",
              tokenHint: ch.access_token_hint ?? "",
              callbackUrl: data.data.meta_webhook_callback_url ?? "",
            });
            if (ch.provider === "ghala") {
              setWaProvider("ghala");
              const base = (data.data.meta_webhook_callback_url ?? "").replace(/\/+$/, "");
              const webhookUrl = ch.ghala_webhook_token ? `${base}/ghala/${ch.ghala_webhook_token}/` : "";
              setWaGhalaInfo({
                webhookUrl,
                number: ch.ghala_number ?? "",
                keyHint: ch.ghala_api_key_hint ?? "",
                connected: !!ch.ghala_api_key_configured,
              });
            } else if (ch.provider === "meta") {
              setWaProvider("meta");
            }
            // Pre-fill non-sensitive fields
            if (ch.phone_number_id) setWaPhoneNumberId(ch.phone_number_id);
            if (ch.graph_api_base) setWaGraphApiBase(ch.graph_api_base);
          } else {
            setWaChannelStatus(null);
          }
        }
      } catch {
        // silent — user can still fill the form manually
      } finally {
        setWaStatusLoading(false);
      }
    };
    void load();
  }, [currentCategory]);

  // API Key Handlers
  const handleCreateAPIKey = async () => {
    if (!newApiKeyForm.key_name) {
      toast({
        title: t("pg.Settings.0014"),
        description: t("pg.Settings.0015"),
        variant: "destructive"
      });
      return;
    }

    setIsLoading(true);
    try {
      const response = await apiClient.generateApiKey({
        name: newApiKeyForm.key_name,
        permissions: newApiKeyForm.permissions ? Object.values(newApiKeyForm.permissions).flat() : undefined
      });
      if (response.success && response.data) {
        setNewlyCreatedKey({
          api_key: response.data.key,
          secret_key: response.data.key // API returns single key, not separate secret
        });
        setCreatedKeyDialogMode('created');
        setShowCreatedKeyDialog(true);
        setShowApiKeyDialog(false);
        setNewApiKeyForm({ key_name: "", permissions: {} });
        await loadAPISettings();
      }
    } catch (error) {
      console.error('Failed to create API key:', error);
      toast({
        title: t("pg.Settings.0016"),
        description: t("pg.Settings.0017"),
        variant: "destructive"
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleRevokeAPIKey = async (keyId: string) => {
    setIsLoading(true);
    try {
      const response = await apiClient.revokeApiKey(keyId);
      if (response.success) {
        toast({
          title: t("pg.Settings.0018"),
          description: t("pg.Settings.0019"),
        variant: "default"
        });
        await loadAPISettings();
      }
    } catch (error) {
      console.error('Failed to revoke API key:', error);
      toast({
        title: t("pg.Settings.0020"),
        description: t("pg.Settings.0021"),
        variant: "destructive"
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleRegenerateAPIKey = async (keyId: string) => {
    setIsLoading(true);
    try {
      const response = await apiClient.regenerateAPIKey(keyId);
      if (response.success && response.data) {
        setNewlyCreatedKey({
          api_key: response.data.api_key,
          secret_key: response.data.secret_key || response.data.api_key
        });
        setCreatedKeyDialogMode('regenerated');
        setShowCreatedKeyDialog(true);
        await loadAPISettings();
      }
    } catch (error) {
      console.error('Failed to regenerate API key:', error);
      toast({
        title: t("pg.Settings.0022"),
        description: t("pg.Settings.0023"),
        variant: "destructive"
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleRevealAPIKey = async (keyId: string) => {
    setIsLoading(true);
    try {
      const response = await apiClient.revealApiKey(keyId);
      if (response.success && response.data) {
        setNewlyCreatedKey({
          api_key: response.data.api_key,
          secret_key: response.data.secret_key || response.data.api_key
        });
        setCreatedKeyDialogMode('revealed');
        setShowCreatedKeyDialog(true);
      }
    } catch (error) {
      console.error('Failed to reveal API key:', error);
      toast({
        title: t("pg.Settings.0024"),
        description: t("pg.Settings.0025"),
        variant: "destructive"
      });
    } finally {
      setIsLoading(false);
    }
  };

  // Webhook Handlers
  const handleCreateWebhook = async () => {
    if (!newWebhookForm.url || newWebhookForm.events.length === 0) {
      toast({
        title: t("pg.Settings.0026"),
        description: t("pg.Settings.0027"),
        variant: "destructive"
      });
      return;
    }

    setIsLoading(true);
    try {
      const response = await apiClient.createWebhook({
        url: newWebhookForm.url,
        events: newWebhookForm.events,
        is_active: true
      });
      if (response.success) {
        toast({
          title: t("pg.Settings.0028"),
          description: t("pg.Settings.0029"),
        });
        setShowWebhookDialog(false);
        setNewWebhookForm({ url: "", events: [] });
        await loadAPISettings();
      }
    } catch (error) {
      console.error('Failed to create webhook:', error);
      toast({
        title: t("pg.Settings.0030"),
        description: t("pg.Settings.0031"),
        variant: "destructive"
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleToggleWebhook = async (webhookId: string) => {
    setIsLoading(true);
    try {
      const response = await apiClient.toggleWebhook(webhookId);
      if (response.success) {
        toast({
          title: t("pg.Settings.0032"),
          description: t("pg.Settings.0033"),
        });
        await loadAPISettings();
      }
    } catch (error) {
      console.error('Failed to toggle webhook:', error);
      toast({
        title: t("pg.Settings.0034"),
        description: t("pg.Settings.0035"),
        variant: "destructive"
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleDeleteWebhook = async (webhookId: string) => {
    setIsLoading(true);
    try {
      const response = await apiClient.deleteWebhook(webhookId);
      if (response.success) {
        toast({
          title: t("pg.Settings.0036"),
          description: t("pg.Settings.0037"),
        });
        await loadAPISettings();
      }
    } catch (error) {
      console.error('Failed to delete webhook:', error);
      toast({
        title: t("pg.Settings.0038"),
        description: t("pg.Settings.0039"),
        variant: "destructive"
      });
    } finally {
      setIsLoading(false);
    }
  };

  const formatDate = (dateString: string | null) => {
    if (!dateString) return "Never";
    const date = new Date(dateString);
    const now = new Date();
    const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

    if (diffInSeconds < 60) return "Just now";
    if (diffInSeconds < 3600) return `${Math.floor(diffInSeconds / 60)} minutes ago`;
    if (diffInSeconds < 86400) return `${Math.floor(diffInSeconds / 3600)} hours ago`;
    return `${Math.floor(diffInSeconds / 86400)} days ago`;
  };

  const teamMembers = [
    {
      id: "1",
      name: "John Doe",
      email: "john@company.com",
      role: "Admin",
      status: "active",
      lastActive: "Online"
    },
    {
      id: "2",
      name: "Sarah Smith",
      email: "sarah@company.com",
      role: "Editor",
      status: "active",
      lastActive: "2 hours ago"
    },
    {
      id: "3",
      name: "Mike Johnson",
      email: "mike@company.com",
      role: "Viewer",
      status: "pending",
      lastActive: "Never"
    }
  ];

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast({
      title: t("pg.Settings.0040"),
      description: t("pg.Settings.0041")
    });
  };


  const handleProfileUpdate = async (e?: React.FormEvent) => {
    // Prevent any form submission that might cause navigation
    if (e) {
      e.preventDefault();
    }

    // Prevent multiple simultaneous updates
    if (isUpdatingProfile) {
      return;
    }

    setIsLoading(true);
    setIsUpdatingProfile(true);

    try {
      const updateData: ProfileUpdateData = {
        first_name: profileData.firstName,
        last_name: profileData.lastName,
        phone_number: profileData.phone,
      };

      if (profileData.email && profileData.email !== user?.email) {
        updateData.email = profileData.email;
      }

      console.log('Updating profile with data:', updateData);
      const result = await updateProfile(updateData);
      console.log('Profile update result:', result);

      if (result.success) {
        toast({
          title: t("pg.Settings.0042"),
          description: t("pg.Settings.0043"),
        });

        // Clear any form state if needed
        // The user data will be automatically updated via the AuthContext

        // Ensure we stay on the current page
        console.log('Profile update successful, staying on settings page');

        // Force the component to stay on the current category
        if (currentCategory !== 'profile') {
          setCurrentCategory('profile');
        }
      } else {
        console.error('Profile update failed:', result.error);
        toast({
          title: t("pg.Settings.0044"),
          description: result.error || "Failed to update profile. Please try again.",
          variant: "destructive"
        });
      }
    } catch (error) {
      console.error('Profile update error:', error);
      toast({
        title: t("pg.Settings.0044"),
        description: t("pg.Settings.0045"),
        variant: "destructive"
      });
    } finally {
      setIsLoading(false);
      setIsUpdatingProfile(false);
    }
  };

  const handlePasswordChange = async () => {
    if (passwordData.newPassword !== passwordData.confirmPassword) {
      toast({
        title: t("pg.Settings.0046"),
        description: t("pg.Settings.0047"),
        variant: "destructive"
      });
      return;
    }

    if (passwordData.newPassword.length < 8) {
      toast({
        title: t("pg.Settings.0048"),
        description: t("pg.Settings.0049"),
        variant: "destructive"
      });
      return;
    }

    setIsLoading(true);
    try {
      const response = await apiClient.changePassword({
        ...(user?.has_password === false ? {} : { old_password: passwordData.currentPassword }),
        new_password: passwordData.newPassword
      });

      if (response.success) {
        toast({
          title: t("pg.Settings.0050"),
          description: t("pg.Settings.0051"),
        });
        setPasswordData({
          currentPassword: "",
          newPassword: "",
          confirmPassword: "",
        });
      } else {
        toast({
          title: t("pg.Settings.0052"),
          description: response.error || "Failed to change password. Please try again.",
          variant: "destructive"
        });
      }
    } catch (error) {
      toast({
        title: t("pg.Settings.0052"),
        description: t("pg.Settings.0045"),
        variant: "destructive"
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handlePreferencesUpdate = async () => {
    if (!preferences) return;
    try {
      await updateAllPreferences({
        theme: preferences.theme as 'light' | 'dark' | 'system',
        language: preferences.language as 'en' | 'sw',
        timezone: preferences.timezone,
        date_format: preferences.date_format,
        time_format: preferences.time_format,
        email_notifications: preferences.email_notifications,
        sms_notifications: preferences.sms_notifications,
        marketing_emails: preferences.marketing_emails,
      });
    } catch (error) {
      console.error('Failed to update preferences:', error);
    }
  };

  const handleNotificationSettingsUpdate = async () => {
    setIsLoading(true);
    try {
      const response = await apiClient.updateNotificationSettings(notificationSettings);
      if (response.success) {
        toast({
          title: t("pg.Settings.0053"),
          description: t("pg.Settings.0054"),
        });
      } else {
        toast({
          title: t("pg.Settings.0044"),
          description: response.error || "Failed to update notification settings. Please try again.",
          variant: "destructive"
        });
      }
    } catch (error) {
      toast({
        title: t("pg.Settings.0044"),
        description: t("pg.Settings.0045"),
        variant: "destructive"
      });
    } finally {
      setIsLoading(false);
    }
  };

  // 2FA handlers
  const handleEnable2FA = async () => {
    if (!twoFactorData.totpCode) {
      toast({
        title: t("pg.Settings.0055"),
        description: t("pg.Settings.0056"),
        variant: "destructive",
      });
      return;
    }

    setIsLoading(true);
    try {
      const result = await enable2FA(twoFactorData.totpCode);
      if (result.success && result.backupCodes) {
        setBackupCodes(result.backupCodes);
        setShowBackupCodes(true);
        setTwoFactorData({ ...twoFactorData, totpCode: "" });
      }
    } catch (error) {
      console.error('2FA enable error:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleDisable2FA = async () => {
    if (!twoFactorData.password || !twoFactorData.totpCode) {
      toast({
        title: t("pg.Settings.0057"),
        description: t("pg.Settings.0058"),
        variant: "destructive",
      });
      return;
    }

    setIsLoading(true);
    try {
      const result = await disable2FA(twoFactorData.password, twoFactorData.totpCode);
      if (result.success) {
        setShow2FADisable(false);
        setTwoFactorData({ ...twoFactorData, password: "", totpCode: "" });
      }
    } catch (error) {
      console.error('2FA disable error:', error);
    } finally {
      setIsLoading(false);
    }
  };

  // Generate fallback QR code
  const generateFallbackQRCode = async () => {
    if (fallbackQRCode) return fallbackQRCode;

    setIsGeneratingQR(true);
    try {
      const secretKey = generateRandomSecretKey();
      const accountName = user?.email || 'user@example.com';
      const qrData = await generate2FAQRCode(accountName, secretKey);
      setFallbackQRCode(qrData);
      return qrData;
    } catch (error) {
      console.error('Error generating fallback QR code:', error);
      toast({
        title: t("pg.Settings.0059"),
        description: t("pg.Settings.0060"),
        variant: "destructive",
      });
      return null;
    } finally {
      setIsGeneratingQR(false);
    }
  };

  // Session handlers
  const handleTerminateSession = async (sessionId: string) => {
    setIsLoading(true);
    try {
      await terminateSession(sessionId);
    } catch (error) {
      console.error('Session termination error:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleTerminateAllOtherSessions = async () => {
    setIsLoading(true);
    try {
      await terminateAllOtherSessions();
    } catch (error) {
      console.error('Session termination error:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map(word => word.charAt(0))
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  // SMS Verification Handlers
  const handleSendVerificationCode = async () => {
    const targetPhone = (profileData.phone || user?.phone_number || "").trim();
    if (!targetPhone) {
      toast({
        title: t("pg.Settings.0061"),
        description: t("pg.Settings.0062"),
        variant: "destructive"
      });
      return;
    }

    setIsLoading(true);
    try {
      const result = await sendAccountVerification({ phone_number: targetPhone });
      if (result.success) {
        toast({
          title: t("pg.Settings.0063"),
          description: t("pg.Settings.0424", { targetPhone })
        });
        setCodeSent(true);
      } else {
        const errorMessage = result.error || "Please try again.";
        const variant = getToastVariant(errorMessage);
        const title = getToastTitle("Failed to send code", errorMessage, variant);
        toast({
          title,
          description: errorMessage,
          variant
        });
      }
    } catch (error) {
      const errorMessage = "An error occurred. Please try again.";
      const variant = getToastVariant(errorMessage);
      const title = getToastTitle("Failed to send code", errorMessage, variant);
      toast({
        title,
        description: errorMessage,
        variant
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyAccount = async () => {
    if (!smsVerificationCode || smsVerificationCode.length !== 6) {
      toast({
        title: t("pg.Settings.0064"),
        description: t("pg.Settings.0065"),
        variant: "destructive"
      });
      return;
    }

    setIsLoading(true);
    try {
      const result = await verifyAccount({ code: smsVerificationCode });
      if (result.success) {
        toast({
          title: t("pg.Settings.0066"),
          description: t("pg.Settings.0067")
        });
        setSmsVerificationCode("");
        setCodeSent(false);
        // Refresh user data
        if (updateProfile) {
          updateProfile({ phone_verified: true, is_verified: true });
        }
      } else {
        toast({
          title: t("pg.Settings.0068"),
          description: result.error || "Invalid verification code. Please try again.",
          variant: "destructive"
        });
      }
    } catch (error) {
      toast({
        title: t("pg.Settings.0068"),
        description: t("pg.Settings.0069"),
        variant: "destructive"
      });
    } finally {
      setIsLoading(false);
    }
  };

  const renderCategoryContent = () => {
    const category = settingsCategories.find(cat => cat.id === currentCategory);
    if (!category) return null;

    switch (currentCategory) {
      case "profile":
        return (
          <div className="space-y-4">
            <OrganizationNameCard />
            <BrandingDomainsCard />
            <Card className="glass border-0">
              <CardHeader className="p-3">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <User className="w-4 h-4" />
                  {t("pg.Settings.0070")}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 p-3 pt-0">
                <form onSubmit={handleProfileUpdate} className="space-y-4">
                  <div className="flex flex-col items-center gap-4">
                    <Avatar className="w-20 h-20">
                      <AvatarImage
                        src={selectedAvatar || (user as ExtendedUser)?.profile_photo || ""}
                        alt={user?.full_name || user?.first_name}
                      />
                      <AvatarFallback className="bg-primary/10 text-primary text-lg">
                        {user ? getInitials(user.full_name || `${user.first_name} ${user.last_name}`) : 'U'}
                      </AvatarFallback>
                    </Avatar>
                  </div>

                  <div className="rounded-xl border border-border/60 dark:border-border/40 bg-muted/30 dark:bg-muted/15 p-3 sm:p-4">
                    <button
                      type="button"
                      onClick={() => setAvatarPickerOpen((v) => !v)}
                      aria-expanded={avatarPickerOpen}
                      aria-controls="avatar-picker-panel"
                      className="w-full flex items-center justify-between gap-3 group"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <h4 className="text-[13px] font-semibold text-foreground dark:text-foreground truncate">
                          {t("pg.Settings.0071")}
                        </h4>
                        {!avatarPickerOpen && (
                          <span className="text-[10.5px] font-medium text-foreground/55 dark:text-foreground/50">
                            {t("pg.Settings.0072")}
                          </span>
                        )}
                      </div>
                      <span className="flex-shrink-0 text-[11px] font-semibold text-primary group-active:opacity-60 transition-opacity inline-flex items-center gap-1">
                        {avatarPickerOpen ? t("pg.Settings.0425") : t("pg.Settings.0426")}
                        <ChevronDown
                          className={`w-3.5 h-3.5 transition-transform duration-200 ${avatarPickerOpen ? "rotate-180" : ""}`}
                          strokeWidth={2.4}
                        />
                      </span>
                    </button>
                    {avatarPickerOpen && (
                      <div id="avatar-picker-panel" className="mt-3">
                        <AvatarPicker />
                      </div>
                    )}
                  </div>

                  <div className="space-y-3">
                    <div className="space-y-2">
                      <Label htmlFor="firstName" className="text-sm">{t("pg.Settings.0073")}</Label>
                      <Input
                        id="firstName"
                        value={profileData.firstName}
                        onChange={(e) => setProfileData(prev => ({ ...prev, firstName: e.target.value }))}
                        className="glass-subtle border-0 text-sm"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="lastName" className="text-sm">{t("pg.Settings.0074")}</Label>
                      <Input
                        id="lastName"
                        value={profileData.lastName}
                        onChange={(e) => setProfileData(prev => ({ ...prev, lastName: e.target.value }))}
                        className="glass-subtle border-0 text-sm"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="email" className="text-sm">{t("pg.Settings.0075")}</Label>
                      <Input
                        id="email"
                        type="email"
                        value={profileData.email}
                        onChange={(e) => setProfileData(prev => ({ ...prev, email: e.target.value }))}
                        className="glass-subtle border-0 text-sm"
                      />
                      <p className="text-xs text-text-subtle">
                        {t("pg.Settings.0076")}
                      </p>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="phone" className="text-sm">{t("pg.Settings.0077")}</Label>
                      <Input
                        id="phone"
                        type="tel"
                        value={profileData.phone}
                        onChange={(e) => setProfileData(prev => ({ ...prev, phone: e.target.value }))}
                        className="glass-subtle border-0 text-sm"
                        placeholder={t("pg.Settings.0078")}
                        disabled={!canEditPhone}
                        readOnly={!canEditPhone}
                      />
                      <p className="text-xs text-text-subtle">
                        {canEditPhone
                          ? t("pg.Settings.0427")
                          : t("pg.Settings.0428")}
                      </p>
                    </div>
                  </div>

                  <Button type="submit" disabled={isLoading || isUpdatingProfile} className="w-full text-sm">
                    <Save className="w-4 h-4 mr-2" />
                    {isLoading || isUpdatingProfile ? t("pg.Settings.0429") : t("pg.Settings.0430")}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>
        );

      case "preferences":
        return (
          <div className="space-y-4">
            <Card className="glass border-0">
              <CardHeader className="p-3">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Globe className="w-4 h-4" />
                  {t("pg.Settings.0079")}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 p-3 pt-0">
                {preferencesLoading ? (
                  <div className="flex items-center justify-center py-8">
                    <p className="text-sm text-text-subtle">{t("pg.Settings.0080")}</p>
                  </div>
                ) : preferences ? (
                  <div className="space-y-4">
                    {/* Theme Selection */}
                    <div className="space-y-2">
                      <Label className="text-sm">{t("pg.Settings.0081")}</Label>
                      <Select
                        value={currentTheme || 'light'}
                        onValueChange={(value) => updateTheme(value as 'light' | 'dark' | 'system')}
                        disabled={preferencesSaving}
                      >
                        <SelectTrigger className="glass-subtle border-0 text-sm">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="glass">
                          <SelectItem value="light">{t("pg.Settings.0082")}</SelectItem>
                          <SelectItem value="dark">{t("pg.Settings.0083")}</SelectItem>
                          <SelectItem value="system">{t("pg.Settings.0084")}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Language Selection */}
                    <div className="space-y-2">
                      <Label className="text-sm">{t("settings.language")}</Label>
                      <Select
                        value={preferences.language}
                        onValueChange={(value) => updateLanguage(value as 'en' | 'sw')}
                        disabled={preferencesSaving}
                      >
                        <SelectTrigger className="glass-subtle border-0 text-sm">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="glass">
                          <SelectItem value="en">{t("pg.Settings.0085")}</SelectItem>
                          <SelectItem value="sw">{t("pg.Settings.0086")}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Timezone Selection */}
                    <div className="space-y-2">
                      <Label className="text-sm">{t("pg.Settings.0087")}</Label>
                      <Select
                        value={preferences.timezone}
                        onValueChange={(value) => updateTimezone(value)}
                        disabled={preferencesSaving}
                      >
                        <SelectTrigger className="glass-subtle border-0 text-sm">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="glass">
                          <SelectItem value="Africa/Dar_es_Salaam">{t("pg.Settings.0088")}</SelectItem>
                          <SelectItem value="Africa/Nairobi">{t("pg.Settings.0089")}</SelectItem>
                          <SelectItem value="Africa/Kampala">{t("pg.Settings.0090")}</SelectItem>
                          <SelectItem value="UTC">{t("pg.Settings.0091")}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Notification Preferences */}
                    <div className="space-y-3">
                      <Label className="text-sm">{t("pg.Settings.0092")}</Label>

                      <div className="flex items-center justify-between">
                        <div className="space-y-0.5">
                          <Label className="text-sm">{t("pg.Settings.0093")}</Label>
                          <p className="text-xs text-text-subtle">{t("pg.Settings.0094")}</p>
                        </div>
                        <Switch
                          checked={preferences.email_notifications}
                          onCheckedChange={(checked) => updateNotifications('email', checked)}
                          disabled={preferencesSaving}
                        />
                      </div>

                      <div className="flex items-center justify-between">
                        <div className="space-y-0.5">
                          <Label className="text-sm">{t("pg.Settings.0095")}</Label>
                          <p className="text-xs text-text-subtle">{t("pg.Settings.0096")}</p>
                        </div>
                        <Switch
                          checked={preferences.sms_notifications}
                          onCheckedChange={(checked) => updateNotifications('sms', checked)}
                          disabled={preferencesSaving}
                        />
                      </div>

                      <div className="flex items-center justify-between">
                        <div className="space-y-0.5">
                          <Label className="text-sm">{t("pg.Settings.0097")}</Label>
                          <p className="text-xs text-text-subtle">{t("pg.Settings.0098")}</p>
                        </div>
                        <Switch
                          checked={preferences.marketing_emails}
                          onCheckedChange={(checked) => updateNotifications('marketing', checked)}
                          disabled={preferencesSaving}
                        />
                      </div>
                    </div>

                    {/* Privacy — first-party usage analytics (opt-out, per device) */}
                    <Separator />
                    <div className="space-y-3">
                      <Label className="text-sm">{language === "sw" ? "Faragha" : "Privacy"}</Label>
                      <div className="flex items-center justify-between">
                        <div className="space-y-0.5 pr-4">
                          <Label className="text-sm">
                            {language === "sw" ? "Shiriki takwimu za matumizi" : "Share usage analytics"}
                          </Label>
                          <p className="text-xs text-text-subtle">
                            {language === "sw"
                              ? "Hutusaidia kuboresha SENDA. Ni za ndani kabisa — hakuna watoa huduma wa nje, hakuna maudhui ya ujumbe, namba za simu au taarifa nyeti. Unaweza kuzima wakati wowote."
                              : "Helps us improve SENDA. Fully first-party — no third-party trackers, and never your message content, phone numbers or other sensitive data. You can turn this off anytime."}
                          </p>
                        </div>
                        <Switch
                          checked={!analyticsOptOut}
                          onCheckedChange={(checked) => {
                            const optOut = !checked;
                            setAnalyticsOptOut(optOut);
                            setAnalyticsOptOutState(optOut);
                          }}
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="text-sm text-text-subtle">
                    {t("pg.Settings.0099")}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        );

      case "notifications":
        return (
          <div className="space-y-4">
            <Card className="glass border-0">
              <CardHeader className="p-3">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Bell className="w-4 h-4" />
                  {t("pg.Settings.0092")}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 p-3 pt-0">
                <div className="space-y-3">
                  <div className="flex items-center justify-between py-2">
                    <div>
                      <h4 className="font-medium text-foreground text-sm">{t("pg.Settings.0093")}</h4>
                      <p className="text-xs text-text-subtle">{t("pg.Settings.0100")}</p>
                    </div>
                    <Switch
                      checked={notificationSettings.email_notifications}
                      onCheckedChange={(checked) => setNotificationSettings(prev => ({ ...prev, email_notifications: checked }))}
                    />
                  </div>
                  <Separator />
                  <div className="flex items-center justify-between py-2">
                    <div>
                      <h4 className="font-medium text-foreground text-sm">{t("pg.Settings.0095")}</h4>
                      <p className="text-xs text-text-subtle">{t("pg.Settings.0101")}</p>
                    </div>
                    <Switch
                      checked={notificationSettings.sms_notifications}
                      onCheckedChange={(checked) => setNotificationSettings(prev => ({ ...prev, sms_notifications: checked }))}
                    />
                  </div>
                  <div className="flex items-center justify-between py-2">
                    <div>
                      <h4 className="font-medium text-foreground text-sm">{t("pg.Settings.0102")}</h4>
                      <p className="text-xs text-text-subtle">{t("pg.Settings.0103")}</p>
                    </div>
                    <Switch
                      checked={notificationSettings.push_notifications}
                      onCheckedChange={(checked) => setNotificationSettings(prev => ({ ...prev, push_notifications: checked }))}
                    />
                  </div>
                  <div className="flex items-center justify-between py-2">
                    <div>
                      <h4 className="font-medium text-foreground text-sm">{t("pg.Settings.0097")}</h4>
                      <p className="text-xs text-text-subtle">{t("pg.Settings.0104")}</p>
                    </div>
                    <Switch
                      checked={notificationSettings.marketing_emails}
                      onCheckedChange={(checked) => setNotificationSettings(prev => ({ ...prev, marketing_emails: checked }))}
                    />
                  </div>
                </div>
                <Button
                  onClick={handleNotificationSettingsUpdate}
                  disabled={isLoading}
                  className="w-full text-sm"
                >
                  <Save className="w-4 h-4 mr-2" />
                  {isLoading ? t("pg.Settings.0429") : t("pg.Settings.0431")}
                </Button>
              </CardContent>
            </Card>
          </div>
        );

      case "security":
        return (
          <div className="space-y-4">
            {/* Security Summary - Coming Soon */}
            {/*
            {securitySummary && (
              <Card className="glass border-0">
                <CardHeader className="p-3">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <Shield className="w-4 h-4" />
                    Security Overview
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-3 pt-0">
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
                    <div className="text-center">
                      <div className="text-2xl font-bold text-foreground">{securitySummary.security_score}</div>
                      <div className="text-xs text-text-subtle">Security Score</div>
                    </div>
                    <div className="text-center">
                      <div className="text-2xl font-bold text-foreground">{securitySummary.active_sessions}</div>
                      <div className="text-xs text-text-subtle">Active Sessions</div>
                    </div>
                    <div className="text-center">
                      <div className="text-2xl font-bold text-foreground">{securitySummary.recent_events_count}</div>
                      <div className="text-xs text-text-subtle">Recent Events</div>
                    </div>
                    <div className="text-center">
                      <div className="text-2xl font-bold text-foreground">
                        {twoFactorStatus?.is_enabled ? "✓" : "✗"}
                      </div>
                      <div className="text-xs text-text-subtle">2FA Status</div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}
            */}

            <EmailVerificationCard />
            <EmailTwoFactorCard />
            <PasskeysCard />

            {/* Change Password */}
            <Card className="glass border-0">
              <CardHeader className="p-3">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Key className="w-4 h-4" />
                  {t("pg.Settings.0105")}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 p-3 pt-0">
                <div className="space-y-3">
                  {user?.has_password === false && (
                    <p className="rounded-md bg-blue-50 p-3 text-sm text-blue-900">{t("tf.pw_first")}</p>
                  )}
                  {user?.has_password !== false && (
                  <div className="space-y-2">
                    <Label htmlFor="currentPassword" className="text-sm">{t("pg.Settings.0106")}</Label>
                    <div className="relative">
                      <Input
                        id="currentPassword"
                        type={showPasswords.current ? "text" : "password"}
                        placeholder={t("pg.Settings.0107")}
                        value={passwordData.currentPassword}
                        onChange={(e) => setPasswordData(prev => ({ ...prev, currentPassword: e.target.value }))}
                        className="glass-subtle border-0 text-sm pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPasswords(prev => ({ ...prev, current: !prev.current }))}
                        className="absolute right-3 top-1/2 transform -translate-y-1/2 text-text-subtle hover:text-foreground transition-colors"
                      >
                        {showPasswords.current ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  )}
                  <div className="space-y-2">
                    <Label htmlFor="newPassword" className="text-sm">{t("pg.Settings.0108")}</Label>
                    <div className="relative">
                      <Input
                        id="newPassword"
                        type={showPasswords.new ? "text" : "password"}
                        placeholder={t("pg.Settings.0109")}
                        value={passwordData.newPassword}
                        onChange={(e) => setPasswordData(prev => ({ ...prev, newPassword: e.target.value }))}
                        className="glass-subtle border-0 text-sm pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPasswords(prev => ({ ...prev, new: !prev.new }))}
                        className="absolute right-3 top-1/2 transform -translate-y-1/2 text-text-subtle hover:text-foreground transition-colors"
                      >
                        {showPasswords.new ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="confirmPassword" className="text-sm">{t("pg.Settings.0110")}</Label>
                    <div className="relative">
                      <Input
                        id="confirmPassword"
                        type={showPasswords.confirm ? "text" : "password"}
                        placeholder={t("pg.Settings.0111")}
                        value={passwordData.confirmPassword}
                        onChange={(e) => setPasswordData(prev => ({ ...prev, confirmPassword: e.target.value }))}
                        className="glass-subtle border-0 text-sm pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPasswords(prev => ({ ...prev, confirm: !prev.confirm }))}
                        className="absolute right-3 top-1/2 transform -translate-y-1/2 text-text-subtle hover:text-foreground transition-colors"
                      >
                        {showPasswords.confirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <Button
                    onClick={handlePasswordChange}
                    disabled={isLoading}
                    className="w-full text-sm"
                  >
                    <Save className="w-4 h-4 mr-2" />
                    {isLoading ? t("pg.Contacts.0414") : t("pg.Settings.0432")}
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Two-Factor Authentication - Coming Soon */}
            {/*
            <Card className="glass border-0">
              <CardHeader className="p-3">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Shield className="w-4 h-4" />
                  Two-Factor Authentication
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 p-3 pt-0">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-medium text-foreground text-sm">2FA Status</h4>
                    <p className="text-xs text-text-subtle">
                      {twoFactorStatus?.is_enabled ? "Enabled" : "Disabled"}
                    </p>
                  </div>
                  <Badge variant={twoFactorStatus?.is_enabled ? "default" : "secondary"} className="text-xs">
                    {twoFactorStatus?.is_enabled ? "Enabled" : "Disabled"}
                  </Badge>
                </div>

                {!twoFactorStatus?.is_enabled ? (
                  <div className="space-y-4">
                    <div className="p-4 rounded-lg bg-blue-50 border border-blue-200">
                      <h5 className="font-medium text-blue-900 text-sm mb-2">Setup Two-Factor Authentication</h5>
                      <p className="text-xs text-blue-800 mb-3">
                        Add an extra layer of security to your account using any authenticator app.
                      </p>
                    </div>

                    <div className="space-y-3">
                      <h6 className="font-medium text-foreground text-sm">Step 1: Download an Authenticator App</h6>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="p-3 rounded-lg bg-gradient-surface border border-border-subtle">
                          <div className="flex items-center gap-2 mb-2">
                            <div className="w-6 h-6 bg-blue-500 rounded flex items-center justify-center">
                              <span className="text-white text-xs font-bold">G</span>
                            </div>
                            <span className="font-medium text-sm">Google Authenticator</span>
                          </div>
                          <p className="text-xs text-text-subtle mb-2">Most popular choice</p>
                          <div className="flex gap-1">
                            <a
                              href="https://play.google.com/store/apps/details?id=com.google.android.apps.authenticator2"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs text-blue-600 hover:text-blue-700"
                            >
                              Android
                            </a>
                            <span className="text-xs text-text-subtle">•</span>
                            <a
                              href="https://apps.apple.com/app/google-authenticator/id388497605"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs text-blue-600 hover:text-blue-700"
                            >
                              iOS
                            </a>
                          </div>
                        </div>

                        <div className="p-3 rounded-lg bg-gradient-surface border border-border-subtle">
                          <div className="flex items-center gap-2 mb-2">
                            <div className="w-6 h-6 bg-green-500 rounded flex items-center justify-center">
                              <span className="text-white text-xs font-bold">A</span>
                            </div>
                            <span className="font-medium text-sm">Authy</span>
                          </div>
                          <p className="text-xs text-text-subtle mb-2">Cloud backup</p>
                          <div className="flex gap-1">
                            <a
                              href="https://play.google.com/store/apps/details?id=com.authy.authy"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs text-blue-600 hover:text-blue-700"
                            >
                              Android
                            </a>
                            <span className="text-xs text-text-subtle">•</span>
                            <a
                              href="https://apps.apple.com/app/authy/id494168017"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs text-blue-600 hover:text-blue-700"
                            >
                              iOS
                            </a>
                          </div>
                        </div>
                      </div>

                      <div className="p-3 rounded-lg bg-gradient-surface border border-border-subtle">
                        <div className="flex items-center gap-2 mb-2">
                          <div className="w-6 h-6 bg-purple-500 rounded flex items-center justify-center">
                            <span className="text-white text-xs font-bold">M</span>
                          </div>
                          <span className="font-medium text-sm">Microsoft Authenticator</span>
                        </div>
                        <p className="text-xs text-text-subtle mb-2">Microsoft ecosystem</p>
                        <div className="flex gap-1">
                          <a
                            href="https://play.google.com/store/apps/details?id=com.azure.authenticator"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-blue-600 hover:text-blue-700"
                          >
                            Android
                          </a>
                          <span className="text-xs text-text-subtle">•</span>
                          <a
                            href="https://apps.apple.com/app/microsoft-authenticator/id983156458"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-blue-600 hover:text-blue-700"
                          >
                            iOS
                          </a>
                        </div>
                      </div>
                    </div>

                    <Button
                      onClick={handleEnable2FA}
                      disabled={isLoading || !twoFactorData.totpCode || twoFactorData.totpCode.length !== 6}
                      className="w-full text-sm"
                    >
                      <Shield className="w-4 h-4 mr-2" />
                      {isLoading ? "Enabling..." : "Enable 2FA"}
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="p-4 rounded-lg bg-green-50 border border-green-200">
                      <h5 className="font-medium text-green-900 text-sm mb-1">2FA is Enabled</h5>
                      <p className="text-xs text-green-800">
                        Your account is protected with two-factor authentication.
                      </p>
                    </div>

                    <Button
                      variant="outline"
                      onClick={() => setShow2FADisable(true)}
                      className="w-full text-sm"
                    >
                      <Shield className="w-4 h-4 mr-2" />
                      Disable 2FA
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
            */}

            {/* SMS Verification */}
            {!user?.phone_verified && (
              <Card className="glass border-0">
                <CardHeader className="p-3">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <Phone className="w-4 h-4" />
                    {t("pg.Settings.0112")}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4 p-3 pt-0">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="font-medium text-foreground text-sm">{t("pg.Settings.0113")}</h4>
                      <p className="text-xs text-text-subtle">
                        {user?.phone_verified ? t("pg.Settings.0433") : t("pg.Settings.0434")}
                      </p>
                    </div>
                    <Badge variant={user?.phone_verified ? "default" : "secondary"} className="text-xs">
                      {user?.phone_verified ? t("pg.Settings.0433") : t("pg.Settings.0435")}
                    </Badge>
                  </div>

                  <div className="p-4 rounded-lg bg-blue-50 border border-blue-200">
                    <h5 className="font-medium text-blue-900 text-sm mb-1">{t("pg.Settings.0114")}</h5>
                    <p className="text-xs text-blue-800">
                      {t("pg.Settings.0115")}
                    </p>
                  </div>

                  {!codeSent ? (
                    <div className="space-y-3">
                      <div className="space-y-2">
                        <Label className="text-sm">{t("pg.Settings.0077")}</Label>
                        <Input
                          value={profileData.phone || user?.phone_number || ""}
                          disabled
                          className="glass-subtle border-0 text-sm bg-muted/50"
                        />
                        <p className="text-xs text-text-subtle">
                          {t("pg.Settings.0116")}
                        </p>
                      </div>
                      <Button
                        onClick={handleSendVerificationCode}
                        disabled={isLoading || isSendingCode}
                        className="w-full text-sm"
                      >
                        <Phone className="w-4 h-4 mr-2" />
                        {isSendingCode ? t("pg.Settings.0436") : t("pg.Settings.0437")}
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="space-y-2">
                        <Label htmlFor="verificationCode" className="text-sm">{t("pg.Settings.0117")}</Label>
                        <Input
                          id="verificationCode"
                          placeholder={t("pg.Settings.0118")}
                          value={smsVerificationCode}
                          onChange={(e) => setSmsVerificationCode(e.target.value)}
                          className="glass-subtle border-0 text-center text-lg tracking-widest"
                          maxLength={6}
                          inputMode="numeric"
                          pattern="[0-9]*"
                        />
                        <p className="text-xs text-text-subtle">
                          {t("pg.Settings.0119")}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <Button
                          onClick={handleVerifyAccount}
                          disabled={isLoading || isVerifying || smsVerificationCode.length !== 6}
                          className="flex-1 text-sm"
                        >
                          <CheckCircle className="w-4 h-4 mr-2" />
                          {isVerifying ? t("pg.Settings.0438") : t("pg.Settings.0439")}
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() => {
                            setCodeSent(false);
                            setSmsVerificationCode("");
                          }}
                          disabled={isLoading}
                          className="text-sm"
                        >
                          {t("pg.Settings.0120")}
                        </Button>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={handleSendVerificationCode}
                        disabled={isLoading || isSendingCode}
                        className="w-full text-xs"
                      >
                        {t("pg.Settings.0121")}
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {/* Active Sessions - Coming Soon */}
            {/*
            <Card className="glass border-0">
              <CardHeader className="p-3">
                <CardTitle className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2">
                    <Globe className="w-4 h-4" />
                    Active Sessions
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowSessions(!showSessions)}
                    className="text-xs"
                  >
                    {showSessions ? "Hide" : "View"} Sessions
                  </Button>
                </CardTitle>
              </CardHeader>
              {showSessions && (
                <CardContent className="p-3 pt-0">
                  <div className="space-y-3">
                    {activeSessions.length === 0 ? (
                      <p className="text-sm text-text-subtle text-center py-4">No active sessions</p>
                    ) : (
                      <>
                        {activeSessions.map((session) => (
                          <div key={session.id} className="p-3 rounded-lg bg-gradient-surface border border-border-subtle">
                            <div className="flex items-center justify-between mb-2">
                              <div className="flex items-center gap-2">
                                <div className="w-2 h-2 rounded-full bg-green-500"></div>
                                <span className="font-medium text-sm">{session.device_name}</span>
                                {session.is_current && (
                                  <Badge variant="default" className="text-xs">Current</Badge>
                                )}
                              </div>
                              {!session.is_current && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleTerminateSession(session.id)}
                                  className="text-xs text-red-600 hover:text-red-700"
                                >
                                  Terminate
                                </Button>
                              )}
                            </div>
                            <div className="text-xs text-text-subtle space-y-1">
                              <div>IP: {session.ip_address}</div>
                              <div>Location: {session.location}</div>
                              <div>Last Activity: {session.time_ago}</div>
                            </div>
                          </div>
                        ))}

                        {activeSessions.filter(s => !s.is_current).length > 0 && (
                          <Button
                            variant="outline"
                            onClick={handleTerminateAllOtherSessions}
                            className="w-full text-sm"
                          >
                            <Trash2 className="w-4 h-4 mr-2" />
                            Terminate All Other Sessions
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                </CardContent>
              )}
            </Card>

            <Card className="glass border-0">
              <CardHeader className="p-3">
                <CardTitle className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2">
                    <Bell className="w-4 h-4" />
                    Security Events
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowSecurityEvents(!showSecurityEvents)}
                    className="text-xs"
                  >
                    {showSecurityEvents ? "Hide" : "View"} Events
                  </Button>
                </CardTitle>
              </CardHeader>
              {showSecurityEvents && (
                <CardContent className="p-3 pt-0">
                  <div className="space-y-3">
                    {securityEvents.length === 0 ? (
                      <p className="text-sm text-text-subtle text-center py-4">No security events</p>
                    ) : (
                      securityEvents.map((event) => (
                        <div key={event.id} className="p-3 rounded-lg bg-gradient-surface border border-border-subtle">
                          <div className="flex items-center justify-between mb-2">
                            <span className="font-medium text-sm">{event.event_type_display}</span>
                            <span className="text-xs text-text-subtle">{event.time_ago}</span>
                          </div>
                          <p className="text-xs text-text-subtle mb-1">{event.description}</p>
                          <div className="text-xs text-text-subtle">
                            IP: {event.ip_address}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </CardContent>
              )}
            </Card>
            */}

            {/* 2FA Disable Dialog - Coming Soon */}
            {/*
            <Dialog open={show2FADisable} onOpenChange={setShow2FADisable}>
              <DialogContent className="glass">
                <DialogHeader>
                  <DialogTitle className="text-sm">Disable Two-Factor Authentication</DialogTitle>
                  <DialogDescription className="text-xs">
                    This will remove the extra security layer from your account.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                  <div className="space-y-2">
                    <Label htmlFor="disablePassword" className="text-sm">Password</Label>
                    <div className="relative">
                      <Input
                        id="disablePassword"
                        type={show2FAPassword ? "text" : "password"}
                        placeholder="Enter your password"
                        value={twoFactorData.password}
                        onChange={(e) => setTwoFactorData(prev => ({ ...prev, password: e.target.value }))}
                        className="glass-subtle border-0 text-sm pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShow2FAPassword(!show2FAPassword)}
                        className="absolute right-3 top-1/2 transform -translate-y-1/2 text-text-subtle hover:text-foreground transition-colors"
                      >
                        {show2FAPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="disableTotpCode" className="text-sm">6-Digit Code</Label>
                    <Input
                      id="disableTotpCode"
                      placeholder="Enter 6-digit code from your app"
                      value={twoFactorData.totpCode}
                      onChange={(e) => setTwoFactorData(prev => ({ ...prev, totpCode: e.target.value }))}
                      className="glass-subtle border-0 text-sm"
                      maxLength={6}
                    />
                  </div>
                  <Button
                    onClick={handleDisable2FA}
                    disabled={isLoading || !twoFactorData.password || !twoFactorData.totpCode}
                    className="w-full text-sm"
                  >
                    {isLoading ? "Disabling..." : "Disable 2FA"}
                  </Button>
                </div>
              </DialogContent>
            </Dialog>

            <Dialog open={showBackupCodes} onOpenChange={setShowBackupCodes}>
              <DialogContent className="glass">
                <DialogHeader>
                  <DialogTitle className="text-sm">Backup Codes</DialogTitle>
                  <DialogDescription className="text-xs">
                    Save these backup codes in a secure location. They can be used to access your account if you lose your authenticator device.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                  <div className="p-4 rounded-lg bg-yellow-50 border border-yellow-200">
                    <p className="text-xs text-yellow-800 font-medium">
                      ⚠️ These codes will not be shown again. Save them now!
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {backupCodes.map((code, index) => (
                      <div key={index} className="p-2 bg-gray-100 rounded text-center font-mono text-sm">
                        {code}
                      </div>
                    ))}
                  </div>
                  <Button
                    onClick={() => setShowBackupCodes(false)}
                    className="w-full text-sm"
                  >
                    I've Saved These Codes
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
            */}
          </div>
        );

      case "api":
        return (
          <SettingsAPI
            apiSettings={apiSettings}
            isLoading={isLoading}
            showApiKeyDialog={showApiKeyDialog}
            setShowApiKeyDialog={setShowApiKeyDialog}
            showWebhookDialog={showWebhookDialog}
            setShowWebhookDialog={setShowWebhookDialog}
            newApiKeyForm={newApiKeyForm}
            setNewApiKeyForm={setNewApiKeyForm}
            newWebhookForm={newWebhookForm}
            setNewWebhookForm={setNewWebhookForm}
            showApiKey={showApiKey}
            setShowApiKey={setShowApiKey}
            copyToClipboard={copyToClipboard}
            handleCreateAPIKey={handleCreateAPIKey}
            handleRevokeAPIKey={handleRevokeAPIKey}
            handleRegenerateAPIKey={handleRegenerateAPIKey}
            handleRevealAPIKey={handleRevealAPIKey}
            handleCreateWebhook={handleCreateWebhook}
            handleToggleWebhook={handleToggleWebhook}
            handleDeleteWebhook={handleDeleteWebhook}
            formatDate={formatDate}
          />
        );

      case "team":
        return (
          <div className="space-y-4">
            <Card className="glass border-0">
              <CardHeader className="p-3">
                <CardTitle className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4" />
                    {t("pg.Settings.0122")}
                  </div>
                  <Button size="sm" className="text-xs" onClick={() => setInviteOpen(true)}>
                    <Plus className="w-3 h-3 mr-1" />
                    {t("pg.Settings.0123")}
                  </Button>
                </CardTitle>
              </CardHeader>
              <CardContent className="p-3 pt-0">
                <div className="space-y-3">
                  {Array.isArray(team.members) && team.members.map((member) => (
                    <div key={member.id} className="flex items-center justify-between p-3 rounded-lg bg-gradient-surface border border-border-subtle">
                      <div className="flex items-center gap-3">
                        <Avatar className="w-8 h-8">
                          <AvatarImage src={member.user_avatar || undefined} />
                          <AvatarFallback className="bg-primary/10 text-primary text-xs">
                            {member.user_name ? member.user_name.split(" ").map(n => n[0]).join("") :
                             member.user_email ? member.user_email.substring(0, 2).toUpperCase() :
                             t("pg.Settings.0440")}
                          </AvatarFallback>
                        </Avatar>
                        <div>
                          <p className="font-medium text-foreground text-sm">
                            {member.user_name || member.user_email || t("pg.Settings.0441")}
                          </p>
                          <p className="text-xs text-text-subtle">
                            {member.user_email || t("pg.Settings.0442")}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="text-xs px-1 py-0">{member.role_display || member.role}</Badge>
                        <Badge
                          variant={
                            member.status === "active"
                              ? "default"
                              : member.status === 'pending'
                                ? 'secondary'
                                : 'secondary'
                          }
                          className={`text-xs px-1 py-0 ${member.status === 'pending' ? 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200' : ''}`}
                        >
                          {member.status_display || member.status}
                          {member.status === 'pending' && (
                            <span className="ml-1 animate-pulse">⏳</span>
                          )}
                        </Badge>
                        {member.status === "pending" && (
                          <Button variant="outline" size="sm" className="h-7 gap-1 px-2 text-xs" disabled={resendingId === member.id}
                            onClick={() => void handleResendInvitation(member)} title={t("pg.Settings.0124")}>
                            {resendingId === member.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Mail className="h-3 w-3" />}
                            <span className="hidden sm:inline">{t("pg.Settings.0124")}</span>
                          </Button>
                        )}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-6 w-6">
                              <MoreVertical className="w-3 h-3" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="glass">
                            <DropdownMenuItem className="text-xs" onClick={() => handleChangeMemberRole(member, member.role === 'agent' ? 'admin' : 'agent')}>
                              <Edit className="w-3 h-3 mr-2" />
                              {member.role === 'agent' ? t("pg.Settings.0443") : t("pg.Settings.0444")}
                            </DropdownMenuItem>
                            {member.status !== 'pending' && (
                              <DropdownMenuItem className="text-xs" onClick={() => handleToggleMemberStatus(member)}>
                                <RefreshCw className="w-3 h-3 mr-2" />
                                {member.status === 'active' ? t("pg.Settings.0445") : t("pg.Settings.0446")}
                              </DropdownMenuItem>
                            )}
                            {member.status === 'pending' && (
                              <DropdownMenuItem className="text-xs" onClick={() => handleResendInvitation(member)}>
                                <Mail className="w-3 h-3 mr-2" />
                                {t("pg.Settings.0124")}
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem className="text-destructive text-xs">
                              <Trash2 className="w-3 h-3 mr-2" />
                              <span onClick={() => handleRemoveMember(member)}>{t("pg.Settings.0125")}</span>
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                  ))}
                  {(!Array.isArray(team.members) || team.members.length === 0) && (
                    <div className="p-4 rounded-lg bg-muted/30 text-xs text-text-subtle">
                      {team.isLoading ? t("pg.Contacts.0340") : t("pg.Settings.0447")}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
              <DialogContent className="glass">
                <DialogHeader>
                  <DialogTitle>{t("pg.Settings.0126")}</DialogTitle>
                  <DialogDescription>{t("pg.Settings.0127")}</DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                  <div className="space-y-2">
                    <Label htmlFor="inviteEmail">Email</Label>
                    <Input id="inviteEmail" type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="user@example.com" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="inviteRole">{t("pg.Settings.0128")}</Label>
                    <Select value={inviteRole} onValueChange={(v) => setInviteRole(v as TeamRole)}>
                      <SelectTrigger id="inviteRole" className="glass-subtle border-0">
                        <SelectValue placeholder={t("pg.Settings.0129")} />
                      </SelectTrigger>
                      <SelectContent className="glass">
                        <SelectItem value="agent">{t("pg.Settings.0130")}</SelectItem>
                        <SelectItem value="admin">{t("pg.Settings.0131")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button variant="outline" onClick={() => setInviteOpen(false)} className="text-xs">{t("pg.Settings.0120")}</Button>
                  <Button onClick={handleInviteMember} className="text-xs">{t("pg.Settings.0132")}</Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        );

      case "billing":
        return (
          <div className="space-y-4">
            <Card className="glass border-0">
              <CardHeader className="p-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <CreditCard className="w-4 h-4" />
                    {t("pg.Settings.0133")}
                  </CardTitle>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={fetchBillingData}
                    disabled={billingData.isLoading}
                    className="text-xs"
                  >
                    <RefreshCw className={`w-3 h-3 mr-1 ${billingData.isLoading ? 'animate-spin' : ''}`} />
                    {t("pg.Settings.0134")}
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4 p-3 pt-0">
                {billingData.isLoading ? (
                  <div className="flex items-center justify-center py-8">
                    <RefreshCw className="w-5 h-5 animate-spin text-text-subtle" />
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* SMS Credits Balance */}
                    <div>
                      <h4 className="font-medium text-foreground mb-3 text-sm">{t("pg.Settings.0135")}</h4>
                      <div className="p-4 rounded-lg bg-gradient-surface border border-border-subtle">
                        <div className="flex items-center justify-between mb-2">
                          <h5 className="font-semibold text-foreground text-sm">{t("pg.Settings.0136")}</h5>
                          <Badge variant="default" className="text-xs">
                            {billingData.balance?.credits || 0} {t("pg.Settings.0137")}
                          </Badge>
                        </div>
                        <p className="text-2xl font-bold text-foreground mb-1">
                          {billingData.balance?.credits?.toLocaleString(appLocale()) || '0'}
                        </p>
                        <p className="text-xs text-text-subtle mb-3">
                          {t("pg.Settings.0138")} {billingData.balance?.total_purchased?.toLocaleString(appLocale()) || '0'} {t("pg.Settings.0139")} {billingData.balance?.total_used?.toLocaleString(appLocale()) || '0'}
                        </p>
                        <Button
                          variant="outline"
                          size="sm"
                          className="text-xs"
                          onClick={() => window.location.href = '/sms/purchase'}
                        >
                          {t("pg.Settings.0140")}
                        </Button>
                      </div>
                    </div>

                    {/* Available Packages */}
                    {billingData.packages.length > 0 && (
                      <div>
                        <h4 className="font-medium text-foreground mb-3 text-sm">{t("pg.Settings.0141")}</h4>
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                          {billingData.packages.slice(0, 3).map((pkg) => (
                            <div
                              key={pkg.id}
                              className="p-3 rounded-lg bg-gradient-surface border border-border-subtle"
                            >
                              <div className="flex items-center justify-between mb-2">
                                <h5 className="font-semibold text-foreground text-sm">{pkg.name}</h5>
                                {pkg.savings_percentage > 0 && (
                                  <Badge variant="secondary" className="text-[10px]">
                                    {t("pg.Settings.0142")} {pkg.savings_percentage}%
                                  </Badge>
                                )}
                              </div>
                              <p className="text-lg font-bold text-foreground mb-1">
                                {pkg.credits.toLocaleString(appLocale())} {t("pg.Settings.0137")}
                              </p>
                              <p className="text-xs text-text-subtle mb-2">
                                {pkg.currency} {pkg.price.toLocaleString(appLocale())}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Usage Statistics */}
                    {billingData.balance && (
                      <div>
                        <h4 className="font-medium text-foreground mb-3 text-sm">{t("pg.Settings.0143")}</h4>
                        <div className="space-y-2">
                          <div className="flex justify-between text-sm">
                            <span className="text-text-subtle">{t("pg.Settings.0144")}</span>
                            <span className="font-medium">
                              {billingData.balance.total_used?.toLocaleString(appLocale()) || '0'} / {billingData.balance.total_purchased?.toLocaleString(appLocale()) || '0'}
                            </span>
                          </div>
                          {billingData.balance.total_purchased > 0 && (
                            <>
                              <div className="w-full bg-gradient-surface rounded-full h-2">
                                <div
                                  className="bg-primary h-2 rounded-full"
                                  style={{
                                    width: `${Math.min(100, ((billingData.balance.total_used || 0) / billingData.balance.total_purchased) * 100)}%`
                                  }}
                                ></div>
                              </div>
                              <div className="flex justify-between text-xs">
                                <span className="text-text-subtle">
                                  {billingData.balance.last_purchase
                                    ? t("pg.Settings.0448", { ast_purchase: new Date(billingData.balance.last_purchase).toLocaleDateString(appLocale()) })
                                    : t("pg.Settings.0449")}
                                </span>
                                <span className="text-success">
                                  {billingData.balance.credits} {t("pg.Settings.0145")}
                                </span>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    )}

                    <Separator />

                    {/* Quick Actions */}
                    <div>
                      <h4 className="font-medium text-foreground mb-3 text-sm">{t("pg.Settings.0146")}</h4>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <Button
                          variant="outline"
                          size="sm"
                          className="text-xs justify-start"
                          onClick={() => window.location.href = '/sms/purchase'}
                        >
                          <CreditCard className="w-3 h-3 mr-2" />
                          {t("pg.Settings.0140")}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="text-xs justify-start"
                          onClick={() => window.location.href = '/sms/purchase-history'}
                        >
                          <Calendar className="w-3 h-3 mr-2" />
                          {t("pg.Settings.0147")}
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        );

      case "partina":
        return <PartinaRequestSection />;

      case "wa_admin":
        return <WhatsAppCredentialsAdmin />;

      case "delete_inbox_data":
        return <DeleteInboxDataCard />;

      case "whatsapp": {
        const handleWaGhalaCredentials = async (method: "PUT" | "PATCH") => {
          setWaCredsError(null);
          setWaCredsResult(null);
          const alreadyConnected = !!waGhalaInfo?.connected;
          if (!alreadyConnected && !waGhalaApiKey.trim()) {
            setWaCredsError(t("pages.ai_agents.errors.wa_ghala_key_required" as any));
            return;
          }
          try {
            setWaCredsBusy(true);
            const body: Record<string, string> = { provider: "ghala" };
            if (waGhalaApiKey.trim()) body.ghala_api_key = waGhalaApiKey.trim();
            if (waGhalaWebhookSecret.trim()) body.ghala_webhook_secret = waGhalaWebhookSecret.trim();
            const token = localStorage.getItem("access_token");
            const id = waCopilotId.trim();
            const url = id.startsWith("cb_")
              ? buildApiUrl(API_CONFIG.ENDPOINTS.EARLY_ACCESS.AI_AGENTS.WHATSAPP_CREDENTIALS(id))
              : buildApiUrl(API_CONFIG.ENDPOINTS.EARLY_ACCESS.AI_AGENTS.WHATSAPP_CREDENTIALS_AUTO);
            const res = await fetch(url, {
              method,
              headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
              body: JSON.stringify(body),
            });
            const data = await res.json().catch(() => null);
            if (!res.ok) {
              throw new Error((data && (data.message || data.error)) || `Request failed (HTTP ${res.status})`);
            }
            if (data?.data?.chatbot_id) {
              setWaLinkedCopilotId(data.data.chatbot_id);
              setWaCopilotId(data.data.chatbot_id);
            }
            const ch = data?.data?.whatsapp_channel;
            setWaGhalaInfo({
              webhookUrl: data?.data?.ghala_webhook_url ?? "",
              number: data?.data?.ghala_connected_number ?? ch?.ghala_number ?? "",
              keyHint: ch?.ghala_api_key_hint ?? "",
              connected: true,
            });
            setWaGhalaApiKey("");
            setWaGhalaWebhookSecret("");
          } catch (err) {
            setWaCredsError(err instanceof Error ? err.message : "Failed to save credentials");
          } finally {
            setWaCredsBusy(false);
          }
        };

        const handleWaCredentials = async (method: "PUT" | "PATCH") => {
          if (waProvider === "ghala") {
            return handleWaGhalaCredentials(method);
          }
          setWaCredsError(null);
          setWaCredsResult(null);
          if (method === "PUT" && (!waPhoneNumberId.trim() || !waAccessToken.trim() || !waVerifyToken.trim())) {
            setWaCredsError("Phone Number ID, Access Token, and Verify Token are required for PUT.");
            return;
          }
          try {
            setWaCredsBusy(true);
            // Build request body with proper field names per documentation
            // API accepts both lowercase camelCase and UPPERCASE_SNAKE_CASE variants
            const body: Record<string, string> = {};

            // Required fields (sending both variants for compatibility)
            if (waPhoneNumberId.trim()) {
              body.phone_number_id = waPhoneNumberId.trim();
              body.WHATSAPP_PHONE_NUMBER_ID = waPhoneNumberId.trim();
            }
            if (waAccessToken.trim()) {
              body.access_token = waAccessToken.trim();
              body.WHATSAPP_ACCESS_TOKEN = waAccessToken.trim();
            }
            if (waVerifyToken.trim()) {
              body.verify_token = waVerifyToken.trim();
              body.VERIFY_TOKEN = waVerifyToken.trim();
              body.WHATSAPP_VERIFY_TOKEN = waVerifyToken.trim();
            }

            // Optional fields
            if (waWabaId.trim()) {
              body.whatsapp_business_account_id = waWabaId.trim();
              body.WHATSAPP_BUSINESS_ACCOUNT_ID = waWabaId.trim();
            }
            if (waGraphApiBase.trim()) {
              body.graph_api_base = waGraphApiBase.trim();
              body.WA_API_BASE = waGraphApiBase.trim();
            }

            const token = localStorage.getItem("access_token");
            const id = waCopilotId.trim();
            // Use ID-based URL when a valid cb_ ID is provided, otherwise auto-resolve
            const url = id.startsWith("cb_")
              ? buildApiUrl(API_CONFIG.ENDPOINTS.EARLY_ACCESS.AI_AGENTS.WHATSAPP_CREDENTIALS(id))
              : buildApiUrl(API_CONFIG.ENDPOINTS.EARLY_ACCESS.AI_AGENTS.WHATSAPP_CREDENTIALS_AUTO);
            const res = await fetch(url, {
              method,
              headers: {
                "Content-Type": "application/json",
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
              },
              body: JSON.stringify(body),
            });
            const data = await res.json().catch(() => null);
            if (!res.ok) {
              throw new Error((data && (data.message || data.error)) || `Request failed (HTTP ${res.status})`);
            }
            // Capture resolved chatbot_id from response
            if (data?.data?.chatbot_id) {
              setWaLinkedCopilotId(data.data.chatbot_id);
              setWaCopilotId(data.data.chatbot_id);
            }
            // Capture WABA ID from response
            if (data?.data?.WHATSAPP_BUSINESS_ACCOUNT_ID) {
              setWaWabaId(data.data.WHATSAPP_BUSINESS_ACCOUNT_ID);
            }
            const ch = data?.data?.whatsapp_channel;
            if (ch) {
              setWaChannelStatus({
                phoneNumberId: ch.phone_number_id ?? "",
                wabaId: ch.whatsapp_business_account_id ?? "",
                tokenHint: ch.access_token_hint ?? "",
                callbackUrl: data?.data?.meta_webhook_callback_url ?? "",
              });
            }
            setWaCredsResult({
              hint: ch?.access_token_hint ?? "",
              callbackUrl: data?.data?.meta_webhook_callback_url ?? "",
            });
            setWaAccessToken(""); // clear sensitive field
          } catch (err) {
            setWaCredsError(err instanceof Error ? err.message : "Failed to save credentials");
          } finally {
            setWaCredsBusy(false);
          }
        };

        return (
          <div className="space-y-4">
            <Card className="glass border-0">
              <CardHeader className="p-3">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <MessageCircle className="w-4 h-4 text-emerald-600" />
                  {t("pg.Settings.0148")}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 p-3 pt-0">
                <p className="text-xs text-text-subtle">
                  {waProvider === "ghala" ? t("pages.ai_agents.whatsapp.ghala_hint" as any) : t("pg.Settings.0149")}
                </p>

                {/* Provider selector */}
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant={waProvider === "ghala" ? "default" : "outline"}
                    onClick={() => setWaProvider("ghala")}
                    className={`flex-1 text-xs ${waProvider === "ghala" ? "bg-emerald-600 hover:bg-emerald-700" : ""}`}
                  >
                    {t("pages.ai_agents.whatsapp.provider_ghala" as any)}
                  </Button>
                  <Button
                    type="button"
                    variant={waProvider === "meta" ? "default" : "outline"}
                    onClick={() => setWaProvider("meta")}
                    className={`flex-1 text-xs ${waProvider === "meta" ? "bg-emerald-600 hover:bg-emerald-700" : ""}`}
                  >
                    {t("pages.ai_agents.whatsapp.provider_meta" as any)}
                  </Button>
                </div>

                {/* Existing channel status */}
                {waStatusLoading ? (
                  <div className="flex items-center gap-2 text-xs text-text-subtle">
                    <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-muted border-t-foreground/40" />
                    {t("pg.Settings.0150")}
                  </div>
                ) : waProvider === "meta" && waChannelStatus ? (
                  <div className="rounded-lg border border-emerald-300 dark:border-emerald-400/40 bg-emerald-50 dark:bg-emerald-950/20 px-3 py-2.5 space-y-1.5">
                    <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                      <CheckCircle className="w-3.5 h-3.5" /> {t("pg.Settings.0151")}
                    </p>
                    {waLinkedCopilotId ? (
                      <p className="text-xs text-text-subtle">Copilot: <code className="font-mono">{waLinkedCopilotId}</code></p>
                    ) : null}
                    {waChannelStatus.phoneNumberId ? (
                      <p className="text-xs text-text-subtle">{t("pg.Settings.0152")} <code className="font-mono">{waChannelStatus.phoneNumberId}</code></p>
                    ) : null}
                    {waChannelStatus.wabaId ? (
                      <p className="text-xs text-text-subtle">{t("pg.Settings.0153")} <code className="font-mono">{waChannelStatus.wabaId}</code></p>
                    ) : null}
                    {waChannelStatus.tokenHint ? (
                      <p className="text-xs text-text-subtle">{t("pg.Settings.0154")} <span className="font-mono">({waChannelStatus.tokenHint})</span></p>
                    ) : null}
                    {waChannelStatus.callbackUrl ? (
                      <div className="flex items-center gap-1.5">
                        <p className="text-xs text-text-subtle break-all flex-1">Webhook URL: {waChannelStatus.callbackUrl}</p>
                        <button
                          type="button"
                          onClick={() => void navigator.clipboard.writeText(waChannelStatus.callbackUrl)}
                          className="text-muted-foreground hover:text-foreground flex-shrink-0"
                          title={t("pg.Settings.0155")}
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : waProvider === "ghala" && waGhalaInfo?.connected ? (
                  <div className="rounded-lg border border-emerald-300 dark:border-emerald-400/40 bg-emerald-50 dark:bg-emerald-950/20 px-3 py-2.5 space-y-1.5">
                    <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                      <CheckCircle className="w-3.5 h-3.5" /> {t("pages.ai_agents.whatsapp.ghala_connected" as any)}
                    </p>
                    {waLinkedCopilotId ? (
                      <p className="text-xs text-text-subtle">Copilot: <code className="font-mono">{waLinkedCopilotId}</code></p>
                    ) : null}
                    {waGhalaInfo.keyHint ? (
                      <p className="text-xs text-text-subtle">{t("pages.ai_agents.whatsapp.ghala_key_configured" as any, { hint: waGhalaInfo.keyHint })}</p>
                    ) : null}
                    {waGhalaInfo.number ? (
                      <p className="text-xs text-text-subtle">{t("pages.ai_agents.whatsapp.ghala_number_label" as any)}: <code className="font-mono">{waGhalaInfo.number}</code></p>
                    ) : null}
                    {waGhalaInfo.webhookUrl ? (
                      <div>
                        <p className="text-[10px] font-medium text-text-subtle uppercase tracking-wide">{t("pages.ai_agents.whatsapp.ghala_webhook_label" as any)}</p>
                        <div className="flex items-center gap-1.5">
                          <p className="text-xs text-text-subtle break-all flex-1">{waGhalaInfo.webhookUrl}</p>
                          <button
                            type="button"
                            onClick={() => void navigator.clipboard.writeText(waGhalaInfo.webhookUrl)}
                            className="text-muted-foreground hover:text-foreground flex-shrink-0"
                            title={t("pg.Settings.0155")}
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {waProvider === "ghala" ? (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="wa-ghala-key" className="text-xs">{t("pages.ai_agents.whatsapp.ghala_api_key" as any)}</Label>
                    <div className="relative">
                      <Input
                        id="wa-ghala-key"
                        type={showWaGhalaKey ? "text" : "password"}
                        placeholder="ghala_live_…"
                        value={waGhalaApiKey}
                        onChange={(e) => setWaGhalaApiKey(e.target.value)}
                        className="glass-subtle border-0 text-sm pr-9"
                      />
                      <button
                        type="button"
                        onClick={() => setShowWaGhalaKey((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      >
                        {showWaGhalaKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="wa-ghala-secret" className="text-xs">{t("pages.ai_agents.whatsapp.ghala_webhook_secret" as any)}</Label>
                    <Input
                      id="wa-ghala-secret"
                      placeholder="whsec_…"
                      value={waGhalaWebhookSecret}
                      onChange={(e) => setWaGhalaWebhookSecret(e.target.value)}
                      className="glass-subtle border-0 text-sm"
                    />
                  </div>
                </div>
                ) : (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="wa-phone-id" className="text-xs">{t("pg.Settings.0156")}</Label>
                    <Input
                      id="wa-phone-id"
                      placeholder="759679347239794"
                      value={waPhoneNumberId}
                      onChange={(e) => setWaPhoneNumberId(e.target.value)}
                      className="glass-subtle border-0 text-sm"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="wa-waba-id" className="text-xs">{t("pg.Settings.0157")}</Label>
                    <Input
                      id="wa-waba-id"
                      placeholder="1648312066173681"
                      value={waWabaId}
                      onChange={(e) => setWaWabaId(e.target.value)}
                      className="glass-subtle border-0 text-sm"
                    />
                    <p className="text-xs text-muted-foreground">{t("pg.Settings.0158")}</p>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="wa-token" className="text-xs">{t("pg.Settings.0159")}</Label>
                    <div className="relative">
                      <Input
                        id="wa-token"
                        type={showWaToken ? "text" : "password"}
                        placeholder={t("pg.Settings.0160")}
                        value={waAccessToken}
                        onChange={(e) => setWaAccessToken(e.target.value)}
                        className="glass-subtle border-0 text-sm pr-9"
                      />
                      <button
                        type="button"
                        onClick={() => setShowWaToken((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      >
                        {showWaToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                    <p className="text-xs text-muted-foreground">{t("pg.Settings.0161")}</p>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="wa-verify" className="text-xs">{t("pg.Settings.0162")}</Label>
                    <Input
                      id="wa-verify"
                      placeholder="your-random-verify-string"
                      value={waVerifyToken}
                      onChange={(e) => setWaVerifyToken(e.target.value)}
                      className="glass-subtle border-0 text-sm"
                    />
                    <p className="text-xs text-muted-foreground">{t("pg.Settings.0163")}</p>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="wa-graph" className="text-xs">{t("pg.Settings.0164")}</Label>
                    <Input
                      id="wa-graph"
                      placeholder={t("pg.Settings.0165")}
                      value={waGraphApiBase}
                      onChange={(e) => setWaGraphApiBase(e.target.value)}
                      className="glass-subtle border-0 text-sm"
                    />
                    <p className="text-xs text-muted-foreground">{t("pg.Settings.0166")}</p>
                  </div>
                </div>
                )}

                {waCredsError ? (
                  <div className="rounded-lg border border-rose-300 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-400/40 px-3 py-2">
                    <p className="text-xs text-rose-600 dark:text-rose-400">{waCredsError}</p>
                  </div>
                ) : null}

                {waProvider === "meta" && waCredsResult ? (
                  <div className="rounded-lg border border-emerald-300 dark:border-emerald-400/40 bg-emerald-50 dark:bg-emerald-950/20 px-3 py-2.5 space-y-1">
                    <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                      <CheckCircle className="w-3.5 h-3.5" /> {t("pg.Settings.0167")}
                    </p>
                    {waCredsResult.hint ? (
                      <p className="text-xs text-text-subtle">{t("pg.Settings.0168")} <code className="font-mono">{waCredsResult.hint}</code></p>
                    ) : null}
                    {waCredsResult.callbackUrl ? (
                      <div className="flex items-center gap-1.5">
                        <p className="text-xs text-text-subtle break-all flex-1">{t("pg.Settings.0169")} {waCredsResult.callbackUrl}</p>
                        <button
                          type="button"
                          onClick={() => void navigator.clipboard.writeText(waCredsResult.callbackUrl)}
                          className="text-muted-foreground hover:text-foreground flex-shrink-0"
                          title={t("pg.Settings.0170")}
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                <div className="flex gap-2">
                  <Button
                    onClick={() => void handleWaCredentials("PUT")}
                    disabled={waCredsBusy}
                    className="flex-1 text-xs bg-emerald-600 hover:bg-emerald-700"
                  >
                    {waCredsBusy ? t("pg.Settings.0450") : t("pg.Settings.0451")}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => void handleWaCredentials("PATCH")}
                    disabled={waCredsBusy}
                    className="text-xs px-3"
                    title={t("pg.Settings.0171")}
                  >
                    {t("pg.Settings.0172")}
                  </Button>
                </div>

                {waProvider === "meta" ? (
                <Card className="glass border-0 bg-blue-50/50 dark:bg-blue-950/20 border-l-4 border-blue-500">
                  <CardContent className="p-3">
                    <div className="space-y-2 text-xs text-text-subtle">
                      <p><strong>{t("pg.Settings.0173")}</strong> {t("pg.Settings.0174")}</p>
                      <p><strong>{t("pg.Settings.0175")}</strong> {t("pg.Settings.0176")}</p>
                      <p><strong>{t("pg.Settings.0153")}</strong> {t("pg.Settings.0177")} <code className="font-mono">{'/{waba-id}/message_templates'}</code>).</p>
                      <p><strong>Webhook URL:</strong> {t("pg.Settings.0178")} <em>{t("pg.Settings.0179")}</em> {t("pg.Settings.0180")}</p>
                      <p><strong>{t("pg.Settings.0181")}</strong> {t("pg.Settings.0182")}</p>
                    </div>
                  </CardContent>
                </Card>
                ) : (
                <Card className="glass border-0 bg-blue-50/50 dark:bg-blue-950/20 border-l-4 border-blue-500">
                  <CardContent className="p-3">
                    <p className="text-xs text-text-subtle leading-relaxed">{t("pages.ai_agents.whatsapp.ghala_hint" as any)}</p>
                  </CardContent>
                </Card>
                )}
              </CardContent>
            </Card>
          </div>
        );
      }

      default:
        return null;
    }
  };

  // Partina Request Section Component
  const PartinaRequestSection = () => {
  const { t } = useLanguage();
    const { submitPartinaRequest, isLoading } = usePartinaRequest();
    const [reason, setReason] = useState('');
    const [submitted, setSubmitted] = useState(false);

    // Hide section if user is already a partner
    if (user?.is_partina) {
      return (
        <div className="space-y-4">
          <Card className="glass border-0 border-l-4 border-green-500">
            <CardContent className="p-3">
              <div className="flex items-start gap-3">
                <CheckCircle className="w-5 h-5 text-green-600 mt-0.5 flex-shrink-0" />
                <div>
                  <h4 className="font-semibold text-green-900 text-sm">{t("pg.Settings.0183")}</h4>
                  <p className="text-sm text-green-800 mt-1">
                    {t("pg.Settings.0184")}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      );
    }

    const handleSubmit = async () => {
      const result = await submitPartinaRequest(reason);
      if (result.success) {
        setSubmitted(true);
        setReason('');
        setTimeout(() => setSubmitted(false), 5000);
      }
    };

    return (
      <div className="space-y-4">
        <Card className="glass border-0">
          <CardHeader className="p-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Users className="w-4 h-4" />
              {t("pg.Settings.0185")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 p-3 pt-0">
            {submitted ? (
              <div className="p-4 rounded-lg bg-green-50 border border-green-200">
                <div className="flex items-start gap-3">
                  <CheckCircle className="w-5 h-5 text-green-600 mt-0.5 flex-shrink-0" />
                  <div>
                    <h4 className="font-semibold text-green-900 text-sm">{t("pg.Settings.0186")}</h4>
                    <p className="text-sm text-green-800 mt-1">
                      {t("pg.Settings.0187")}
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-3">
                  <div>
                    <h4 className="font-semibold text-foreground mb-2 text-sm">{t("pg.Settings.0188")}</h4>
                    <ul className="space-y-2">
                      <li className="flex items-start gap-2 text-sm text-text-subtle">
                        <span className="text-blue-500 mt-1">✓</span>
                        <span>{t("pg.Settings.0189")}</span>
                      </li>
                      <li className="flex items-start gap-2 text-sm text-text-subtle">
                        <span className="text-blue-500 mt-1">✓</span>
                        <span>{t("pg.Settings.0190")}</span>
                      </li>
                      <li className="flex items-start gap-2 text-sm text-text-subtle">
                        <span className="text-blue-500 mt-1">✓</span>
                        <span>{t("pg.Settings.0191")}</span>
                      </li>
                      <li className="flex items-start gap-2 text-sm text-text-subtle">
                        <span className="text-blue-500 mt-1">✓</span>
                        <span>{t("pg.Settings.0192")}</span>
                      </li>
                      <li className="flex items-start gap-2 text-sm text-text-subtle">
                        <span className="text-blue-500 mt-1">✓</span>
                        <span>{t("pg.Settings.0193")}</span>
                      </li>
                      <li className="flex items-start gap-2 text-sm text-text-subtle">
                        <span className="text-blue-500 mt-1">✓</span>
                        <span>{t("pg.Settings.0194")}</span>
                      </li>
                    </ul>
                  </div>

                  <Separator />

                  <div className="space-y-3">
                    <div>
                      <Label htmlFor="partina-reason" className="text-sm font-medium">
                        {t("pg.Settings.0195")}
                      </Label>
                      <p className="text-xs text-text-subtle mt-1 mb-3">
                        {t("pg.Settings.0196")}
                      </p>
                      <textarea
                        id="partina-reason"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        disabled={isLoading}
                        placeholder={t("pg.Settings.0197")}
                        className="w-full min-h-[150px] p-3 rounded-lg border border-border-subtle bg-background text-foreground placeholder-text-subtle focus:outline-none focus:ring-2 focus:ring-primary/50 disabled:opacity-50 disabled:cursor-not-allowed text-sm"
                      />
                    </div>

                    <Button
                      onClick={handleSubmit}
                      disabled={isLoading || !reason.trim()}
                      className="w-full"
                    >
                      {isLoading ? t("pg.Settings.0452") : t("pg.Settings.0453")}
                    </Button>
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="glass border-0 bg-blue-50/50">
          <CardContent className="p-3">
            <p className="text-xs text-text-subtle">
              <strong>{t("pg.Settings.0198")}</strong> {t("pg.Settings.0199")}
            </p>
          </CardContent>
        </Card>
      </div>
    );
  };

  return (
    <div className="flex h-screen bg-background overflow-hidden">
      <AppSidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className="flex-1 flex flex-col h-screen min-w-0 overflow-hidden">
        <AppHeader onMenuClick={() => setSidebarOpen(true)} />

        <main className="flex-1 overflow-y-auto overflow-x-hidden">
          <div className="p-2.5 sm:p-3 lg:p-3 xl:p-4 w-full max-w-full">
            <div className="max-w-[1600px] mx-auto flex flex-col">
              {/* Header — desktop only; mobile uses the per-page context */}
              <div className="hidden md:block mb-2.5 sm:mb-3 lg:mb-4 xl:mb-5">
                <h1 className="font-heading text-base sm:text-lg lg:text-xl xl:text-2xl font-bold text-foreground">
                  {t("pg.Settings.0200")}
                </h1>
                <p className="text-xs sm:text-sm lg:text-base text-text-subtle">
                  {t("pg.Settings.0201")}
                </p>
              </div>

              {/* Mobile Category Navigation */}
              {isMobile ? (
                <div className="flex-1 overflow-hidden">
                  {!currentCategory ? (
                    <div className="overflow-y-auto h-full">
                      {/* User card — iOS Settings-style header */}
                      <button
                        type="button"
                        onClick={() => setCurrentCategory("profile")}
                        className="w-full rounded-2xl bg-card dark:bg-card/95 border border-border/70 dark:border-border/40 px-3.5 py-3 flex items-center gap-3 active:bg-accent/40 dark:active:bg-accent/30 transition-colors mb-4"
                      >
                        <Avatar className="h-14 w-14 ring-1 ring-border/60">
                          <AvatarImage src={selectedAvatar} alt={user?.full_name || user?.first_name} className="object-cover" />
                          <AvatarFallback className="bg-primary/10 text-primary text-base font-semibold">
                            {user ? getInitials(user.full_name || `${user.first_name} ${user.last_name}`) : 'U'}
                          </AvatarFallback>
                        </Avatar>
                        <div className="flex-1 min-w-0 text-left">
                          <p className="text-[15px] font-semibold text-foreground dark:text-foreground leading-tight truncate">
                            {user?.full_name || `${user?.first_name ?? ""} ${user?.last_name ?? ""}`.trim() || t("pg.Settings.0454")}
                          </p>
                          {user?.email && (
                            <p className="text-[12px] text-foreground/60 dark:text-foreground/55 truncate mt-0.5">
                              {user.email}
                            </p>
                          )}
                          <p className="text-[11px] text-primary font-semibold mt-1.5 tracking-tight">
                            {t("pg.Settings.0202")}
                          </p>
                        </div>
                        <ChevronRight className="w-4 h-4 text-foreground/35 flex-shrink-0" />
                      </button>

                      {/* iOS-style grouped category list (excluding profile — handled above) */}
                      <p className="px-3 pb-1.5 text-[10px] font-bold tracking-wider uppercase text-foreground/45 dark:text-foreground/40">
                        {t("pg.Settings.0200")}
                      </p>
                      <div className="rounded-2xl bg-card dark:bg-card/95 border border-border/70 dark:border-border/40 overflow-hidden">
                        {settingsCategories
                          .filter((c) => c.id !== "profile")
                          .map((category, idx, arr) => (
                            <button
                              key={category.id}
                              type="button"
                              onClick={() => setCurrentCategory(category.id)}
                              className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-left active:bg-accent/60 dark:active:bg-accent/40 transition-colors ${
                                idx < arr.length - 1 ? "border-b border-border/40 dark:border-border/25" : ""
                              }`}
                            >
                              <div className={`w-8 h-8 rounded-lg ${category.color} flex items-center justify-center flex-shrink-0`}>
                                <category.icon className="w-4 h-4 text-white" />
                              </div>
                              <div className="flex-1 min-w-0">
                                <h3 className="text-[14px] font-medium text-foreground dark:text-foreground leading-tight truncate">
                                  {category.title}
                                </h3>
                                <p className="text-[11px] text-foreground/55 dark:text-foreground/50 leading-snug truncate mt-0.5">
                                  {category.description}
                                </p>
                              </div>
                              <ChevronRight className="w-4 h-4 text-foreground/35 dark:text-foreground/30 flex-shrink-0" />
                            </button>
                          ))}
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col h-full">
                      {/* Category Header — cleaner, no inline switcher */}
                      <div className="flex items-center gap-2 mb-3 -ml-1.5">
                        <button
                          type="button"
                          onClick={() => setCurrentCategory(null)}
                          aria-label={t("pg.Settings.0203")}
                          className="w-9 h-9 inline-flex items-center justify-center rounded-full text-foreground/80 active:bg-accent/60 transition-colors"
                        >
                          <ArrowLeft className="w-[20px] h-[20px]" strokeWidth={2.2} />
                        </button>
                        <div className="min-w-0">
                          <h2 className="text-[16px] font-bold text-foreground dark:text-foreground leading-tight truncate">
                            {settingsCategories.find(cat => cat.id === currentCategory)?.title}
                          </h2>
                          <p className="text-[11px] text-foreground/55 dark:text-foreground/50 leading-snug truncate mt-0.5">
                            {settingsCategories.find(cat => cat.id === currentCategory)?.description}
                          </p>
                        </div>
                      </div>

                      {/* Category Content */}
                      <div className="flex-1 overflow-y-auto">
                        {renderCategoryContent()}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* Desktop Layout - Keep original tabs */
                <div className="flex-1">
                  <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
                    {/* Categories Sidebar */}
                    <div className="lg:col-span-1">
                      <div className="space-y-2">
                        {settingsCategories.map((category) => (
                          <Card
                            key={category.id}
                            className={`glass border-0 cursor-pointer transition-all duration-200 ${
                              currentCategory === category.id
                                ? 'border-l-4 border-t-4 border-primary bg-primary/5 shadow-lg'
                                : 'hover:shadow-lg'
                            }`}
                            onClick={() => setCurrentCategory(category.id)}
                          >
                            <CardContent className="p-3">
                              <div className="flex items-center gap-3">
                                <div className={`w-8 h-8 rounded-lg ${category.color} flex items-center justify-center`}>
                                  <category.icon className="w-4 h-4 text-white" />
                                </div>
                                <div className="flex-1">
                                  <h3 className="font-medium text-foreground text-sm">{category.title}</h3>
                                  <p className="text-xs text-text-subtle">{category.description}</p>
                                </div>
                              </div>
                            </CardContent>
                          </Card>
                        ))}
                      </div>
                    </div>

                    {/* Content Area */}
                    <div className="lg:col-span-3">
                      <div className="overflow-y-auto pb-6">
                        {renderCategoryContent()}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </main>
      </div>

      {/* API Key Display Dialog */}
      <Dialog open={showCreatedKeyDialog} onOpenChange={setShowCreatedKeyDialog}>
        <DialogContent className="glass">
          <DialogHeader>
            <DialogTitle className="text-sm">
              {createdKeyDialogMode === 'created' && t("pg.Settings.0455")}
              {createdKeyDialogMode === 'regenerated' && t("pg.Settings.0456")}
              {createdKeyDialogMode === 'revealed' && t("pg.Settings.0457")}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {createdKeyDialogMode === 'revealed'
                ? t("pg.Settings.0458")
                : t("pg.Settings.0459")}
            </DialogDescription>
          </DialogHeader>
          {newlyCreatedKey && (
            <div className="space-y-3">
              {createdKeyDialogMode === 'regenerated' && (
                <div className="p-4 rounded-lg bg-yellow-50 border border-yellow-200">
                  <p className="text-xs text-yellow-800 font-medium">
                    {t("pg.Settings.0204")}
                  </p>
                </div>
              )}
              {createdKeyDialogMode === 'created' && (
                <div className="p-4 rounded-lg bg-yellow-50 border border-yellow-200">
                  <p className="text-xs text-yellow-800 font-medium">
                    {t("pg.Settings.0205")}
                  </p>
                </div>
              )}
              <div className="space-y-2">
                <Label className="text-xs">{t("pg.Settings.0206")}</Label>
                <div className="flex items-center gap-2">
                  <code className="text-xs bg-gray-100 px-3 py-2 rounded font-mono flex-1 break-all">
                    {newlyCreatedKey.api_key}
                  </code>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => copyToClipboard(newlyCreatedKey.api_key)}
                    className="h-8 w-8"
                  >
                    <Copy className="w-3 h-3" />
                  </Button>
                </div>
              </div>
              <div className="space-y-2">
                <Label className="text-xs">{t("pg.Settings.0207")}</Label>
                <div className="flex items-center gap-2">
                  <code className="text-xs bg-gray-100 px-3 py-2 rounded font-mono flex-1 break-all">
                    {newlyCreatedKey.secret_key}
                  </code>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => copyToClipboard(newlyCreatedKey.secret_key)}
                    className="h-8 w-8"
                  >
                    <Copy className="w-3 h-3" />
                  </Button>
                </div>
              </div>
              <Button
                onClick={() => setShowCreatedKeyDialog(false)}
                className="w-full text-sm"
              >
                {t("pg.Settings.0208")}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Settings;
