import express from 'express';
import { ObjectId } from 'mongodb';
import { getDB } from '../config/db.js';
import { verifyToken } from '../middlewares/verifyToken.js';
import { verifyAdmin } from '../middlewares/roles.js';

const router = express.Router();
router.use(verifyToken, verifyAdmin);

const toObjectId = (id) => (ObjectId.isValid(id) ? new ObjectId(id) : null);

// URL-এর id দিয়ে user খোঁজা: _id, id বা email যেকোনোটা দিয়ে
function userFilter(id) {
  const conditions = [{ id }, { email: id }];
  const objectId = toObjectId(id);
  if (objectId) conditions.push({ _id: objectId });
  return { $or: conditions };
}

// Dashboard-এর stats
router.get('/stats', async (req, res) => {
  const db = getDB();
  const [totalUsers, totalTutors, pendingTuitions, approvedTuitions, revenue] = await Promise.all([
    db.collection('users').countDocuments(),
    db.collection('users').countDocuments({ role: 'tutor' }),
    db.collection('tuitions').countDocuments({ approvalStatus: 'pending' }),
    db.collection('tuitions').countDocuments({ approvalStatus: 'approved' }),
    db
      .collection('payments')
      .aggregate([{ $match: { paymentStatus: 'paid' } }, { $group: { _id: null, total: { $sum: '$amount' } } }])
      .toArray(),
  ]);

  res.json({
    totalUsers,
    totalTutors,
    pendingTuitions,
    approvedTuitions,
    totalRevenue: revenue[0]?.total || 0,
  });
});

// সব user
router.get('/users', async (req, res) => {
  const users = await getDB()
    .collection('users')
    .find({}, { projection: { name: 1, email: 1, role: 1, plan: 1, image: 1, createdAt: 1 } })
    .sort({ createdAt: -1 })
    .toArray();
  res.json(users);
});

// user-এর role বদলানো
router.patch('/users/:id/role', async (req, res) => {
  const { role } = req.body;
  if (!['student', 'tutor', 'admin'].includes(role)) {
    return res.status(400).json({ error: 'Invalid role specified' });
  }

  const db = getDB();
  const target = await db.collection('users').findOne(userFilter(req.params.id));
  if (!target) return res.status(404).json({ error: 'User not found' });

  if (target.email === req.currentUser.email && role !== 'admin') {
    return res.status(400).json({ error: 'You cannot remove your own admin role' });
  }

  await db.collection('users').updateOne({ _id: target._id }, { $set: { role, updatedAt: new Date() } });
  res.json({ message: `Role updated to ${role}` });
});

// সব টিউশন, status দিয়ে filter করা যাবে (?status=pending)
router.get('/tuitions', async (req, res) => {
  const filter = {};
  if (['pending', 'approved', 'rejected'].includes(req.query.status)) {
    filter.approvalStatus = req.query.status;
  }

  const tuitions = await getDB().collection('tuitions').find(filter).sort({ createdAt: -1 }).toArray();
  res.json(tuitions);
});

// টিউশন approve বা reject করা
router.patch('/tuitions/:id/approval', async (req, res) => {
  const id = toObjectId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid tuition ID' });

  const { approvalStatus } = req.body;
  if (!['approved', 'rejected'].includes(approvalStatus)) {
    return res.status(400).json({ error: 'approvalStatus must be approved or rejected' });
  }

  const result = await getDB()
    .collection('tuitions')
    .updateOne({ _id: id }, { $set: { approvalStatus, updatedAt: new Date() } });
  if (result.matchedCount === 0) return res.status(404).json({ error: 'Tuition not found' });

  res.json({ message: `Tuition ${approvalStatus}` });
});

// সব payment record
router.get('/transactions', async (req, res) => {
  const payments = await getDB().collection('payments').find({}).sort({ paidAt: -1 }).toArray();
  res.json(payments);
});

export default router;