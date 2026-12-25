import { authService } from './auth.service.js';

export const authController = {
  async register(req, res) {
    const { name, email, password, role } = req.body;
    const result = await authService.register({ name, email, password, role });
    res.status(201).json({ success: true, data: result });
  },

  async login(req, res) {
    const { email, password } = req.body;
    const result = await authService.login({ email, password });
    res.json({ success: true, data: result });
  },

  me(req, res) {
    res.json({ success: true, data: { user: req.user } });
  },
};
