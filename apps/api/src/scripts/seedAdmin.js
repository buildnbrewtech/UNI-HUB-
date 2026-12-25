// Creates (or upgrades) the first admin account from environment variables.
// Usage: npm run seed:admin
import { ROLES, normalizePhone } from '@uniihub/shared';
import { connectDB, disconnectDB } from '../config/db.js';
import { User } from '../core/users/user.model.js';
import { authService } from '../core/auth/index.js';

async function main() {
  const { ADMIN_NAME = 'Platform Admin', ADMIN_EMAIL, ADMIN_PHONE, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
    throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD in apps/api/.env first');
  }
  if (ADMIN_PASSWORD.length < 8) {
    throw new Error('ADMIN_PASSWORD must be at least 8 characters');
  }

  await connectDB();
  const email = ADMIN_EMAIL.toLowerCase().trim();
  const phone = ADMIN_PHONE ? normalizePhone(ADMIN_PHONE) : '';
  const existing = await User.findOne({ email });

  if (existing) {
    if (!existing.roles.includes(ROLES.ADMIN)) {
      existing.roles.push(ROLES.ADMIN);
    }
    if (phone && !existing.phone) {
      existing.phone = phone;
      existing.mobileVerified = true;
    }
    await existing.save();
    console.log(`[seed] Ensured admin role on ${email}`);
  } else {
    await User.create({
      name: ADMIN_NAME,
      email,
      ...(phone && { phone, mobileVerified: true }),
      passwordHash: await authService.hashPassword(ADMIN_PASSWORD),
      roles: [ROLES.ADMIN],
    });
    console.log(`[seed] Admin created: ${email}`);
  }
}

main()
  .catch((err) => {
    console.error(`[seed] ${err.message}`);
    process.exitCode = 1;
  })
  .finally(() => disconnectDB());
