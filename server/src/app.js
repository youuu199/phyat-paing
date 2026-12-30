import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { pinoHttp } from 'pino-http';
import logger from './utils/logger.js';
import uploadRoutes from './routes/upload.js';
import billRoutes from './routes/billRoutes.js';
import authRoutes from './routes/authRoutes.js';
import userRoutes from './routes/userRoutes.js';
import folderRoutes from './routes/folderRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import supportRoutes from './routes/supportRoutes.js';
import { getPublicConfig } from './controllers/adminController.js';

const app = express();

// Trust first reverse proxy (Render/Vercel) for accurate req.ip and express-rate-limit
app.set('trust proxy', 1);

// --------------- Request logging ---------------
app.use(pinoHttp({ logger }));

// --------------- Middleware ---------------
const REQUEST_TIMEOUT = 120000; // 2 minutes — upload pipeline (Cloudinary+OCR+AI) can be slow

app.use((req, res, next) => {
  req.setTimeout(REQUEST_TIMEOUT, () => {
    if (!res.headersSent) {
      res.status(408).json({ error: 'Request timeout — the server took too long to respond' });
    }
  });
  next();
});

const corsOptions = {
  origin: process.env.NODE_ENV === 'production'
    ? (() => {
        if (!process.env.FRONTEND_URL) {
          console.error('FATAL: FRONTEND_URL is not set in production');
          process.exit(1);
        }
        return process.env.FRONTEND_URL;
      })()
    : ['http://localhost:5173', 'http://localhost:3000'],
  credentials: true,
  optionsSuccessStatus: 200,
};

app.use(cors(corsOptions));
app.use(helmet());
app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// --------------- Routes ---------------
app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    environment: process.env.NODE_ENV || 'development'
  });
});

// API v1 routes (versioned)
app.get('/api/v1/config/public', getPublicConfig);
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/upload', uploadRoutes);
app.use('/api/v1/bills', billRoutes);
app.use('/api/v1/users', userRoutes);
app.use('/api/v1/folders', folderRoutes);
app.use('/api/v1/support', supportRoutes);
app.use('/api/v1/admin', adminRoutes);

// Legacy routes (backward compatibility — redirects to v1)
app.get('/api/config/public', getPublicConfig);
app.use('/api/auth', authRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/bills', billRoutes);
app.use('/api/users', userRoutes);
app.use('/api/folders', folderRoutes);
app.use('/api/support', supportRoutes);
app.use('/api/admin', adminRoutes);

// --------------- Error handler ---------------
app.use((err, req, res, next) => {
  // Log the error with request context
  req.log.error({ err }, 'Request error');

  // Map Multer errors cleanly (oversize -> 413, other upload errors -> 400)
  const statusCode = err.name === 'MulterError'
    ? (err.code === 'LIMIT_FILE_SIZE' ? 413 : 400)
    : (err.status || 500);

  // In production, send generic error messages to avoid leaking internals
  const message = process.env.NODE_ENV === 'production' && statusCode === 500
    ? 'Internal Server Error'
    : err.message || 'Internal Server Error';

  res.status(statusCode).json({ error: message });
});

export default app;
