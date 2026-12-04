const DEFAULT_ALLOWED_ORIGINS = [
  'http://localhost:3000',
  'https://besideshop.org',
  'https://www.besideshop.org',
];

export function buildCorsHeaders(requestOrigin: string | null, allowedOriginsEnv?: string): Record<string, string> {
  const allowedList = (allowedOriginsEnv ?? DEFAULT_ALLOWED_ORIGINS.join(','))
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const origin =
    requestOrigin && allowedList.includes(requestOrigin)
      ? requestOrigin
      : allowedList[0] ?? 'https://besideshop.org';

  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}
