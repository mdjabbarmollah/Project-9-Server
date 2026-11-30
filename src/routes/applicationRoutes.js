import express from 'express';
import { ObjectId } from 'mongodb';
import { getDB } from '../config/db.js';
import { verifyToken } from '../middlewares/verifyToken.js';
import { verifyStudent, verifyTutor } from '../middlewares/roles.js';

const router = express.Router();

const toObjectId = (id) => (ObjectId.isValid(id) ? new ObjectId(id) : null);

// Student: টিউশনে apply করবে (একই টিউশনে দুইবার নয়)
router.post('/', verifyToken, verifyStudent, async (req, res) => {
  const { tuitionId, studentPhone, preferredSchedule, studentNote = '' } = req.body;

  if (!studentPhone || !preferredSchedule) {
    return res.status(400).json({ error: 'Phone and preferred schedule are required' });
  }
  const id = toObjectId(tuitionId);
  if (!id) return res.status(400).json({ error: 'Invalid tuition ID' });

  const db = getDB();
  const tuition = await db.collection('tuitions').findOne({ _id: id, approvalStatus: 'approved', isActive: true });
  if (!tuition) return res.status(404).json({ error: 'Tuition is not available for application' });

  const student = req.currentUser;
  const duplicate = await db.collection('applications').findOne({ tuitionId: id, studentEmail: student.email });
  if (duplicate) return res.status(409).json({ error: 'You have already applied for this tuition' });

  const result = await db.collection('applications').insertOne({
    tuitionId: id,
    tuitionTitle: tuition.title,
    subject: tuition.subject,
    monthlyFee: tuition.monthlyFee,
    tutorEmail: tuition.tutorEmail,
    tutorName: tuition.tutorName,
    studentName: student.name,
    studentEmail: student.email,
    studentPhone: String(studentPhone).trim(),
    preferredSchedule: String(preferredSchedule).trim(),
    studentNote: String(studentNote).trim(),
    status: 'pending',
    appliedAt: new Date(),
  });

  res.status(201).json({ message: 'Application submitted', insertedId: result.insertedId });
});

// Student নিজের সব application দেখবে
router.get('/my', verifyToken, verifyStudent, async (req, res) => {
  const applications = await getDB()
    .collection('applications')
    .find({ studentEmail: req.currentUser.email })
    .sort({ appliedAt: -1 })
    .toArray();
  res.json(applications);
});

// Student: শুধু pending application cancel করতে পারবে
router.delete('/:id', verifyToken, verifyStudent, async (req, res) => {
  const id = toObjectId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid application ID' });

  const db = getDB();
  const application = await db.collection('applications').findOne({ _id: id, studentEmail: req.currentUser.email });
  if (!application) return res.status(404).json({ error: 'Application not found' });
  if (application.status !== 'pending') {
    return res.status(400).json({ error: 'Only pending applications can be cancelled' });
  }

  await db.collection('applications').deleteOne({ _id: id });
  res.json({ message: 'Application cancelled' });
});

// Tutor: নিজের টিউশনের সব applicant দেখবে (tuitionId দিলে শুধু সেটা)
router.get('/received', verifyToken, verifyTutor, async (req, res) => {
  const filter = { tutorEmail: req.currentUser.email };

  if (req.query.tuitionId) {
    const tuitionId = toObjectId(req.query.tuitionId);
    if (!tuitionId) return res.status(400).json({ error: 'Invalid tuition ID' });
    filter.tuitionId = tuitionId;
  }

  const applications = await getDB().collection('applications').find(filter).sort({ appliedAt: -1 }).toArray();
  res.json(applications);
});

// Tutor: application accepted বা rejected করবে
router.patch('/:id/status', verifyToken, verifyTutor, async (req, res) => {
  const id = toObjectId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid application ID' });

  const { status } = req.body;
  if (!['accepted', 'rejected'].includes(status)) {
    return res.status(400).json({ error: 'Status must be accepted or rejected' });
  }

  const result = await getDB().collection('applications').updateOne(
    { _id: id, tutorEmail: req.currentUser.email },
    { $set: { status, statusUpdatedAt: new Date() } }
  );
  if (result.matchedCount === 0) return res.status(404).json({ error: 'Application not found or not yours' });

  res.json({ message: `Application ${status}` });
});

export default router;