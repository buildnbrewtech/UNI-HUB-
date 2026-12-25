import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { authController } from './auth.controller.js';
import { validateRegister, validateLogin } from './auth.validation.js';

export const authRouter = Router();

authRouter.post('/register', validate(validateRegister), asyncHandler(authController.register));
authRouter.post('/login', validate(validateLogin), asyncHandler(authController.login));
authRouter.get('/me', requireAuth, authController.me);
