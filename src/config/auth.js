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
    // Same allow-list as cors() so cross-domain sessions are trusted in production.
    trustedOrigins:
      Array.isArray(allowedOrigins) && allowedOrigins.length > 0
        ? allowedOrigins
        : [process.env.CLIENT_URL].filter(Boolean),
    advanced: {
      // Different domains in production require SameSite=None; Secure.
      defaultCookieAttributes: {
        sameSite: isProduction ? 'none' : 'lax',
        secure: isProduction,
      },
    },
    database: mongodbAdapter(db),
    // Optional: Google login stays off unless both keys are configured.
    ...(socialProviders ? { socialProviders } : {}),
    // Seeded demo accounts have no emailVerified flag, so allow Google OAuth
    // to link to an existing email/password account instead of failing with
    // account_not_linked. Google is a trusted provider.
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
            // sign-up-এ শুধু student বা tutor; admin নিজে নেওয়া যাবে না
            const role = ['student', 'tutor'].includes(user.role) ? user.role : 'student';
            return { data: { ...user, role, plan: 'free' } };
          },
        },
        update: {
          before: async (userData) => {
            // BetterAuth-এর /api/auth/update-user দিয়ে role/plan বদলানো যাবে না।
            // এগুলো শুধু trusted server routes (admin role change, Stripe plan) থেকেই বদলায় —
            // সেগুলো সরাসরি MongoDB updateOne ব্যবহার করে,এই hook-এর বাইরে।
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