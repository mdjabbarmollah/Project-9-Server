import { betterAuth } from 'better-auth';
import { mongodbAdapter } from 'better-auth/adapters/mongodb';

let authInstance;

export function initAuth(db, allowedOrigins) {
  const isProduction = (process.env.NODE_ENV || 'development') === 'production';
  const googleClientId = process.env.GOOGLE_CLIENT_ID;
  const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const socialProviders =
    googleClientId && googleClientSecret
      ? { google: { clientId: googleClientId, clientSecret: googleClientSecret } }
      : undefined;

  authInstance = betterAuth({
    secret: process.env.BETTER_AUTH_SECRET,
    baseURL: process.env.BETTER_AUTH_URL,
    trustedOrigins:
      Array.isArray(allowedOrigins) && allowedOrigins.length > 0
        ? allowedOrigins
        : [process.env.CLIENT_URL].filter(Boolean),
    advanced: {
      defaultCookieAttributes: {
        sameSite: isProduction ? 'none' : 'lax',
        secure: isProduction,
      },
    },
    database: mongodbAdapter(db),
    ...(socialProviders ? { socialProviders } : {}),
    account: {
      accountLinking: {
        enabled: true,
        trustedProviders: ['google'],
        requireLocalEmailVerified: false,
      },
    },
    emailAndPassword: { enabled: true, minPasswordLength: 6 },
    user: {
      modelName: 'users',
      additionalFields: {
        role: { type: 'string', required: false, defaultValue: 'student' },
        plan: { type: 'string', required: false, defaultValue: 'free' },
        phone: { type: 'string', required: false },
        bio: { type: 'string', required: false },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            const role = ['student', 'tutor'].includes(user.role) ? user.role : 'student';
            return { data: { ...user, role, plan: 'free' } };
          },
        },
        update: {
          before: async (userData) => {
            if ('role' in userData || 'plan' in userData) return false;
          },
        },
      },
    },
  });
  return authInstance;
}

export function getAuth() {
  return authInstance;
}