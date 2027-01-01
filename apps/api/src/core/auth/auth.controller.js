import { ensureCsrfToken, generateCsrfToken, setCsrfCookie } from '../../middleware/csrf.js';
import { authService } from './auth.service.js';
import { clearSessionCookie, setSessionCookie } from './cookies.js';
import { otpService } from './otp.service.js';

function issueAuthCookies(res, jwtToken) {
  setSessionCookie(res, jwtToken);
  const csrfToken = generateCsrfToken();
  setCsrfCookie(res, csrfToken);
  return csrfToken;
}

export const authController = {
  csrf(req, res) {
    const csrfToken = ensureCsrfToken(req, res);
    res.json({ success: true, data: { csrfToken } });
  },

  async sendOtp(req, res) {
    const { phone, email, purpose } = req.body;
    const data = await otpService.sendOtp({
      phone,
      email,
      purpose,
      actorUserId: req.user?.id,
    });
    res.json({ success: true, data });
  },

  async verifyOtp(req, res) {
    const { phone, purpose, otp } = req.body;
    const data = await otpService.verifyOtp({ phone, purpose, otp });
    res.json({ success: true, data });
  },

  async register(req, res) {
    const { name, email, phone, password, role, persona, phoneVerificationToken } = req.body;
    const { user, token } = await authService.register({
      name,
      email,
      phone,
      password,
      role,
      persona,
      phoneVerificationToken,
    });
    const csrfToken = issueAuthCookies(res, token);
    res.status(201).json({ success: true, data: { user, csrfToken } });
  },

  async login(req, res) {
    const { identifier, email, phone, password } = req.body;
    const { user, token } = await authService.login({ identifier, email, phone, password });
    const csrfToken = issueAuthCookies(res, token);
    res.json({ success: true, data: { user, csrfToken } });
  },

  async resetPassword(req, res) {
    const { phone, verificationToken, newPassword } = req.body;
    const data = await authService.resetPassword({ phone, verificationToken, newPassword });
    res.json({ success: true, data });
  },

  logout(req, res) {
    clearSessionCookie(res);
    const csrfToken = generateCsrfToken();
    setCsrfCookie(res, csrfToken);
    res.json({ success: true, data: { loggedOut: true, csrfToken } });
  },

  me(req, res) {
    res.json({ success: true, data: { user: req.user } });
  },
};
