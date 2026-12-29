import { Router } from 'express';
import auth from '../middleware/auth.js';
import {
  getFolders,
  createFolder,
  updateFolder,
  deleteFolder,
  addBillsToFolder,
} from '../controllers/folderController.js';

const router = Router();

router.use(auth);

router.get('/', getFolders);
router.post('/', createFolder);
router.patch('/:id', updateFolder);
router.delete('/:id', deleteFolder);
router.post('/:id/bills', addBillsToFolder);

export default router;
