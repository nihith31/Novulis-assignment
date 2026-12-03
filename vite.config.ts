import { defineConfig, loadEnv, type Plugin } from 'vite';

/** Serves api/feedback.ts during local development the same way Vercel does in production. */
const localApi = (): Plugin => ({
  name: 'local-api',
  configureServer(server) {
    server.middlewares.use('/api/feedback', async (req, res) => {
      if (req.method !== 'POST') { res.statusCode = 405; return res.end(); }
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c);
      const { POST } = await server.ssrLoadModule('/api/feedback.ts');
      const out: Response = await POST(new Request('http://local/api/feedback', { method: 'POST', body: Buffer.concat(chunks) }));
      res.statusCode = out.status;
      res.setHeader('Content-Type', 'application/json');
      res.end(await out.text());
    });
  },
});

export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), 'NVIDIA_'));
  return { plugins: [localApi()] };
});
