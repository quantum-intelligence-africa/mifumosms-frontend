// Data layer for the "Analytics & User Behaviour" dashboard.
// Every figure comes from the first-party analytics backend (/api/analytics/*).
// Mirrors the resilient Promise.all + settle() pattern used by analyticsApi.ts
// so one failed widget never blanks the whole page.
import { apiClient } from "@/lib/api";
import { API_CONFIG } from "@/config/api";

const A = API_CONFIG.ENDPOINTS.ANALYTICS;

export type RangeKey = "24h" | "7d" | "30d" | "90d" | "1y";

export interface DauWauMau {
  dau: number;
  wau: number;
  mau: number;
}

export interface Overview {
  active_users_now: number;
  total_users: number;
  new_users: number;
  returning_users: number;
  total_sessions: number;
  avg_active_seconds: number;
  total_page_views: number;
  total_events: number;
  unique_visitors: number;
  most_used_feature: string;
  feature_adoption: number;
  failed_interactions: number;
  dau_wau_mau: DauWauMau;
  range: string;
}

export interface ActiveUsersPoint {
  date: string;
  active_users: number;
  active_visitors: number;
  sessions: number;
  active_seconds: number;
  page_views: number;
}

export interface FeatureRow {
  feature: string;
  unique_users: number;
  unique_visitors: number;
  total_visits: number;
  total_actions: number;
  avg_active_seconds: number;
  by_role: Record<string, number>;
}

export interface PageRow {
  path: string;
  views: number;
  unique_users: number;
  unique_visitors: number;
}
export interface NavPath {
  from: string;
  to: string;
  count: number;
}
export interface ClickRow {
  label: string;
  type: string;
  element_id: string;
  path: string;
  clicks: number;
  rage: number;
}
export interface FrictionItem {
  label: string;
  type: string;
  element_id: string;
  path: string;
  count: number;
}
export interface AbandonedRow {
  feature: string;
  entered: number;
  abandoned: number;
  abandon_rate: number;
}
export interface DeviceRow {
  key: string;
  sessions: number;
  users?: number;
}
export interface Devices {
  platform: DeviceRow[];
  device_category: DeviceRow[];
  os: DeviceRow[];
  browser: DeviceRow[];
  screen_sizes: { key: string; sessions: number }[];
}
export interface Performance {
  slowest_pages: { path: string; avg_ms: number; samples: number }[];
  slowest_endpoints: { endpoint: string; avg_ms: number; samples: number; failed: number }[];
  api_error_rate: number;
  api_total: number;
  api_failed: number;
  errors_total: number;
  errors_by_type: { error_type: string; count: number }[];
}
export interface SessionRow {
  session_id: number;
  identity: string;
  is_authenticated: boolean;
  role: string;
  platform: string;
  device: string;
  browser: string;
  os: string;
  last_feature: string;
  current_path: string;
  started_at: string;
  last_active: string;
  duration_seconds: number;
  active_seconds: number;
  page_views: number;
  events: number;
  status: string;
}
export interface LiveData {
  active_sessions: number;
  active_users: number;
  active_visitors: number;
  window_minutes: number;
  sessions: SessionRow[];
}
export interface FunnelStep {
  step: string;
  count: number;
  conversion_from_prev: number;
  conversion_from_start: number;
}

export interface BehaviourData {
  range: RangeKey;
  overview: Overview | null;
  active: { series: ActiveUsersPoint[]; dau_wau_mau: DauWauMau } | null;
  features: FeatureRow[] | null;
  pages: { popular_pages: PageRow[]; navigation_paths: NavPath[] } | null;
  clicks: ClickRow[] | null;
  friction: {
    dead_clicks: FrictionItem[];
    rage_clicks: FrictionItem[];
    dead_total: number;
    rage_total: number;
    abandoned_workflows: AbandonedRow[];
  } | null;
  devices: Devices | null;
  performance: Performance | null;
  failed: string[];
}

async function get<T>(path: string): Promise<T> {
  const res = await apiClient.call<T>(path);
  if (!res.success || res.data === undefined || res.data === null) {
    throw new Error(res.error || res.message || "Request failed");
  }
  return res.data as T;
}

// Toggle the /admin cross-tenant endpoints for platform staff.
function base(admin: boolean) {
  return admin ? A.ADMIN : A;
}

export async function loadBehaviour(range: RangeKey, admin = false): Promise<BehaviourData> {
  const b = base(admin);
  const q = `?range=${range}`;
  const failed: string[] = [];
  const settle = async <T,>(name: string, job: Promise<T>): Promise<T | null> => {
    try {
      return await job;
    } catch {
      failed.push(name);
      return null;
    }
  };

  // Some widgets (pages/clicks/friction) are tenant-only; admin view skips them.
  const [overview, active, features, pages, clicks, friction, devices, performance] = await Promise.all([
    settle("overview", get<Overview>(`${b.OVERVIEW}${q}`)),
    settle("active", get<{ series: ActiveUsersPoint[]; dau_wau_mau: DauWauMau }>(`${b.ACTIVE_USERS}${q}`)),
    settle("features", get<{ features: FeatureRow[] }>(`${b.FEATURES}${q}`).then((d) => d.features)),
    admin
      ? Promise.resolve(null)
      : settle("pages", get<{ popular_pages: PageRow[]; navigation_paths: NavPath[] }>(`${A.PAGES}${q}`)),
    admin ? Promise.resolve(null) : settle("clicks", get<{ click_rankings: ClickRow[] }>(`${A.CLICKS}${q}`).then((d) => d.click_rankings)),
    admin
      ? Promise.resolve(null)
      : settle("friction", get<BehaviourData["friction"]>(`${A.FRICTION}${q}`)),
    settle("devices", get<Devices>(`${b.DEVICES}${q}`)),
    settle("performance", get<Performance>(`${b.PERFORMANCE}${q}`)),
  ]);

  return {
    range,
    overview,
    active: active as BehaviourData["active"],
    features,
    pages,
    clicks,
    friction,
    devices,
    performance,
    failed,
  };
}

export async function loadLive(admin = false): Promise<LiveData> {
  return get<LiveData>(base(admin).LIVE);
}

export async function loadUsersTable(
  range: RangeKey,
  opts: { page?: number; page_size?: number; search?: string; device?: string; status?: string } = {}
): Promise<{ results: SessionRow[]; count: number; page: number; page_size: number }> {
  const p = new URLSearchParams({ range });
  if (opts.page) p.set("page", String(opts.page));
  if (opts.page_size) p.set("page_size", String(opts.page_size));
  if (opts.search) p.set("search", opts.search);
  if (opts.device) p.set("device", opts.device);
  if (opts.status) p.set("status", opts.status);
  return get(`${A.USERS}?${p.toString()}`);
}

export async function loadFunnel(range: RangeKey, steps: string[]): Promise<{ steps: FunnelStep[]; entered: number }> {
  return get(`${A.FUNNEL}?range=${range}&steps=${encodeURIComponent(steps.join(","))}`);
}

// ---- Heatmap replay (iframe overlay of recorded clicks) --------------------
export interface HeatPoint {
  sel: string;
  ex: number | null;
  ey: number | null;
  vx: number | null;
  vy: number | null;
  rage: number;
  dead: number;
}
export interface HeatLabel {
  label: string;
  selector: string;
  clicks: number;
  rage: number;
  dead: number;
  visitors: number;
}
export interface HeatmapReplay {
  path: string;
  device: string;
  totals: { clicks: number; visitors: number; rage: number; dead: number };
  labels: HeatLabel[];
  points: HeatPoint[];
  by_path: { path: string; clicks: number }[];
  by_device: { device: string; clicks: number }[];
}

export async function loadHeatmapReplay(
  range: RangeKey,
  opts: { path?: string; device?: string; limit?: number } = {}
): Promise<HeatmapReplay> {
  const p = new URLSearchParams({ range });
  if (opts.path) p.set("path", opts.path);
  if (opts.device) p.set("device", opts.device);
  if (opts.limit) p.set("limit", String(opts.limit));
  return get(`${A.HEATMAP_REPLAY}?${p.toString()}`);
}

/** The URL for the CSV export of the user-activity table (opened in a new tab / fetched with auth). */
export function usersCsvPath(range: RangeKey): string {
  return `${A.USERS}?range=${range}&export=csv`;
}

// ---- All Pages & Locations (registry inventory) ---------------------------
export interface InventoryPageRow {
  route: string;
  platform: string;
  name: string;
  feature: string;
  subfeature: string;
  status: string;
  is_public: boolean;
  is_dynamic: boolean;
  auto_classified: boolean;
  exclusion_reason: string;
  first_discovered: string | null;
  views: number;
  actions: number;
  unique_users: number;
  unique_visitors: number;
  avg_active_seconds: number;
  last_visited: string | null;
}
export interface PagesInventory {
  range: string;
  platform: string;
  results: InventoryPageRow[];
  count: number;
  page: number;
  page_size: number;
}
export async function loadPagesInventory(
  range: RangeKey,
  opts: { platform?: string; feature?: string; status?: string; search?: string; page?: number } = {}
): Promise<PagesInventory> {
  const p = new URLSearchParams({ range, platform: opts.platform || "web" });
  if (opts.feature) p.set("feature", opts.feature);
  if (opts.status) p.set("status", opts.status);
  if (opts.search) p.set("search", opts.search);
  if (opts.page) p.set("page", String(opts.page));
  return get(`${A.PAGES_INVENTORY}?${p.toString()}`);
}

export interface PageDetail {
  route: string;
  platform: string;
  registered: boolean;
  name: string;
  feature: string;
  subfeature: string;
  status: string;
  views: number;
  actions: number;
  unique_users: number;
  unique_visitors: number;
  avg_active_seconds: number;
  first_visit: string | null;
  last_visit: string | null;
  devices: { key: string; count: number }[];
  platforms: { key: string; count: number }[];
  prev_pages: { route: string; count: number }[];
  next_pages: { route: string; count: number }[];
  trend: { date: string; views: number; actions: number }[];
}
export async function loadPageDetail(range: RangeKey, route: string, platform = "web"): Promise<PageDetail> {
  const p = new URLSearchParams({ range, route, platform });
  return get(`${A.PAGE_DETAIL}?${p.toString()}`);
}

export interface Engagement {
  total_sessions: number;
  total_active_seconds: number;
  avg_active_seconds: number;
  avg_page_views: number;
  distribution: { bucket: string; sessions: number }[];
  by_feature: { feature: string; avg_active_seconds: number; sessions: number }[];
  series: ActiveUsersPoint[];
}
export async function loadEngagement(range: RangeKey): Promise<Engagement> {
  return get(`${A.ENGAGEMENT}?range=${range}`);
}

export interface JourneyStep {
  event_name: string;
  category: string;
  feature: string;
  subfeature: string;
  route: string;
  path: string;
  ts: string;
}
export interface Journey {
  session: {
    session_id: number;
    identity: string;
    is_authenticated: boolean;
    role: string;
    platform: string;
    device: string;
    browser: string;
    os: string;
    started_at: string;
    ended_at: string | null;
    active_seconds: number;
    page_views: number;
    events: number;
  };
  steps: JourneyStep[];
}
export async function loadJourney(sessionId: number): Promise<Journey> {
  return get(`${A.JOURNEY}?session=${sessionId}`);
}

export function secondsToHuman(total: number): string {
  if (!total || total < 0) return "0s";
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = Math.floor(total % 60);
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${s}s`;
  return `${s}s`;
}
