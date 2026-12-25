import mongoose from 'mongoose';

const shortlistSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    property: { type: mongoose.Schema.Types.ObjectId, ref: 'Property', required: true },
  },
  { timestamps: true },
);

shortlistSchema.index({ user: 1, property: 1 }, { unique: true });

export const Shortlist = mongoose.model('Shortlist', shortlistSchema);
