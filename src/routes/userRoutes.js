import express from 'express';
import { ObjectId } from 'mongodb';
import { getDB } from '../config/db.js';
import { verifyToken } from '../middlewares/verifyToken.js';
import { verifyStudent } from '../middlewares/roles.js';

const router = express.Router();

const FREE_BOOKMARK_LIMIT = 5;

const toObjectId = (id) => (ObjectId.isValid(id) ? new ObjectId(id) : null);

const publicUser = (user) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  image: user.image || '',
  role: user.role,
  plan: user.plan,
  phone: user.phone || '',
  bio: user.bio || '',
  bookmarks: (user.bookmarks || []).map(String),
});

// লগইন করা ব্যবহারকারীর নিজের তথ্য
router.get('/me', verifyToken, async (req, res) => {
  const user = await getDB().collection('users').findOne({ email: req.user.email });
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json(publicUser(user));
});

// প্রোফাইল আপডেট (সব role)
router.patch('/profile', verifyToken, async (req, res) => {
  const { name, phone, bio, image } = req.body;
  const update = { updatedAt: new Date() };

  if (typeof name === 'string' && name.trim()) update.name = name.trim();
  if (typeof phone === 'string') update.phone = phone.trim();
  if (typeof bio === 'string') update.bio = bio.trim();
  if (typeof image === 'string') update.image = image;

  const users = getDB().collection('users');
  await users.updateOne({ email: req.user.email }, { $set: update });
  const user = await users.findOne({ email: req.user.email });

  res.json({ message: 'Profile updated', user: publicUser(user) });
});

// Student: নিজের saved tuitions
router.get('/bookmarks', verifyToken, verifyStudent, async (req, res) => {
  const tuitions = await getDB()
    .collection('tuitions')
    .find({ _id: { $in: req.currentUser.bookmarks || [] } })
    .sort({ createdAt: -1 })
    .toArray();
  res.json(tuitions);
});

// Student: bookmark যোগ করা (free plan-এ সর্বোচ্চ ৫টা)
router.post('/bookmarks/:tuitionId', verifyToken, verifyStudent, async (req, res) => {
  const tuitionId = toObjectId(req.params.tuitionId);
  if (!tuitionId) return res.status(400).json({ error: 'Invalid tuition ID' });

  const db = getDB();
  const student = req.currentUser;

  const tuition = await db.collection('tuitions').findOne({
    _id: tuitionId,
    approvalStatus: 'approved',
    isActive: true,
  });
  if (!tuition) return res.status(404).json({ error: 'Tuition is not available' });

  const current = (student.bookmarks || []).map(String);
  if (current.includes(String(tuitionId))) {
    return res.json({ message: 'Already bookmarked' });
  }

  if (student.plan !== 'pro' && current.length >= FREE_BOOKMARK_LIMIT) {
    return res.status(403).json({
      error: 'Free plan allows 5 bookmarks. Upgrade to Pro for unlimited bookmarks.',
    });
  }

  await db.collection('users').updateOne(
    { email: student.email },
    { $addToSet: { bookmarks: tuitionId } }
  );
  res.status(201).json({ message: 'Tuition bookmarked' });
});

// Student: bookmark সরানো
router.delete('/bookmarks/:tuitionId', verifyToken, verifyStudent, async (req, res) => {
  const tuitionId = toObjectId(req.params.tuitionId);
  if (!tuitionId) return res.status(400).json({ error: 'Invalid tuition ID' });

  await getDB().collection('users').updateOne(
    { email: req.currentUser.email },
    { $pull: { bookmarks: tuitionId } }
  );
  res.json({ message: 'Bookmark removed' });
});

export default router;