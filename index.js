import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { toNodeHandler } from 'better-auth/node';
import { connectDB, getDB } from './src/config/db.js';
import { initAuth } from './src/config/auth.js';
import { getAllowedOrigins, isProduction, validateEnv } from './src/config/env.js';
import jwtRoutes from './src/routes/jwtRoutes.js';
import userRoutes from './src/routes/userRoutes.js';
import tuitionRoutes from './src/routes/tuitionRoutes.js';
import applicationRoutes from './src/routes/applicationRoutes.js';
import adminRoutes from './src/routes/adminRoutes.js';
import uploadRoutes from './src/routes/uploadRoutes.js';
import paymentRoutes, { stripeWebhook } from './src/routes/paymentRoutes.js';

validateEnv();

const app = express();
const port = process.env.PORT || 5000;

// Required when the frontend and backend are on different domains in production.
app.set('trust proxy', 1);

const allowedOrigins = getAllowedOrigins();
app.use(cors({ origin: allowedOrigins, credentials: true }));

await connectDB();
const auth = initAuth(getDB(), allowedOrigins);

// Public, non-secret flag so the client can hide Google login when unconfigured.
// Registered before the BetterAuth catch-all.
app.get('/api/auth/google-status', (req, res) => {
  res.json({
    enabled: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
  });
});

// BetterAuth route অবশ্যই express.json()-এর আগে
app.all('/api/auth/*splat', toNodeHandler(auth));

// Stripe webhook-এর raw body লাগে, তাই express.json()-এর আগে
app.post('/api/payments/webhook', express.raw({ type: 'application/json' }), stripeWebhook);

app.use(express.json());

app.get('/', (req, res) => {
  res.send('MentorLagbe server is running');
});

app.use('/api/jwt', jwtRoutes);
app.use('/api/users', userRoutes);
app.use('/api/tuitions', tuitionRoutes);
app.use('/api/applications', applicationRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/payments', paymentRoutes);

app.get('/__debug', (req, res) => {
  res.json({
    url: req.url,
    originalUrl: req.originalUrl,
    forwardedPath: req.headers['x-forwarded-path'] || '',
    vercelForwardedPath: req.headers['x-vercel-forwarded-path'] || '',
    vercelOriginalPath: req.headers['x-vercel-original-path'] || '',
  });
});

app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

app.use((err, req, res, next) => {
  console.error(err);
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'File too large (max 5MB)' });
  }
  // Never leak internal error details to clients in production.
  res.status(err.status || 500).json({
    error: isProduction() ? 'Server error' : err.message || 'Server error',
  });
});

// On Vercel the platform owns the serverless listener; export the Express app.
if (!process.env.VERCEL) {
  app.listen(port, () => {
    console.log(`Server running on port ${port}`);
  });
}

export default app;