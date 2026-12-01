import { MongoClient } from 'mongodb';

let client;
let db;

export async function connectDB() {
  client = new MongoClient(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 10000,
    connectTimeoutMS: 10000,
  });
  await client.connect();
  db = client.db(process.env.DB_NAME);

  const results = await Promise.allSettled([
    db.collection('tuitions').createIndex({ approvalStatus: 1, isActive: 1, createdAt: -1 }),
    db.collection('tuitions').createIndex({ tutorEmail: 1 }),
    db.collection('applications').createIndex({ studentEmail: 1 }),
    db.collection('applications').createIndex({ tutorEmail: 1 }),
    db.collection('applications').createIndex({ tuitionId: 1, studentEmail: 1 }, { unique: true }),
  ]);
  results.forEach((result) => {
    if (result.status === 'rejected') console.warn('Index skipped:', result.reason?.message);
  });

  console.log('MongoDB connected');
}

export function getDB() {
  return db;
}