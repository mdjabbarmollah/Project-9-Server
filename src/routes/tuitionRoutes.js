import express from 'express';
import { ObjectId } from 'mongodb';
import { getDB } from '../config/db.js';
import { verifyToken } from '../middlewares/verifyToken.js';
import { verifyTutor } from '../middlewares/roles.js';

const router = express.Router();

const FREE_TUITION_LIMIT = 2;
const REQUIRED_FIELDS = ['title', 'subject', 'classLevel', 'mode', 'location', 'monthlyFee', 'daysPerWeek', 'description'];
const EDITABLE_FIELDS = [...REQUIRED_FIELDS, 'bannerImage'];

const toObjectId = (id) => (ObjectId.isValid(id) ? new ObjectId(id) : null);
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const queryValue = (value) => (typeof value === 'string' ? value.trim() : '');

function cleanTuition(body) {
  const data = {};
  for (const field of EDITABLE_FIELDS) {
    if (body[field] !== undefined) data[field] = body[field];
  }
  if (data.monthlyFee !== undefined) data.monthlyFee = Number(data.monthlyFee);
  if (data.daysPerWeek !== undefined) data.daysPerWeek = Number(data.daysPerWeek);
  return data;
}

function validateTuition(data) {
  for (const field of REQUIRED_FIELDS) {
    if (data[field] === undefined || data[field] === '') return `${field} is required`;
  }
  if (!['Online', 'Offline'].includes(data.mode)) return 'mode must be Online or Offline';
  if (!(data.monthlyFee > 0)) return 'monthlyFee must be greater than 0';
  if (!Number.isInteger(data.daysPerWeek) || data.daysPerWeek < 1 || data.daysPerWeek > 7) {
    return 'daysPerWeek must be between 1 and 7';
  }
  return null;
}

// সব approved ও active টিউশন: search, filter, pagination (Challenge 1)
router.get('/', async (req, res) => {
  const search = queryValue(req.query.search);
  const subject = queryValue(req.query.subject);
  const classLevel = queryValue(req.query.classLevel);
  const mode = queryValue(req.query.mode);
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit) || 9));

  const query = { approvalStatus: 'approved', isActive: true };
  if (search) {
    const pattern = { $regex: escapeRegex(search), $options: 'i' };
    query.$or = [{ title: pattern }, { subject: pattern }];
  }
  if (subject) query.subject = subject;
  if (classLevel) query.classLevel = classLevel;
  if (mode) query.mode = mode;

  const collection = getDB().collection('tuitions');
  const [tuitions, total] = await Promise.all([
    collection.find(query).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).toArray(),
    collection.countDocuments(query),
  ]);

  // Attach the public tutor profile so the home-page verified list can show the
  // real logo/profile picture and fall back to name initials when both are missing.
  const tutorEmails = [...new Set(tuitions.map((t) => t.tutorEmail).filter(Boolean))];
  const tutors = tutorEmails.length
    ? await getDB()
        .collection('users')
        .find(
          { email: { $in: tutorEmails } },
          { projection: { email: 1, name: 1, logo: 1, profilePicture: 1, image: 1 } }
        )
        .toArray()
    : [];
  const tutorsByEmail = new Map(tutors.map((tutor) => [tutor.email, tutor]));

  const withProfiles = tuitions.map((tuition) => {
    const tutor = tutorsByEmail.get(tuition.tutorEmail);
    return {
      ...tuition,
      tutorProfile: tutor
        ? {
            name: tutor.name || tuition.tutorName,
            logo: tutor.logo || '',
            profilePicture: tutor.profilePicture || '',
            image: tutor.image || '',
          }
        : null,
    };
  });

  res.json({ tuitions: withProfiles, total, page, totalPages: Math.ceil(total / limit) });
});

// Home page-এর জন্য সর্বশেষ ৬টি approved টিউশন
router.get('/featured', async (req, res) => {
  const tuitions = await getDB()
    .collection('tuitions')
    .find({ approvalStatus: 'approved', isActive: true })
    .sort({ createdAt: -1 })
    .limit(6)
    .toArray();
  res.json(tuitions);
});

// Tutor নিজের সব টিউশন দেখবে (pending, approved, rejected সহ)
router.get('/mine', verifyToken, verifyTutor, async (req, res) => {
  const tuitions = await getDB()
    .collection('tuitions')
    .find({ tutorEmail: req.currentUser.email })
    .sort({ createdAt: -1 })
    .toArray();
  res.json(tuitions);
});

// একটি টিউশনের বিস্তারিত, সাথে tutor-এর প্রোফাইল
router.get('/:id', async (req, res) => {
  const id = toObjectId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid tuition ID' });

  const db = getDB();
  const tuition = await db.collection('tuitions').findOne({
    _id: id,
    approvalStatus: 'approved',
    isActive: true,
  });
  if (!tuition) return res.status(404).json({ error: 'Tuition post not found' });

  const tutor = await db
    .collection('users')
    .findOne({ email: tuition.tutorEmail }, { projection: { name: 1, image: 1, bio: 1, plan: 1 } });

  res.json({ ...tuition, tutor: tutor || null });
});

// Tutor নতুন টিউশন পোস্ট করবে, approvalStatus সবসময় pending
router.post('/', verifyToken, verifyTutor, async (req, res) => {
  const data = cleanTuition(req.body);
  const error = validateTuition(data);
  if (error) return res.status(400).json({ error });

  const tutor = req.currentUser;
  const db = getDB();

  if (tutor.plan !== 'pro') {
    const count = await db.collection('tuitions').countDocuments({ tutorEmail: tutor.email });
    if (count >= FREE_TUITION_LIMIT) {
      return res.status(403).json({
        error: 'Free plan allows 2 tuition posts. Upgrade to Pro for unlimited posts.',
      });
    }
  }

  const result = await db.collection('tuitions').insertOne({
    ...data,
    tutorEmail: tutor.email,
    tutorName: tutor.name,
    approvalStatus: 'pending',
    isActive: true,
    createdAt: new Date(),
  });

  res.status(201).json({ message: 'Tuition submitted for admin approval', insertedId: result.insertedId });
});

// Tutor নিজের টিউশন edit করবে
router.patch('/:id', verifyToken, verifyTutor, async (req, res) => {
  const id = toObjectId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid tuition ID' });

  const db = getDB();
  const existing = await db.collection('tuitions').findOne({ _id: id, tutorEmail: req.currentUser.email });
  if (!existing) return res.status(404).json({ error: 'Tuition not found or not yours' });

  const data = cleanTuition(req.body);
  const error = validateTuition({ ...existing, ...data });
  if (error) return res.status(400).json({ error });

  await db.collection('tuitions').updateOne({ _id: id }, { $set: { ...data, updatedAt: new Date() } });
  res.json({ message: 'Tuition updated successfully' });
});

// Active / Closed toggle
router.patch('/:id/toggle', verifyToken, verifyTutor, async (req, res) => {
  const id = toObjectId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid tuition ID' });

  const db = getDB();
  const tuition = await db.collection('tuitions').findOne({ _id: id, tutorEmail: req.currentUser.email });
  if (!tuition) return res.status(404).json({ error: 'Tuition not found or not yours' });

  const isActive = !tuition.isActive;
  await db.collection('tuitions').updateOne({ _id: id }, { $set: { isActive, updatedAt: new Date() } });
  res.json({ message: isActive ? 'Tuition is now active' : 'Tuition is now closed', isActive });
});

// Tutor নিজের টিউশন delete করবে, সাথে ওই টিউশনের applications-ও মুছবে
router.delete('/:id', verifyToken, verifyTutor, async (req, res) => {
  const id = toObjectId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid tuition ID' });

  const db = getDB();
  const result = await db.collection('tuitions').deleteOne({ _id: id, tutorEmail: req.currentUser.email });
  if (result.deletedCount === 0) return res.status(404).json({ error: 'Tuition not found or not yours' });

  await db.collection('applications').deleteMany({ tuitionId: id });
  res.json({ message: 'Tuition deleted successfully' });
});

export default router;