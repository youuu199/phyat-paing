import { Schema, model } from 'mongoose';

const messageSchema = new Schema(
  {
    senderRole: {
      type: String,
      enum: ['user', 'admin', 'superadmin'],
      required: true,
    },
    senderEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    body: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    attachmentUrl: {
      type: String,
      default: '',
    },
    attachmentPublicId: {
      type: String,
      default: '',
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const supportTicketSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    userEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    userName: {
      type: String,
      trim: true,
      default: '',
    },
    type: {
      type: String,
      enum: ['upgrade', 'quota', 'bug', 'general'],
      default: 'general',
      index: true,
    },
    subject: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    status: {
      type: String,
      enum: ['open', 'replied', 'resolved', 'rejected'],
      default: 'open',
      index: true,
    },
    requestedPlanId: {
      type: String,
      trim: true,
      default: '',
    },
    requestedPlanName: {
      type: String,
      trim: true,
      default: '',
    },
    requestedDailyLimit: {
      type: Number,
      default: null,
    },
    paymentProofUrl: {
      type: String,
      default: '',
    },
    paymentProofPublicId: {
      type: String,
      default: '',
    },
    upgradeDecision: {
      type: String,
      enum: ['none', 'pending', 'approved', 'rejected'],
      default: 'none',
      index: true,
    },
    reviewedByEmail: {
      type: String,
      lowercase: true,
      trim: true,
      default: '',
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    messages: {
      type: [messageSchema],
      default: [],
    },
    unreadByAdmin: {
      type: Boolean,
      default: true,
      index: true,
    },
    unreadByUser: {
      type: Boolean,
      default: false,
      index: true,
    },
    lastMessageAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  { timestamps: true }
);

supportTicketSchema.index({ userId: 1, lastMessageAt: -1 });
supportTicketSchema.index({ status: 1, lastMessageAt: -1 });

const SupportTicket = model('SupportTicket', supportTicketSchema);

export default SupportTicket;
