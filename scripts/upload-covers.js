// Upload subject cover images from seed-assets/ to ImgBB and record the
// returned DIRECT image links in src/seed/covers.json.
// Usage: npm run upload-covers [-- --force]
// The API key is read from .env and is never printed.

import 'dotenv/config';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SUBJECTS, isValidCoverUrl, readCovers, writeCovers } from '../src/seed/covers.js';

const SERVER_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS_DIR = path.join(SERVER_ROOT, 'seed-assets');
const EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'];
const force = process.argv.includes('--force');

async function findAsset(subject) {
  const entries = await readdir(ASSETS_DIR).catch(() => []);
  for (const ext of EXTENSIONS) {
    const name = `${subject}.${ext}`;
    if (entries.some((entry) => entry.toLowerCase() === name)) return path.join(ASSETS_DIR, name);
  }
  return null;
}

async function uploadToImgBB(buffer) {
  const key = process.env.IMGBB_API_KEY;
  if (!key || !key.trim()) throw new Error('IMGBB_API_KEY is not set');

  const body = new URLSearchParams();
  body.append('image', buffer.toString('base64'));

  const response = await fetch(`https://api.imgbb.com/1/upload?key=${key}`, { method: 'POST', body });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.success) throw new Error(`ImgBB rejected the upload (HTTP ${response.status})`);

  const url = data.data?.url || data.data?.image?.url;
  if (!isValidCoverUrl(url)) throw new Error('ImgBB did not return a direct i.ibb.co image link');
  return url;
}

async function main() {
  const covers = await readCovers();
  let changed = false;

  for (const subject of SUBJECTS) {
    if (!force && isValidCoverUrl(covers[subject])) {
      console.log(`SKIP ${subject}: direct cover link already configured`);
      continue;
    }

    const asset = await findAsset(subject);
    if (!asset) {
      console.log(`SKIP ${subject}: no seed-assets/${subject}.{jpg,jpeg,png,webp} file`);
      continue;
    }

    try {
      const url = await uploadToImgBB(await readFile(asset));
      covers[subject] = url;
      changed = true;
      console.log(`UPLOAD ${subject}: ${url}`);
    } catch (error) {
      console.log(`FAIL ${subject}: ${error.message}`);
    }
  }

  if (changed) await writeCovers(covers);
  console.log(changed ? 'covers.json updated' : 'No covers were uploaded');
}

main().catch((error) => {
  console.error(`Upload failed: ${error.message}`);
  process.exitCode = 1;
});
