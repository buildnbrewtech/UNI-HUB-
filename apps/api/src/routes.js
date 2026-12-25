import { Router } from 'express';
import mongoose from 'mongoose';
import { authRouter } from './core/auth/index.js';
import { usersRouter } from './core/users/index.js';
import { propertyModule } from './modules/property/index.js';

// Register business modules here. Events and Supply will be added later.
const modules = [propertyModule];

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

for (const mod of modules) {
  apiRouter.use(mod.basePath, mod.router);
}
