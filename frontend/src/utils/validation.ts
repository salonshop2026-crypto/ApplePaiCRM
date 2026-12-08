/**
 * Application-wide Input Validation & Sanitization Utilities
 */

export interface ValidationResult {
  isValid: boolean;
  error?: string;
  clean?: string;
}

/**
 * Validates an Indian mobile phone number.
 * Rules:
 * - Must be exactly 10 digits
 * - Must start with 6, 7, 8, or 9 (valid Indian mobile series)
 * - Ignores standard country prefixes (+91, 91, or leading 0) when extracting
 */
export function validateIndianPhone(phone: string | undefined | null): ValidationResult {
  if (!phone || typeof phone !== 'string') {
    return { isValid: false, error: 'Phone number is required.', clean: '' };
  }

  let clean = phone.replace(/\D/g, '');

  // Strip international / trunk prefixes if present
  if (clean.length === 12 && clean.startsWith('91')) {
    clean = clean.slice(2);
  } else if (clean.length === 11 && clean.startsWith('0')) {
    clean = clean.slice(1);
  }

  if (clean.length === 0) {
    return { isValid: false, error: 'Phone number is required.', clean: '' };
  }

  if (!/^[6-9]/.test(clean)) {
    return {
      isValid: false,
      error: 'Phone number must start with 6, 7, 8, or 9 (valid Indian mobile series).',
      clean,
    };
  }

  if (clean.length !== 10) {
    return {
      isValid: false,
      error: `Phone number must be exactly 10 digits (currently ${clean.length} digits).`,
      clean,
    };
  }

  return { isValid: true, clean };
}

/**
 * Formats a phone input value as the user types:
 * - Strips all non-digit characters
 * - Strips leading country code if pasted (e.g. +91 9876543210 -> 9876543210)
 * - Restricts input length strictly to 10 digits
 */
export function formatIndianPhoneInput(value: string | undefined | null): string {
  if (!value) return '';
  let clean = String(value).replace(/\D/g, '');
  if (clean.length === 12 && clean.startsWith('91')) {
    clean = clean.slice(2);
  } else if (clean.length === 11 && clean.startsWith('0')) {
    clean = clean.slice(1);
  }
  return clean.slice(0, 10);
}

/**
 * Validates an email address.
 */
export function validateEmail(email: string | undefined | null, required = false): ValidationResult {
  const trimmed = (email || '').trim();
  if (!trimmed) {
    if (required) return { isValid: false, error: 'Email address is required.', clean: '' };
    return { isValid: true, clean: '' };
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  if (!emailRegex.test(trimmed)) {
    return { isValid: false, error: 'Please enter a valid email address (e.g., name@gmail.com).', clean: trimmed };
  }
  return { isValid: true, clean: trimmed.toLowerCase() };
}

/**
 * Validates a person or customer name.
 */
export function validateName(name: string | undefined | null, fieldName = 'Name', minLength = 2): ValidationResult {
  const trimmed = (name || '').trim();
  if (!trimmed) {
    return { isValid: false, error: `${fieldName} is required.`, clean: '' };
  }
  if (trimmed.length < minLength) {
    return { isValid: false, error: `${fieldName} must be at least ${minLength} characters.`, clean: trimmed };
  }
  return { isValid: true, clean: trimmed };
}

/**
 * Validates a positive numeric amount or price.
 */
export function validatePrice(value: number | string, fieldName = 'Amount'): ValidationResult {
  const num = typeof value === 'string' ? Number.parseFloat(value) : value;
  if (Number.isNaN(num) || num < 0) {
    return { isValid: false, error: `${fieldName} must be a valid positive number.` };
  }
  return { isValid: true, clean: String(num) };
}

/**
 * Validates an Indian 6-digit postal PIN code.
 */
export function validatePincode(pincode: string | undefined | null, required = false): ValidationResult {
  const clean = (pincode || '').replace(/\D/g, '');
  if (!clean) {
    if (required) return { isValid: false, error: 'PIN code is required.', clean: '' };
    return { isValid: true, clean: '' };
  }
  if (!/^[1-9]\d{5}$/.test(clean)) {
    return { isValid: false, error: 'Enter a valid 6-digit Indian PIN code.', clean };
  }
  return { isValid: true, clean };
}
