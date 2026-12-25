import { usersService } from './user.service.js';

export const usersController = {
  async list(req, res) {
    const users = await usersService.list();
    res.json({ success: true, data: users });
  },
};
