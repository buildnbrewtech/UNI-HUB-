import { OTP_PURPOSES, normalizePhone } from '@uniihub/shared';
import { otpService } from '../auth/otp.service.js';
import { usersService } from './user.service.js';

export const usersController = {
  getMe(req, res) {
    res.json({ success: true, data: { user: req.user } });
  },

  async updateMe(req, res) {
    const { name, email, city, bio, phone, phoneVerificationToken } = req.body;
    let verifiedPhone;
    if (phone !== undefined && normalizePhone(phone) !== req.user.phone) {
      verifiedPhone = await otpService.consumeVerificationToken({
        phone,
        purpose: OTP_PURPOSES.CHANGE_PHONE,
        verificationToken: phoneVerificationToken,
      });
    }
    const user = await usersService.updateProfile(req.user.id, {
      name,
      email,
      city,
      bio,
      verifiedPhone,
    });
    res.json({ success: true, data: { user } });
  },

  async updatePreferences(req, res) {
    const user = await usersService.updatePreferences(req.user.id, req.body);
    res.json({ success: true, data: { user } });
  },

  async list(req, res) {
    const users = await usersService.list();
    res.json({ success: true, data: users });
  },

  async setBlocked(req, res) {
    const user = await usersService.setBlockedStatus(req.user, req.params.id, req.body || {});
    res.json({ success: true, data: { user } });
  },
};
