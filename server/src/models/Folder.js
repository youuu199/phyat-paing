import { Schema, model } from 'mongoose';

export const FOLDER_COLORS = [
  '#4F46E5',
  '#0EA5E9',
  '#10B981',
  '#F59E0B',
  '#EC4899',
  '#8B5CF6',
  '#EF4444',
  '#64748B',
];

const folderSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    parentId: {
      type: Schema.Types.ObjectId,
      ref: 'Folder',
      default: null,
      index: true,
    },
    color: {
      type: String,
      default: '#4F46E5',
      enum: FOLDER_COLORS,
    },
  },
  { timestamps: true }
);

folderSchema.index({ userId: 1, parentId: 1, name: 1 });

const Folder = model('Folder', folderSchema);

export default Folder;
