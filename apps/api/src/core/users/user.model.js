import mongoose from 'mongoose';
import { ALL_ROLES, ROLES } from '@uniihub/shared';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    roles: {
      type: [{ type: String, enum: ALL_ROLES }],
      default: [ROLES.USER],
      validate: (v) => Array.isArray(v) && v.length > 0,
    },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

userSchema.set('toJSON', {
  transform: (doc, ret) => {
    ret.id = ret._id.toString();
    delete ret._id;
    delete ret.__v;
    delete ret.passwordHash;
    return ret;
  },
});

export const User = mongoose.model('User', userSchema);
