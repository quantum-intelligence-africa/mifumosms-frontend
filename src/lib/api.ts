// API Configuration and Client for Mifumo SMS
import { API_CONFIG } from '@/config/api';
import { logger } from '@/utils/logger';
import { emitAuthenticationError, isAuthenticationError } from '@/utils/authErrorHandler';
import { chunkCSVData } from '@/utils/csvParser';

const API_BASE_URL = API_CONFIG.BASE_URL;

export interface ApiResponse<T = unknown> {
  data?: T;
  message?: string;
  error?: string;
  status: number;
  success?: boolean;
  errors?: Record<string, string[]>;
}

/** A single SMS message row (Outbox / Sent views). Mirrors SMSMessageSerializer. */
export interface SMSMessageItem {
  id: string;
  status: string;
  message: string | null;
  recipient_number: string | null;
  recipient_count?: number;
  contact_name: string | null;
  contact_phone: string | null;
  sender_name: string | null;
  provider_name: string | null;
  error_code: string | null;
  error_message: string | null;
  cost_amount: string | number;
  cost_currency: string;
  sent_at: string | null;
  delivered_at: string | null;
  failed_at: string | null;
  scheduled_at: string | null;
  created_at: string;
}

// Authentication Types
// Role Types
export type UserRole = 'owner' | 'admin' | 'supervisor' | 'agent';
export type MembershipStatus = 'active' | 'pending' | 'suspended';

export interface Membership {
  id?: string;
  tenant: string;
  tenant_id?: string;
  tenant_name?: string;
  role: UserRole;
  status: MembershipStatus;
  /** The organization this person is working in right now (set when they switch). */
  is_current?: boolean;
  joined_at?: string;
  created_at?: string;
}

export interface User {
  id: string | number;
  email: string;
  username?: string;
  first_name: string;
  last_name: string;
  full_name?: string;
  phone?: string;
  phone_number?: string;
  date_joined?: string;
  last_login?: string;
  is_verified: boolean;
  /** False for an account created with Google that has not set a password yet. */
  has_password?: boolean;
  is_active?: boolean;
  user_type?: 'admin' | 'parent' | 'regular';
  profile_image?: string;
  bio?: string;
  company?: string;
  is_superuser?: boolean;
  is_staff?: boolean;
  phone_verified?: boolean;
  created_at?: string;
  // Partina field - if true, user can access Partina features
  is_partina?: boolean;
  // Owner field - if true, user is account owner
  is_owner?: boolean;
  // Admin-granted per-user access to the Voice/IVR flow builder
  ivr_access_enabled?: boolean;
  // Admin-controlled per-user access to SMS/messaging features (defaults true)
  sms_access_enabled?: boolean;
  // Set when an admin issued a temporary password: the user must choose a new one first
  must_change_password?: boolean;
  // Memberships - user's tenant memberships with roles
  memberships?: Membership[];
}

export interface AuthTokens {
  access: string;
  refresh: string;
}

export interface LoginRequest {
  email: string;
  password: string;
  /** Client-side only: controls session persistence (not sent to the backend). */
  rememberMe?: boolean;
  recaptchaToken?: string;
  /** Set when signing in to accept a team invitation on an organization's own address. */
  invitationToken?: string;
}

export interface InvitationInfo {
  valid: boolean;
  reason?: 'invalid' | 'expired' | 'rate_limited' | null;
  organization?: string;
  role?: string;
  role_display?: string;
  /** Masked address the invitation was sent to, e.g. "p***@example.com". */
  email_hint?: string;
  /** The organization's own portal; the invitation should be completed there. */
  portal_host?: string | null;
  /** "new": nobody has set this account up yet (ask for name and password); "existing": the person signs in. */
  account?: 'new' | 'existing';
}

export interface RegisterRequest {
  email: string;
  password: string;
  password_confirm: string;
  first_name: string;
  last_name: string;
  phone_number: string; // Required: E.164 format (e.g., +255123456789)
  timezone?: string;
  company_name?: string;
  business_name?: string; // Alias for company_name
  country?: string;
  referral_source?: string; // How the user found Senda (tiktok, instagram, friends_referral, other)
  recaptcha_token?: string;
  /** "call_center" when the person signed up through the call center link: the server turns call center access on for them. */
  service?: "call_center";
}

export interface LoginResponse {
  message: string;
  user: User;
  access?: string;
  refresh?: string;
  tokens?: AuthTokens;
  requires_2fa?: boolean;
  challenge_id?: string;
  channel?: 'sms' | 'email';
  requires_verification?: boolean;
  pending_token?: string;
  phone_on_file?: boolean;
  masked_phone?: string;
  masked_email?: string;
  delivery?: 'sent' | 'failed' | 'pending';
  expires_in?: number;
  resend_after?: number;
}

export interface RegisterResponse {
  message: string;
  user: User;
  tokens?: AuthTokens | null; // Null until account is activated
  sms_verification_sent?: boolean; // True if SMS verification code was sent
  email_verification_sent?: boolean; // True if email verification was sent (fallback)
  account_active?: boolean; // False until account is activated
  requires_activation?: boolean; // True if account needs activation
  activation_required?: boolean; // True if activation is required
  next_step?: string; // Next step in the flow (e.g., "verify_code")
  after_verification?: string; // What happens after verification (e.g., "dashboard_access")
  error?: string; // Error message if registration fails
}

// Tenant Types
export interface Tenant {
  id: string;
  name: string;
  subdomain: string;
  business_name?: string;
  business_type?: string;
  phone_number?: string;
  email?: string;
  is_active: boolean;
  created_at: string;
}

export interface CreateTenantRequest {
  name: string;
  subdomain: string;
  business_name?: string;
  business_type?: string;
  phone_number?: string;
  email?: string;
}

// API Key Types
export interface ApiKey {
  id: string;
  key_name: string;
  api_key: string;
  secret_key: string;
  permissions: Record<string, string[]> | string[];
  status: "active" | "inactive" | "revoked" | string;
  total_uses: number;
  last_used: string | null;
  created_at: string;
  expires_at: string | null;
  is_active?: boolean;
}

export interface ApiAccount {
  id: string;
  name: string;
  description?: string;
  created_at: string;
}

export interface Webhook {
  id: string;
  url: string;
  events: string[];
  is_active: boolean;
  created_at: string;
}

export interface ApiSettings {
  api_account: ApiAccount;
  api_keys: ApiKey[];
  webhooks: Webhook[];
}

export interface CreateApiKeyRequest {
  key_name: string;
  permissions: Record<string, string[]> | string[];
  expires_at?: string;
}

// Contact Types
export interface Contact {
  id: string;
  name: string;
  phone_e164: string;
  email?: string;
  is_active: boolean;
  is_opted_in: boolean;
  opt_in_at?: string;
  last_contacted_at?: string;
  tags: string[];
  attributes?: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface CreateContactRequest {
  name: string;
  phone_e164: string;
  email?: string;
  tags?: string[];
  attributes?: Record<string, unknown>;
}

export interface ImportContactsRequest {
  contacts: CreateContactRequest[];
}

export interface ImportContactsResponse {
  imported_count: number;
  failed_count: number;
  errors?: Array<{
    contact: CreateContactRequest;
    error: string;
  }>;
}

// Shape returned by /messaging/contacts/bulk-import/. The counters are `imported`,
// `updated` and `skipped` — code that read `imported_count`/`skipped_count` here always
// got undefined, which is why every import reported "0 contacts imported".
export interface BulkImportContactsResponse {
  success: boolean;
  message: string;
  imported: number;
  updated: number;
  skipped: number;
  /** Part of `skipped`: rows whose phone already exists in the tenant. */
  already_existed?: number;
  /** Part of `skipped`: rows whose phone repeats earlier in the same file. */
  duplicate_rows?: number;
  /** Part of `imported`: ownerless auto-created contacts claimed for this user. */
  adopted?: number;
  /** Part of `skipped`: rows owned by another user in the same tenant. */
  owned_by_others?: number;
  total_processed: number;
  errors: Array<{
    row?: number;
    contact?: CreateContactRequest;
    error: string;
  }>;
}

// Segment Types
export interface Segment {
  id: string;
  name: string;
  description?: string;
  contact_count: number;
  filter_json: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface CreateSegmentRequest {
  name: string;
  description?: string;
  filter_json: Record<string, unknown>;
}

// Template Types
export interface Template {
  id: string;
  name: string;
  category: string;
  category_display: string;
  language: string;
  language_display: string;
  channel: 'sms' | 'whatsapp' | 'email' | 'all';
  channel_display: string;
  body_text: string;
  formatted_body_text?: string;
  preview_text: string;
  description?: string;
  // The list endpoint only returns variables_count; the detail endpoint also returns the names.
  variables?: string[];
  variable_mapping?: Record<string, string>;
  variables_count: number;
  status: 'draft' | 'pending' | 'approved' | 'rejected';
  status_display: string;
  approved: boolean;
  approval_status: 'draft' | 'pending' | 'approved' | 'rejected';
  is_favorite: boolean;
  wa_template_name?: string;
  wa_template_id?: string;
  usage_count: number;
  last_used_at?: string;
  last_used_display: string;
  created_by?: string;
  created_at: string;
  updated_at: string;
}

export interface CreateTemplateRequest {
  name: string;
  category: string;
  language: string;
  channel: 'sms' | 'whatsapp' | 'email' | 'all';
  body_text: string;
  description?: string;
  variable_mapping?: Record<string, string>;
}

export interface TemplateUpdateRequest {
  name?: string;
  category?: string;
  language?: string;
  channel?: 'sms' | 'whatsapp' | 'email' | 'all';
  body_text?: string;
  description?: string;
  variable_mapping?: Record<string, string>;
}

export interface TemplateFilterOptions {
  categories: Array<{ value: string; label: string }>;
  languages: Array<{ value: string; label: string }>;
  channels: Array<{ value: string; label: string }>;
  statuses: Array<{ value: string; label: string }>;
}

export interface TemplateListPayload {
  templates: Template[];
  filter_options: TemplateFilterOptions;
  total_count: number;
}

// GET /messaging/templates/ is paginated ({count, next, previous, results: {templates, ...}}),
// an unpaginated reply is {templates, ...}; the page reads both.
export interface TemplateListResponse extends Partial<TemplateListPayload> {
  count?: number;
  next?: string | null;
  previous?: string | null;
  results?: TemplateListPayload;
}

export interface TemplateStatistics {
  overview: {
    total_templates: number;
    approved_templates: number;
    draft_templates: number;
    favorite_templates: number;
    approval_rate: number;
  };
  category_breakdown: Array<{ category: string; category_display: string; count: number }>;
  language_breakdown: Array<{ language: string; language_display: string; count: number }>;
  channel_breakdown: Array<{ channel: string; channel_display: string; count: number }>;
}

export interface TemplateAvailableVariable {
  key: string;
  label: string;
  source: string;
  description: string;
}

// Integration API Types
export interface IntegrationSMSSendRequest {
  message: string;
  recipients: string[];
  sender_id?: string;
}

export interface IntegrationSMSSendResponse {
  message_id: string;
  recipients: string[];
  successful_sends: number;
  failed_sends: number;
  total_recipients: number;
  cost?: number;
  currency?: string;
  provider?: string;
  sender_id?: string;
  status: string;
}

export interface IntegrationDeliveryReport {
  message_id: string;
  status: string;
  recipient_count: number;
  created_at: string;
  sender_id: string;
}

export interface PertinaTenantBalance {
  tenant_id: string;
  tenant_name: string;
  current_balance: number;
  total_purchased: number;
  total_used: number;
  unused_credits: number;
  balance_last_updated: string;
}

export interface PertinaBalanceSummary {
  total_tenants: number;
  total_credits: number;
  total_used: number;
  total_unused: number;
}

export interface PertinaAllBalanceResponse {
  tenants: PertinaTenantBalance[];
  summary: PertinaBalanceSummary;
}

export interface PertinaUsageByUser {
  user_id: string;
  user_email: string;
  user_name: string;
  credits_used: number;
  usage_count: number;
  first_used: string;
  last_used: string;
}

export interface PertinaTenantUsageSummary {
  total_users: number;
  total_usage_records: number;
  average_credits_per_user: number;
}

export interface PertinaTenantUsageResponse {
  tenant_id: string;
  tenant_name: string;
  total_credits: number;
  used_credits: number;
  unused_credits: number;
  usage_by_user: PertinaUsageByUser[];
  summary: PertinaTenantUsageSummary;
}

export interface PertinaAllUsageResponse {
  tenants: PertinaTenantUsageResponse[];
  total_tenants: number;
}

export interface IntegrationSenderIdRequestPayload {
  sender_id: string;
  use_case: string;
}

export interface IntegrationTenantCreateRequest {
  tenant_id: string;
  tenant_name: string;
  owner_email: string;
  owner_name: string;
  contact_phone: string;
  initial_credits?: number;
}

export interface IntegrationTenantAccount {
  id: string;
  tenant_id: string;
  tenant_name: string;
  owner_email: string;
  owner_name: string;
  contact_phone: string;
  credits_balance: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface IntegrationTenantCreditRequest {
  package_id?: string;
  credits?: number;
  payment_reference: string;
  payment_method: string;
  amount_paid?: number;
}

export interface IntegrationPaymentInitiationRequest {
  package_id: string;
  buyer_email: string;
  buyer_name: string;
  buyer_phone: string;
  mobile_money_provider: string;
}

export interface IntegrationCustomPaymentRequest {
  credits: number;
  buyer_email: string;
  buyer_name: string;
  buyer_phone: string;
  mobile_money_provider: string;
}

export interface IntegrationPricingRequest {
  credits: number;
}

export interface TemplateFilterParams {
  category?: string;
  language?: string;
  channel?: string;
  status?: string;
  search?: string;
  favorites_only?: boolean;
  approved_only?: boolean;
  page?: number;
  page_size?: number;
}

// Conversation Types
export interface Conversation {
  id: string;
  contact: Contact;
  status: "active" | "closed" | "archived";
  last_message_at?: string;
  message_count: number;
  created_at: string;
  updated_at: string;
}

// Message Types
export interface Message {
  id: string;
  conversation: string;
  direction: "in" | "out";
  provider: "whatsapp" | "sms";
  text?: string;
  status: "sent" | "delivered" | "read" | "failed";
  sent_at?: string;
  delivered_at?: string;
  read_at?: string;
  cost_micro?: number;
  created_at: string;
}

export interface SendMessageRequest {
  conversation_id: string;
  text: string;
  provider: "whatsapp" | "sms";
  template_id?: string;
}

// Campaign Types
export interface Campaign {
  id: string;
  name: string;
  description?: string;
  status: "draft" | "scheduled" | "running" | "completed" | "cancelled" | "paused";
  template?: Template;
  segment?: Segment;
  scheduled_at?: string;
  started_at?: string;
  completed_at?: string;
  total_recipients?: number;
  sent_count?: number;
  delivered_count?: number;
  failed_count?: number;
  created_at: string;
  updated_at: string;
}

export interface CreateCampaignRequest {
  name: string;
  description?: string;
  template_id: string;
  segment_id: string;
  scheduled_at?: string;
}

// Analytics Types
export interface AnalyticsOverview {
  total_messages: number;
  messages_today: number;
  active_conversations: number;
  total_contacts: number;
  delivery_rate: number;
  response_time_avg: number;
  top_templates: Array<{
    id: string;
    name: string;
    usage_count: number;
  }>;
  messages_by_provider: Record<string, number>;
}

// Sender Name Types
export interface SenderNameRequest {
  id: string;
  sender_name: string;
  use_case: string;
  supporting_documents: string[];
  supporting_documents_count: number;
  status: "pending" | "approved" | "rejected" | "requires_changes" | "verifying" | "awaiting_payment";
  admin_notes: string;
  reviewed_by: number | null;
  reviewed_by_name: string;
  reviewed_at: string | null;
  rejection_reason?: string;
  requires_changes?: boolean;
  change_details?: ChangeDetails;
  provider_request_id?: string;
  provider_response?: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  created_by: number;
  created_by_name: string;
  tenant?: string;
  sender_request_id?: string;
  sender_id_request?: { id?: string };
  data?: SenderNameRequest;
}

// Unified Sender Names Response (from /api/messaging/sender-ids/)
export interface ChangeDetails {
  reason: string;
  reviewed_by?: number | null;
  reviewed_at?: string | null;
  can_update?: boolean;
  update_url?: string;
  fields_to_update?: string[];
}

export interface UnifiedSenderName {
  id: string;
  sender_id: string;
  status: "active" | "inactive" | "pending" | "suspended" | "approved" | "rejected" | "requires_changes" | "verifying";
  created_at: string;
  source: "provider" | "SenderIDRequest" | "SMSSenderID";
  updated_at?: string;
  tenant_id?: string;
  tenant_name?: string;
  sample_content?: string;
  rejection_reason?: string;
  requires_changes?: boolean;
  change_details?: ChangeDetails;
}

export interface UnifiedSenderNamesResponse {
  success: boolean;
  count: number;
  data: UnifiedSenderName[];
}

export interface PaginatedSenderNamesResponse {
  success: boolean;
  count: number;
  page: number;
  page_size: number;
  total_pages: number;
  data: UnifiedSenderName[];
}

// Payment Types
export interface PaymentProgress {
  step: number;
  total_steps: number;
  current_step: string;
  next_step: string | null;
  completed_steps: string[];
  remaining_steps: string[];
  percentage?: number;
  status_color?: string;
  status_icon?: string;
}

export interface PaymentTransaction {
  id: string;
  tenant: string;
  user: string;
  zenopay_order_id: string;
  zenopay_reference?: string;
  zenopay_transid?: string;
  zenopay_channel?: string;
  zenopay_msisdn?: string;
  order_id: string;
  invoice_number: string;
  amount: number;
  currency: string;
  buyer_email: string;
  buyer_name: string;
  buyer_phone: string;
  payment_method: string;
  payment_reference?: string;
  status: string;
  webhook_url?: string;
  webhook_received: boolean;
  webhook_data?: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  completed_at?: string;
  failed_at?: string;
  metadata?: Record<string, unknown>;
  error_message?: string;
  progress?: PaymentProgress;
}

export interface PaymentInitiationRequest {
  package_id: string;
  buyer_email: string;
  buyer_name: string;
  buyer_phone: string;
  payment_method?: string;
}

export interface PaymentInitiationResponse {
  transaction_id: string;
  order_id: string;
  zenopay_order_id: string;
  invoice_number: string;
  amount: number;
  credits: number;
  status: string;
  payment_instructions: string;
  progress: PaymentProgress;
}

export interface PaymentStatusResponse {
  transaction_id: string;
  order_id: string;
  status: string;
  payment_status: string;
  amount: number;
  reference?: string;
  progress: PaymentProgress;
  updated_at: string;
}

export interface PaymentVerificationResponse {
  success: boolean;
  status: string;
  amount: number;
  transaction_reference?: string;
  message: string;
  last_checked: string;
}

export interface PaymentProgressResponse {
  transaction_id: string;
  order_id: string;
  invoice_number: string;
  amount: number;
  currency: string;
  status: string;
  payment_status: string;
  progress: PaymentProgress;
  purchase: {
    package_name: string;
    credits: number;
    unit_price: number;
  };
  created_at: string;
  updated_at: string;
  completed_at?: string;
}

export interface ActivePaymentsResponse {
  active_payments: Record<string, {
    transaction_id: string;
    order_id: string;
    invoice_number: string;
    amount: number;
    status: string;
    created_at: string;
    updated_at: string;
    timeout_in: number;
  }>;
  expired_payments: Array<{
    transaction_id: string;
    order_id: string;
    amount: number;
    reason: string;
  }>;
  count: number;
}

// SMS Billing Types
export interface SMSPackage {
  id: string;
  name: string;
  package_type: string;
  credits: number;
  price: string;
  unit_price: string;
  is_popular: boolean;
  is_active: boolean;
  features: string[];
  created_at: string;
  updated_at: string;
  savings_percentage?: number;
  subtitle?: string;
  description?: string;
}

export interface SMSBalance {
  id: string;
  credits: number;
  total_purchased: number;
  total_used: number;
  last_updated: string;
  created_at: string;
}

// WhatsApp Billing Types
export interface WhatsAppCreditBalance {
  credits: number;
  total_purchased: number;
  total_used: number;
  message?: string;
}

export interface Purchase {
  id: string;
  tenant: string;
  user: string;
  package: string;
  payment_transaction?: string;
  invoice_number: string;
  amount: string;
  credits: number;
  unit_price: string;
  payment_method: string;
  payment_method_display: string;
  payment_reference?: string;
  status: string;
  status_display: string;
  created_at: string;
  completed_at?: string;
  updated_at: string;
  package_name?: string;
}

export interface PurchaseHistoryQuery {
  status?: string;
  start_date?: string;
  end_date?: string;
  page?: number;
  page_size?: number;
}

export interface UsageStatistics {
  current_balance: number;
  total_usage: {
    credits: number;
    cost: number;
  };
  monthly_usage: {
    credits: number;
    cost: number;
  };
  weekly_usage: {
    credits: number;
    cost: number;
  };
}

// Subscription Types
export interface BillingPlan {
  id: string;
  name: string;
  plan_type: string;
  description: string;
  price: string;
  currency: string;
  billing_cycle: string;
  max_contacts: number;
  max_campaigns: number;
  max_sms_per_month: number;
  features: string[];
  is_active: boolean;
}

export interface Subscription {
  id: string;
  plan: string;
  plan_name: string;
  status: string;
  status_display: string;
  current_period_start: string;
  current_period_end: string;
  cancel_at_period_end: boolean;
  is_active: boolean;
  created_at: string;
}

export interface BillingOverview {
  subscription: {
    plan_id: string;
    plan_name: string;
    status: string;
    current_period_end: string;
    is_active: boolean;
  };
  usage: {
    total_credits: number;
    total_cost: number;
  };
}

export interface UsageRecord {
  id: string;
  credits_used: number;
  cost: string;
  created_at: string;
}

export interface CreateSenderNameRequest {
  sender_name?: string;
  requested_sender_id?: string;
  request_type?: string;
  sample_content?: string;
  use_case?: string;
  sender_name_purpose?: string;
  phone_number?: string;
  supporting_documents?: File[];
}

export interface UpdateSenderNameRequest {
  sender_name?: string;
  use_case?: string;
  sample_content?: string;
  supporting_documents?: File[];
  status?: string;
  admin_notes?: string;
}

export interface SenderNameStats {
  total_requests: number;
  pending_requests: number;
  approved_requests: number;
  rejected_requests: number;
  requires_changes_requests: number;
  my_requests: number;
  my_pending_requests: number;
}

export interface MobileMoneyProvider {
  code: string;
  name: string;
  description: string;
  icon: string;
  is_active: boolean;
  min_amount: number;
  max_amount: number;
}

export interface CustomSMSCalculation {
  credits: number;
  unit_price: number;
  total_price: number;
  active_tier: string;
  tier_min_credits: number;
  tier_max_credits: number;
  savings_percentage: number;
  pricing_tiers: Array<{
    name: string;
    min_credits: number;
    max_credits: number;
    unit_price: number;
    description: string;
  }>;
}

export interface SenderRequestPayment {
  order_id: string;
  amount: string;
  status: string;
  payment_url?: string;
}

export interface SenderRequestPaymentResponse {
  payment_required: boolean;
  sender_id_request?: SenderNameRequest;
  payment?: SenderRequestPayment;
  message?: string;
  data?: SenderRequestPaymentResponse;
}

// Legacy Billing Types (deprecated - use new comprehensive types above)

export interface Usage {
  messages_sent: number;
  messages_limit: number;
  contacts_count: number;
  contacts_limit: number;
  campaigns_count: number;
  campaigns_limit: number;
}

class ApiClient {
  private baseURL: string;
  private token: string | null = null;
  // De-duplicates identical GET requests that are in flight at the same time.
  // When several components mount and request the same endpoint at once (a common
  // side-effect of re-renders), they share one network round-trip instead of N.
  private inflightGets = new Map<string, Promise<ApiResponse<unknown>>>();

  // Single-flight token refresh: all concurrent 401 handlers share this one promise.
  private inflightRefresh: Promise<{ ok: boolean; access?: string; sessionExpired: boolean }> | null = null;

  constructor(baseURL: string) {
    this.baseURL = baseURL;
    this.token = localStorage.getItem('access_token');
  }

  setToken(token: string | null) {
    this.token = token;
    if (token) {
      localStorage.setItem('access_token', token);
    } else {
      localStorage.removeItem('access_token');
    }
  }

  getHeaders(includeContentType = true): Record<string, string> {
    const headers: Record<string, string> = {
      'Authorization': `Bearer ${this.token}`
    };

    if (includeContentType) {
      headers['Content-Type'] = 'application/json';
    }

    return headers;
  }

  private extractErrorMessage(data: unknown): string {
    if (!data) return 'An error occurred';
    if (typeof data === 'string') return data;

    // Check common DRF error fields
    const dataObj = data as Record<string, unknown>;

    // 1. Check if there's an 'errors' object (often contains field-specific details)
    // We check this FIRST because it has the most specific information
    if (dataObj.errors && typeof dataObj.errors === 'object' && !Array.isArray(dataObj.errors)) {
      const fieldErrors = dataObj.errors as Record<string, unknown>;
      const firstField = Object.values(fieldErrors)[0];
      if (Array.isArray(firstField) && firstField.length > 0) {
        return String(firstField[0]);
      } else if (typeof firstField === 'string') {
        return firstField;
      }
    }

    // 2. Check for message/detail/error at top level
    // We skip generic validation messages if possible
    const genericMessages = [
      'Some information is missing or invalid.',
      'Validation failed',
      'One or more validation errors occurred.',
      'Your message could not be sent due to provider issues.'
    ];

    // Priority: Specific detail > Specific message > Specific error
    if (dataObj.detail && typeof dataObj.detail === 'string' && !dataObj.detail.includes('object has no attribute')) return dataObj.detail;
    if (dataObj.message && typeof dataObj.message === 'string' && !genericMessages.includes(dataObj.message)) return dataObj.message;
    if (dataObj.error && typeof dataObj.error === 'string') return dataObj.error;

    // Special case for provider issues - if we have a generic message but a technical detail,
    // we might want the user hint instead for better UX, or the message itself
    if (dataObj.user_hint && typeof dataObj.user_hint === 'string') return dataObj.user_hint;
    if (dataObj.message && typeof dataObj.message === 'string') return dataObj.message;

    // 3. Handle non_field_errors which is common in Django
    if (Array.isArray(dataObj.non_field_errors) && dataObj.non_field_errors.length > 0) {
      return String(dataObj.non_field_errors[0]);
    }

    // 4. Handle general field errors: { "field_name": ["error message"] }
    // This is common for DRF when errors are at the root level
    if (typeof data === 'object') {
      const errorValues = Object.values(data as Record<string, unknown>);
      if (errorValues.length > 0) {
        // Find the first string or array of strings
        for (const value of errorValues) {
          if (Array.isArray(value) && value.length > 0) return String(value[0]);
          if (typeof value === 'string') return value;
        }
      }
    }

    // Fallback to generic message if it was the only thing available
    if (dataObj.message && typeof dataObj.message === 'string') return dataObj.message;

    return 'An error occurred';
  }

  async handleResponse<T = unknown>(response: Response): Promise<ApiResponse<T>> {
    // Handle empty responses (common for DELETE operations)
    if (response.status === 204 || response.headers.get('content-length') === '0') {
      return { success: true, data: null, message: 'Operation completed successfully', status: response.status };
    }

    // Check if response has content to parse
    const contentType = response.headers.get('content-type');
    if (!contentType || !contentType.includes('application/json')) {
      if (response.ok) {
        return { success: true, data: null, message: 'Operation completed successfully', status: response.status };
      } else {
        return {
          success: false,
          message: 'An error occurred',
          error: 'An error occurred',
          errors: null,
          status: response.status
        };
      }
    }

    try {
      const data = await response.json();

      if (response.ok) {
        return { success: true, data: data, message: data.message, status: response.status };
      } else {
        const errorMsg = this.extractErrorMessage(data);

        return {
          success: false,
          message: errorMsg,
          error: errorMsg,
          errors: data.errors || (typeof data === 'object' ? data : null),
          status: response.status
        };
      }
    } catch (jsonError) {
      // If JSON parsing fails but response is OK, consider it successful
      if (response.ok) {
        return { success: true, data: null, message: 'Operation completed successfully', status: response.status };
      } else {
        return {
          success: false,
          message: 'Failed to parse response',
          error: 'Failed to parse response',
          errors: null,
          status: response.status
        };
      }
    }
  }

  /** Authenticated call for newer feature clients (token refresh and error handling stay in one place). */
  call<T>(endpoint: string, options: RequestInit = {}): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, options);
  }

  private request<T>(
    endpoint: string,
    options: RequestInit = {},
    timeoutMs: number = 30000 // Default 30 second timeout
  ): Promise<ApiResponse<T>> {
    // Only GETs are safe to de-duplicate (idempotent, no side effects). Mutations
    // (POST/PUT/PATCH/DELETE) always run on their own.
    const method = (options.method || 'GET').toUpperCase();
    if (method !== 'GET') {
      return this._request<T>(endpoint, options, timeoutMs);
    }
    const token = localStorage.getItem('access_token') || this.token || '';
    const key = `${endpoint}::${token}`;
    const existing = this.inflightGets.get(key);
    if (existing) return existing as Promise<ApiResponse<T>>;
    const p = this._request<T>(endpoint, options, timeoutMs).finally(() => {
      this.inflightGets.delete(key);
    });
    this.inflightGets.set(key, p as Promise<ApiResponse<unknown>>);
    return p;
  }

  private async _request<T>(
    endpoint: string,
    options: RequestInit = {},
    timeoutMs: number = 30000 // Default 30 second timeout
  ): Promise<ApiResponse<T>> {
    const url = `${this.baseURL}${endpoint}`;

    // Get current token from storage (in case it was updated elsewhere)
    const currentToken = localStorage.getItem('access_token') || this.token;

    const config: RequestInit = {
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
      },
      ...options,
    };

    // Always include Authorization header if token exists
    if (currentToken) {
      config.headers = {
        ...config.headers,
        'Authorization': `Bearer ${currentToken}`,
      };
    }

    try {
      // Create abort controller for timeout
      const abortController = new AbortController();
      const timeoutId = setTimeout(() => abortController.abort(), timeoutMs);

      config.signal = abortController.signal;

      let response: Response;
      try {
        response = await fetch(url, config);
        clearTimeout(timeoutId);
      } catch (fetchError) {
        clearTimeout(timeoutId);
        if (fetchError instanceof Error && fetchError.name === 'AbortError') {
          return {
            error: `Request timeout - please check your connection`,
            status: 0,
            success: false,
          };
        }
        throw fetchError;
      }

      // Log error responses for debugging (without exposing full URL)
      // Skip logging for login 400 errors (expected for unverified accounts requiring SMS activation)
      const isLoginActivationFlow = endpoint.includes('/auth/login/') && response.status === 400;
      if (!response.ok && !isLoginActivationFlow) {
        logger.error('API request failed', { status: response.status, method: config.method || 'GET' });
      }

      // A 204 (or any other empty body, e.g. some DELETE responses) has
      // nothing for response.json() to parse — calling it unconditionally
      // throws a SyntaxError that lands in the catch below and gets
      // reported as a network failure, even though the request succeeded.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let data: any = null;
      if (response.status !== 204) {
        const text = await response.text();
        data = text ? JSON.parse(text) : null;
      }

      // Log error response data for debugging
      // Skip logging for login 400 errors (expected for unverified accounts requiring SMS activation)
      if (!response.ok && !isLoginActivationFlow) {
        logger.error('API error response received');
      }

      // Handle authentication errors with token refresh.
      // 401 only: a 403 means "authenticated but not allowed" — a new access token
      // cannot change that, and treating 403 as an expired session sent people
      // through a pointless refresh (and, on any hiccup, a logout) for screens
      // they merely lacked a permission for. 403s fall through to the plain
      // error handling below and reach the caller unchanged.
      if (response.status === 401) {
        // Sign-in / sign-up refusals (wrong password, or "not a member of this organization" on a
        // white-label address) are answers for the form to show, not an expired session to refresh.
        if (endpoint.includes('/auth/login/') || endpoint.includes('/auth/register/')) {
          return {
            data: data,
            error: this.extractErrorMessage(data),
            status: response.status,
            success: false,
            errors: data?.errors || data,
          };
        }
        const refreshToken = localStorage.getItem('refresh_token');
        const hasAccessToken = !!currentToken;

        // If no access token exists and endpoint requires auth, emit authentication error immediately
        if (!hasAccessToken && !endpoint.includes('/auth/login/') && !endpoint.includes('/auth/register/')) {
          const errorMsg = this.extractErrorMessage(data);
          emitAuthenticationError('no-token');
          return {
            data: data,
            error: errorMsg || 'Authentication required',
            status: response.status,
            success: false,
            errors: data?.errors || data,
          };
        }

        if (refreshToken && !endpoint.includes('/auth/token/refresh/')) {
          logger.debug('Token expired, attempting refresh');
          // Single-flight: concurrent 401s share ONE refresh round-trip. The helper
          // persists the new access token AND the rotated refresh token before any
          // retry runs, so parallel retries never re-send a stale/blacklisted token.
          const refreshOutcome = await this.refreshAccessToken();
          if (refreshOutcome.ok && refreshOutcome.access) {
            // Retry the original request with the fresh access token.
            config.headers = {
              ...config.headers,
              'Authorization': `Bearer ${refreshOutcome.access}`,
            };

            // Create abort controller for retry timeout
            const retryAbortController = new AbortController();
            const retryTimeoutId = setTimeout(() => retryAbortController.abort(), timeoutMs);
            config.signal = retryAbortController.signal;

            let retryResponse: Response;
            try {
              retryResponse = await fetch(url, config);
              clearTimeout(retryTimeoutId);
            } catch (retryFetchError) {
              clearTimeout(retryTimeoutId);
              if (retryFetchError instanceof Error && retryFetchError.name === 'AbortError') {
                return {
                  error: `Request timeout - please check your connection`,
                  status: 0,
                  success: false,
                };
              }
              throw retryFetchError;
            }

            const retryData = await retryResponse.json();

            if (!retryResponse.ok) {
              const errorMsg = this.extractErrorMessage(retryData);
              return {
                data: retryData,
                error: errorMsg,
                status: retryResponse.status,
                success: false,
                errors: retryData?.errors || retryData,
              };
            }

            // Handle backend response format for retry
            if (retryData && typeof retryData === 'object' && 'success' in retryData) {
              return {
                data: retryData.data,
                status: retryResponse.status,
                success: retryData.success,
                message: retryData.message,
                error: retryData.success ? undefined : (retryData.message || retryData.error),
              };
            }

            return {
              data: retryData,
              status: retryResponse.status,
              success: true,
            };
          } else if (refreshOutcome.sessionExpired) {
            // The refresh endpoint itself refused the token (400/401): the session
            // really is over. Clear tokens and send the user to sign in.
            logger.debug('Token refresh failed');
            localStorage.removeItem('access_token');
            localStorage.removeItem('refresh_token');
            this.setToken(null);
            const errorMsg = this.extractErrorMessage(data);
            emitAuthenticationError('token-expired');
            return {
              data: data,
              error: errorMsg || 'Session expired. Please login again.',
              status: response.status,
              success: false,
              errors: data?.errors || data,
            };
          } else {
            // The refresh endpoint was unreachable or broken (network error, timeout,
            // 5xx): fail THIS request but KEEP the tokens — the session is not over,
            // the next request retries the refresh once connectivity/server recovers.
            logger.debug('Token refresh unavailable (network/server error); keeping session');
            const errorMsg = this.extractErrorMessage(data);
            return {
              data: data,
              error: errorMsg || 'Could not refresh the session - please check your connection and try again.',
              status: response.status,
              success: false,
              errors: data?.errors || data,
            };
          }
        } else {
          // No refresh token available, authentication has failed
          localStorage.removeItem('access_token');
          localStorage.removeItem('refresh_token');
          this.setToken(null);
          const errorMsg = this.extractErrorMessage(data);
          emitAuthenticationError('invalid-token');
          return {
            data: data,
            error: errorMsg || 'Authentication required',
            status: response.status,
            success: false,
            errors: data?.errors || data,
          };
        }
      }

      if (!response.ok) {
        const errorMsg = this.extractErrorMessage(data);

        // Check if this error message indicates authentication is needed.
        // Never for a 403: that is "signed in but not allowed" (plan/permission
        // gates all over the app rely on receiving it) — clearing tokens for it
        // would turn every permission refusal into a logout.
        if (response.status !== 403 && isAuthenticationError(response.status, data, errorMsg)) {
          // Clear tokens and emit authentication error
          localStorage.removeItem('access_token');
          localStorage.removeItem('refresh_token');
          this.setToken(null);
          emitAuthenticationError('unauthorized');
        }

        return {
          data: data,
          message: errorMsg,
          error: errorMsg,
          status: response.status,
          success: false,
          errors: data?.errors || data,
        };
      }

      // Handle backend response format: { "success": true, "data": {...} }
      // OR: { "success": true, "tokens": {...}, "user": {...} } (for verify-code endpoint)
      if (data && typeof data === 'object' && 'success' in data) {
        // Check if data has nested 'data' field (standard format)
        // OR if it has 'tokens' and 'user' at root level (verify-code format)
        if (data.data) {
          return {
            data: data.data,
            status: response.status,
            success: data.success,
            message: data.message,
            error: data.success ? undefined : (data.message || data.error),
          };
        } else {
          // Response has success:true but data is at root level (e.g., verify-code endpoint)
          return {
            data: data, // Return the whole response as data since tokens/user are at root
            status: response.status,
            success: data.success,
            message: data.message,
            error: data.success ? undefined : (data.message || data.error),
          };
        }
      }

      return {
        data: data,
        status: response.status,
        success: true,
      };
    } catch (error) {
      return {
        error: error instanceof Error ? error.message : 'Network error',
        status: 0,
        success: false,
      };
    }
  }

  // =============================================
  // AUTHENTICATION ENDPOINTS
  // =============================================

  async login(credentials: LoginRequest): Promise<ApiResponse<LoginResponse>> {
    // rememberMe is a client-side concern only; don't forward it to the backend.
    const { email, password, recaptchaToken, invitationToken } = credentials;
    return this.request<LoginResponse>('/auth/login/', {
      method: 'POST',
      body: JSON.stringify({
        email,
        password,
        recaptcha_token: recaptchaToken || "",
        ...(invitationToken ? { invitation_token: invitationToken } : {}),
      }),
    });
  }

  async verifyLoginOTP(challengeId: string, code: string, invitationToken?: string): Promise<ApiResponse<LoginResponse>> {
    return this.request<LoginResponse>('/auth/login/verify-otp/', {
      method: 'POST',
      body: JSON.stringify({
        challenge_id: challengeId,
        code,
        ...(invitationToken ? { invitation_token: invitationToken } : {}),
      }),
    });
  }

  /** The signed-in person's own email-code sign-in setting. Raw status and body. */
  async emailTwoFactor(body?: { enabled: boolean; password: string } | { action: 'send_code' } | { action: 'confirm_code'; challenge_id: string; code: string }): Promise<{ status: number; data: Record<string, any> }> {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/two-factor/`, {
        method: body ? 'POST' : 'GET',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('access_token') || ''}` },
        body: body ? JSON.stringify(body) : undefined,
      });
      return { status: res.status, data: await res.json().catch(() => ({})) };
    } catch {
      return { status: 0, data: {} };
    }
  }

  /** First-time account verification (phone number + code by SMS and email). Raw status and body, like the 2FA step. */
  async verificationRequest(path: 'start' | 'verify', body: Record<string, unknown>): Promise<{ status: number; data: Record<string, any> }> {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/verification/${path}/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      return { status: res.status, data: await res.json().catch(() => ({})) };
    } catch {
      return { status: 0, data: {} };
    }
  }

  /** Second sign-in step, returning the raw status and body (the code screen needs `reason` and `retry_after`). */
  async twoFactorRequest(path: 'verify-otp' | 'resend-otp', body: Record<string, unknown>): Promise<{ status: number; data: Record<string, any> }> {
    try {
      const res = await fetch(`${API_BASE_URL}/auth/login/${path}/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      return { status: res.status, data };
    } catch {
      return { status: 0, data: {} };
    }
  }

  /** Public: what the invitation page may show before sign-in (organization, role, portal). */
  async getInvitationInfo(token: string): Promise<InvitationInfo> {
    try {
      const res = await fetch(`${API_BASE_URL}/tenants/invite/${encodeURIComponent(token)}/`);
      return (await res.json()) as InvitationInfo;
    } catch {
      return { valid: false, reason: 'invalid' };
    }
  }

  /** First-time setup for someone invited by email who has no account yet: their name and a password. Signing in and joining come next. */
  async setupInvitedAccount(token: string, details: { first_name: string; last_name: string; password: string; confirm_password: string }): Promise<{ success: boolean; email?: string; code?: string; error?: string }> {
    try {
      const res = await fetch(`${API_BASE_URL}/tenants/invite/${encodeURIComponent(token)}/setup/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(details),
      });
      const body = (await res.json().catch(() => ({}))) as { success?: boolean; email?: string; code?: string; error?: string };
      return res.ok ? { success: true, email: body.email } : { success: false, code: body.code, error: body.error };
    } catch {
      return { success: false, error: 'Could not reach the server. Check your connection and try again.' };
    }
  }

  /** Accept the invitation for the signed-in account; the backend decides if it is theirs. */
  async acceptInvitation(token: string): Promise<ApiResponse<{ message: string; role: string; portal_host?: string | null; tenant: { id: string; name: string } }> & { code?: string; email_hint?: string }> {
    const res = await this.request<{ message: string; role: string; portal_host?: string | null; tenant: { id: string; name: string } }>(
      `/tenants/invite/${encodeURIComponent(token)}/accept/`,
      { method: 'POST' },
    );
    const body = (res.data ?? res.errors ?? {}) as { code?: string; email_hint?: string };
    return { ...res, code: body.code, email_hint: body.email_hint };
  }

  async register(userData: RegisterRequest): Promise<ApiResponse<RegisterResponse>> {
    return this.request<RegisterResponse>('/auth/register/', {
      method: 'POST',
      body: JSON.stringify(userData),
    });
  }

  async verifyEmail(token: string): Promise<ApiResponse<{ message: string; user: User; tokens: AuthTokens }>> {
    return this.request<{ message: string; user: User; tokens: AuthTokens }>('/auth/verify-email/', {
      method: 'POST',
      body: JSON.stringify({ token }),
    });
  }

  async resendActivation(email: string): Promise<ApiResponse<{ message: string }>> {
    return this.request<{ message: string }>('/auth/resend-activation/', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  }

  // Phone Verification
  async sendPhoneVerification(phone?: string): Promise<ApiResponse<{ message: string; phone_number?: string }>> {
    const body: { phone_number?: string } = {};
    if (phone && phone.trim()) {
      body.phone_number = phone.trim();
    }
    return this.request<{ message: string; phone_number?: string }>(API_CONFIG.ENDPOINTS.AUTH.SMS.SEND_CODE, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  async verifyPhoneCode(phone: string | undefined, code: string): Promise<ApiResponse<{ message: string; access?: string; refresh?: string; user?: User }>> {
    const body: { phone_number?: string; code: string; verification_code: string } = {
      code,
      verification_code: code,
    };
    if (phone && phone.trim()) {
      body.phone_number = phone.trim();
    }
    return this.request<{ message: string; access?: string; refresh?: string; user?: User }>(API_CONFIG.ENDPOINTS.AUTH.SMS.VERIFY_CODE, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  // With ROTATE_REFRESH_TOKENS the backend answers with a NEW refresh token too;
  // callers must persist it or the next refresh re-sends a blacklisted/stale one.
  async refreshToken(refreshToken: string): Promise<ApiResponse<{ access: string; refresh?: string }>> {
    return this.request<{ access: string; refresh?: string }>('/auth/token/refresh/', {
      method: 'POST',
      body: JSON.stringify({ refresh: refreshToken }),
    });
  }

  /**
   * Single-flight token refresh shared by every caller (the 401 retry inside
   * `_request`, AuthContext, voiceApi, the call-center socket): when N requests
   * hit 401 at once they share ONE refresh round-trip instead of racing N,
   * where every racer after the first re-sent an already-rotated (blacklisted)
   * refresh token and logged the user out.
   *
   * Semantics:
   *  - on success the new access token AND the rotated refresh token (when the
   *    backend sends one) are persisted before anyone retries;
   *  - `sessionExpired` is true ONLY when the refresh endpoint itself answered
   *    400/401 (the session is really over). A network error / timeout / 5xx
   *    returns ok:false, sessionExpired:false — the caller must fail its own
   *    request WITHOUT clearing tokens, so a flaky connection never logs out.
   */
  async refreshAccessToken(): Promise<{ ok: boolean; access?: string; sessionExpired: boolean }> {
    if (this.inflightRefresh) return this.inflightRefresh;
    const p = this.performTokenRefresh().finally(() => {
      this.inflightRefresh = null;
    });
    this.inflightRefresh = p;
    return p;
  }

  private async performTokenRefresh(): Promise<{ ok: boolean; access?: string; sessionExpired: boolean }> {
    try {
      const storedRefresh = localStorage.getItem('refresh_token');
      if (!storedRefresh) {
        return { ok: false, sessionExpired: true };
      }
      const response = await this.refreshToken(storedRefresh);
      if (response.success && response.data?.access) {
        this.setToken(response.data.access);
        if (response.data.refresh) {
          localStorage.setItem('refresh_token', response.data.refresh);
        }
        return { ok: true, access: response.data.access, sessionExpired: false };
      }
      // Only a definitive refusal from the refresh endpoint ends the session.
      // status 0 (network/timeout) or >=500 is a transient failure: keep tokens.
      const sessionExpired = response.status === 400 || response.status === 401;
      return { ok: false, sessionExpired };
    } catch {
      // Unexpected local failure — treat like a network error, never log out for it.
      return { ok: false, sessionExpired: false };
    }
  }

  async getProfile(): Promise<ApiResponse<User>> {
    return this.request<User>(API_CONFIG.ENDPOINTS.AUTH.PROFILE);
  }

  async setOAuthPhone(phone_number: string): Promise<ApiResponse<{ phone_number: string }>> {
    return this.request<{ phone_number: string }>('/auth/oauth/phone/', {
      method: 'POST',
      body: JSON.stringify({ phone_number }),
    });
  }

  async updateProfile(userData: Partial<User>): Promise<ApiResponse<User>> {
    return this.request<User>(API_CONFIG.ENDPOINTS.AUTH.PROFILE, {
      method: 'PUT',
      body: JSON.stringify(userData),
    });
  }

  // User Preferences Management
  async getPreferences(): Promise<ApiResponse<{
    language: string;
    timezone: string;
    date_format: string;
    time_format: string;
    theme: string;
  }>> {
    return this.request(API_CONFIG.ENDPOINTS.AUTH.SETTINGS.PREFERENCES);
  }

  async updatePreferences(preferences: {
    language?: string;
    timezone?: string;
    date_format?: string;
    time_format?: string;
    theme?: string;
  }): Promise<ApiResponse<{
    language: string;
    timezone: string;
    date_format: string;
    time_format: string;
    theme: string;
  }>> {
    return this.request(API_CONFIG.ENDPOINTS.AUTH.SETTINGS.PREFERENCES, {
      method: 'PUT',
      body: JSON.stringify(preferences),
    });
  }

  // Notification Settings Management
  async getNotificationSettings(): Promise<ApiResponse<{
    email_notifications: boolean;
    sms_notifications: boolean;
    push_notifications: boolean;
    marketing_emails: boolean;
    notification_frequency: string;
  }>> {
    return this.request(API_CONFIG.ENDPOINTS.AUTH.SETTINGS.NOTIFICATIONS);
  }

  async updateNotificationSettings(settings: {
    email_notifications?: boolean;
    sms_notifications?: boolean;
    push_notifications?: boolean;
    marketing_emails?: boolean;
  }): Promise<ApiResponse<{
    email_notifications: boolean;
    sms_notifications: boolean;
    push_notifications: boolean;
    marketing_emails: boolean;
    notification_frequency: string;
  }>> {
    return this.request(API_CONFIG.ENDPOINTS.AUTH.SETTINGS.NOTIFICATIONS, {
      method: 'PUT',
      body: JSON.stringify(settings),
    });
  }

  // API Settings Management
  async getAPISettings(): Promise<ApiResponse<{
    api_account: {
      id: string;
      account_id: string;
      name: string;
      status: string;
      is_active: boolean;
      created_at: string;
    };
    api_keys: Array<{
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
    }>;
    webhooks: Array<{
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
    }>;
    last_updated: string;
  }>> {
    return this.request(API_CONFIG.ENDPOINTS.AUTH.SETTINGS.API);
  }

  async createAPIKey(data: {
    key_name: string;
    permissions: Record<string, string[]>;
    expires_at?: string | null;
  }): Promise<ApiResponse<{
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
  }>> {
    return this.request(API_CONFIG.ENDPOINTS.AUTH.SETTINGS.KEYS.CREATE, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async revokeAPIKey(keyId: string): Promise<ApiResponse<{
    id: string;
    status: string;
    is_active: boolean;
  }>> {
    return this.request(API_CONFIG.ENDPOINTS.AUTH.SETTINGS.KEYS.REVOKE(keyId), {
      method: 'POST',
    });
  }

  async regenerateAPIKey(keyId: string): Promise<ApiResponse<{
    id: string;
    key_name: string;
    api_key: string;
    secret_key: string;
    status: string;
    permissions: Record<string, string[]>;
    last_used: string | null;
    expires_at: string | null;
    updated_at: string;
  }>> {
    return this.request(API_CONFIG.ENDPOINTS.AUTH.SETTINGS.KEYS.REGENERATE(keyId), {
      method: 'POST',
    });
  }

  async revealApiKey(keyId: string): Promise<ApiResponse<{
    id: string;
    api_key: string;
    secret_key: string;
  }>> {
    return this.request(API_CONFIG.ENDPOINTS.AUTH.SETTINGS.KEYS.REVEAL(keyId), {
      method: 'POST',
    });
  }

  // New API Key Management (matching backend docs)
  async generateApiKey(keyData: { name: string; permissions?: string[] }): Promise<ApiResponse<{
    id: string;
    api_key: string;
    secret_key: string;
    key_name: string;
  }>> {
    return this.request(API_CONFIG.ENDPOINTS.AUTH.API_KEY_GENERATE, {
      method: 'POST',
      body: JSON.stringify(keyData),
    });
  }

  async listApiKeys(): Promise<ApiResponse<Array<{
    key_id: string;
    name: string;
    created_at: string;
    expires_at?: string;
    last_used?: string;
  }>>> {
    return this.request(API_CONFIG.ENDPOINTS.AUTH.SETTINGS.API_KEYS);
  }

  async revokeApiKey(keyId: string): Promise<ApiResponse<{ message: string }>> {
    return this.request(API_CONFIG.ENDPOINTS.AUTH.API_KEY_REVOKE, {
      method: 'POST',
      body: JSON.stringify({ key_id: keyId }),
    });
  }

  // Two-Factor Authentication
  async enableTwoFactor(phone: string): Promise<ApiResponse<{ message: string }>> {
    return this.request(API_CONFIG.ENDPOINTS.AUTH.SECURITY.TWO_FACTOR_ENABLE, {
      method: 'POST',
      body: JSON.stringify({ phone }),
    });
  }

  async disableTwoFactor(): Promise<ApiResponse<{ message: string }>> {
    return this.request(API_CONFIG.ENDPOINTS.AUTH.SECURITY.TWO_FACTOR_DISABLE, {
      method: 'POST',
    });
  }

  async createWebhook(data: {
    url: string;
    events: string[];
    is_active?: boolean;
  }): Promise<ApiResponse<{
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
  }>> {
    return this.request(API_CONFIG.ENDPOINTS.AUTH.SETTINGS.WEBHOOKS.CREATE, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async toggleWebhook(webhookId: string): Promise<ApiResponse<{
    id: string;
    is_active: boolean;
  }>> {
    return this.request(API_CONFIG.ENDPOINTS.AUTH.SETTINGS.WEBHOOKS.TOGGLE(webhookId), {
      method: 'POST',
    });
  }

  async deleteWebhook(webhookId: string): Promise<ApiResponse<null>> {
    return this.request(API_CONFIG.ENDPOINTS.AUTH.SETTINGS.WEBHOOKS.DELETE(webhookId), {
      method: 'DELETE',
    });
  }

  /** Change password with the full server-side validators; field errors come back in `errors`. */
  async changePasswordConfirmed(data: {
    old_password: string;
    new_password: string;
    new_password_confirm: string;
  }): Promise<ApiResponse<{ message: string }>> {
    return this.request('/auth/password/change/', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async changePassword(data: { old_password?: string; new_password: string }): Promise<ApiResponse> {
    return this.request('/auth/password/change/', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async requestPasswordReset(email: string): Promise<ApiResponse> {
    return this.request('/api/accounts/forgot-password/', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  }

  async resetPassword(token: string, newPassword: string): Promise<ApiResponse> {
    // baseURL already ends in /api and accounts/urls.py is mounted under api/auth/:
    // the old '/api/accounts/password/reset/confirm/' string produced a 404
    // (/api/api/accounts/...). Real route: /api/auth/password/reset/confirm/.
    return this.request(API_CONFIG.ENDPOINTS.AUTH.PASSWORD_RESET_CONFIRM, {
      method: 'POST',
      body: JSON.stringify({
        token: token,
        new_password: newPassword
      }),
    });
  }


  async activateAccount(code: string): Promise<ApiResponse> {
    // Note: This endpoint returns HTML, not JSON
    // We need to handle the response differently
    const url = `${this.baseURL}${API_CONFIG.ENDPOINTS.AUTH.ACTIVATE_ACCOUNT(code)}`;

    const config: RequestInit = {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      },
    };

    // Add token if available (though activation might not require it)
    if (this.token) {
      config.headers = {
        ...config.headers,
        Authorization: `Bearer ${this.token}`,
      };
    }

    try {
      const response = await fetch(url, config);

      // For activation endpoint, we check status code
      // 200 = success, 400 = invalid/expired code
      if (response.ok) {
        // Try to parse as text (HTML response)
        const text = await response.text();
        return {
          status: response.status,
          success: true,
          data: { message: 'Account activated successfully' },
        };
      } else {
        // Error response - try to parse as JSON first, then text
        let errorMessage = 'Invalid or expired verification code';
        try {
          const errorData = await response.json();
          errorMessage = errorData.error || errorData.message || errorMessage;
        } catch {
          // If JSON parsing fails, read as text
          const errorText = await response.text();
          // Try to extract error message from HTML if possible
          errorMessage = errorText || errorMessage;
        }

        return {
          status: response.status,
          success: false,
          error: errorMessage,
        };
      }
    } catch (error) {
      return {
        status: 500,
        success: false,
        error: error instanceof Error ? error.message : 'Activation request failed',
      };
    }
  }

  async resendActivationEmail(email?: string, phoneNumber?: string): Promise<ApiResponse<{ message: string; phone_number?: string }>> {
    const body: { email?: string; phone_number?: string } = {};
    if (email) body.email = email;
    if (phoneNumber) body.phone_number = phoneNumber;

    return this.request<{ message: string; phone_number?: string }>(API_CONFIG.ENDPOINTS.AUTH.RESEND_ACTIVATION, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  async verifySMSCode(phoneNumber: string | undefined, code: string): Promise<ApiResponse<{
    success: boolean;
    message: string;
    phone_verified?: boolean;
    account_activated?: boolean;
    is_verified?: boolean;
    is_active?: boolean;
    access?: string;
    refresh?: string;
    tokens?: AuthTokens;
    user?: User;
  }>> {
    const body: { phone_number?: string; code: string; verification_code: string } = {
      code,
      verification_code: code,
    };

    if (phoneNumber && phoneNumber.trim()) {
      body.phone_number = phoneNumber.trim();
    }

    return this.request<{
      success: boolean;
      message: string;
      phone_verified?: boolean;
      account_activated?: boolean;
      is_verified?: boolean;
      is_active?: boolean;
      access?: string;
      refresh?: string;
      tokens?: AuthTokens;
      user?: User;
    }>(API_CONFIG.ENDPOINTS.AUTH.SMS.VERIFY_CODE, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }


  async logout(): Promise<ApiResponse> {
    const refreshToken = localStorage.getItem('refresh_token');
    if (refreshToken) {
      await this.request('/auth/logout/', {
        method: 'POST',
        body: JSON.stringify({ refresh: refreshToken }),
      });
    }

    this.setToken(null);
    localStorage.removeItem('refresh_token');
    return { status: 200, success: true };
  }

  // =============================================
  // PARTINA PARTNER REQUEST ENDPOINTS
  // =============================================

  async requestPartina(message: string): Promise<ApiResponse<{
    success: boolean;
    message: string;
  }>> {
    return this.request<{ success: boolean; message: string }>('/auth/request-partina/', {
      method: 'POST',
      body: JSON.stringify({ message }),
    });
  }

  // =============================================
  // TENANT MANAGEMENT ENDPOINTS - Updated to match backend API
  // =============================================

  async getTenants(): Promise<ApiResponse<{
    results: Tenant[];
  }>> {
    return this.request<{ results: Tenant[] }>('/tenants/');
  }

  async createTenant(tenantData: CreateTenantRequest): Promise<ApiResponse<Tenant>> {
    return this.request<Tenant>('/tenants/', {
      method: 'POST',
      body: JSON.stringify(tenantData),
    });
  }

  async getTenant(tenantId: string): Promise<ApiResponse<Tenant>> {
    return this.request<Tenant>(`/tenants/${tenantId}/`);
  }

  async updateTenant(tenantId: string, tenantData: Partial<CreateTenantRequest>): Promise<ApiResponse<Tenant>> {
    return this.request<Tenant>(`/tenants/${tenantId}/`, {
      method: 'PUT',
      body: JSON.stringify(tenantData),
    });
  }

  async switchTenant(tenantId: string): Promise<ApiResponse<{
    message: string;
    tenant: {
      id: string;
      name: string;
    };
  }>> {
    return this.request<{
      message: string;
      tenant: {
        id: string;
        name: string;
      };
    }>('/tenants/switch/', {
      method: 'POST',
      body: JSON.stringify({ tenant_id: tenantId }),
    });
  }

  // =============================================
  // CALL-CENTER AGENT ACCOUNTS (owner/admin provisioned logins)
  // =============================================

  async createAgentAccount(tenantId: string, body: {
    email: string;
    first_name: string;
    last_name: string;
    phone_number?: string;
    role: 'agent' | 'supervisor';
    temporary_password?: string;
  }): Promise<ApiResponse<{
    user_id: number;
    membership_id: string;
    email: string;
    role: string;
    temporary_password: string;
    must_change_password: boolean;
    /** True when the email already had an account: an invitation was sent instead of a new login. */
    existing_user?: boolean;
    detail?: string;
  }>> {
    return this.request(`/tenants/${tenantId}/call-center/agents/`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  async resetAgentPassword(tenantId: string, userId: number): Promise<ApiResponse<{
    user_id: number;
    temporary_password: string;
  }>> {
    return this.request(`/tenants/${tenantId}/call-center/agents/${userId}/reset-password/`, { method: 'POST' });
  }

  async setAgentAccountEnabled(tenantId: string, userId: number, enabled: boolean): Promise<ApiResponse<{
    user_id: number;
    status: string;
    login_active: boolean;
  }>> {
    return this.request(`/tenants/${tenantId}/call-center/agents/${userId}/${enabled ? 'enable' : 'disable'}/`, {
      method: 'POST',
    });
  }

  /** Remove an agent's login from this organization (the account is deleted when it belongs only here). */
  async removeAgentAccount(tenantId: string, userId: number): Promise<ApiResponse<{ user_id: number; status: string; account_deleted: boolean }>> {
    return this.request(`/tenants/${tenantId}/call-center/agents/${userId}/remove/`, { method: 'POST' });
  }

  async changeAgentAccountRole(tenantId: string, userId: number, role: 'agent' | 'supervisor'): Promise<ApiResponse<{
    user_id: number;
    role: string;
  }>> {
    return this.request(`/tenants/${tenantId}/call-center/agents/${userId}/role/`, {
      method: 'POST',
      body: JSON.stringify({ role }),
    });
  }

  // ── Call-center packages & invitations (main backend) ──────────────────
  async getCallCenterSubscription(): Promise<ApiResponse<{ current: unknown | null; pending: unknown | null }>> {
    return this.request('/billing/call-center/subscription/');
  }

  async requestCallCenterPlan(plan: string): Promise<ApiResponse<unknown>> {
    return this.request('/billing/call-center/subscription/', { method: 'POST', body: JSON.stringify({ plan }) });
  }

  /** Invite someone by email as an agent/supervisor; they get a link, set their own password and join. */
  async inviteCallCenterMember(tenantId: string, email: string, role: 'agent' | 'supervisor'): Promise<ApiResponse<unknown>> {
    return this.request(`/tenants/${tenantId}/team/invite/`, { method: 'POST', body: JSON.stringify({ email, role }) });
  }

  /** Owner/admin: give the organization a proper name. */
  async renameOrganization(tenantId: string, name: string): Promise<ApiResponse<{ id: string; name: string }>> {
    return this.request<{ id: string; name: string }>(`/tenants/${tenantId}/rename/`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    });
  }

  // ── White-label branding & domains (owner/admin of the organization) ──
  async getBrandingState(tenantId: string): Promise<ApiResponse<BrandingState>> {
    return this.request<BrandingState>(`/tenants/${tenantId}/branding/`);
  }
  async updateBranding(tenantId: string, body: Partial<BrandingConfig>): Promise<ApiResponse<BrandingState>> {
    return this.request<BrandingState>(`/tenants/${tenantId}/branding/`, { method: 'PATCH', body: JSON.stringify(body) });
  }
  async uploadBrandingAsset(tenantId: string, kind: 'logo' | 'favicon', file: File): Promise<ApiResponse<BrandingState>> {
    const formData = new FormData();
    formData.append('file', file);
    return this.request<BrandingState>(`/tenants/${tenantId}/branding/assets/${kind}/`, {
      method: 'POST',
      headers: {}, // Don't set Content-Type for FormData
      body: formData,
    });
  }
  async publishBranding(tenantId: string): Promise<ApiResponse<BrandingState>> {
    return this.request<BrandingState>(`/tenants/${tenantId}/branding/publish/`, { method: 'POST' });
  }
  async resetBranding(tenantId: string): Promise<ApiResponse<BrandingState>> {
    return this.request<BrandingState>(`/tenants/${tenantId}/branding/reset/`, { method: 'POST' });
  }
  async setSubdomain(tenantId: string, subdomain: string): Promise<ApiResponse<BrandingState>> {
    return this.request<BrandingState>(`/tenants/${tenantId}/domains/subdomain/`, { method: 'POST', body: JSON.stringify({ subdomain }) });
  }
  async addCustomDomain(tenantId: string, domain: string): Promise<ApiResponse<BrandingState>> {
    return this.request<BrandingState>(`/tenants/${tenantId}/domains/custom/`, { method: 'POST', body: JSON.stringify({ domain }) });
  }
  async verifyCustomDomain(tenantId: string, domainId: string): Promise<ApiResponse<BrandingState & { verification: { verified: boolean; message: string; routing_ok?: boolean; routing_message?: string } }>> {
    return this.request(`/tenants/${tenantId}/domains/${domainId}/verify/`, { method: 'POST' });
  }
  async removeDomain(tenantId: string, domainId: string): Promise<ApiResponse<BrandingState>> {
    return this.request<BrandingState>(`/tenants/${tenantId}/domains/${domainId}/remove/`, { method: 'POST' });
  }
  /** Public (no login): branding for the host the visitor is on. */
  async getPublicBranding(host: string): Promise<PublicBranding> {
    try {
      const res = await fetch(`${API_BASE_URL}/tenants/branding/public/?host=${encodeURIComponent(host)}`);
      return res.ok ? await res.json() : { branded: false };
    } catch {
      return { branded: false };
    }
  }
  /** Signed-in user's own organization branding. */
  async getCurrentBranding(): Promise<PublicBranding> {
    const res = await this.request<PublicBranding>('/tenants/branding/current/');
    return res.success && res.data ? res.data : { branded: false };
  }

  // Buying a plan with mobile money, and the invoices that come with it
  async quoteCallCenterPlan(plan: string): Promise<ApiResponse<unknown>> {
    return this.request('/billing/call-center/checkout/quote/', { method: 'POST', body: JSON.stringify({ plan }) });
  }

  async startCallCenterCheckout(body: {
    plan: string; buyer_phone: string; mobile_money_provider: string; buyer_name?: string; buyer_email?: string;
  }): Promise<ApiResponse<unknown>> {
    return this.request('/billing/call-center/checkout/', { method: 'POST', body: JSON.stringify(body) });
  }

  async getCallCenterCheckout(subscriptionId: string): Promise<ApiResponse<unknown>> {
    return this.request(`/billing/call-center/checkout/${subscriptionId}/`);
  }

  /** The billing pages' endpoints under /billing/call-center/ (see services/billingApi.ts). */
  async callCenterBilling<T>(path: string, method: 'GET' | 'POST' | 'PUT' = 'GET', body?: unknown): Promise<ApiResponse<T>> {
    return this.request<T>(`/billing/call-center/${path}`, method === 'GET' ? {} : { method, body: JSON.stringify(body ?? {}) });
  }

  async listCallCenterInvoices(): Promise<ApiResponse<unknown>> {
    return this.request('/billing/call-center/invoices/');
  }

  async getCallCenterInvoice(subscriptionId: string): Promise<ApiResponse<unknown>> {
    return this.request(`/billing/call-center/invoices/${subscriptionId}/`);
  }

  async emailCallCenterInvoice(subscriptionId: string): Promise<ApiResponse<unknown>> {
    return this.request(`/billing/call-center/invoices/${subscriptionId}/`, { method: 'POST' });
  }

  async resendTeamInvitation(tenantId: string, membershipId: string): Promise<ApiResponse<unknown>> {
    return this.request(`/tenants/${tenantId}/team/${membershipId}/resend-invitation/`, { method: 'POST' });
  }

  // Get team members
  async getTenantMembers(tenantId: string): Promise<ApiResponse<{
    results: Array<{
      id: string;
      user: {
        id: string;
        email: string;
        first_name: string;
        last_name: string;
      };
      role: string;
      joined_at: string;
    }>;
  }>> {
    return this.request<{
      results: Array<{
        id: string;
        user: {
          id: string;
          email: string;
          first_name: string;
          last_name: string;
        };
        role: string;
        joined_at: string;
      }>;
    }>(`/tenants/${tenantId}/members/`);
  }

  // Invite team member
  async inviteTenantMember(tenantId: string, data: {
    email: string;
    role: 'agent' | 'admin' | 'owner';
  }): Promise<ApiResponse<{
    message: string;
    invitation: {
      id: string;
      email: string;
      role: string;
      status: string;
    };
  }>> {
    return this.request<{
      message: string;
      invitation: {
        id: string;
        email: string;
        role: string;
        status: string;
      };
    }>(`/tenants/${tenantId}/members/`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  // Update member role
  async updateTenantMemberRole(tenantId: string, memberId: string, role: string): Promise<ApiResponse<{
    message: string;
    member: {
      id: string;
      role: string;
    };
  }>> {
    return this.request<{
      message: string;
      member: {
        id: string;
        role: string;
      };
    }>(`/tenants/${tenantId}/members/${memberId}/`, {
      method: 'PUT',
      body: JSON.stringify({ role }),
    });
  }

  // Get custom domains
  async getTenantDomains(tenantId: string): Promise<ApiResponse<{
    results: Array<{
      id: string;
      domain: string;
      is_primary: boolean;
      status: string;
      created_at: string;
    }>;
  }>> {
    return this.request<{
      results: Array<{
        id: string;
        domain: string;
        is_primary: boolean;
        status: string;
        created_at: string;
      }>;
    }>(`/tenants/${tenantId}/domains/`);
  }

  // Add custom domain
  async addTenantDomain(tenantId: string, data: {
    domain: string;
    is_primary?: boolean;
  }): Promise<ApiResponse<{
    message: string;
    domain: {
      id: string;
      domain: string;
      is_primary: boolean;
      status: string;
    };
  }>> {
    return this.request<{
      message: string;
      domain: {
        id: string;
        domain: string;
        is_primary: boolean;
        status: string;
      };
    }>(`/tenants/${tenantId}/domains/`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  // =============================================
  // CONTACTS ENDPOINTS
  // =============================================

  async getContacts(params?: {
    search?: string;
    is_active?: boolean;
    is_opted_in?: boolean;
    tags?: string[];
    page?: number;
    page_size?: number;
  }): Promise<ApiResponse<{ results: Contact[]; count: number; next?: string; previous?: string }>> {
    const queryParams = new URLSearchParams();
    if (params?.search) queryParams.append('search', params.search);
    if (params?.is_active !== undefined) queryParams.append('is_active', params.is_active.toString());
    if (params?.is_opted_in !== undefined) queryParams.append('is_opted_in', params.is_opted_in.toString());
    if (params?.tags && params.tags.length > 0) {
      params.tags.forEach(tag => queryParams.append('tags', tag));
    }
    if (params?.page) queryParams.append('page', params.page.toString());
    if (params?.page_size) queryParams.append('page_size', params.page_size.toString());

    const endpoint = `/messaging/contacts/${queryParams.toString() ? `?${queryParams.toString()}` : ''}`;
    return this.request<{ results: Contact[]; count: number; next?: string; previous?: string }>(endpoint);
  }

  async createContact(contactData: CreateContactRequest): Promise<ApiResponse<Contact>> {
    return this.request<Contact>('/messaging/contacts/', {
      method: 'POST',
      body: JSON.stringify(contactData),
    });
  }

  async getContact(contactId: string): Promise<ApiResponse<Contact>> {
    return this.request<Contact>(`/messaging/contacts/${contactId}/`);
  }

  async updateContact(contactId: string, contactData: Partial<CreateContactRequest>): Promise<ApiResponse<Contact>> {
    return this.request<Contact>(`/messaging/contacts/${contactId}/`, {
      method: 'PUT',
      body: JSON.stringify(contactData),
    });
  }

  async deleteContact(contactId: string): Promise<ApiResponse> {
    return this.request(`/messaging/contacts/${contactId}/`, {
      method: 'DELETE',
    });
  }

  // Enhanced Bulk Import - Unified Endpoint
  async bulkImportContacts(data: {
    import_type: 'csv' | 'excel' | 'phone_contacts';
    csv_data?: string;
    file?: File;
    contacts?: CreateContactRequest[];
    skip_duplicates?: boolean;
    update_existing?: boolean;
  }): Promise<ApiResponse<BulkImportContactsResponse>> {
    if (data.import_type === 'excel' && data.file) {
      // Excel file upload
      const formData = new FormData();
      formData.append('import_type', data.import_type);
      formData.append('file', data.file);
      if (data.skip_duplicates !== undefined) {
        formData.append('skip_duplicates', data.skip_duplicates.toString());
      }
      if (data.update_existing !== undefined) {
        formData.append('update_existing', data.update_existing.toString());
      }

      return this.request('/messaging/contacts/bulk-import/', {
        method: 'POST',
        headers: {}, // Don't set Content-Type for FormData
        body: formData,
      });
    } else if (data.import_type === 'phone_contacts' && data.contacts) {
      // Phone contacts - convert to CSV format
      const csvData = this.convertContactsToCSV(data.contacts);
      const requestData = {
        import_type: 'csv',
        csv_data: csvData,
        skip_duplicates: data.skip_duplicates ?? true,
        update_existing: data.update_existing ?? false
      };

      return this.request('/messaging/contacts/bulk-import/', {
        method: 'POST',
        body: JSON.stringify(requestData),
      });
    } else {
      // JSON data (CSV)
      logger.debug('Bulk import request initiated');

      // If we have contacts but no csv_data, convert contacts to CSV
      const requestData = { ...data };
      if (data.contacts && data.contacts.length > 0 && !data.csv_data) {
        requestData.csv_data = this.convertContactsToCSV(data.contacts);
        // Remove contacts from request as we're sending CSV data
        delete requestData.contacts;
      }

      logger.debug('Final request data prepared');

      return this.request('/messaging/contacts/bulk-import/', {
        method: 'POST',
        body: JSON.stringify(requestData),
      });
    }
  }

  // Helper method to convert contacts to CSV format
  private convertContactsToCSV(contacts: CreateContactRequest[]): string {
    // Use standard column names that the backend expects. `tags` is included so
    // labels parsed from the uploaded file survive the round-trip (the backend
    // splits this column on commas). company/department are not persisted by the
    // contact-import backend, so they are intentionally not emitted here.
    const headers = ['name', 'phone', 'email', 'tags'];
    const rows = contacts.map(contact => {
      // Accept both the canonical CreateContactRequest shape (name/phone_e164) and
      // the plain {name|full_name, phone, email} shape produced by the CSV/Excel/
      // vCard parsers and the manual "Phone Contacts" form -- callers here aren't
      // always type-checked against CreateContactRequest, so this must not silently
      // drop a phone number just because it arrived under a different field name.
      const c = contact as any;
      let phone = c.phone_e164 || c.phone || '';
      if (phone && !phone.startsWith('+')) {
        phone = '+' + phone;
      }

      const tags = Array.isArray(contact.tags) ? contact.tags.join(',') : '';

      return [
        c.name || c.full_name || '',
        phone,
        contact.email || '',
        tags
      ];
    });

    const csvContent = [
      headers.join(','),
      ...rows.map(row => row.map(field => `"${String(field).replace(/"/g, '""')}"`).join(','))
    ].join('\n');

    logger.debug('CSV data converted', { rowCount: rows.length });
    return csvContent;
  }

  /**
   * Bulk import contacts in chunks to prevent timeout on large imports
   * Processes each chunk sequentially to avoid overwhelming the server
   */
  async bulkImportContactsChunked(data: {
    import_type: 'csv' | 'excel' | 'phone_contacts';
    csv_data?: string;
    file?: File;
    contacts?: CreateContactRequest[];
    skip_duplicates?: boolean;
    update_existing?: boolean;
    chunkSize?: number; // Default: 1000 contacts per chunk
    onProgress?: (progress: { chunk: number; total: number; imported: number; updated: number; skipped: number }) => void;
  }): Promise<ApiResponse<BulkImportContactsResponse>> {
    const { chunkSize = 1000, onProgress } = data;

    // For Excel/file uploads, use standard import (files are handled on backend)
    if (data.import_type === 'excel' && data.file) {
      return this.bulkImportContacts(data);
    }

    let csvDataToChunk = data.csv_data || '';

    // Convert phone contacts to CSV if needed
    if (data.import_type === 'phone_contacts' && data.contacts) {
      csvDataToChunk = this.convertContactsToCSV(data.contacts);
    }

    // Split CSV into chunks
    const chunks = chunkCSVData(csvDataToChunk, chunkSize);

    if (chunks.length === 1) {
      // Only one chunk, use standard import
      return this.bulkImportContacts({
        import_type: 'csv',
        csv_data: chunks[0],
        skip_duplicates: data.skip_duplicates ?? true,
        update_existing: data.update_existing ?? false
      });
    }

    // Process chunks sequentially
    let totalImported = 0;
    let totalUpdated = 0;
    let totalSkipped = 0;
    let totalExisted = 0;
    let totalDuplicateRows = 0;
    let totalProcessed = 0;
    const allErrors: Array<{ row?: number; contact?: CreateContactRequest; error: string }> = [];

    for (let i = 0; i < chunks.length; i++) {
      try {
        const response = await this.bulkImportContacts({
          import_type: 'csv',
          csv_data: chunks[i],
          skip_duplicates: data.skip_duplicates ?? true,
          update_existing: data.update_existing ?? false
        });

        if (response.success && response.data) {
          totalImported += response.data.imported || 0;
          totalUpdated += response.data.updated || 0;
          totalSkipped += response.data.skipped || 0;
          totalExisted += response.data.already_existed || 0;
          totalDuplicateRows += response.data.duplicate_rows || 0;
          totalProcessed += response.data.total_processed || 0;

          // Collect errors from this chunk
          if (response.data.errors && response.data.errors.length > 0) {
            allErrors.push(...response.data.errors);
          }

          // Call progress callback
          if (onProgress) {
            onProgress({
              chunk: i + 1,
              total: chunks.length,
              imported: totalImported,
              updated: totalUpdated,
              skipped: totalSkipped
            });
          }
        } else {
          // Chunk import failed
          const errorMsg = response.error || 'Chunk import failed';
          allErrors.push({
            row: i + 1,
            error: `Chunk ${i + 1} failed: ${errorMsg}`
          });
        }

        // Small delay between chunks to avoid overwhelming server
        if (i < chunks.length - 1) {
          await new Promise(resolve => setTimeout(resolve, 100));
        }
      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : 'Unknown error';
        allErrors.push({
          row: i + 1,
          error: `Chunk ${i + 1} error: ${errorMsg}`
        });
      }
    }

    return {
      success: allErrors.length === 0,
      data: {
        success: allErrors.length === 0,
        message: `Imported ${totalImported} contacts across ${chunks.length} chunks`,
        imported: totalImported,
        updated: totalUpdated,
        skipped: totalSkipped,
        already_existed: totalExisted,
        duplicate_rows: totalDuplicateRows,
        total_processed: totalProcessed,
        errors: allErrors
      },
      status: 200
    };
  }

  // Legacy methods for backward compatibility
  async bulkImportContactsLegacy(file: File): Promise<ApiResponse> {
    const formData = new FormData();
    formData.append('file', file);

    return this.request('/messaging/contacts/bulk-import/', {
      method: 'POST',
      headers: {}, // Don't set Content-Type for FormData
      body: formData,
    });
  }

  async importContacts(contactsData: ImportContactsRequest): Promise<ApiResponse<ImportContactsResponse>> {
    return this.request<ImportContactsResponse>('/messaging/contacts/import/', {
      method: 'POST',
      body: JSON.stringify(contactsData),
    });
  }

  async optInContact(contactId: string): Promise<ApiResponse> {
    return this.request(`/messaging/contacts/${contactId}/opt-in/`, {
      method: 'POST',
    });
  }

  async optOutContact(contactId: string): Promise<ApiResponse> {
    return this.request(`/messaging/contacts/${contactId}/opt-out/`, {
      method: 'POST',
    });
  }

  // =============================================
  // BULK OPERATIONS ENDPOINTS
  // =============================================

  async bulkEditContacts(contactIds: string[], updates: Partial<CreateContactRequest>): Promise<ApiResponse<{
    success: boolean;
    message: string;
    updated_count: number;
    total_requested: number;
    errors: string[];
  }>> {
    return this.request('/messaging/contacts/bulk-edit/', {
      method: 'POST',
      body: JSON.stringify({ contact_ids: contactIds, updates }),
    });
  }

  async bulkDeleteContacts(contactIds: string[]): Promise<ApiResponse<{
    success: boolean;
    message: string;
    deleted_count: number;
    total_requested: number;
  }>> {
    return this.request('/messaging/contacts/bulk-delete/', {
      method: 'POST',
      body: JSON.stringify({ contact_ids: contactIds }),
    });
  }

  /** Delete every contact matching the list filters; the server resolves the audience. */
  async bulkDeleteContactsByFilter(filter: { search?: string; tags?: string[] }): Promise<ApiResponse<{
    success: boolean;
    message: string;
    deleted_count: number;
  }>> {
    return this.request('/messaging/contacts/bulk-delete/', {
      method: 'POST',
      body: JSON.stringify({
        select_all_matching: true,
        search: filter.search ?? '',
        filter_tags: filter.tags ?? [],
      }),
    });
  }

  /** Add tags to every contact matching the list filters; the server resolves the audience. */
  async bulkAddTagsByFilter(filter: { search?: string; tags?: string[] }, tags: string[]): Promise<ApiResponse<{
    success: boolean;
    message: string;
    updated_count: number;
  }>> {
    return this.request('/messaging/contacts/bulk-add-tags/', {
      method: 'POST',
      body: JSON.stringify({
        select_all_matching: true,
        search: filter.search ?? '',
        filter_tags: filter.tags ?? [],
        tags,
      }),
    });
  }

  async bulkUpdateContacts(updates: Array<{
    contact_id: string;
    data: Partial<CreateContactRequest>;
  }>): Promise<ApiResponse<{
    success: boolean;
    message: string;
    updated_count: number;
    failed_count: number;
    errors: Array<{
      contact_id: string;
      error: string;
    }>;
  }>> {
    return this.request('/messaging/contacts/bulk-update/', {
      method: 'POST',
      body: JSON.stringify({ updates }),
    });
  }

  async bulkAddTags(contactIds: string[], tags: string[]): Promise<ApiResponse<{
    success: boolean;
    message: string;
    updated_count: number;
    failed_count: number;
    errors: Array<{
      contact_id: string;
      error: string;
    }>;
  }>> {
    return this.request('/messaging/contacts/bulk-add-tags/', {
      method: 'POST',
      body: JSON.stringify({ contact_ids: contactIds, tags }),
    });
  }

  async bulkRemoveTags(contactIds: string[], tags: string[]): Promise<ApiResponse<{
    success: boolean;
    message: string;
    updated_count: number;
    failed_count: number;
    errors: Array<{
      contact_id: string;
      error: string;
    }>;
  }>> {
    return this.request('/messaging/contacts/bulk-remove-tags/', {
      method: 'POST',
      body: JSON.stringify({ contact_ids: contactIds, tags }),
    });
  }

  // =============================================
  // SEGMENTS ENDPOINTS
  // =============================================

  async getSegments(): Promise<ApiResponse<Segment[]>> {
    return this.request<Segment[]>('/messaging/segments/');
  }

  async createSegment(segmentData: CreateSegmentRequest): Promise<ApiResponse<Segment>> {
    return this.request<Segment>('/messaging/segments/', {
      method: 'POST',
      body: JSON.stringify(segmentData),
    });
  }

  async getSegment(segmentId: string): Promise<ApiResponse<Segment>> {
    return this.request<Segment>(`/messaging/segments/${segmentId}/`);
  }

  async updateSegment(segmentId: string, segmentData: Partial<CreateSegmentRequest>): Promise<ApiResponse<Segment>> {
    return this.request<Segment>(`/messaging/segments/${segmentId}/`, {
      method: 'PUT',
      body: JSON.stringify(segmentData),
    });
  }

  async deleteSegment(segmentId: string): Promise<ApiResponse> {
    return this.request(`/messaging/segments/${segmentId}/`, {
      method: 'DELETE',
    });
  }

  async updateSegmentCount(segmentId: string): Promise<ApiResponse> {
    return this.request(`/messaging/segments/${segmentId}/update-count/`, {
      method: 'POST',
    });
  }

  // =============================================
  // TEMPLATES ENDPOINTS
  // =============================================

  // =============================================
  // TEMPLATE ENDPOINTS
  // =============================================

  async getTemplates(params?: TemplateFilterParams): Promise<ApiResponse<TemplateListResponse>> {
    const queryParams = new URLSearchParams();
    if (params?.category) queryParams.append('category', params.category);
    if (params?.language) queryParams.append('language', params.language);
    if (params?.channel) queryParams.append('channel', params.channel);
    if (params?.status) queryParams.append('status', params.status);
    if (params?.search) queryParams.append('search', params.search);
    if (params?.favorites_only) queryParams.append('favorites_only', 'true');
    if (params?.approved_only) queryParams.append('approved_only', 'true');
    if (params?.page) queryParams.append('page', params.page.toString());
    if (params?.page_size) queryParams.append('page_size', params.page_size.toString());

    const endpoint = `/messaging/templates/${queryParams.toString() ? `?${queryParams.toString()}` : ''}`;
    return this.request<TemplateListResponse>(endpoint);
  }

  async createTemplate(templateData: CreateTemplateRequest): Promise<ApiResponse<Template>> {
    return this.request<Template>('/messaging/templates/', {
      method: 'POST',
      body: JSON.stringify(templateData),
    });
  }

  async getTemplate(templateId: string): Promise<ApiResponse<Template>> {
    return this.request<Template>(`/messaging/templates/${templateId}/`);
  }

  async updateTemplate(templateId: string, templateData: TemplateUpdateRequest): Promise<ApiResponse<Template>> {
    return this.request<Template>(`/messaging/templates/${templateId}/`, {
      method: 'PUT',
      body: JSON.stringify(templateData),
    });
  }

  async patchTemplate(templateId: string, templateData: TemplateUpdateRequest): Promise<ApiResponse<Template>> {
    return this.request<Template>(`/messaging/templates/${templateId}/`, {
      method: 'PATCH',
      body: JSON.stringify(templateData),
    });
  }

  async deleteTemplate(templateId: string): Promise<ApiResponse> {
    return this.request(`/messaging/templates/${templateId}/`, {
      method: 'DELETE',
    });
  }

  // Template Actions
  async toggleTemplateFavorite(templateId: string): Promise<ApiResponse<{ is_favorite: boolean }>> {
    return this.request<{ is_favorite: boolean }>(API_CONFIG.ENDPOINTS.MESSAGING.TEMPLATE_ACTIONS.TOGGLE_FAVORITE(templateId), {
      method: 'POST',
    });
  }

  async incrementTemplateUsage(templateId: string): Promise<ApiResponse<{ usage_count: number; last_used_at: string | null }>> {
    return this.request<{ usage_count: number; last_used_at: string | null }>(API_CONFIG.ENDPOINTS.MESSAGING.TEMPLATE_ACTIONS.INCREMENT_USAGE(templateId), {
      method: 'POST',
    });
  }

  async approveTemplate(templateId: string): Promise<ApiResponse<{ status: string }>> {
    return this.request<{ status: string }>(API_CONFIG.ENDPOINTS.MESSAGING.TEMPLATE_ACTIONS.APPROVE(templateId), {
      method: 'POST',
    });
  }

  async rejectTemplate(templateId: string): Promise<ApiResponse<{ status: string }>> {
    return this.request<{ status: string }>(API_CONFIG.ENDPOINTS.MESSAGING.TEMPLATE_ACTIONS.REJECT(templateId), {
      method: 'POST',
    });
  }

  async getTemplateVariables(templateId: string): Promise<ApiResponse<{ template_id: string; template_name: string; variables: string[]; variables_count: number }>> {
    return this.request(API_CONFIG.ENDPOINTS.MESSAGING.TEMPLATE_ACTIONS.VARIABLES(templateId));
  }

  // Placeholders a template may use ({{name}}, {{phone}}, {{email}}), filled from the contact at send time.
  async getTemplateAvailableVariables(): Promise<ApiResponse<{ success: boolean; data: { variables: TemplateAvailableVariable[] } }>> {
    return this.request(API_CONFIG.ENDPOINTS.MESSAGING.TEMPLATE_AVAILABLE_VARIABLES);
  }

  async copyTemplate(templateId: string, newName?: string): Promise<ApiResponse<{ message: string; template: Template }>> {
    return this.request<{ message: string; template: Template }>(API_CONFIG.ENDPOINTS.MESSAGING.TEMPLATE_ACTIONS.COPY(templateId), {
      method: 'POST',
      body: JSON.stringify(newName ? { name: newName } : {}),
    });
  }

  async getTemplateStatistics(): Promise<ApiResponse<TemplateStatistics>> {
    return this.request<TemplateStatistics>(API_CONFIG.ENDPOINTS.MESSAGING.TEMPLATE_STATISTICS);
  }

  // =============================================
  // CONVERSATIONS ENDPOINTS
  // =============================================

  async getConversations(params?: {
    contact_id?: string;
    status?: string;
    search?: string;
    page?: number;
    page_size?: number;
  }): Promise<ApiResponse<{ results: Conversation[]; count: number; next?: string; previous?: string }>> {
    const queryParams = new URLSearchParams();
    if (params?.contact_id) queryParams.append('contact_id', params.contact_id);
    if (params?.status) queryParams.append('status', params.status);
    if (params?.search) queryParams.append('search', params.search);
    if (params?.page) queryParams.append('page', params.page.toString());
    if (params?.page_size) queryParams.append('page_size', params.page_size.toString());

    const endpoint = `/messaging/conversations/${queryParams.toString() ? `?${queryParams.toString()}` : ''}`;
    return this.request<{ results: Conversation[]; count: number; next?: string; previous?: string }>(endpoint);
  }

  async createConversation(contactId: string): Promise<ApiResponse<Conversation>> {
    return this.request<Conversation>('/messaging/conversations/', {
      method: 'POST',
      body: JSON.stringify({ contact_id: contactId }),
    });
  }

  async getConversation(conversationId: string): Promise<ApiResponse<Conversation>> {
    return this.request<Conversation>(`/messaging/conversations/${conversationId}/`);
  }

  async updateConversation(conversationId: string, data: { status?: string }): Promise<ApiResponse<Conversation>> {
    return this.request<Conversation>(`/messaging/conversations/${conversationId}/`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  // =============================================
  // MESSAGES ENDPOINTS
  // =============================================

  async getMessages(params?: {
    conversation_id?: string;
    direction?: "in" | "out";
    status?: string;
    provider?: string;
    page?: number;
    page_size?: number;
  }): Promise<ApiResponse<{ results: Message[]; count: number; next?: string; previous?: string }>> {
    const queryParams = new URLSearchParams();
    if (params?.conversation_id) queryParams.append('conversation_id', params.conversation_id);
    if (params?.direction) queryParams.append('direction', params.direction);
    if (params?.status) queryParams.append('status', params.status);
    if (params?.provider) queryParams.append('provider', params.provider);
    if (params?.page) queryParams.append('page', params.page.toString());
    if (params?.page_size) queryParams.append('page_size', params.page_size.toString());

    const endpoint = `/messaging/messages/${queryParams.toString() ? `?${queryParams.toString()}` : ''}`;
    return this.request<{ results: Message[]; count: number; next?: string; previous?: string }>(endpoint);
  }

  async sendMessage(messageData: SendMessageRequest): Promise<ApiResponse<Message>> {
    return this.request<Message>('/messaging/messages/', {
      method: 'POST',
      body: JSON.stringify(messageData),
    });
  }

  async getMessage(messageId: string): Promise<ApiResponse<Message>> {
    return this.request<Message>(`/messaging/messages/${messageId}/`);
  }

  // =============================================
  // CAMPAIGNS ENDPOINTS (MOVED TO SMART CAMPAIGNS SECTION)
  // =============================================

  // =============================================
  // AI FEATURES ENDPOINTS
  // =============================================

  async getSuggestedReply(conversationId: string): Promise<ApiResponse<{
    suggestions: string[];
    confidence: number;
  }>> {
    return this.request<{
      suggestions: string[];
      confidence: number;
    }>(`/messaging/ai/suggest-reply/${conversationId}/`, {
      method: 'POST',
    });
  }

  async summarizeConversation(conversationId: string): Promise<ApiResponse<{
    summary: string;
    key_points: string[];
    sentiment: string;
  }>> {
    return this.request<{
      summary: string;
      key_points: string[];
      sentiment: string;
    }>(`/messaging/ai/summarize/${conversationId}/`, {
      method: 'POST',
    });
  }

  // =============================================
  // ANALYTICS ENDPOINTS
  // =============================================

  async getAnalyticsOverview(): Promise<ApiResponse<AnalyticsOverview>> {
    return this.request<AnalyticsOverview>('/messaging/analytics/overview/');
  }

  // =============================================
  // DASHBOARD ENDPOINTS
  // =============================================

  async getDashboardOverview(): Promise<ApiResponse<{
    metrics: {
      total_messages: number;
      active_contacts: number;
      campaign_success_rate: number;
      current_credits: number;
    };
    recent_campaigns: Array<{
      id: string;
      name: string;
      type?: string;
      campaign_type?: string;
      campaign_type_display?: string;
      status: string;
      sent?: number;
      sent_count?: number;
      delivered?: number;
      delivered_count?: number;
      opened?: number;
      read_count?: number;
      progress?: number;
      progress_percentage?: number;
      created_at: string;
      created_at_human?: string;
      timeAgo?: string;
    }>;
    message_stats: {
      today: number;
      this_week: number;
      this_month: number;
    };
    personal_usage: {
      this_month: {
        credits_used: number;
        messages_sent: number;
      };
      usage_trends: Array<{
        date: string;
        credits_used: number;
        message_count: number;
      }>;
      recent_messages: Array<{
        id: string;
        recipient: string;
        status: string;
        sent_at: string;
        cost_amount: string;
      }>;
    };
    last_updated: string;
  }>> {
    return this.request(API_CONFIG.ENDPOINTS.MESSAGING.DASHBOARD.OVERVIEW);
  }

  async getDashboardMetrics(): Promise<ApiResponse<{
    total_messages: {
      value: number;
      change: string;
      change_type: 'positive' | 'negative' | 'neutral';
      description: string;
    };
    active_contacts: {
      value: number;
      change: string;
      change_type: 'positive' | 'negative' | 'neutral';
      description: string;
    };
    campaign_success: {
      value: string;
      change: string;
      change_type: 'positive' | 'negative' | 'neutral';
      description: string;
    };
    current_credits: {
      value: number;
      change: string;
      change_type: 'positive' | 'negative' | 'neutral';
      description: string;
    };
    sender_id: {
      value: number;
      change: string;
      change_type: 'positive' | 'negative' | 'neutral';
      description: string;
    };
  }>> {
    return this.request(API_CONFIG.ENDPOINTS.MESSAGING.DASHBOARD.METRICS);
  }

  // =============================================
  // SMS ENDPOINTS
  // =============================================

  async sendSMS(data: {
    message: string;
    recipients: string[];
    sender_id?: string;
    template_id?: string;
    scheduled_at?: string;
    /** Send even to numbers that already got this exact text today (the server skips them by default). */
    allow_duplicates?: boolean;
    /** Only protect against a repeat within the last N minutes (at least 10; absent = the whole day). */
    duplicate_window_minutes?: number;
  }): Promise<ApiResponse<{
    message_id: string;
    base_message_id: string;
    recipient_count: number;
    cost_estimate: number;
    status: string;
    provider_response: Record<string, unknown>;
    duplicates_skipped?: number;
  }>> {
    // A big list is created on the server one number at a time and can take minutes. The default 30 s wait made the page give up while the server
    // carried on and sent everything, so people pressed Send again and the same list went out several times. Wait up to 5 minutes.
    return this.request(API_CONFIG.ENDPOINTS.MESSAGING.SMS.SEND, {
      method: 'POST',
      body: JSON.stringify(data),
    }, 5 * 60 * 1000);
  }

  // Legacy getSMSBalance - use new comprehensive version below

  async getSMSStats(): Promise<ApiResponse<{
    total_sent: number;
    total_delivered: number;
    total_failed: number;
    delivery_rate: number;
    this_month_sent: number;
    this_month_delivered: number;
    this_month_failed: number;
    cost_this_month: number;
  }>> {
    return this.request(API_CONFIG.ENDPOINTS.MESSAGING.SMS.STATS);
  }

  async validatePhoneNumber(phone: string): Promise<ApiResponse<{ valid: boolean; formatted: string }>> {
    return this.request(API_CONFIG.ENDPOINTS.MESSAGING.SMS.VALIDATE_PHONE, {
      method: 'POST',
      body: JSON.stringify({ phone }),
    });
  }

  async testSMSConnection(): Promise<ApiResponse<{ connected: boolean; message: string }>> {
    return this.request(API_CONFIG.ENDPOINTS.MESSAGING.SMS.TEST_CONNECTION);
  }

  async getDeliveryReports(params?: {
    start_date?: string;
    end_date?: string;
    status?: string;
    page?: number;
    per_page?: number;
  }): Promise<ApiResponse<{
    reports: Array<{
      message_id: string;
      status: string;
      created_at: string;
      recipient_count: number;
      content_preview: string;
      sender_id: string;
    }>;
    pagination: {
      page: number;
      per_page: number;
      total: number;
      pages: number;
    };
  }>> {
    const queryParams = new URLSearchParams();
    if (params?.start_date) queryParams.append('start_date', params.start_date);
    if (params?.end_date) queryParams.append('end_date', params.end_date);
    if (params?.status) queryParams.append('status', params.status);
    if (params?.page) queryParams.append('page', params.page.toString());
    if (params?.per_page) queryParams.append('per_page', params.per_page.toString());

    const endpoint = `${API_CONFIG.ENDPOINTS.MESSAGING.SMS.DELIVERY_REPORTS}?${queryParams.toString()}`;
    return this.request(endpoint);
  }

  /**
   * List individual SMS messages for the Outbox / Sent views.
   * `status` accepts a single value (e.g. "failed") or a comma-separated list
   * via `status__in` (e.g. "sent,delivered"). Returns DRF page: { count, results }.
   */
  async getSMSMessages(params?: {
    status?: string;
    status__in?: string;
    page?: number;
    /** Rows per page; use 1 when only `count` is needed. */
    page_size?: number;
    search?: string;
    /** YYYY-MM-DD; with time_from / time_to (HH:MM) a clock range. A time without a date means today. */
    date_from?: string;
    date_to?: string;
    time_from?: string;
    time_to?: string;
  }): Promise<ApiResponse<{
    count: number;
    next: string | null;
    previous: string | null;
    results: SMSMessageItem[];
  }>> {
    const queryParams = new URLSearchParams();
    if (params?.date_from) queryParams.append('date_from', params.date_from);
    if (params?.date_to) queryParams.append('date_to', params.date_to);
    if (params?.time_from) queryParams.append('time_from', params.time_from);
    if (params?.time_to) queryParams.append('time_to', params.time_to);
    if (params?.status) queryParams.append('status', params.status);
    if (params?.status__in) queryParams.append('status__in', params.status__in);
    if (params?.page) queryParams.append('page', params.page.toString());
    if (params?.page_size) queryParams.append('page_size', params.page_size.toString());
    if (params?.search) queryParams.append('search', params.search);

    const qs = queryParams.toString();
    const endpoint = `${API_CONFIG.ENDPOINTS.MESSAGING.SMS.MESSAGES}${qs ? `?${qs}` : ''}`;
    return this.request(endpoint);
  }

  /** SMS sent per day, counted per recipient (default the last 7 days). */
  async getSMSDailySummary(params?: { days?: number; date_from?: string; date_to?: string }): Promise<ApiResponse<{
    success?: boolean;
    days: { date: string; sent: number; unique_numbers: number; repeats: number; repeated_numbers?: { phone: string; times: number }[]; delivered: number; failed: number; messages: number }[];
    totals: { sent: number; delivered: number; failed: number };
  }>> {
    const q = new URLSearchParams();
    if (params?.days) q.append('days', String(params.days));
    if (params?.date_from) q.append('date_from', params.date_from);
    if (params?.date_to) q.append('date_to', params.date_to);
    const qs = q.toString();
    return this.request(`${API_CONFIG.ENDPOINTS.MESSAGING.SMS.MESSAGES}daily-summary/${qs ? `?${qs}` : ''}`);
  }

  /** Re-queue a failed SMS message (Outbox retry). */
  async retrySMSMessage(messageId: string): Promise<ApiResponse<{ id: string; status: string }>> {
    return this.request(API_CONFIG.ENDPOINTS.MESSAGING.SMS.MESSAGE_RETRY(messageId), {
      method: 'POST',
    });
  }

  /** Resend MANY failed messages at once (Outbox): the ticked rows (`ids`), or with `all_matching`
   *  every failed message matching the given Outbox filters (e.g. everything from one chosen day).
   *  The resending itself runs on the server in the background. */
  async retrySMSBulk(body: {
    ids?: string[];
    all_matching?: boolean;
    filters?: { search?: string; date_from?: string; date_to?: string; time_from?: string; time_to?: string };
  }): Promise<ApiResponse<{ queued: number; duplicates_skipped?: number }>> {
    return this.request(API_CONFIG.ENDPOINTS.MESSAGING.SMS.MESSAGES_RETRY_BULK, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  /** Cancel a not-yet-sent scheduled SMS message (Scheduled view). */
  async cancelScheduledSMS(messageId: string): Promise<ApiResponse<{ id: string; status: string }>> {
    return this.request(API_CONFIG.ENDPOINTS.MESSAGING.SMS.MESSAGE_CANCEL(messageId), {
      method: 'POST',
    });
  }

  async getSMSBalanceIntegration(): Promise<ApiResponse<{
    account_id: string;
    balance: number;
    currency: string;
    last_updated: string;
  }>> {
    return this.request(API_CONFIG.ENDPOINTS.MESSAGING.SMS.BALANCE);
  }

  async getSMSStatus(messageId: string): Promise<ApiResponse<{
    message_id: string;
    status: string;
    created_at: string;
    recipient_count: number;
    content_preview: string;
    sender_id: string;
  }>> {
    return this.request(API_CONFIG.ENDPOINTS.MESSAGING.SMS.STATUS(messageId));
  }

  // Cost Calculator - Estimates SMS cost based on message and recipients
  async calculateSMSCost(message: string, recipientCount: number = 1): Promise<ApiResponse<{
    cost_per_sms: number;
    segments: number;
    total_cost: number;
    credits_needed: number;
  }>> {
    const queryParams = new URLSearchParams();
    queryParams.append('message', message);
    queryParams.append('recipient_count', recipientCount.toString());

    const endpoint = `${API_CONFIG.ENDPOINTS.BILLING.SMS.COST_CALCULATOR}?${queryParams.toString()}`;
    return this.request(endpoint);
  }

  // =============================================
  // INTEGRATION API ENDPOINTS
  // =============================================

  async integrationSendSMS(data: IntegrationSMSSendRequest): Promise<ApiResponse<IntegrationSMSSendResponse>> {
    return this.request(API_CONFIG.ENDPOINTS.INTEGRATION.SMS.SEND, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async integrationGetMessageStatus(messageId: string): Promise<ApiResponse<IntegrationSMSSendResponse>> {
    return this.request(API_CONFIG.ENDPOINTS.INTEGRATION.SMS.STATUS(messageId));
  }

  async integrationGetBalance(): Promise<ApiResponse<{
    account_owner: string;
    account_owner_name?: string;
    account_id: string;
    sms_balance: number;
    balance_last_updated: string;
    api_key_prefix?: string;
    tenant_name?: string;
  }>> {
    return this.request(API_CONFIG.ENDPOINTS.INTEGRATION.SMS.BALANCE);
  }

  async integrationGetDeliveryReports(params?: {
    start_date?: string;
    end_date?: string;
    status?: string;
    page?: number;
    per_page?: number;
  }): Promise<ApiResponse<{
    messages: IntegrationDeliveryReport[];
    total: number;
    page: number;
    per_page: number;
  }>> {
    const query = new URLSearchParams();
    if (params?.start_date) query.append('start_date', params.start_date);
    if (params?.end_date) query.append('end_date', params.end_date);
    if (params?.status) query.append('status', params.status);
    if (params?.page) query.append('page', params.page.toString());
    if (params?.per_page) query.append('per_page', params.per_page.toString());
    const endpoint = params ? `${API_CONFIG.ENDPOINTS.INTEGRATION.SMS.DELIVERY_REPORTS}?${query.toString()}` : API_CONFIG.ENDPOINTS.INTEGRATION.SMS.DELIVERY_REPORTS;
    return this.request(endpoint);
  }

  async integrationRequestSenderId(data: IntegrationSenderIdRequestPayload): Promise<ApiResponse<{
    request_id: string;
    sender_id: string;
    status: string;
    use_case: string;
    created_at: string;
  }>> {
    return this.request(API_CONFIG.ENDPOINTS.INTEGRATION.SENDER_ID.REQUEST, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async integrationListSenderIdRequests(): Promise<ApiResponse<{
    requests: Array<{
      request_id: string;
      sender_id: string;
      status: string;
      use_case: string;
      created_at: string;
      reviewed_at?: string;
    }>;
    total: number;
  }>> {
    return this.request(API_CONFIG.ENDPOINTS.INTEGRATION.SENDER_ID.REQUESTS);
  }

  async integrationListAvailableSenderIds(): Promise<ApiResponse<{
    sender_ids: Array<{
      sender_id: string;
      status: string;
      provider?: string;
      provider_name?: string;
      created_at: string;
      approved_at?: string;
    }>;
    total: number;
  }>> {
    return this.request(API_CONFIG.ENDPOINTS.INTEGRATION.SENDER_ID.AVAILABLE);
  }

  async integrationCreateTenantAccount(data: IntegrationTenantCreateRequest): Promise<ApiResponse<IntegrationTenantAccount>> {
    return this.request(API_CONFIG.ENDPOINTS.INTEGRATION.PARTNER.TENANT_CREATE, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async integrationGetTenantAccount(tenantId: string): Promise<ApiResponse<IntegrationTenantAccount>> {
    return this.request(API_CONFIG.ENDPOINTS.INTEGRATION.PARTNER.TENANT_DETAIL(tenantId));
  }

  async integrationListPackages(): Promise<ApiResponse<{
    packages: Array<{
      id: string;
      name: string;
      package_type: string;
      credits: number;
      price: number;
      unit_price: number;
      is_popular: boolean;
      is_active: boolean;
      subtitle?: string;
    }>;
    total_packages: number;
  }>> {
    return this.request(API_CONFIG.ENDPOINTS.INTEGRATION.PARTNER.PACKAGES);
  }

  async integrationAddTenantCredits(tenantId: string, data: IntegrationTenantCreditRequest): Promise<ApiResponse<{ credits_added: number; new_balance: number; transaction_id: string }>> {
    return this.request(API_CONFIG.ENDPOINTS.INTEGRATION.PARTNER.TENANT_CREDITS(tenantId), {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async integrationInitiateTenantPayment(tenantId: string, data: IntegrationPaymentInitiationRequest): Promise<ApiResponse<{ payment_url: string; transaction_id: string; amount: number }>> {
    return this.request(API_CONFIG.ENDPOINTS.INTEGRATION.PARTNER.TENANT_PAYMENT_INIT(tenantId), {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async integrationCheckTenantPaymentStatus(tenantId: string, transactionId: string): Promise<ApiResponse<{ status: string; transaction_id: string; amount: number; created_at: string }>> {
    return this.request(API_CONFIG.ENDPOINTS.INTEGRATION.PARTNER.TENANT_PAYMENT_STATUS(tenantId, transactionId));
  }

  async integrationInitiateCustomPurchase(tenantId: string, data: IntegrationCustomPaymentRequest): Promise<ApiResponse<{ payment_url: string; purchase_id: string; amount: number }>> {
    return this.request(API_CONFIG.ENDPOINTS.INTEGRATION.PARTNER.CUSTOM_PAYMENT_INIT(tenantId), {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async integrationCheckCustomPurchaseStatus(tenantId: string, purchaseId: string): Promise<ApiResponse<{ status: string; purchase_id: string; amount: number; created_at: string }>> {
    return this.request(API_CONFIG.ENDPOINTS.INTEGRATION.PARTNER.CUSTOM_PAYMENT_STATUS(tenantId, purchaseId));
  }

  async integrationGetTenantPaymentHistory(tenantId: string, params?: { status?: string; limit?: number; offset?: number }): Promise<ApiResponse<{ transactions: Array<{ id: string; amount: number; status: string; created_at: string }>; total: number }>> {
    const query = new URLSearchParams();
    if (params?.status) query.append('status', params.status);
    if (params?.limit) query.append('limit', params.limit.toString());
    if (params?.offset) query.append('offset', params.offset.toString());
    const endpoint = params
      ? `${API_CONFIG.ENDPOINTS.INTEGRATION.PARTNER.PAYMENT_HISTORY(tenantId)}?${query.toString()}`
      : API_CONFIG.ENDPOINTS.INTEGRATION.PARTNER.PAYMENT_HISTORY(tenantId);
    return this.request(endpoint);
  }

  async integrationCalculatePricing(data: IntegrationPricingRequest): Promise<ApiResponse<{ total_cost: number; unit_price: number; quantity: number; currency: string }>> {
    return this.request(API_CONFIG.ENDPOINTS.INTEGRATION.PARTNER.CALCULATE_PRICING, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  // Pertina Integration Endpoints

  private buildPertinaQuery(params?: { start_date?: string; end_date?: string }) {
    const query = new URLSearchParams();
    if (params?.start_date) {
      query.append('start_date', params.start_date);
    }
    if (params?.end_date) {
      query.append('end_date', params.end_date);
    }
    return query.toString();
  }

  private appendPertinaQuery(base: string, params?: { start_date?: string; end_date?: string }) {
    const queryString = this.buildPertinaQuery(params);
    return queryString ? `${base}?${queryString}` : base;
  }

  async pertinaGetTenantBalance(tenantId: string): Promise<ApiResponse<PertinaTenantBalance>> {
    return this.request<PertinaTenantBalance>(API_CONFIG.ENDPOINTS.INTEGRATION.PERTINA.TENANT_BALANCE(tenantId));
  }

  async pertinaGetAllBalance(): Promise<ApiResponse<PertinaAllBalanceResponse>> {
    return this.request<PertinaAllBalanceResponse>(API_CONFIG.ENDPOINTS.INTEGRATION.PERTINA.ALL_BALANCE);
  }

  async pertinaGetTenantUsage(
    tenantId: string,
    params?: { start_date?: string; end_date?: string },
  ): Promise<ApiResponse<PertinaTenantUsageResponse>> {
    const endpoint = this.appendPertinaQuery(API_CONFIG.ENDPOINTS.INTEGRATION.PERTINA.TENANT_USAGE(tenantId), params);
    return this.request<PertinaTenantUsageResponse>(endpoint);
  }

  async pertinaGetAllUsage(
    params?: { start_date?: string; end_date?: string },
  ): Promise<ApiResponse<PertinaAllUsageResponse>> {
    const endpoint = this.appendPertinaQuery(API_CONFIG.ENDPOINTS.INTEGRATION.PERTINA.ALL_USAGE, params);
    return this.request<PertinaAllUsageResponse>(endpoint);
  }

  // =============================================
  // PAYMENT MANAGEMENT ENDPOINTS - Updated to match backend API
  // =============================================

  // 1. Get Mobile Money Providers
  async getPaymentProviders(): Promise<ApiResponse<{ providers: MobileMoneyProvider[] }>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.PAYMENTS.PROVIDERS}`, {
        headers: this.getHeaders()
      });

      return await this.handleResponse<{ providers: MobileMoneyProvider[] }>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 1b. Get admin-configured pending payment reminder popup settings
  async getPendingPaymentReminderSettings(): Promise<ApiResponse<{
    enabled: boolean;
    wait_hours: number;
    remind_interval_hours: number;
    max_age_days: number;
    message: string;
  }>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.PAYMENTS.PENDING_REMINDER_SETTINGS}`, {
        headers: this.getHeaders()
      });

      return await this.handleResponse<{
        enabled: boolean;
        wait_hours: number;
        remind_interval_hours: number;
        max_age_days: number;
        message: string;
      }>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 1c. Get the current user's most recent unpaid payment attempt, if any.
  // Covers both package purchases and custom-amount purchases (they're
  // backed by separate DB models on the backend, but this endpoint unifies them).
  async getMyPendingPayment(): Promise<ApiResponse<{
    purchase: {
      id: string;
      invoice_number: string;
      amount: string;
      credits: number;
      purchase_type: "sms" | "whatsapp";
      created_at: string;
    } | null;
  }>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.PAYMENTS.PENDING_FOR_ME}`, {
        headers: this.getHeaders()
      });

      return await this.handleResponse<{
        purchase: {
          id: string;
          invoice_number: string;
          amount: string;
          credits: number;
          purchase_type: "sms" | "whatsapp";
          created_at: string;
        } | null;
      }>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 2. Initiate Payment for Package
  async initiatePayment(data: {
    package_id: string;
    buyer_email: string;
    buyer_name: string;
    buyer_phone: string;
    mobile_money_provider: string;
    /** Channel hint for the backend so it routes credits to the right wallet. */
    purchase_type?: "sms" | "whatsapp";
  }): Promise<ApiResponse<{
    transaction_id: string;
    order_id: string;
    payment_instructions: string;
    amount: number;
    credits: number;
  }>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.PAYMENTS.INITIATE}`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify(data)
      });

      return await this.handleResponse<{
        transaction_id: string;
        order_id: string;
        payment_instructions: string;
        amount: number;
        credits: number;
      }>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 3. Calculate Custom SMS Price
  async calculateCustomSMSPrice(data: { credits: number; purchase_type?: "sms" | "whatsapp" }): Promise<ApiResponse<CustomSMSCalculation>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.PAYMENTS.CUSTOM_CALCULATE}`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify(data)
      });

      return await this.handleResponse<CustomSMSCalculation>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 4. Initiate Custom SMS Payment
  async initiateCustomSMSPayment(data: {
    credits: number;
    /** Omitted by older callers; the backend defaults to SMS. */
    purchase_type?: "sms" | "whatsapp";
    buyer_email: string;
    buyer_name: string;
    buyer_phone: string;
    mobile_money_provider: string;
  }): Promise<ApiResponse<{
    purchase_id: string;
    purchase_type: "sms" | "whatsapp";
    transaction_id: string;
    order_id: string;
    total_price: number;
    status: string;
    payment_instructions: string;
    progress?: { step: number; total_steps: number; current_step: string; next_step: string; percentage: number };
  }>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.PAYMENTS.CUSTOM_INITIATE}`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify(data)
      });

      const raw = await this.handleResponse<{
        transaction_id: string;
        order_id: string;
        payment_instructions: string;
        amount: number;
        credits: number;
      }>(response);

      if (!raw.success) {
        return {
          success: false,
          error: raw.error || 'Failed to initiate payment',
          status: raw.status || 0
        };
      }

      // Map backend response to expected shape
      return {
        success: true,
        data: {
          purchase_id: raw.data.order_id, // Use order_id as purchase_id if not provided
          purchase_type: data.purchase_type,
          transaction_id: raw.data.transaction_id,
          order_id: raw.data.order_id,
          total_price: raw.data.amount,
          status: 'pending', // Default to pending, adjust if backend provides status
          payment_instructions: raw.data.payment_instructions,
          // progress is optional and not provided by backend
        },
        status: raw.status || 200
      };
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }


  // 2. Check Payment Status
  async checkPaymentStatus(transactionId: string): Promise<ApiResponse<PaymentStatusResponse>> {
    try {
      // The old address (/billing/payment-status/) does not exist on the server (it answers 404), so
      // the purchase screen never saw a payment complete. The per-transaction progress address returns
      // the same fields (transaction_id, order_id, status, progress).
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.PAYMENTS.PROGRESS(transactionId)}`, {
        headers: this.getHeaders()
      });

      return await this.handleResponse<PaymentStatusResponse>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 3. Verify Payment
  async verifyPayment(orderId: string): Promise<ApiResponse<PaymentVerificationResponse>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.PAYMENTS.VERIFY(orderId)}`, {
        headers: this.getHeaders()
      });

      return await this.handleResponse<PaymentVerificationResponse>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 4. Get Payment Progress
  async getPaymentProgress(transactionId: string): Promise<ApiResponse<PaymentProgressResponse>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.PAYMENTS.PROGRESS(transactionId)}`, {
        headers: this.getHeaders()
      });

      return await this.handleResponse<PaymentProgressResponse>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 5. Get Active Payments
  async getActivePayments(): Promise<ApiResponse<ActivePaymentsResponse>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.PAYMENTS.ACTIVE}`, {
        headers: this.getHeaders()
      });

      return await this.handleResponse<ActivePaymentsResponse>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 6. Cancel Payment
  async cancelPayment(transactionId: string): Promise<ApiResponse<{ success: boolean; message: string; cancelled_order: string }>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.PAYMENTS.CANCEL(transactionId)}`, {
        method: 'POST',
        headers: this.getHeaders()
      });

      return await this.handleResponse<{ success: boolean; message: string; cancelled_order: string }>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 7. Cleanup Payments
  async cleanupPayments(): Promise<ApiResponse<{ success: boolean; message: string; cleaned_count: number }>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.PAYMENTS.CLEANUP}`, {
        method: 'POST',
        headers: this.getHeaders()
      });

      return await this.handleResponse<{ success: boolean; message: string; cleaned_count: number }>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // =============================================
  // SMS BILLING ENDPOINTS - Updated to match backend API
  // =============================================

  // 1. List SMS Packages
  async getSMSPackages(): Promise<ApiResponse<{ results: SMSPackage[]; count: number }>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.SMS.PACKAGES}`, {
        headers: this.getHeaders()
      });

      return await this.handleResponse<{ results: SMSPackage[]; count: number }>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 1b. List WhatsApp Packages — same endpoint admin uses, filtered with ?type=whatsapp.
  // Backend returns the same SMSPackage shape so consumers can reuse render code.
  async getWhatsAppPackages(): Promise<ApiResponse<{ results: SMSPackage[]; count: number }>> {
    try {
      const response = await fetch(
        `${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.SMS.PACKAGES}?type=whatsapp`,
        { headers: this.getHeaders() }
      );
      return await this.handleResponse<{ results: SMSPackage[]; count: number }>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 2. Get SMS Balance (updated to use new interface)
  async getSMSBalance(): Promise<ApiResponse<SMSBalance>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.SMS.BALANCE}`, {
        headers: this.getHeaders()
      });

      return await this.handleResponse<SMSBalance>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // Get WhatsApp Credit Balance
  async getWhatsAppCreditBalance(): Promise<ApiResponse<WhatsAppCreditBalance>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.MESSAGING.WHATSAPP_BILLING.BALANCE}`, {
        headers: this.getHeaders()
      });

      return await this.handleResponse<WhatsAppCreditBalance>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 3. Create Purchase (legacy endpoint)
  async createPurchase(data: {
    package_id: string;
    payment_method: string;
    payment_reference?: string;
  }): Promise<ApiResponse<Purchase>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.SMS.PURCHASE}`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify(data)
      });

      return await this.handleResponse<Purchase>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 4. List Purchases (Deprecated - use getSMSPurchaseHistory instead)
  async getPurchases(): Promise<ApiResponse<{ results: Purchase[] }>> {
    try {
      // Redirect to new purchase history endpoint with pagination
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.SMS.PURCHASE_HISTORY}`, {
        headers: this.getHeaders()
      });

      return await this.handleResponse<{ results: Purchase[] }>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 5. Purchase History
  async getPurchaseHistory(query: PurchaseHistoryQuery = {}): Promise<ApiResponse<{ results: Purchase[] }>> {
    try {
      const params = new URLSearchParams();
      if (query.status) params.append('status', query.status);
      if (query.start_date) params.append('start_date', query.start_date);
      if (query.end_date) params.append('end_date', query.end_date);
      if (query.page) params.append('page', query.page.toString());
      if (query.page_size) params.append('page_size', query.page_size.toString());

      const url = `${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.SMS.PURCHASE_HISTORY}${params.toString() ? '?' + params.toString() : ''}`;
      const response = await fetch(url, {
        headers: this.getHeaders()
      });

      return await this.handleResponse<{ results: Purchase[] }>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 6. Usage Statistics
  async getUsageStatistics(): Promise<ApiResponse<{
    current_balance: number;
    total_usage: {
      credits: number;
      cost: number;
    };
    daily_usage: Array<{
      date: string;
      credits: number;
      cost: number;
    }>;
  }>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.SMS.USAGE_STATISTICS}`, {
        headers: this.getHeaders()
      });

      return await this.handleResponse<{
        current_balance: number;
        total_usage: {
          credits: number;
          cost: number;
        };
        daily_usage: Array<{
          date: string;
          credits: number;
          cost: number;
        }>;
      }>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 7. Get Purchase Statistics (Completed Purchases Only)
  async getPurchaseStats(): Promise<ApiResponse<{
    total_spent: number;
    total_credits: number;
    total_purchases: number;
    completed_purchases: number;
    success_rate: number;
  }>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.SMS.PURCHASE_STATS}`, {
        headers: this.getHeaders()
      });

      return await this.handleResponse<{
        total_spent: number;
        total_credits: number;
        total_purchases: number;
        completed_purchases: number;
        success_rate: number;
      }>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // =============================================
  // BILLING HISTORY ENDPOINTS
  // =============================================

  // 1. Comprehensive Billing History (RECOMMENDED)
  async getComprehensiveBillingHistory(params?: {
    page?: number;
    page_size?: number;
    status?: string;
    transaction_type?: string;
    start_date?: string;
    end_date?: string;
  }): Promise<ApiResponse<{
    transactions: Array<{
      id: string;
      type: string;
      type_display: string;
      invoice_number: string;
      amount: number;
      currency: string;
      status: string;
      status_display: string;
      payment_method: string;
      payment_method_display: string;
      credits: number;
      package_name: string;
      unit_price: number;
      created_at: string;
      completed_at: string | null;
      description: string;
      icon: string;
      color: string;
    }>;
    summary: {
      total_transactions: number;
      total_amount: number;
      total_credits: number;
      currency: string;
    };
    pagination: {
      count: number;
      next: string | null;
      previous: string | null;
      page: number;
      page_size: number;
      total_pages: number;
    };
  }>> {
    try {
      const queryParams = new URLSearchParams();
      if (params?.page) queryParams.append('page', params.page.toString());
      if (params?.page_size) queryParams.append('page_size', params.page_size.toString());
      if (params?.status) queryParams.append('status', params.status);
      if (params?.transaction_type) queryParams.append('transaction_type', params.transaction_type);
      if (params?.start_date) queryParams.append('start_date', params.start_date);
      if (params?.end_date) queryParams.append('end_date', params.end_date);

      const url = `${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.HISTORY_DETAILED.COMPREHENSIVE}${queryParams.toString() ? '?' + queryParams.toString() : ''}`;
      const response = await fetch(url, {
        headers: this.getHeaders()
      });

      return await this.handleResponse(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 2. Legacy Comprehensive Billing History
  async getBillingHistory(params?: {
    start_date?: string;
    end_date?: string;
  }): Promise<ApiResponse<{
    summary: {
      total_purchased: number;
      total_credits_purchased: number;
      total_usage_cost: number;
      total_credits_used: number;
      current_balance: number;
      total_purchases: number;
      total_payments: number;
      total_usage_records: number;
    };
    purchases: Purchase[];
    payments: Array<{
      id: string;
      order_id: string;
      amount: number;
      currency: string;
      payment_method: string;
      status: string;
      created_at: string;
    }>;
    usage_records: Array<{
      id: string;
      credits_used: number;
      cost: number;
      created_at: string;
    }>;
    custom_purchases: Array<{
      id: string;
      credits: number;
      unit_price: number;
      total_price: number;
      active_tier: string;
      status: string;
      created_at: string;
    }>;
  }>> {
    try {
      const queryParams = new URLSearchParams();
      if (params?.start_date) queryParams.append('start_date', params.start_date);
      if (params?.end_date) queryParams.append('end_date', params.end_date);

      const url = `${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.HISTORY_DETAILED.BASE}${queryParams.toString() ? '?' + queryParams.toString() : ''}`;
      const response = await fetch(url, {
        headers: this.getHeaders()
      });

      return await this.handleResponse(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 2. Billing History Summary with Charts
  async getBillingHistorySummary(params?: {
    period?: '7d' | '30d' | '90d' | '1y';
    start_date?: string;
    end_date?: string;
  }): Promise<ApiResponse<{
    summary: {
      total_purchased: number;
      total_credits_purchased: number;
      total_usage_cost: number;
      total_credits_used: number;
      current_balance: number;
      total_purchases: number;
      total_payments: number;
      total_usage_records: number;
      period: string;
      start_date: string;
      end_date: string;
    };
    charts: {
      monthly_usage: Array<{
        month: string;
        credits: number;
        cost: number;
      }>;
      payment_methods: Array<{
        method: string;
        count: number;
        amount: number;
      }>;
    };
  }>> {
    try {
      const queryParams = new URLSearchParams();
      if (params?.period) queryParams.append('period', params.period);
      if (params?.start_date) queryParams.append('start_date', params.start_date);
      if (params?.end_date) queryParams.append('end_date', params.end_date);

      const url = `${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.HISTORY_DETAILED.SUMMARY}${queryParams.toString() ? '?' + queryParams.toString() : ''}`;
      const response = await fetch(url, {
        headers: this.getHeaders()
      });

      return await this.handleResponse(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 3. Detailed Purchase History (New API)
  async getDetailedPurchaseHistory(params?: {
    status?: string;
    start_date?: string;
    end_date?: string;
    page?: number;
    page_size?: number;
  }): Promise<ApiResponse<{
    purchases: Purchase[];
    pagination: {
      count: number;
      next: string | null;
      previous: string | null;
      page: number;
      page_size: number;
      total_pages: number;
    };
  }>> {
    try {
      const queryParams = new URLSearchParams();
      if (params?.status) queryParams.append('status', params.status);
      if (params?.start_date) queryParams.append('start_date', params.start_date);
      if (params?.end_date) queryParams.append('end_date', params.end_date);
      if (params?.page) queryParams.append('page', params.page.toString());
      if (params?.page_size) queryParams.append('page_size', params.page_size.toString());

      const url = `${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.HISTORY_DETAILED.PURCHASES}${queryParams.toString() ? '?' + queryParams.toString() : ''}`;
      const response = await fetch(url, {
        headers: this.getHeaders()
      });

      return await this.handleResponse(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 4. Detailed Payment History
  async getDetailedPaymentHistory(params?: {
    status?: string;
    payment_method?: string;
    start_date?: string;
    end_date?: string;
    page?: number;
    page_size?: number;
  }): Promise<ApiResponse<{
    transactions: Array<{
      id: string;
      order_id: string;
      zenopay_order_id: string;
      invoice_number: string;
      amount: number;
      currency: string;
      buyer_email: string;
      buyer_name: string;
      buyer_phone: string;
      payment_method: string;
      payment_method_display: string;
      status: string;
      status_display: string;
      zenopay_reference: string;
      zenopay_transid: string;
      zenopay_channel: string;
      zenopay_msisdn: string;
      webhook_received: boolean;
      created_at: string;
      updated_at: string;
      completed_at: string | null;
      failed_at: string | null;
      error_message: string;
      purchase_data: {
        id: string;
        package_name: string;
        credits: number;
        unit_price: number;
      };
    }>;
    pagination: {
      count: number;
      next: string | null;
      previous: string | null;
      page: number;
      page_size: number;
      total_pages: number;
    };
  }>> {
    try {
      const queryParams = new URLSearchParams();
      if (params?.status) queryParams.append('status', params.status);
      if (params?.payment_method) queryParams.append('payment_method', params.payment_method);
      if (params?.start_date) queryParams.append('start_date', params.start_date);
      if (params?.end_date) queryParams.append('end_date', params.end_date);
      if (params?.page) queryParams.append('page', params.page.toString());
      if (params?.page_size) queryParams.append('page_size', params.page_size.toString());

      const url = `${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.HISTORY_DETAILED.PAYMENTS}${queryParams.toString() ? '?' + queryParams.toString() : ''}`;
      const response = await fetch(url, {
        headers: this.getHeaders()
      });

      return await this.handleResponse(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 5. Detailed Usage History
  async getDetailedUsageHistory(params?: {
    start_date?: string;
    end_date?: string;
    page?: number;
    page_size?: number;
  }): Promise<ApiResponse<{
    usage_records: Array<{
      id: string;
      credits_used: number;
      cost: number;
      created_at: string;
    }>;
    pagination: {
      count: number;
      next: string | null;
      previous: string | null;
      page: number;
      page_size: number;
      total_pages: number;
    };
  }>> {
    try {
      const queryParams = new URLSearchParams();
      if (params?.start_date) queryParams.append('start_date', params.start_date);
      if (params?.end_date) queryParams.append('end_date', params.end_date);
      if (params?.page) queryParams.append('page', params.page.toString());
      if (params?.page_size) queryParams.append('page_size', params.page_size.toString());

      const url = `${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.HISTORY_DETAILED.USAGE}${queryParams.toString() ? '?' + queryParams.toString() : ''}`;
      const response = await fetch(url, {
        headers: this.getHeaders()
      });

      return await this.handleResponse(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // =============================================
  // SUBSCRIPTION MANAGEMENT ENDPOINTS
  // =============================================

  // 1. List Billing Plans
  async getBillingPlans(): Promise<ApiResponse<{ results: BillingPlan[] }>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.PLANS}`, {
        headers: this.getHeaders()
      });

      return await this.handleResponse<{ results: BillingPlan[] }>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 2. Get Subscription
  async getSubscription(): Promise<ApiResponse<Subscription>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.SUBSCRIPTION}`, {
        headers: this.getHeaders()
      });

      return await this.handleResponse<Subscription>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // Get feature access map for the caller's active tenant (billing/features/)
  async getFeatureAccess(): Promise<ApiResponse<Record<string, boolean>>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.FEATURES}`, {
        headers: this.getHeaders()
      });

      return await this.handleResponse<Record<string, boolean>>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // Get platform-wide "Coming Soon" flags (billing/coming-soon/) — same for
  // every user regardless of tenant or plan; admin-toggled from senda-dashboard.
  async getComingSoonFeatures(): Promise<ApiResponse<Record<string, boolean>>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.COMING_SOON}`, {
        headers: this.getHeaders()
      });

      return await this.handleResponse<Record<string, boolean>>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // Get Billing Balance (new endpoint)
  async getBillingBalance(): Promise<ApiResponse<{
    credits: number;
    total_purchased: number;
    total_used: number;
    last_purchase?: string;
    package_history?: Array<{
      package_name: string;
      credits: number;
      purchased_at: string;
    }>;
  }>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.BALANCE}`, {
        headers: this.getHeaders()
      });

      return await this.handleResponse<{
        credits: number;
        total_purchased: number;
        total_used: number;
        last_purchase?: string;
        package_history?: Array<{
          package_name: string;
          credits: number;
          purchased_at: string;
        }>;
      }>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // Get Billing Packages (new endpoint)
  async getBillingPackages(): Promise<ApiResponse<Array<{
    id: number;
    name: string;
    credits: number;
    price: number;
    currency: string;
    savings_percentage: number;
  }>>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.PACKAGES}`, {
        headers: this.getHeaders()
      });

      return await this.handleResponse<Array<{
        id: number;
        name: string;
        credits: number;
        price: number;
        currency: string;
        savings_percentage: number;
      }>>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 3. Get Billing Overview
  async getBillingOverview(): Promise<ApiResponse<{
    sms_balance: {
      credits: number;
      total_purchased: number;
      total_used: number;
    };
    recent_purchases: Array<{
      id: string;
      package_name: string;
      credits: number;
      amount: number;
      status: string;
      created_at: string;
    }>;
    active_payments: Array<{
      transaction_id: string;
      order_id: string;
      amount: number;
      status: string;
      created_at: string;
    }>;
  }>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.OVERVIEW}`, {
        headers: this.getHeaders()
      });

      return await this.handleResponse<{
        sms_balance: {
          credits: number;
          total_purchased: number;
          total_used: number;
        };
        recent_purchases: Array<{
          id: string;
          package_name: string;
          credits: number;
          amount: number;
          status: string;
          created_at: string;
        }>;
        active_payments: Array<{
          transaction_id: string;
          order_id: string;
          amount: number;
          status: string;
          created_at: string;
        }>;
      }>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 4. List Usage Records
  async getUsageRecords(): Promise<ApiResponse<{ results: UsageRecord[] }>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.BILLING.USAGE}`, {
        headers: this.getHeaders()
      });

      return await this.handleResponse<{ results: UsageRecord[] }>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  async createSubscription(planId: string): Promise<ApiResponse> {
    return this.request('/billing/subscription/create/', {
      method: 'POST',
      body: JSON.stringify({ plan_id: planId }),
    });
  }

  async cancelSubscription(): Promise<ApiResponse> {
    return this.request('/billing/subscription/cancel/', {
      method: 'POST',
    });
  }

  async getUsage(): Promise<ApiResponse<Usage>> {
    return this.request<Usage>('/billing/usage/');
  }


  // =============================================
  // SENDER ID MANAGEMENT ENDPOINTS - Updated to match backend API
  // =============================================

  // 1. Request Custom Sender ID
  async requestCustomSenderID(data: {
    request_type: 'custom';
    requested_sender_id: string;
    sample_content: string;
    business_justification: string;
  }): Promise<ApiResponse<{
    id: string;
    requested_sender_id: string;
    status: string;
    created_at: string;
  }>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.MESSAGING.SENDER_ID_REQUESTS.BASE}`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify(data)
      });

      return await this.handleResponse<{
        id: string;
        requested_sender_id: string;
        status: string;
        created_at: string;
      }>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 2. Get Sender ID Requests

  // 5. Attach Sender ID to SMS Package
  async attachSenderIDToPackage(data: {
    sender_id_request: string;
    sms_package: string;
  }): Promise<ApiResponse<{ message: string }>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.MESSAGING.SENDER_ID_REQUESTS.USAGE}`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify(data)
      });

      return await this.handleResponse<{ message: string }>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // =============================================
  // DEFAULT SENDER ID ENDPOINTS
  // =============================================

  // 1. Get Default Sender Overview
  async getDefaultSenderOverview(): Promise<ApiResponse<{
    default_sender: string;
    current_sender_id: string | null;
    active_request: {
      id: string;
      requested_sender_id: string;
      request_type: string;
      status: string;
      sample_content: string;
      created_at: string;
    } | null;
    can_request: boolean;
    reason: string | null;
    balance: {
      credits: number;
      needs_purchase: boolean;
    };
    actions: {
      request_default_url: string;
      status_url: string;
      available_url: string;
      purchase_url: string;
    };
  }>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.MESSAGING.SENDER_ID_REQUESTS.DEFAULT_OVERVIEW}`, {
        headers: this.getHeaders()
      });

      return await this.handleResponse(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 2. Request Default Sender ID
  async requestDefaultSenderID(): Promise<ApiResponse<{
    message: string;
    sender_id_request: {
      id: string;
      requested_sender_id: string;
      request_type: string;
      status: string;
      sample_content: string;
      created_at: string;
    };
  }>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.MESSAGING.SENDER_ID_REQUESTS.REQUEST_DEFAULT}`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({})
      });

      return await this.handleResponse(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 2a. Get Available Sender IDs
  async getAvailableSenderIDList(): Promise<ApiResponse<{
    available_sender_ids: Array<{
      id: string;
      requested_sender_id: string;
      sample_content: string;
    }>;
  }>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.MESSAGING.SENDER_ID_REQUESTS.AVAILABLE}`, {
        headers: this.getHeaders()
      });

      return await this.handleResponse(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 2b. Cancel/Detach Default Sender ID
  async cancelDefaultSenderID(): Promise<ApiResponse<{
    success: boolean;
    message: string;
  }>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.MESSAGING.SENDER_ID_REQUESTS.CANCEL_DEFAULT}`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify({})
      });

      return await this.handleResponse(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 3. Get Sender ID Request Status
  async getSenderIDRequestStatus(): Promise<ApiResponse<{
    sms_balance: {
      credits: number;
      total_purchased: number;
      can_request_sender_id: boolean;
    };
    sender_id_requests: Array<{
      id: string;
      requested_sender_id: string;
      request_type: string;
      status: string;
      sample_content: string;
      created_at: string;
    }>;
  }>> {
    try {
      const response = await fetch(`${API_BASE_URL}${API_CONFIG.ENDPOINTS.MESSAGING.SENDER_ID_REQUESTS.DEFAULT_OVERVIEW}`, {
        headers: this.getHeaders()
      });

      return await this.handleResponse(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }


  // =============================================
  // SENDER NAME ENDPOINTS - COMPREHENSIVE API (Legacy)
  // =============================================

  // 1. SUBMIT SENDER NAME REQUEST
  // POST /api/messaging/sender-requests/submit/
  async submitSenderRequest(formData: FormData): Promise<ApiResponse<SenderNameRequest>> {
    try {
      const response = await fetch(`${API_BASE_URL}/messaging/sender-requests/submit/`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.token}`
        },
        body: formData
      });

      return await this.handleResponse<SenderNameRequest>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }
  // NEW FLOW - Step 1: Create Sender Request (JSON only)
  // POST /api/messaging/sender-requests/submit/
  async createSenderRequest(data: {
    requested_sender_id: string;
    phone_number: string;
    sample_content: string;
  }): Promise<ApiResponse<SenderNameRequest>> {
    try {
      const response = await fetch(`${API_BASE_URL}/messaging/sender-requests/submit/`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(data)
      });

      return await this.handleResponse<SenderNameRequest>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // NEW FLOW - Step 2: Upload KYC Documents
  // POST /api/messaging/sender-requests/{sender_request_id}/kyc-documents/
  async uploadKycDocuments(
    senderRequestId: string,
    files: File[],
    documentType: string = "ID"
  ): Promise<ApiResponse<{ kyc_documents: Array<{ id: number; file: string }>; message: string }>> {
    try {
      // Use FormData for file upload (multipart/form-data)
      const formData = new FormData();
      formData.append('document_type', documentType);

      // Append each file to the form data
      files.forEach((file) => {
        formData.append('kyc_documents', file);
      });

      const response = await fetch(
        `${API_BASE_URL}/messaging/sender-requests/${senderRequestId}/kyc-documents/`,
        {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${this.token}`
            // Don't set Content-Type - browser will set it with boundary for FormData
          },
          body: formData
        }
      );

      return await this.handleResponse<{ kyc_documents: Array<{ id: number; file: string }>; message: string }>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // NEW FLOW - Step 3: Initiate Payment
  // POST /api/messaging/sender-requests/{sender_request_id}/initiate-payment/
  async initiatePaymentForSenderRequest(
    senderRequestId: string,
    phoneNumber: string
  ): Promise<ApiResponse<SenderRequestPaymentResponse>> {
    try {
      const response = await fetch(
        `${API_BASE_URL}/messaging/sender-requests/${senderRequestId}/initiate-payment/`,
        {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${this.token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            phone_number: phoneNumber
          })
        }
      );

      // Special handling for 402 Payment Required - this is a success response
      if (response.status === 402) {
        const data = await response.json();
        return {
          success: true,
          data: data as SenderRequestPaymentResponse,
          message: data.message,
          status: response.status
        };
      }

      return await this.handleResponse<SenderRequestPaymentResponse>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // NEW - Repay for unpaid sender request
  // POST /api/messaging/sender-requests/{id}/repay/
  async repayForSenderRequest(
    senderRequestId: string,
    phoneNumber: string
  ): Promise<ApiResponse<SenderRequestPaymentResponse>> {
    try {
      const response = await fetch(
        `${API_BASE_URL}/messaging/sender-requests/${senderRequestId}/repay/`,
        {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${this.token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            phone_number: phoneNumber
          })
        }
      );

      // Special handling for 402 Payment Required - this is a success response
      if (response.status === 402) {
        const data = await response.json();
        return {
          success: true,
          data: data as SenderRequestPaymentResponse,
          message: data.message,
          status: response.status
        };
      }

      return await this.handleResponse<SenderRequestPaymentResponse>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // Helper method to convert File to base64
  private fileToBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => {
        const result = reader.result as string;
        // Extract base64 part after the comma
        const base64 = result.split(',')[1];
        resolve(base64);
      };
      reader.onerror = (error) => reject(error);
    });
  }

  // DEPRECATED - Old combined method (keeping for backward compatibility)
  // POST /api/messaging/sender-requests/submit/
  async submitSenderRequestJSON(data: {
    requested_sender_id: string;
    request_type: string;
    sample_content: string;
    sender_name_purpose?: string;
    phone_number?: string;
    kyc_documents?: File[];
  }): Promise<ApiResponse<SenderNameRequest>> {
    try {
      const formData = new FormData();
      formData.append('requested_sender_id', data.requested_sender_id);
      formData.append('request_type', data.request_type);
      formData.append('sample_content', data.sample_content);

      // Only append optional fields if they exist
      if (data.sender_name_purpose) {
        formData.append('sender_name_purpose', data.sender_name_purpose);
      }

      if (data.phone_number) {
        formData.append('phone_number', data.phone_number);
      }

      // Append each file to kyc_documents array
      if (data.kyc_documents && data.kyc_documents.length > 0) {
        data.kyc_documents.forEach((file) => {
          formData.append('kyc_documents', file);
        });
      }

      const response = await fetch(`${API_BASE_URL}/messaging/sender-requests/submit/`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.token}`
          // Don't set Content-Type - browser will set it with boundary for FormData
        },
        body: formData
      });

      return await this.handleResponse<SenderNameRequest>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // DEPRECATED - Old combined method (keeping for backward compatibility)
  // POST /api/messaging/sender-requests/
  async submitSenderRequestWithPayment(data: {
    requested_sender_id: string;
    phone_number: string;
    sample_content: string;
    reason?: string;
    additional_info?: string;
    kyc_documents?: File[];
  }): Promise<ApiResponse<SenderRequestPaymentResponse>> {
    try {
      const formData = new FormData();
      formData.append('requested_sender_id', data.requested_sender_id);
      formData.append('phone_number', data.phone_number);
      formData.append('sample_content', data.sample_content);

      // Only append optional fields if they exist
      if (data.reason) {
        formData.append('reason', data.reason);
      }

      if (data.additional_info) {
        formData.append('additional_info', data.additional_info);
      }

      // Append each KYC document file
      if (data.kyc_documents && data.kyc_documents.length > 0) {
        data.kyc_documents.forEach((file) => {
          formData.append('kyc_documents', file);
        });
      }

      const response = await fetch(`${API_BASE_URL}/messaging/sender-requests/`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.token}`
          // Don't set Content-Type - browser will set it with boundary for FormData
        },
        body: formData

      });

      // Special handling for 402 Payment Required - this is a success response
      if (response.status === 402) {
        const data = await response.json();
        return {
          success: true,
          data: data as SenderRequestPaymentResponse,
          message: data.message,
          status: response.status
        };
      }

      return await this.handleResponse<SenderRequestPaymentResponse>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // Check payment status for a sender ID request
  // GET /api/v1/zenopay-status/?order_id=<ORDER_ID>
  async checkSenderPaymentStatus(orderId: string): Promise<ApiResponse<{
    status: string;
    order_id: string;
    remote?: {
      order_id: string;
      amount: string;
      payment_status: string;
      transid: string;
      channel: string;
      msisdn: string;
      timestamp: string;
    };
  }>> {
    try {
      const response = await fetch(`${API_BASE_URL}/v1/zenopay-status/?order_id=${encodeURIComponent(orderId)}`, {
        method: 'GET',
        headers: this.getHeaders()
      });

      return await this.handleResponse<{
        status: string;
        order_id: string;
        remote?: {
          order_id: string;
          amount: string;
          payment_status: string;
          transid: string;
          channel: string;
          msisdn: string;
          timestamp: string;
        };
      }>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // GET SENDER REQUEST FEE
  // GET /api/messaging/sender-requests/fee/
  async getSenderRequestFee(): Promise<ApiResponse<{
    success: boolean;
    currency: string;
    amount: number;
    data: { currency: string; amount: number };
  }>> {
    try {
      const response = await fetch(`${API_BASE_URL}/messaging/sender-requests/fee/`, {
        method: 'GET',
        headers: this.getHeaders()
      });

      return await this.handleResponse<{
        success: boolean;
        currency: string;
        amount: number;
        data: { currency: string; amount: number };
      }>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 2. GET USER REQUESTS
  // GET /api/messaging/sender-requests/
  async getUserRequests(page = 1, pageSize = 10, status: string | null = null, search: string | null = null): Promise<ApiResponse<{
    results: SenderNameRequest[];
    count: number;
    next?: string;
    previous?: string;
  }>> {
    try {
      // Use the user-specific endpoint to ensure we only get current user's requests
      let url = `${API_BASE_URL}/messaging/sender-requests/?page=${page}&page_size=${pageSize}`;

      if (status) url += `&status=${status}`;
      if (search) url += `&search=${encodeURIComponent(search)}`;


      const response = await fetch(url, {
        headers: this.getHeaders()
      });

      const result = await this.handleResponse<{
        results: SenderNameRequest[];
        count: number;
        next?: string;
        previous?: string;
      }>(response);

      logger.debug('Request processed');
      return result;
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 3. GET REQUEST DETAILS
  // GET /api/messaging/sender-requests/{request_id}/
  async getRequestDetails(requestId: string): Promise<ApiResponse<SenderNameRequest>> {
    try {
      const response = await fetch(`${API_BASE_URL}/messaging/sender-requests/${requestId}/`, {
        headers: this.getHeaders()
      });

      return await this.handleResponse<SenderNameRequest>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 4. GET UNIFIED SENDER NAMES
  // GET /api/messaging/sender-ids/
  async getUnifiedSenderNames(tenantId?: string): Promise<ApiResponse<UnifiedSenderNamesResponse>> {
    try {
      let url = `${API_BASE_URL}/messaging/sender-ids/`;
      if (tenantId) {
        url += `?tenant_id=${tenantId}`;
      }
      // Ensure URL is clean with no extra spaces
      url = url.trim();

      const response = await fetch(url, {
        headers: this.getHeaders()
      });

      const result = await this.handleResponse<UnifiedSenderNamesResponse>(response);
      return result;
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 4B. GET PAGINATED SENDER NAMES
  // GET /sms/sender-names?page=1&page_size=20
  async getPaginatedSenderNames(page: number = 1, pageSize: number = 20): Promise<ApiResponse<PaginatedSenderNamesResponse>> {
    try {
      const url = `${API_BASE_URL}/sms/sender-names/?page=${page}&page_size=${pageSize}`;
      const response = await fetch(url.trim(), {
        headers: this.getHeaders()
      });

      const result = await this.handleResponse<PaginatedSenderNamesResponse>(response);
      return result;
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 5. GET STATISTICS
  // GET /api/messaging/sender-requests/stats/
  async getStatistics(): Promise<ApiResponse<SenderNameStats>> {
    try {
      const response = await fetch(`${API_BASE_URL}/messaging/sender-requests/stats/`, {
        headers: this.getHeaders()
      });

      return await this.handleResponse<SenderNameStats>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 5. UPDATE REQUEST (ADMIN ONLY)
  // PUT /api/messaging/sender-requests/{request_id}/update/
  async updateRequest(requestId: string, updateData: {
    status?: string;
    admin_notes?: string;
  }): Promise<ApiResponse<SenderNameRequest>> {
    try {
      const response = await fetch(`${API_BASE_URL}/messaging/sender-requests/${requestId}/update/`, {
        method: 'PUT',
        headers: this.getHeaders(),
        body: JSON.stringify(updateData)
      });

      return await this.handleResponse<SenderNameRequest>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 6. DELETE REQUEST
  // DELETE /api/messaging/sender-requests/{request_id}/delete/
  async deleteRequest(requestId: string): Promise<ApiResponse> {
    try {
      const response = await fetch(`${API_BASE_URL}/messaging/sender-requests/${requestId}/delete/`, {
        method: 'DELETE',
        headers: this.getHeaders()
      });

      return await this.handleResponse<SenderNameRequest>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 7. ADMIN DASHBOARD
  // GET /api/messaging/sender-requests/admin/dashboard/
  async getAdminDashboard(): Promise<ApiResponse<{
    stats: SenderNameStats;
    recent_requests: SenderNameRequest[];
    pending_requests: SenderNameRequest[];
    tenant_name: string;
    admin_user: string;
  }>> {
    try {
      const response = await fetch(`${API_BASE_URL}/messaging/sender-requests/admin/dashboard/`, {
        headers: this.getHeaders()
      });

      return await this.handleResponse<{
        stats: SenderNameStats;
        recent_requests: SenderNameRequest[];
        pending_requests: SenderNameRequest[];
        tenant_name: string;
        admin_user: string;
      }>(response);
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 8. AUTHENTICATION CHECK
  // GET /api/auth/profile/
  async checkAuth(): Promise<ApiResponse<User>> {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/profile/`, {
        headers: this.getHeaders()
      });

      if (response.ok) {
        const data = await response.json();
        return { success: true, data: data, status: response.status };
      } else {
        return { success: false, status: response.status };
      }
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0
      };
    }
  }

  // 9. REFRESH TOKEN (via the shared single-flight helper)
  // POST /api/auth/token/refresh/
  // Delegates to refreshAccessToken() so the new access token (and rotated
  // refresh token) is PERSISTED before the caller retries — previously this
  // returned the new token without saving it, so retries re-sent the stale one.
  async refreshTokenFromStorage(): Promise<ApiResponse<{ access: string }>> {
    const outcome = await this.refreshAccessToken();
    if (outcome.ok && outcome.access) {
      return { success: true, data: { access: outcome.access }, status: 200 };
    }
    return {
      success: false,
      error: outcome.sessionExpired ? 'Session expired. Please login again.' : 'Could not refresh token',
      // status 0 = transient (network/5xx): callers must not treat it as a dead session.
      status: outcome.sessionExpired ? 401 : 0,
    };
  }

  // ========================================
  // ERROR HANDLING FUNCTIONS
  // ========================================
  async handleAPIError(result: ApiResponse, context = 'operation'): Promise<boolean> {
    if (!result.success) {
      logger.error(`${context} failed`, { status: result.status });

      // Handle specific error types
      if (result.status === 401) {
        // Token expired, try to refresh
        return await this.refreshTokenAndRetry(context);
      } else if (result.status === 403) {
        logger.error('Access denied');
      } else if (result.status === 404) {
        logger.error('Resource not found');
      } else if (result.status === 400) {
        logger.error('Validation error');
      } else if (result.status === 500) {
        logger.error('Server error');
      } else {
        logger.error('Unexpected error occurred');
      }
      return false;
    }
    return true;
  }

  async refreshTokenAndRetry(context: string): Promise<boolean> {
    logger.debug('Token expired, attempting to refresh');
    const refreshResult = await this.refreshTokenFromStorage();

    if (refreshResult.success) {
      logger.debug('Token refreshed successfully');
      return true;
    } else {
      logger.debug('Token refresh failed, redirecting to login');
      this.redirectToLogin();
      return false;
    }
  }

  redirectToLogin() {
    window.location.href = '/login/';
  }

  // ========================================
  // STATUS HELPER FUNCTIONS
  // ========================================
  getStatusEmoji(status: string): string {
    const statusEmojis: Record<string, string> = {
      'pending': '',
      'approved': '',
      'rejected': '',
      'requires_changes': ''
    };
    return statusEmojis[status] || '';
  }

  getStatusText(status: string): string {
    const statusTexts: Record<string, string> = {
      'pending': 'Pending Review',
      'approved': 'Approved',
      'rejected': 'Rejected',
      'requires_changes': 'Requires Changes'
    };
    return statusTexts[status] || status;
  }

  // ========================================
  // LEGACY METHODS (for backward compatibility)
  // ========================================
  async getSenderNameRequests(): Promise<ApiResponse<{
    results: SenderNameRequest[];
    count: number;
    next?: string;
    previous?: string;
  }>> {
    return this.getUserRequests(1, 10);
  }

  async createSenderNameRequest(data: CreateSenderNameRequest): Promise<ApiResponse<SenderNameRequest>> {
    const formData = new FormData();
    formData.append('sender_name', data.sender_name);
    formData.append('use_case', data.use_case);

    if (data.supporting_documents) {
      data.supporting_documents.forEach((file) => {
        formData.append('supporting_documents', file);
      });
    }

    return this.submitSenderRequest(formData);
  }

  async getSenderNameRequest(requestId: string): Promise<ApiResponse<SenderNameRequest>> {
    return this.getRequestDetails(requestId);
  }

  async updateSenderNameRequest(requestId: string, data: UpdateSenderNameRequest): Promise<ApiResponse<SenderNameRequest>> {
    // Admin-only status/notes changes keep using the admin call.
    if (data.status || data.admin_notes) {
      const updateData: { status?: string; admin_notes?: string } = {};
      if (data.status) updateData.status = data.status;
      if (data.admin_notes) updateData.admin_notes = data.admin_notes;
      return this.updateRequest(requestId, updateData);
    }
    return this.resubmitSenderRequest(requestId, data);
  }

  // A customer edits their own request (status pending / requires_changes / awaiting_kyc).
  // PATCH /api/messaging/sender-requests/{id}/  (multipart: requested_sender_id, sample_content, kyc_documents)
  // A request in "requires_changes" goes back to "pending" for review.
  async resubmitSenderRequest(requestId: string, data: UpdateSenderNameRequest): Promise<ApiResponse<SenderNameRequest>> {
    try {
      const form = new FormData();
      if (data.sender_name !== undefined) form.append('requested_sender_id', data.sender_name);
      const sample = data.sample_content ?? data.use_case;
      if (sample !== undefined) form.append('sample_content', sample);
      (data.supporting_documents || []).forEach((file) => form.append('kyc_documents', file));
      const response = await fetch(`${API_BASE_URL}/messaging/sender-requests/${requestId}/`, {
        method: 'PATCH',
        headers: this.getHeaders(false),
        body: form,
      });
      // The view answers {success, message, data: <the updated request>}.
      const result = await this.handleResponse<{ data?: SenderNameRequest }>(response);
      if (result.success && result.data?.data) {
        return { ...result, data: result.data.data };
      }
      return result as unknown as ApiResponse<SenderNameRequest>;
    } catch (error) {
      return {
        success: false,
        error: 'Network error: ' + (error instanceof Error ? error.message : 'Unknown error'),
        status: 0,
      };
    }
  }

  async deleteSenderNameRequest(requestId: string): Promise<ApiResponse> {
    return this.deleteRequest(requestId);
  }

  async getSenderNameStats(): Promise<ApiResponse<SenderNameStats>> {
    return this.getStatistics();
  }


  async createSMSPurchase(data: {
    package_id: string;
    payment_method: string;
    payment_reference?: string;
  }): Promise<ApiResponse<{
    purchase_id: string;
    invoice_number: string;
    credits: number;
    amount: number;
    status: string;
    new_balance: number;
  }>> {
    return this.request('/billing/sms/purchase/', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getSMSPurchaseHistory(params?: {
    status?: string;
    start_date?: string;
    end_date?: string;
    page?: number;
    page_size?: number;
  }): Promise<ApiResponse<{
    purchases: Array<{
      id: string;
      invoice_number: string;
      package_name: string;
      credits: number;
      amount: number;
      unit_price: number;
      payment_method: string;
      status: string;
      created_at: string;
      completed_at: string | null;
    }>;
    pagination: {
      page: number;
      page_size: number;
      total_count: number;
      total_pages: number;
      has_next: boolean;
      has_previous: boolean;
    };
  }>> {
    const queryParams = new URLSearchParams();
    if (params?.status) queryParams.append('status', params.status);
    if (params?.start_date) queryParams.append('start_date', params.start_date);
    if (params?.end_date) queryParams.append('end_date', params.end_date);
    if (params?.page) queryParams.append('page', params.page.toString());
    if (params?.page_size) queryParams.append('page_size', params.page_size.toString());

    const endpoint = `/billing/sms/purchases/history/${queryParams.toString() ? `?${queryParams.toString()}` : ''}`;
    return this.request(endpoint);
  }

  async getSMSUsageStatistics(): Promise<ApiResponse<{
    current_balance: number;
    total_usage: {
      credits: number;
      cost: number;
    };
    monthly_usage: {
      credits: number;
      cost: number;
    };
    weekly_usage: {
      credits: number;
      cost: number;
    };
  }>> {
    return this.request('/billing/sms/usage/statistics/');
  }

  // =============================================
  // SMART CAMPAIGN ENDPOINTS
  // =============================================

  async getCampaigns(params?: {
    status?: string;
    type?: string;
    page?: number;
    page_size?: number;
  }): Promise<ApiResponse<{
    results: Array<{
      id: string;
      name: string;
      description: string;
      campaign_type: string;
      campaign_type_display: string;
      message_text: string;
      template: string | null;
      status: string;
      status_display: string;
      scheduled_at: string | null;
      started_at: string | null;
      completed_at: string | null;
      total_recipients: number;
      sent_count: number;
      delivered_count: number;
      read_count: number;
      failed_count: number;
      estimated_cost: number;
      actual_cost: number;
      progress_percentage: number;
      delivery_rate: number;
      read_rate: number;
      is_active: boolean;
      can_edit: boolean;
      can_start: boolean;
      can_pause: boolean;
      can_cancel: boolean;
      is_recurring: boolean;
      recurring_schedule: Record<string, unknown>;
      settings: Record<string, unknown>;
      created_by: string;
      created_by_name: string;
      created_at: string;
      updated_at: string;
      target_contact_count: number;
      target_segment_names: string[];
    }>;
    count: number;
    next?: string;
    previous?: string;
  }>> {
    const queryParams = new URLSearchParams();
    if (params?.status) queryParams.append('status', params.status);
    if (params?.type) queryParams.append('type', params.type);
    if (params?.page) queryParams.append('page', params.page.toString());
    if (params?.page_size) queryParams.append('page_size', params.page_size.toString());

    const endpoint = `/messaging/campaigns/${queryParams.toString() ? `?${queryParams.toString()}` : ''}`;
    return this.request(endpoint);
  }

  // =============================================
  // CAMPAIGN SUMMARY (REMOVED - NOT IN BACKEND API)
  // =============================================

  async getCampaign(id: string): Promise<ApiResponse<{
    id: string;
    name: string;
    description: string;
    campaign_type: string;
    campaign_type_display: string;
    message_text: string;
    template: string | null;
    status: string;
    status_display: string;
    scheduled_at: string | null;
    started_at: string | null;
    completed_at: string | null;
    total_recipients: number;
    sent_count: number;
    delivered_count: number;
    read_count: number;
    failed_count: number;
    estimated_cost: number;
    actual_cost: number;
    progress_percentage: number;
    delivery_rate: number;
    read_rate: number;
    is_active: boolean;
    can_edit: boolean;
    can_start: boolean;
    can_pause: boolean;
    can_cancel: boolean;
    is_recurring: boolean;
    recurring_schedule: Record<string, unknown>;
    settings: Record<string, unknown>;
    target_criteria: { tags?: string[]; opt_in_status?: string } | Record<string, unknown>;
    created_by: string;
    created_by_name: string;
    created_at: string;
    updated_at: string;
    target_contact_count: number;
    target_segment_names: string[];
    target_contact_ids: string[];
    target_segment_ids: string[];
    sender_id: string | null;
    sender_name: string | null;
  }>> {
    return this.request(`/messaging/campaigns/${id}/`);
  }

  async createCampaign(data: {
    name: string;
    description?: string;
    campaign_type: 'sms' | 'whatsapp' | 'email' | 'mixed';
    message_text: string;
    sender_id?: string;
    template?: string | null;
    scheduled_at?: string | null;
    target_contact_ids?: string[];
    target_segment_ids?: string[];
    target_criteria?: {
      tags?: string[];
      opt_in_status?: string;
    };
    settings?: {
      send_time?: string;
      timezone?: string;
    };
    is_recurring?: boolean;
    recurring_schedule?: Record<string, unknown>;
    save_as_draft?: boolean;
  }): Promise<ApiResponse<{
    id: string;
    name: string;
    description: string;
    campaign_type: string;
    status: string;
    total_recipients: number;
    created_at: string;
    target_contact_count: number;
    target_segment_names: string[];
  }>> {
    return this.request('/messaging/campaigns/', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateCampaign(id: string, data: {
    name?: string;
    description?: string;
    message_text?: string;
    sender_id?: string;
    template?: string | null;
    scheduled_at?: string | null;
    target_contact_ids?: string[];
    target_segment_ids?: string[];
    target_criteria?: {
      tags?: string[];
      opt_in_status?: string;
    };
    settings?: {
      send_time?: string;
      timezone?: string;
    };
    is_recurring?: boolean;
    recurring_schedule?: Record<string, unknown>;
  }): Promise<ApiResponse<{
    id: string;
    name: string;
    description: string;
    campaign_type: string;
    status: string;
    total_recipients: number;
    created_at: string;
    target_contact_count: number;
    target_segment_names: string[];
  }>> {
    // PATCH (not PUT) — every field here is optional so a caller can send a
    // genuinely partial payload (e.g. autosaving just `name`) without the
    // backend rejecting it for missing unrelated required fields.
    return this.request(`/messaging/campaigns/${id}/`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  async deleteCampaign(id: string): Promise<ApiResponse> {
    return this.request(`/messaging/campaigns/${id}/`, {
      method: 'DELETE',
    });
  }

  async startCampaign(id: string): Promise<ApiResponse<{
    success: boolean;
    message: string;
    campaign: {
      id: string;
      status: string;
      started_at: string;
    };
  }>> {
    return this.request(`/messaging/campaigns/${id}/start/`, {
      method: 'POST',
    });
  }

  async pauseCampaign(id: string): Promise<ApiResponse<{
    success: boolean;
    message: string;
    campaign: {
      id: string;
      status: string;
    };
  }>> {
    return this.request(`/messaging/campaigns/${id}/pause/`, {
      method: 'POST',
    });
  }

  async cancelCampaign(id: string): Promise<ApiResponse<{
    success: boolean;
    message: string;
    campaign: {
      id: string;
      status: string;
      completed_at: string;
    };
  }>> {
    return this.request(`/messaging/campaigns/${id}/cancel/`, {
      method: 'POST',
    });
  }

  async getCampaignAnalytics(id: string): Promise<ApiResponse<{
    campaign_id: string;
    campaign_name: string;
    status: string;
    overview: {
      total_recipients: number;
      sent_count: number;
      delivered_count: number;
      read_count: number;
      failed_count: number;
      progress_percentage: number;
      delivery_rate: number;
      read_rate: number;
    };
    costs: {
      estimated_cost: number;
      actual_cost: number;
    };
    timing: {
      created_at: string;
      scheduled_at: string | null;
      started_at: string | null;
      completed_at: string | null;
    };
    daily_breakdown?: Array<{
      date: string;
      sent: number;
      delivered: number;
      read: number;
      failed: number;
      cost: number;
    }>;
  }>> {
    return this.request(`/messaging/campaigns/${id}/analytics/`);
  }

  async duplicateCampaign(id: string): Promise<ApiResponse<{
    original_id: string;
    duplicate_id: string;
    duplicate_name: string;
  }>> {
    return this.request(`/messaging/campaigns/${id}/duplicate/`, {
      method: 'POST',
    });
  }
}

export const apiClient = new ApiClient(API_BASE_URL);


// ── White-label types ──
export interface BrandingConfig {
  display_name: string;
  workspace_name: string;
  logo_url: string;
  favicon_url: string;
  colors: { primary?: string; accent?: string; sidebar?: string };
  theme: 'light' | 'dark' | 'system';
  sidebar_style: 'default' | 'compact';
  widgets: Record<string, boolean>;
}

export interface BrandingDomain {
  id: string;
  domain: string;
  kind: 'subdomain' | 'custom';
  verified: boolean;
  last_check_error?: string;
  dns?: { txt_host: string; txt_value: string; cname_host: string; cname_value: string };
}

export interface BrandingState {
  features: { white_label: boolean; custom_subdomain: boolean; custom_domain: boolean };
  draft: BrandingConfig;
  published: BrandingConfig;
  is_published: boolean;
  published_at: string | null;
  base_domain: string;
  domains: BrandingDomain[];
}

export type PublicBranding = { branded: false; unavailable?: boolean } | ({ branded: true } & BrandingConfig);
