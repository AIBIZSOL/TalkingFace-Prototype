import fs from 'node:fs/promises';
import path from 'node:path';
import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import { createServer as createViteServer } from 'vite';
import { env } from './server/config/env.ts';
import { avatarRouter } from './server/routes/avatar.routes.ts';
import { talkRouter } from './server/routes/talk.routes.ts';

async function startServer() {
  await fs.mkdir(env.storageDir, { recursive: true });

  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.use(
    '/media',
    express.static(env.storageDir, {
      dotfiles: 'deny',
      index: false,
    }),
  );

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, lipSyncProvider: env.lipSyncProvider });
  });

  app.use('/api/avatar', avatarRouter);
  app.use('/api/talk', talkRouter);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (env.nodeEnv !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[Server Error]', err);
    const message = err.message || 'Internal Server Error';
    const status = message.includes('GEMINI_API_KEY') ? 500 : 500;
    res.status(status).json({ error: message });
  });

  app.listen(env.port, '0.0.0.0', () => {
    console.log(
      `Talking Face Studio running on http://0.0.0.0:${env.port} (${env.lipSyncProvider})`,
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
