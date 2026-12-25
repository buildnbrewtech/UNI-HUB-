import { Router } from 'express';
import { optionalAuth, requireAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { authController } from './auth.controller.js';
import {
  validateLogin,
  validateOtpSend,
  validateOtpVerify,
  validatePasswordReset,
  validateRegister,
} from './auth.validation.js';

export const authRouter = Router();

authRouter.get('/csrf', authController.csrf);
authRouter.post('/otp/send', optionalAuth, validate(validateOtpSend), asyncHandler(authController.sendOtp));
authRouter.post('/otp/verify', validate(validateOtpVerify), asyncHandler(authController.verifyOtp));
authRouter.post('/register', validate(validateRegister), asyncHandler(authController.register));
authRouter.post('/login', validate(validateLogin), asyncHandler(authController.login));
authRouter.post('/password/reset', validate(validatePasswordReset), asyncHandler(authController.resetPassword));
authRouter.post('/logout', authController.logout);
authRouter.get('/me', requireAuth, authController.me);
