import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import auth from '../middleware/auth.js';
import upload from '../middleware/upload.js';
import {
  listMyTickets,
  getMyTicket,
  createTicket,
  replyToMyTicket,
} from '../controllers/supportController.js';

const router = Router();

router.use(auth);

const createTicketLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { error: 'Too many requests created — please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const replyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: { error: 'Too many messages sent — please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

router.get('/tickets', listMyTickets);
router.post('/tickets', createTicketLimiter, upload.single('attachment'), createTicket);
router.get('/tickets/:id', getMyTicket);
router.post('/tickets/:id/reply', replyLimiter, upload.single('attachment'), replyToMyTicket);

export default router;
