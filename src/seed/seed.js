import 'dotenv/config';
import { connectDB, getDB } from '../config/db.js';
import { initAuth } from '../config/auth.js';
import { readCovers } from './covers.js';

// সব demo user-এর একই পাসওয়ার্ড
const PASSWORD = 'Password123';

const people = [
  { name: 'Platform Admin', email: 'admin@mentorlagbe.com', role: 'admin', plan: 'free' },
  { name: 'Rahim Uddin', email: 'rahim@mentorlagbe.com', role: 'tutor', plan: 'pro', phone: '01711000001', bio: 'Math and Physics tutor with 8 years of experience.' },
  { name: 'Nusrat Jahan', email: 'nusrat@mentorlagbe.com', role: 'tutor', plan: 'free', phone: '01711000002', bio: 'IELTS trainer and certified English instructor.' },
  { name: 'Tanvir Hasan', email: 'tanvir@mentorlagbe.com', role: 'tutor', plan: 'free', phone: '01711000003', bio: 'Full-stack developer who mentors programming students.' },
  { name: 'Sadia Akter', email: 'sadia@mentorlagbe.com', role: 'student', plan: 'free', phone: '01800000001' },
  { name: 'Imran Khan', email: 'imran@mentorlagbe.com', role: 'student', plan: 'free', phone: '01800000002' },
];

const tuitionSeed = [
  { title: 'SSC Math Crash Course', subject: 'Math', classLevel: 'Class 10', mode: 'Offline', location: 'Dhanmondi, Dhaka', monthlyFee: 3500, daysPerWeek: 3, description: 'Focused SSC Math preparation with weekly tests and chapter-wise notes.', tutorEmail: 'rahim@mentorlagbe.com' },
  { title: 'Physics for HSC Batch', subject: 'Physics', classLevel: 'HSC', mode: 'Online', location: 'Online (Zoom)', monthlyFee: 4000, daysPerWeek: 4, description: 'Concept-based HSC Physics with problem-solving sessions every week.', tutorEmail: 'rahim@mentorlagbe.com' },
  { title: 'Class 8 Mathematics Foundation', subject: 'Math', classLevel: 'Class 8', mode: 'Offline', location: 'Uttara, Dhaka', monthlyFee: 2500, daysPerWeek: 3, description: 'Build strong basics in arithmetic, algebra and geometry.', tutorEmail: 'rahim@mentorlagbe.com' },
  { title: 'Calculus Help for University', subject: 'Math', classLevel: 'University', mode: 'Online', location: 'Online (Google Meet)', monthlyFee: 4000, daysPerWeek: 2, description: 'Limits, derivatives and integrals explained step by step.', tutorEmail: 'rahim@mentorlagbe.com' },
  { title: 'IELTS Writing Band 7+', subject: 'IELTS', classLevel: 'Adult', mode: 'Online', location: 'Online (Zoom)', monthlyFee: 4500, daysPerWeek: 3, description: 'Task 1 and Task 2 writing with detailed feedback on every essay.', tutorEmail: 'nusrat@mentorlagbe.com' },
  { title: 'IELTS Speaking Mentorship', subject: 'IELTS', classLevel: 'Adult', mode: 'Offline', location: 'Mirpur, Dhaka', monthlyFee: 5000, daysPerWeek: 2, description: 'Mock speaking tests and fluency practice in small groups.', tutorEmail: 'nusrat@mentorlagbe.com' },
  { title: 'English Grammar & Spoken Practice', subject: 'English', classLevel: 'Class 9-10', mode: 'Online', location: 'Online (Zoom)', monthlyFee: 2800, daysPerWeek: 3, description: 'Grammar foundations with daily speaking practice.', tutorEmail: 'nusrat@mentorlagbe.com' },
  { title: 'Python for Beginners', subject: 'Programming', classLevel: 'University', mode: 'Online', location: 'Online (Google Meet)', monthlyFee: 5000, daysPerWeek: 3, description: 'Learn Python from variables to small real projects.', tutorEmail: 'tanvir@mentorlagbe.com' },
  { title: 'JavaScript Web Development 1-on-1', subject: 'Programming', classLevel: 'Adult', mode: 'Online', location: 'Online (Zoom)', monthlyFee: 6000, daysPerWeek: 2, description: 'Personal mentorship covering modern JavaScript and DOM.', tutorEmail: 'tanvir@mentorlagbe.com' },
  { title: 'React & Node.js Mentorship', subject: 'Programming', classLevel: 'Adult', mode: 'Online', location: 'Online (Google Meet)', monthlyFee: 7000, daysPerWeek: 3, description: 'Build full-stack apps with React, Express and MongoDB.', tutorEmail: 'tanvir@mentorlagbe.com' },
  { title: 'Chemistry for HSC Students', subject: 'Chemistry', classLevel: 'HSC', mode: 'Offline', location: 'Farmgate, Dhaka', monthlyFee: 3800, daysPerWeek: 4, description: 'Organic and inorganic chemistry with board-style practice.', tutorEmail: 'rahim@mentorlagbe.com' },
  { title: 'Biology Crash Course for Medical Admission', subject: 'Biology', classLevel: 'HSC', mode: 'Offline', location: 'Dhanmondi, Dhaka', monthlyFee: 4200, daysPerWeek: 5, description: 'Focused preparation for medical admission biology.', tutorEmail: 'nusrat@mentorlagbe.com' },
];

async function ensureUser(auth, db, person) {
  try {
    await auth.api.signUpEmail({
      body: { name: person.name, email: person.email, password: PASSWORD, role: person.role },
    });
  } catch (error) {
    console.log(`Sign-up skipped for ${person.email}: ${error.message}`);
  }

  // sign-up admin role দেয় না, তাই seed-এ সরাসরি সেট করা হচ্ছে
  await db.collection('users').updateOne(
    { email: person.email },
    { $set: { role: person.role, plan: person.plan, phone: person.phone || '', bio: person.bio || '' } }
  );
}

async function seed() {
  await connectDB();
  const db = getDB();
  const auth = initAuth(db);
  // Direct ImgBB links from covers.json; empty subjects use the designed fallback.
  const covers = await readCovers();

  for (const person of people) {
    await ensureUser(auth, db, person);
  }

  const names = Object.fromEntries(people.map((p) => [p.email, p.name]));

  // শুধু tuitions, applications ও demo bookmark রিসেট হবে, payments অক্ষত থাকবে
  await db.collection('tuitions').deleteMany({});
  await db.collection('applications').deleteMany({});
  await db.collection('users').updateMany(
    { email: { $in: people.map((person) => person.email) } },
    { $set: { bookmarks: [] } }
  );

  const tuitionDocs = tuitionSeed.map((t, i) => ({
    ...t,
    // A per-title cover wins over the subject cover, so individual cards can
    // use a different image while other tuitions keep the subject fallback.
    bannerImage: covers.byTitle?.[t.title] || covers[t.subject.toLowerCase()] || '',
    tutorName: names[t.tutorEmail],
    approvalStatus: 'approved',
    isActive: true,
    createdAt: new Date(Date.now() - i * 86400000),
  }));
  const { insertedIds } = await db.collection('tuitions').insertMany(tuitionDocs);

  const students = { sadia: people[4], imran: people[5] };
  const applicationDocs = [
    { idx: 0, student: students.sadia, status: 'pending', schedule: 'Sat-Sun, 6-8 PM', note: 'Need help with algebra and geometry.' },
    { idx: 3, student: students.sadia, status: 'accepted', schedule: 'Mon-Wed, 8-9 PM', note: 'I want to learn Calculus basics.' },
    { idx: 0, student: students.imran, status: 'rejected', schedule: 'Fri-Sat, 4-6 PM', note: '' },
  ].map((a) => {
    const tuition = tuitionDocs[a.idx];
    return {
      tuitionId: insertedIds[a.idx],
      tuitionTitle: tuition.title,
      subject: tuition.subject,
      monthlyFee: tuition.monthlyFee,
      tutorEmail: tuition.tutorEmail,
      studentName: a.student.name,
      studentEmail: a.student.email,
      studentPhone: a.student.phone,
      preferredSchedule: a.schedule,
      studentNote: a.note,
      status: a.status,
      appliedAt: new Date(),
    };
  });
  await db.collection('applications').insertMany(applicationDocs);

  if ((await db.collection('payments').countDocuments()) === 0) {
    await db.collection('payments').insertOne({
      userEmail: 'rahim@mentorlagbe.com',
      userName: 'Rahim Uddin',
      userRole: 'tutor',
      planName: 'Pro Tutor Plan',
      amount: 15,
      currency: 'usd',
      transactionId: 'sub_demo_0001',
      stripeSessionId: 'cs_demo_0001',
      paymentStatus: 'paid',
      paidAt: new Date(),
    });
  }

  console.log(`Seeded ${tuitionDocs.length} tuitions and ${applicationDocs.length} applications`);
  console.log(`Demo login password for all users: ${PASSWORD}`);
  process.exit(0);
}

seed().catch((error) => {
  console.error('Seed failed:', error);
  process.exit(1);
});