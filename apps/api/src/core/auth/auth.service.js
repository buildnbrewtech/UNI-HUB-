import bcrypt from 'bcryptjs';
import { PUBLIC_REGISTRATION_ROLES } from '@uniihub/shared';
import { ApiError } from '../../utils/ApiError.js';
import { usersService } from '../users/index.js';
import { signToken } from './token.js';

const SALT_ROUNDS = 10;

export const authService = {
  async register({ name, email, password, role }) {
    // Business rule: public registration can never create an admin.
    if (!PUBLIC_REGISTRATION_ROLES.includes(role)) {
      throw ApiError.badRequest('This role cannot be chosen during registration');
    }
    if (await usersService.existsByEmail(email)) {
      throw ApiError.conflict('An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    const user = await usersService.create({
      name: String(name).trim(),
      email,
      passwordHash,
      roles: [role],
    });
    return { user, token: signToken(user) };
  },

  async login({ email, password }) {
    const user = await usersService.findByEmailWithPassword(email);
    const valid = user && (await bcrypt.compare(password, user.passwordHash));
    if (!valid) throw ApiError.unauthorized('Invalid email or password');
    if (!user.isActive) throw ApiError.forbidden('This account is disabled');
    return { user, token: signToken(user) };
  },

  hashPassword(password) {
    return bcrypt.hash(password, SALT_ROUNDS);
  },
};
