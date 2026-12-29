import { Schema, model } from 'mongoose';

export const DEFAULT_PLANS = [
  {
    id: 'free',
    name: 'Free',
    tagline: 'For personal household bill tracking',
    monthlyPriceMMK: 0,
    monthlyPriceUSD: 0,
    dailyUploadLimit: 20,
    maxFolders: 10,
    features: [
      'Up to 20 AI bill scans / day',
      'Myanmar & English Vision AI extraction',
      'Up to 10 nested folders',
      'Calendar & spending analytics',
    ],
    highlighted: false,
    active: true,
  },
  {
    id: 'pro',
    name: 'Pro',
    tagline: 'For families & power users',
    monthlyPriceMMK: 9500,
    monthlyPriceUSD: 4.5,
    dailyUploadLimit: 100,
    maxFolders: 100,
    features: [
      'Up to 100 AI bill scans / day',
      'Priority Vision AI fallback chain',
      'Up to 100 nested folders',
      'Budget alerts & CSV export',
    ],
    highlighted: true,
    active: true,
  },
  {
    id: 'business',
    name: 'Business',
    tagline: 'For shops, offices & landlords',
    monthlyPriceMMK: 29000,
    monthlyPriceUSD: 14,
    dailyUploadLimit: 0,
    maxFolders: 0,
    features: [
      'Unlimited AI bill scans',
      'Unlimited nested folders',
      'Multi-currency conversion',
      'API token access & priority support',
    ],
    highlighted: false,
    active: true,
  },
];

const planSchema = new Schema(
  {
    id: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true, maxlength: 40 },
    tagline: { type: String, trim: true, maxlength: 140, default: '' },
    monthlyPriceMMK: { type: Number, min: 0, default: 0 },
    monthlyPriceUSD: { type: Number, min: 0, default: 0 },
    dailyUploadLimit: { type: Number, min: 0, default: 20 }, // 0 = unlimited
    maxFolders: { type: Number, min: 0, default: 10 }, // 0 = unlimited
    features: { type: [String], default: [] },
    highlighted: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
  },
  { _id: false }
);

const systemConfigSchema = new Schema(
  {
    key: {
      type: String,
      default: 'global',
      unique: true,
    },
    providerKeys: {
      geminiApiKeyEnc: { type: String, default: '' },
      geminiModel: { type: String, trim: true, default: '' },
      groqApiKeyEnc: { type: String, default: '' },
      groqModel: { type: String, trim: true, default: '' },
      openrouterApiKeyEnc: { type: String, default: '' },
      openrouterModel: { type: String, trim: true, default: '' },
    },
    plans: {
      type: [planSchema],
      default: () => DEFAULT_PLANS,
    },
    siteSettings: {
      siteName: { type: String, trim: true, maxlength: 80, default: 'Phyat Paing' },
      allowRegistrations: { type: Boolean, default: true },
      maintenanceMode: { type: Boolean, default: false },
      maintenanceMessage: {
        type: String,
        trim: true,
        maxlength: 240,
        default: 'Scheduled maintenance is in progress. Please try again shortly.',
      },
      defaultDailyUploadLimit: { type: Number, min: 0, max: 1000, default: 20 },
      defaultCurrency: {
        type: String,
        enum: ['MMK', 'USD', 'EUR', 'GBP', 'JPY', 'THB'],
        default: 'MMK',
      },
      maxFileSizeMB: { type: Number, min: 1, max: 50, default: 10 },
      announcement: {
        enabled: { type: Boolean, default: false },
        message: { type: String, trim: true, maxlength: 240, default: '' },
        type: { type: String, enum: ['info', 'warning', 'success'], default: 'info' },
      },
    },
  },
  { timestamps: true }
);

const SystemConfig = model('SystemConfig', systemConfigSchema);

/**
 * Fetches (or atomically creates) the singleton global SystemConfig document.
 */
export async function getOrCreateSystemConfig() {
  let doc = await SystemConfig.findOne({ key: 'global' });
  if (!doc) {
    try {
      doc = await SystemConfig.create({ key: 'global' });
    } catch (err) {
      // Handle concurrent initial creation gracefully
      if (err?.code === 11000) {
        doc = await SystemConfig.findOne({ key: 'global' });
      } else {
        throw err;
      }
    }
  }
  return doc;
}

export default SystemConfig;
