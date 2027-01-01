import { Router } from 'express';
import mongoose from 'mongoose';
import { adminRouter } from './core/admin/index.js';
import { auditRouter } from './core/audit/index.js';
import { authRouter } from './core/auth/index.js';
import { crmRouter } from './core/crm/index.js';
import { filesRouter } from './core/files/index.js';
import { leadsRouter } from './core/leads/index.js';
import { notificationsRouter } from './core/notifications/index.js';
import { paymentsRouter } from './core/payments/index.js';
import { plansRouter } from './core/plans/index.js';
import { usersRouter } from './core/users/index.js';
import { verificationRouter } from './core/verification/index.js';
import { plotMapModule, propertyModule } from './modules/property/index.js';

// Register business modules here.
const modules = [propertyModule, plotMapModule];

export const apiRouter = Router();

apiRouter.get('/health', (req, res) => {
  res.json({
    success: true,
    data: {
      status: 'ok',
      uptime: Math.round(process.uptime()),
      database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
      timestamp: new Date().toISOString(),
    },
  });
});

apiRouter.use('/auth', authRouter);
apiRouter.use('/users', usersRouter);
apiRouter.use('/files', filesRouter);
apiRouter.use('/verification', verificationRouter);
apiRouter.use('/leads', leadsRouter);
apiRouter.use('/notifications', notificationsRouter);
apiRouter.use('/plans', plansRouter);
apiRouter.use('/payments', paymentsRouter);
apiRouter.use('/crm', crmRouter);
apiRouter.use('/admin', adminRouter);
apiRouter.use('/audit', auditRouter);

for (const mod of modules) {
  apiRouter.use(mod.basePath, mod.router);
}
