import mongoose from 'mongoose';
import { ALL_FILE_CATEGORIES, MODERATION_STATUS } from '@uniihub/shared';

const fileAssetSchema = new mongoose.Schema(
  {
    uploader: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    category: { type: String, enum: ALL_FILE_CATEGORIES, required: true, index: true },
    visibility: {
      type: String,
      enum: ['moderated_public', 'private'],
      required: true,
    },
    originalName: { type: String, required: true, trim: true, maxlength: 200 },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true, min: 1 },
    provider: {
      type: String,
      enum: ['cloudinary', 'cloudinary_staging', 'local_staging', 'private_s3', 'private_local'],
      required: true,
    },
    storageKey: { type: String, required: true, select: false },
    remoteUrl: { type: String, default: '', select: false },
    moderationStatus: {
      type: String,
      enum: Object.values(MODERATION_STATUS),
      default: MODERATION_STATUS.PENDING,
      index: true,
    },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    moderationNote: { type: String, trim: true, maxlength: 300, default: '' },
  },
  { timestamps: true },
);

fileAssetSchema.set('toJSON', {
  transform: (doc, ret) => {
    ret.id = ret._id.toString();
    delete ret._id;
    delete ret.__v;
    delete ret.storageKey;
    delete ret.remoteUrl;
    if (ret.visibility === 'moderated_public') {
      ret.url = `/api/v1/files/media/${ret.id}`;
    }
    return ret;
  },
});

export const FileAsset = mongoose.model('FileAsset', fileAssetSchema);
