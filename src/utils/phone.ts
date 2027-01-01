import { parsePhoneNumber, type PhoneNumber } from "libphonenumber-js/max";

/* The one place on the website that decides what is a phone number. The same rules as core/phone.py on the server, with the same
 * numbering data (Google's libphonenumber: keep libphonenumber-js up to date, new ranges appear there). The server always checks
 * again; this only lets people see a mistake before they send the form.
 *
 * A wrong number is never turned into a different right one: a number with a digit too many is refused, not cut. */

const SHAPE = /^\+?[0-9][0-9\s().\-/]*$/;
const INVISIBLE = /[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;

function parse(value: unknown): PhoneNumber | null {
  const text = String(value ?? "").replace(INVISIBLE, "").replace(/\u00a0/g, " ").trim();
  if (!text || text.length > 32 || !SHAPE.test(text)) return null;
  let digits = text.replace(/[\s().\-/]+/g, "");
  if (digits.startsWith("00")) digits = `+${digits.slice(2)}`;
  // Without a leading 0 or +: a local number without its 0, or a number with its country code but without the +.
  else if (!/^[+0]/.test(digits)) digits = /^[67]\d{8}$/.test(digits) ? `+255${digits}` : `+${digits}`;
  try {
    return parsePhoneNumber(digits, "TZ");
  } catch {
    return null;
  }
}

const isMobile = (n: PhoneNumber) => ["MOBILE", "FIXED_LINE_OR_MOBILE"].includes(n.getType() ?? "");

/** +255XXXXXXXXX for a Tanzanian mobile number (the only kind a SENDA account or a mobile money payment can have), or null. */
export function accountMobile(value: unknown): string | null {
  const n = parse(value);
  return n && n.countryCallingCode === "255" && n.isValid() && isMobile(n) ? n.number : null;
}

/** A contact's number in international form, or null. Numbers from other countries only need the right length. */
export function contactPhone(value: unknown): string | null {
  const n = parse(value);
  if (!n) return null;
  return (n.countryCallingCode === "255" ? n.isValid() : n.isPossible()) ? n.number : null;
}

/** A number a message can be sent to (no Tanzanian landlines), or null. */
export function messagePhone(value: unknown): string | null {
  const n = parse(value);
  const number = contactPhone(value);
  return number && n && (n.countryCallingCode !== "255" || isMobile(n)) ? number : null;
}

export interface PhoneParts {
  number: string;
  countryCode: string;
  national: string;
  display: string;
}

export function describePhone(value: unknown): PhoneParts | null {
  const n = parse(value);
  const number = contactPhone(value);
  return n && number
    ? { number, countryCode: n.countryCallingCode, national: n.nationalNumber, display: n.formatInternational() }
    : null;
}
