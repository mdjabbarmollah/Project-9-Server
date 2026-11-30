// Configuration is read only from environment variables and validated at startup.
// Error messages contain variable NAMES only - values are never printed or logged.

const REQUIRED = [
  'MONGODB_URI',
  'DB_NAME',
  'BETTER_AUTH_SECRET',
  'BETTER_AUTH_URL',
  'JWT_SECRET',
  'CLIENT_URL',
];

export function validateEnv() {
  const missing = REQUIRED.filter((name) => {
    const value = process.env[name];
    return typeof value !== 'string' || value.trim() === '';
  });

  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
}

// CORS and BetterAuth must use the same allow-list.
// Built from CLIENT_URL and CLIENT_URLS (comma separated): trim, drop blanks, de-duplicate.
export function getAllowedOrigins() {
  const raw = [process.env.CLIENT_URL || '', process.env.CLIENT_URLS || ''];
  const origins = raw
    .join(',')
    .split(',')
    .map((value) => value.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  return [...new Set(origins)];
}

export const isProduction = () => (process.env.NODE_ENV || 'development') === 'production';
