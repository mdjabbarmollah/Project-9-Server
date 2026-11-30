import express from 'express';
import jwt from 'jsonwebtoken';
import { fromNodeHeaders } from 'better-auth/node';
import { getAuth } from '../config/auth.js';
import { getDB } from '../config/db.js';

const router = express.Router();

// BetterAuth দিয়ে লগইন করার পরে এখান থেকে JWT নিতে হবে
router.post('/', async (req, res) => {
  const session = await getAuth().api.getSession({ headers: fromNodeHeaders(req.headers) });
  if (!session) {
    return res.status(401).json({ error: 'Please sign in first' });
  }

  const user = await getDB().collection('users').findOne(
    { email: session.user.email },
    { projection: { _id: 0, name: 1, email: 1, role: 1, plan: 1, image: 1 } }
  );
  if (!user) {
    return res.status(404).json({ error: 'User not found' });
  }

  const token = jwt.sign({ email: user.email, role: user.role }, process.env.JWT_SECRET, {
    expiresIn: '7d',
  });

  res.json({ token, user });
});

export default router;