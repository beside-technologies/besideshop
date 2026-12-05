export const TURNSTILE_SCRIPT_URL =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

export function getTurnstileSiteKey(
  rawValue: string | undefined = import.meta.env.VITE_TURNSTILE_SITE_KEY
): string {
  return (rawValue ?? '').trim();
}

export function isTurnstileEnabled(
  rawValue: string | undefined = import.meta.env.VITE_TURNSTILE_SITE_KEY
): boolean {
  return getTurnstileSiteKey(rawValue).length > 0;
}
