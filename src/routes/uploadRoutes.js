import express from 'express';
import multer from 'multer';
import { verifyToken } from '../middlewares/verifyToken.js';

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

// ছবি ImgBB-তে আপলোড করে URL ফেরত দেবে (Challenge 3)
router.post('/image', verifyToken, upload.single('image'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No image uploaded' });
  if (!req.file.mimetype.startsWith('image/')) {
    return res.status(400).json({ error: 'Only image files are allowed' });
  }

  const body = new URLSearchParams();
  body.append('image', req.file.buffer.toString('base64'));

  let data;
  try {
    // A stalled ImgBB call must not hang a serverless request until a platform 504.
    const response = await fetch(
      `https://api.imgbb.com/1/upload?key=${process.env.IMGBB_API_KEY}`,
      { method: 'POST', body, signal: AbortSignal.timeout(15000) }
    );
    data = await response.json();
    if (!response.ok || !data.success) {
      return res.status(502).json({ error: 'ImgBB upload failed' });
    }
  } catch {
    return res.status(502).json({ error: 'ImgBB upload failed or timed out' });
  }

  res.json({ url: data.data.url });
});

export default router;