import { FormQuestionField } from '../types';

/**
 * Official NTC Philippine 4-digit mobile prefixes mapped to network labels.
 * Covers Globe/TM/GOMO, Smart/TNT/Sun, DITO, and Extelcom 11-digit mobile numbers.
 */
export const PH_MOBILE_PREFIX_NETWORK: Record<string, string> = {
  // Globe / TM / GOMO
  '0817': 'Globe / TM',
  '0904': 'Globe / TM',
  '0905': 'Globe / TM',
  '0906': 'Globe / TM',
  '0915': 'Globe / TM',
  '0916': 'Globe / TM',
  '0917': 'Globe / TM',
  '0926': 'Globe / TM',
  '0927': 'Globe / TM',
  '0935': 'Globe / TM',
  '0936': 'Globe / TM',
  '0937': 'Globe / TM',
  '0945': 'Globe / TM',
  '0952': 'Globe / TM',
  '0953': 'Globe / TM',
  '0954': 'Globe / TM',
  '0955': 'Globe / TM',
  '0956': 'Globe / TM',
  '0965': 'Globe / TM',
  '0966': 'Globe / TM',
  '0967': 'Globe / TM',
  '0975': 'Globe / TM',
  '0976': 'Globe / GOMO',
  '0977': 'Globe / TM',
  '0978': 'Globe / TM',
  '0979': 'Globe / TM',
  '0995': 'Globe / TM',
  '0996': 'Globe / Cherry',
  '0997': 'Globe / TM',

  // Smart / TNT / Sun
  '0813': 'Smart / TNT',
  '0907': 'Smart / TNT',
  '0908': 'Smart / TNT',
  '0909': 'Smart / TNT',
  '0910': 'Smart / TNT',
  '0911': 'Smart / TNT',
  '0912': 'Smart / TNT',
  '0913': 'Smart / TNT',
  '0914': 'Smart / TNT',
  '0918': 'Smart / TNT',
  '0919': 'Smart / TNT',
  '0920': 'Smart / TNT',
  '0921': 'Smart / TNT',
  '0922': 'Smart / Sun',
  '0923': 'Smart / Sun',
  '0924': 'Smart / Sun',
  '0925': 'Smart / Sun',
  '0928': 'Smart / TNT',
  '0929': 'Smart / TNT',
  '0930': 'Smart / TNT',
  '0931': 'Smart / Sun',
  '0932': 'Smart / Sun',
  '0933': 'Smart / Sun',
  '0934': 'Smart / Sun',
  '0938': 'Smart / TNT',
  '0939': 'Smart / TNT',
  '0940': 'Smart / Sun',
  '0941': 'Smart / Sun',
  '0942': 'Smart / Sun',
  '0943': 'Smart / Sun',
  '0944': 'Smart / Sun',
  '0946': 'Smart / TNT',
  '0947': 'Smart / TNT',
  '0948': 'Smart / TNT',
  '0949': 'Smart / TNT',
  '0950': 'Smart / TNT',
  '0951': 'Smart / TNT',
  '0960': 'Smart / TNT',
  '0961': 'Smart / TNT',
  '0962': 'Smart / TNT',
  '0963': 'Smart / TNT',
  '0964': 'Smart / TNT',
  '0968': 'Smart / TNT',
  '0969': 'Smart / TNT',
  '0970': 'Smart / TNT',
  '0971': 'Smart / TNT',
  '0980': 'Smart / TNT',
  '0981': 'Smart / TNT',
  '0982': 'Smart / TNT',
  '0985': 'Smart / TNT',
  '0989': 'Smart / TNT',
  '0998': 'Smart / TNT',
  '0999': 'Smart / TNT',

  // DITO Telecommunity
  '0895': 'DITO',
  '0896': 'DITO',
  '0897': 'DITO',
  '0898': 'DITO',
  '0991': 'DITO',
  '0992': 'DITO',
  '0993': 'DITO',
  '0994': 'DITO',

  // Other NTC Mobile
  '0973': 'PH Mobile',
  '0974': 'PH Mobile',
};

export interface PhilippinePhoneValidationResult {
  valid: boolean;
  empty: boolean;
  digits: string;
  formatted: string;
  digitCount: number;
  prefix: string;
  prefixInvalid: boolean;
  network: string | null;
  error: string | null;
}

/**
 * Extracts raw digits and converts pasted +639XXXXXXXXX / 639XXXXXXXXX into local 09XXXXXXXXX.
 */
export function extractPhilippinePhoneDigits(raw: string): string {
  const trimmed = raw.trim();
  const hadPlus63 = /^\+63/.test(trimmed);
  const digitsOnly = trimmed.replace(/\D/g, '');

  if (hadPlus63 && digitsOnly.startsWith('63') && digitsOnly.length >= 3) {
    const rest = digitsOnly.slice(2);
    if (rest.startsWith('9') || rest.startsWith('8')) {
      return `0${rest}`;
    }
  }

  if (
    !hadPlus63 &&
    digitsOnly.startsWith('63') &&
    digitsOnly.length === 12 &&
    (digitsOnly[2] === '9' || digitsOnly[2] === '8')
  ) {
    return `0${digitsOnly.slice(2)}`;
  }

  return digitsOnly;
}

/**
 * Formats Philippine mobile input into 09XX-XXX-XXXX while preserving any extra digits
 * beyond 11 so the user immediately sees a "Too many digits" validation error.
 */
export function formatPhilippinePhoneInput(raw: string): string {
  const digits = extractPhilippinePhoneDigits(raw);
  if (!digits) return '';
  if (digits.length <= 4) return digits;
  if (digits.length <= 7) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  return `${digits.slice(0, 4)}-${digits.slice(4, 7)}-${digits.slice(7)}`;
}

/**
 * Strictly validates a Philippine mobile number:
 * - Must contain numbers only (formatting dashes/spaces allowed)
 * - Must start with a valid official NTC 4-digit PH mobile prefix (e.g., 0917, 0927, 0919, 0991, 0895)
 * - Must be EXACTLY 11 digits (rejects fewer than 11 or more than 11 digits)
 */
export function validatePhilippineMobileNumber(
  value: unknown,
  fieldLabel?: string,
  notApplicableValue?: string
): PhilippinePhoneValidationResult {
  const raw = value === undefined || value === null ? '' : String(value).trim();
  const labelPrefix = fieldLabel ? `${fieldLabel}: ` : '';

  if (notApplicableValue && raw === notApplicableValue) {
    return {
      valid: true,
      empty: false,
      digits: '',
      formatted: raw,
      digitCount: 0,
      prefix: '',
      prefixInvalid: false,
      network: null,
      error: null,
    };
  }

  if (!raw) {
    return {
      valid: false,
      empty: true,
      digits: '',
      formatted: '',
      digitCount: 0,
      prefix: '',
      prefixInvalid: false,
      network: null,
      error: `${labelPrefix}Please enter a valid 11-digit Philippine mobile number (09XX-XXX-XXXX).`,
    };
  }

  // Reject letters or unexpected symbols (only digits, spaces, dashes, parens, and optional leading +63)
  if (/[^0-9\s\-()+]/.test(raw)) {
    const digits = extractPhilippinePhoneDigits(raw);
    return {
      valid: false,
      empty: false,
      digits,
      formatted: formatPhilippinePhoneInput(raw),
      digitCount: digits.length,
      prefix: digits.slice(0, 4),
      prefixInvalid: true,
      network: null,
      error: `${labelPrefix}Use digits only in Philippine format (09XX-XXX-XXXX).`,
    };
  }

  const digits = extractPhilippinePhoneDigits(raw);
  const formatted = formatPhilippinePhoneInput(digits);
  const prefix = digits.slice(0, 4);

  // Prefix checks (immediate feedback as soon as first 1, 2, or 4 digits are entered)
  if (digits.length >= 1 && digits[0] !== '0') {
    return {
      valid: false,
      empty: false,
      digits,
      formatted,
      digitCount: digits.length,
      prefix,
      prefixInvalid: true,
      network: null,
      error: `${labelPrefix}Philippine mobile numbers must start with 09 (example: 0917-123-4567).`,
    };
  }

  if (digits.length >= 2 && !digits.startsWith('09') && !digits.startsWith('08')) {
    return {
      valid: false,
      empty: false,
      digits,
      formatted,
      digitCount: digits.length,
      prefix,
      prefixInvalid: true,
      network: null,
      error: `${labelPrefix}Invalid prefix "${digits.slice(0, 2)}". Must start with 09 (or valid PH mobile prefix like 0817 / 0895).`,
    };
  }

  if (digits.length >= 4 && !PH_MOBILE_PREFIX_NETWORK[prefix]) {
    return {
      valid: false,
      empty: false,
      digits,
      formatted,
      digitCount: digits.length,
      prefix,
      prefixInvalid: true,
      network: null,
      error: `${labelPrefix}Invalid Philippine mobile prefix "${prefix}". Please check the first 4 digits (e.g., 0917, 0927, 0919, 0991).`,
    };
  }

  const network = digits.length >= 4 ? PH_MOBILE_PREFIX_NETWORK[prefix] || null : null;

  if (digits.length < 11) {
    const remaining = 11 - digits.length;
    return {
      valid: false,
      empty: false,
      digits,
      formatted,
      digitCount: digits.length,
      prefix,
      prefixInvalid: false,
      network,
      error: `${labelPrefix}Incomplete number (${digits.length}/11 digits). Please add ${remaining} more digit${remaining === 1 ? '' : 's'}.`,
    };
  }

  if (digits.length > 11) {
    const extra = digits.length - 11;
    return {
      valid: false,
      empty: false,
      digits,
      formatted,
      digitCount: digits.length,
      prefix,
      prefixInvalid: false,
      network,
      error: `${labelPrefix}Too many digits (${digits.length}/11). Philippine mobile numbers must be exactly 11 digits — remove ${extra} digit${extra === 1 ? '' : 's'}.`,
    };
  }

  return {
    valid: true,
    empty: false,
    digits,
    formatted,
    digitCount: 11,
    prefix,
    prefixInvalid: false,
    network,
    error: null,
  };
}

/**
 * Detects whether a questionnaire field should enforce Philippine mobile number format.
 * Matches explicit 'phone_ph' type AND existing text/number questions labeled Contact/Mobile/Phone Number.
 */
export function isPhilippineContactField(
  field: Pick<FormQuestionField, 'type' | 'label'>
): boolean {
  if (field.type === 'phone_ph') return true;
  if (field.type !== 'text' && field.type !== 'number') return false;
  const label = (field.label || '').trim().toLowerCase();
  if (!label) return false;
  if (
    /\b(email|e-mail|facebook|fb|messenger|instagram|tiktok|social|handle|username|account|url|link|person|name|address|relationship)\b/.test(
      label
    )
  ) {
    return false;
  }
  return /\b(contact\s*(no\.?|number|#)?|mobile\s*(no\.?|number|#)?|cellphone\s*(no\.?|number|#)?|cell\s*(no\.?|number|#)|cp\s*(no\.?|number|#)|phone\s*(no\.?|number|#)?|tel\.?\s*(no\.?|number))\b/.test(
    label
  );
}
