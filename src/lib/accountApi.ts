import { API_CONFIG } from "@/config/api";
import type { User } from "@/lib/api";

/* Sign-up, phone code, email link and password reset. Plain requests without the app's session handling: on these pages a 401 or 400
 * is an answer to show next to a field, never a reason to sign someone out. Nothing here is logged or stored. */

export interface AccountAnswer {
  ok: boolean;
  /** 0 when the server could not be reached. */
  status: number;
  message: string;
  /** One text for each field the server refused. */
  errors: Record<string, string>;
  /** Seconds to wait before asking again. */
  wait: number;
  tokens?: { access: string; refresh: string };
  user?: User;
  data: Record<string, unknown>;
}

const first = (v: unknown): string => (Array.isArray(v) ? first(v[0]) : typeof v === "string" ? v : "");

async function post(path: string, body: Record<string, unknown>, signedIn = false): Promise<AccountAnswer> {
  let res: Response;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 45000);
  try {
    const token = signedIn ? localStorage.getItem("access_token") : null;
    res = await fetch(`${API_CONFIG.BASE_URL}/auth${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch {
    return { ok: false, status: 0, message: "", errors: {}, wait: 0, data: {} };
  } finally {
    window.clearTimeout(timer);
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const errors: Record<string, string> = {};
  if (data.errors && typeof data.errors === "object") {
    for (const [field, text] of Object.entries(data.errors)) if (first(text)) errors[field] = first(text);
  }
  // Some addresses put the problem of each field at the top of the answer.
  if (!res.ok) for (const [field, text] of Object.entries(data)) if (Array.isArray(text) && typeof text[0] === "string") errors[field] ??= text[0];
  const tokens = data.tokens as AccountAnswer["tokens"] | null | undefined;
  return {
    ok: res.ok && data.success !== false,
    status: res.status,
    // A server failure has no text worth showing.
    message: res.status >= 500 ? "" : first(data.error === "Validation failed" ? data.message : data.error) || first(data.message) || first(data.detail),
    errors,
    wait: Number(data.retry_after ?? data.wait_time_seconds ?? data.resend_after ?? res.headers.get("Retry-After")) || 0,
    tokens: tokens?.access ? tokens : undefined,
    user: (data.user as User | undefined) ?? undefined,
    data,
  };
}

export const accountApi = {
  register: (body: Record<string, unknown>) => post("/register/", body),
  sendCode: (phone: string) => post("/sms/send-code/", { phone_number: phone, message_type: "verification" }),
  verifyCode: (phone: string, code: string) => post("/sms/verify-code/", { phone_number: phone, code }),
  forgotBySms: (phone: string) => post("/sms/forgot-password/", { phone_number: phone }),
  resetBySms: (phone: string, code: string, password: string, confirm: string) =>
    post("/sms/reset-password/", { phone_number: phone, verification_code: code, new_password: password, new_password_confirm: confirm }),
  forgotByEmail: (email: string) => post("/forgot-password/", { email }),
  resetByEmail: (token: string, password: string) => post("/password/reset/confirm/", { token, new_password: password, new_password_confirm: password }),
  verifyEmail: (token: string) => post("/email/verify/", { token }),
  resendEmailLink: () => post("/email/resend/", {}, true),
  cancelEmailChange: () => post("/email/resend/", { cancel: true }, true),
  changeEmail: (email: string, password: string) => post("/email/change/", { email, password }, true),
  /** The signed-in person's own number. */
  sendOwnCode: () => post("/sms/send-code/", { message_type: "verification" }, true),
  verifyOwnCode: (code: string) => post("/sms/verify-code/", { code }, true),
};

const SWAHILI: Record<string, string> = {
  "Enter a valid phone number.": "Weka namba sahihi ya simu.",
  "Enter a valid email address.": "Weka barua pepe sahihi.",
  "Enter your name.": "Weka jina lako.",
  "Passwords do not match.": "Nenosiri hazifanani.",
  "The verification code is incorrect.": "Namba ya uthibitisho si sahihi.",
  "This code has expired. Request a new one.": "Muda wa namba hii umeisha. Omba mpya.",
  "Too many wrong codes. Please try again later.": "Umekosea mara nyingi. Jaribu tena baadaye.",
  "Verify your phone number to continue.": "Thibitisha namba yako ya simu ili kuendelea.",
  "Verify your email address to continue.": "Thibitisha barua pepe yako ili kuendelea.",
  "This phone number cannot be used. Try another number.": "Namba hii haiwezi kutumika. Jaribu nyingine.",
  "Disposable email addresses are not accepted.": "Barua pepe za muda hazikubaliki.",
  "An account already uses this phone number or email address. Sign in, or reset your password.":
    "Tayari kuna akaunti yenye namba hii ya simu au barua pepe. Ingia, au weka nenosiri jipya.",
  "This link is not valid or has expired. Request a new one.": "Kiungo hiki si sahihi au muda wake umeisha. Omba kipya.",
  "This reset link is not valid or has expired. Request a new one.": "Kiungo hiki si sahihi au muda wake umeisha. Omba kipya.",
  "Your current password is not correct.": "Nenosiri lako la sasa si sahihi.",
  "This is already your email address.": "Hii tayari ni barua pepe yako.",
};

/** What to show for a refused request, in the person's language. */
export function answerText(answer: Pick<AccountAnswer, "status" | "message">, tr: (en: string, sw: string) => string): string {
  if (answer.status === 0) return tr("Could not reach SENDA. Check your connection and try again.", "Imeshindikana kuifikia SENDA. Angalia mtandao wako ujaribu tena.");
  if (answer.status === 429 && !answer.message.includes("seconds")) return tr("Too many tries. Please wait a little and try again.", "Umejaribu mara nyingi. Subiri kidogo ujaribu tena.");
  if (!answer.message) return tr("Something went wrong. Please try again.", "Kuna hitilafu. Tafadhali jaribu tena.");
  return tr(answer.message, SWAHILI[answer.message] ?? answer.message);
}
