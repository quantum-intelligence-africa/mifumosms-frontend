/**
 * Helpers around the one phone check in ``phone.ts`` in the shapes the screens use.
 */
import { accountMobile, contactPhone, describePhone } from "./phone";

export interface PhoneNumberInfo {
  normalized: string;
  formatted: string;
  countryCode: string;
  nationalNumber: string;
  isValid: boolean;
  error?: string;
}

/** A contact's number in international form (+255712345678), with its parts. ``isValid`` is false for a number that cannot exist. */
export function normalizePhoneNumber(phoneNumber: string): PhoneNumberInfo {
  const parts = describePhone(phoneNumber);
  if (!parts) {
    return { normalized: '', formatted: '', countryCode: '', nationalNumber: '', isValid: false, error: 'Enter a valid phone number.' };
  }
  return {
    normalized: parts.number, formatted: parts.display, countryCode: parts.countryCode, nationalNumber: parts.national, isValid: true,
  };
}

/** For display: +255700000001 -> +255 700 000 001. Anything that is not a number is shown as it is. */
export function formatPhoneNumber(phoneNumber: string): string {
  return describePhone(phoneNumber)?.display ?? (phoneNumber || '');
}

export function validatePhoneNumber(phoneNumber: string): boolean {
  return contactPhone(phoneNumber) !== null;
}

/** A Tanzanian mobile number: the only kind that can receive a mobile money request. */
export function validateMobileMoneyNumber(phoneNumber: string): boolean {
  return accountMobile(phoneNumber) !== null;
}

export function getCountryCode(phoneNumber: string): string {
  return describePhone(phoneNumber)?.countryCode ?? '';
}

export function getNationalNumber(phoneNumber: string): string {
  return describePhone(phoneNumber)?.national ?? '';
}

/**
 * Common phone number formats for different countries
 */
export const PHONE_FORMATS = {
  TANZANIA: {
    countryCode: '+255',
    format: '+255 XXX XXX XXX',
    example: '+255 700 000 001',
    length: 13, // +255 + 9 digits
    mobilePrefixes: ['7', '6', '5']
  },
  KENYA: {
    countryCode: '+254',
    format: '+254 XXX XXX XXX',
    example: '+254 700 000 000',
    length: 13,
    mobilePrefixes: ['7', '1']
  },
  UGANDA: {
    countryCode: '+256',
    format: '+256 XXX XXX XXX',
    example: '+256 700 000 000',
    length: 13,
    mobilePrefixes: ['7', '3']
  }
} as const;

/**
 * Phone number input placeholder based on country
 */
export function getPhonePlaceholder(countryCode: string = 'TANZANIA'): string {
  const format = PHONE_FORMATS[countryCode as keyof typeof PHONE_FORMATS];
  return format?.example || '+255 700 000 001';
}

/**
 * Phone number mask for input field
 */
export function getPhoneMask(countryCode: string = 'TANZANIA'): string {
  const format = PHONE_FORMATS[countryCode as keyof typeof PHONE_FORMATS];
  return format?.format || '+255 XXX XXX XXX';
}

/**
 * Tanzania mobile money network prefixes (national number, no country code)
 */
const TZ_MOBILE_MONEY_PREFIXES: Record<string, string> = {
  '74': 'vodacom', '75': 'vodacom', '76': 'vodacom',
  '65': 'tigo', '67': 'tigo', '71': 'tigo',
  '68': 'airtel', '69': 'airtel', '78': 'airtel',
  '61': 'halotel', '62': 'halotel',
};

/**
 * Detects the mobile money provider (vodacom/tigo/airtel/halotel) from a
 * Tanzanian phone number's prefix, so the user never has to pick a network
 * themselves. Returns '' if the number isn't a recognized Tanzania mobile number.
 */
export function detectMobileMoneyProvider(phoneNumber: string): string {
  const info = normalizePhoneNumber(phoneNumber);
  if (!info.isValid || info.countryCode !== '255') return '';
  return TZ_MOBILE_MONEY_PREFIXES[info.nationalNumber.substring(0, 2)] || '';
}
