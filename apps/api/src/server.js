import { env } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { createApp } from './app.js';
import { propertyModule } from './modules/property/index.js';

async function start() {
  try {
    await connectDB();
  } catch (err) {
    console.error(`[db] Could not connect to MongoDB at ${env.mongodbUri}`);
    console.error(`[db] ${err.message}`);
    process.exit(1);
  }

  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`[api] Listening on http://localhost:${env.port}/api/v1`);
  });

  // Periodic 15-day reconfirmation expiry sweep
  const sweepTimer = setInterval(() => {
    propertyModule.runMaintenance().catch((err) => console.error('[maintenance]', err.message));
  }, 15 * 60 * 1000);
  sweepTimer.unref();

  const shutdown = async (signal) => {
    console.log(`[api] ${signal} received, shutting down`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start();
