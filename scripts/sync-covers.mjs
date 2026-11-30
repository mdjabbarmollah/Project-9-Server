import 'dotenv/config';
import fs from 'node:fs';
import { MongoClient } from 'mongodb';

// Non-destructive: sync only the per-title covers from covers.json into the
// existing tuition documents. Nothing else in the database is touched.
const covers = JSON.parse(
  fs.readFileSync(new URL('../src/seed/covers.json', import.meta.url), 'utf8')
);

const client = new MongoClient(process.env.MONGODB_URI);
await client.connect();
const db = client.db(process.env.DB_NAME);

for (const [title, url] of Object.entries(covers.byTitle || {})) {
  if (!url) continue;
  const result = await db
    .collection('tuitions')
    .updateMany({ title }, { $set: { bannerImage: url } });
  console.log(`${title}: ${result.modifiedCount} updated`);
}

await client.close();
