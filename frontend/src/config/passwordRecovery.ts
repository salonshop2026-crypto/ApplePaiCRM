export const PASSWORD_RESET_PATH = '/reset-password';

interface PasswordResetRedirectOptions {
  isProduction?: boolean;
  currentOrigin?: string;
}

export function getPasswordResetRedirectUrl(
  options: PasswordResetRedirectOptions = {},
): string {
  return getPublicAuthRedirectUrl(PASSWORD_RESET_PATH, options);
}

export function getPublicAuthRedirectUrl(path: string, options: PasswordResetRedirectOptions = {}): string {
  const currentOrigin = options.currentOrigin
    ?? (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000');

  const productionOrigin = import.meta.env.VITE_PUBLIC_APP_ORIGIN?.trim();
  const origin = (options.isProduction ?? import.meta.env.PROD) && productionOrigin
    ? productionOrigin
    : currentOrigin;
  return new URL(path, origin).href;
}
