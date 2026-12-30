import { Router } from 'express';
import multer from 'multer';
import auth from '../middleware/auth.js';
import {
  getProfile,
  updateProfile,
  updateAvatar,
  deleteAvatar,
  changePassword,
  updateSettings,
  getStats,
  getRates,
  getUserPlan,
} from '../controllers/userController.js';

const router = Router();
const ALLOWED_AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB max
  fileFilter: (req, file, cb) => {
    if (ALLOWED_AVATAR_TYPES.includes(file.mimetype)) {
      cb(null, true);
    } else {
      const err = new Error('Only JPEG, PNG, WebP, and GIF images are allowed');
      err.status = 400;
      cb(err, false);
    }
  },
});

// All routes require authentication
router.use(auth);

// Profile
router.get('/me', getProfile);
router.patch('/profile', updateProfile);

// Avatar
router.patch('/avatar', upload.single('avatar'), updateAvatar);
router.delete('/avatar', deleteAvatar);

// Password
router.patch('/password', changePassword);

// Settings
router.patch('/settings', updateSettings);

// Stats
router.get('/stats', getStats);

// Live exchange rates
router.get('/rates', getRates);

// Read-only plan & quota usage
router.get('/plan', getUserPlan);

export default router;
