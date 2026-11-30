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

// Only a direct ImgBB image link is accepted. Both i.ibb.co and i.ibb.co.com
// are valid image hosts. A page link such as https://ibb.co/xxxx is NOT an
// image and will be treated as missing.
export function isValidCoverUrl(value) {
  if (typeof value !== 'string') return false;
  const url = value.trim();
  return /^https:\/\/(i\.ibb\.co\.com|i\.ibb\.co)\/.+\.(jpg|jpeg|png|webp)$/i.test(
    url.split('?')[0]
  );
}

function validTitles(data) {
  const result = {};
  const raw = data && typeof data.byTitle === 'object' && data.byTitle ? data.byTitle : {};
  for (const [title, value] of Object.entries(raw)) {
    if (isValidCoverUrl(value)) result[title] = value.trim();
  }
  return result;
}

export async function readCovers() {
  try {
    const data = JSON.parse(await readFile(COVERS_PATH, 'utf8'));
    const subjects = Object.fromEntries(
      SUBJECTS.map((subject) => [subject, isValidCoverUrl(data[subject]) ? data[subject].trim() : ''])
    );
    return { ...subjects, byTitle: validTitles(data) };
  } catch {
    return { ...Object.fromEntries(SUBJECTS.map((subject) => [subject, ''])), byTitle: {} };
  }
}

export async function writeCovers(covers) {
  const ordered = {
    ...Object.fromEntries(SUBJECTS.map((subject) => [subject, covers[subject] || ''])),
    byTitle: validTitles({ byTitle: covers.byTitle || {} }),
  };
  await writeFile(COVERS_PATH, `${JSON.stringify(ordered, null, 2)}\n`, 'utf8');
  return ordered;
}
