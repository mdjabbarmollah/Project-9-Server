import { getDB } from '../config/db.js';

function requireRole(...allowedRoles) {
  return async (req, res, next) => {
    const email = req.user?.email;
    if (!email) return res.status(401).json({ error: 'Unauthorized' });

    const user = await getDB().collection('users').findOne({ email });
    if (!user) return res.status(401).json({ error: 'User not found' });

    if (!allowedRoles.includes(user.role)) {
      return res.status(403).json({ error: `Access denied. ${allowedRoles.join(' or ')} only.` });
    }

    req.currentUser = user;
    next();
  };
}

export const verifyStudent = requireRole('student');
export const verifyTutor = requireRole('tutor');
export const verifyAdmin = requireRole('admin');
export const verifyStudentOrTutor = requireRole('student', 'tutor');