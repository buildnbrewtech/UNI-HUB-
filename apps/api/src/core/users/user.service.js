import { User } from './user.model.js';

export const usersService = {
  findById(id) {
    return User.findById(id);
  },

  findByEmailWithPassword(email) {
    return User.findOne({ email: String(email).toLowerCase().trim() }).select('+passwordHash');
  },

  existsByEmail(email) {
    return User.exists({ email: String(email).toLowerCase().trim() });
  },

  create({ name, email, passwordHash, roles }) {
    return User.create({ name, email, passwordHash, roles });
  },

  list() {
    return User.find().sort({ createdAt: -1 }).limit(100);
  },
};
