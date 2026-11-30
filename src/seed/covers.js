import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SUBJECTS = [
  'math',
  'physics',
  'chemistry',
  'biology',
  'programming',
  'ielts',
  'english',
];

export const COVERS_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'covers.json');

// Only a direct ImgBB image link is accepted. A page link such as
// https://ibb.co/xxxx is NOT an image and will be treated as missing.
export function isValidCoverUrl(value) {
  if (typeof value !== 'string') return false;
  const url = value.trim();
  if (!url.startsWith('https://i.ibb.co/')) return false;
  return /\.(jpg|jpeg|png|webp)$/i.test(url.split('?')[0]);
}

export async function readCovers() {
  try {
    const data = JSON.parse(await readFile(COVERS_PATH, 'utf8'));
    return Object.fromEntries(
      SUBJECTS.map((subject) => [subject, isValidCoverUrl(data[subject]) ? data[subject].trim() : ''])
    );
  } catch {
    return Object.fromEntries(SUBJECTS.map((subject) => [subject, '']));
  }
}

export async function writeCovers(covers) {
  const ordered = Object.fromEntries(SUBJECTS.map((subject) => [subject, covers[subject] || '']));
  await writeFile(COVERS_PATH, `${JSON.stringify(ordered, null, 2)}\n`, 'utf8');
  return ordered;
}
