import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { DraftGenerationError } from './server/draftGenerator.ts';
import {
  generateAndSaveDraftsForTarget,
  getHealthStatus,
  getTargetDetailById,
  listTargetsWithLatestData,
  markTargetFollowUpSent,
  markTargetSent,
  updateOrCreateDraft,
} from './server/supabaseClient.ts';

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (lower === 'localhost' || lower.endsWith('.local')) return true;

  const ipVersion = net.isIP(lower);
  if (ipVersion === 4) {
    const parts = lower.split('.').map(Number);
    if (parts[0] === 127) return true;
    if (parts[0] === 10) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 0) return true;
  } else if (ipVersion === 6) {
    if (
      lower === '::1' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80')
    ) {
      return true;
    }
  }
  return false;
}

function validateMakeWebhookUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('MAKE_RESEARCH_WEBHOOK_URL must use https:// or http://.');
  }
  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    throw new Error('MAKE_RESEARCH_WEBHOOK_URL cannot target private or loopback addresses.');
  }
  return parsed;
}

function cleanEnvValue(raw: string | undefined): string {
  if (!raw) return '';
  return raw.trim().replace(/^["']|["']$/g, '').trim();
}

function toSafeErrorDetails(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err ?? 'Unknown error');
  return msg.replace(/https?:\/\/[^\s]+/gi, '[redacted-url]').slice(0, 300);
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  // Parse JSON before registering any API routes
  app.use(express.json({ limit: '2mb' }));

  // 1. Exact health endpoint returning JSON only
  app.get('/api/health', (_req, res) => {
    res.status(200).json({
      ok: true,
      server: 'ascend-ai-api',
    });
  });

  // Integration booleans endpoint (never exposes secret values)
  app.get('/api/status', (_req, res) => {
    res.status(200).json(getHealthStatus());
  });

  app.get('/api/schema-sql', (_req, res) => {
    try {
      const schemaPath = path.resolve(process.cwd(), 'supabase', 'schema.sql');
      const sql = fs.readFileSync(schemaPath, 'utf8');
      res.status(200).json({ sql });
    } catch {
      res.status(404).json({ error: 'Schema SQL file not found.' });
    }
  });

  // 2. POST /api/research
  app.post('/api/research', async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const profile_urls =
      typeof body.profile_urls === 'string' ? body.profile_urls.trim() : '';
    const notes = typeof body.notes === 'string' ? body.notes.trim() : '';

    if (!name) {
      res.status(400).json({
        error: 'Research workflow failed',
        details: 'Name is required before starting research.',
      });
      return;
    }

    const webhookUrlRaw = cleanEnvValue(process.env.MAKE_RESEARCH_WEBHOOK_URL);
    const webhookSecret = cleanEnvValue(process.env.MAKE_WEBHOOK_SECRET);

    if (!webhookUrlRaw) {
      res.status(500).json({
        error: 'Research workflow failed',
        details: 'MAKE_RESEARCH_WEBHOOK_URL is not configured on the server.',
      });
      return;
    }
    if (!webhookSecret) {
      res.status(500).json({
        error: 'Research workflow failed',
        details: 'MAKE_WEBHOOK_SECRET is not configured on the server.',
      });
      return;
    }

    let validatedUrl: URL;
    try {
      validatedUrl = validateMakeWebhookUrl(webhookUrlRaw);
    } catch (err) {
      res.status(500).json({
        error: 'Research workflow failed',
        details: toSafeErrorDetails(err),
      });
      return;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 120_000);

    try {
      const upstreamRes = await fetch(validatedUrl.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-make-apikey': webhookSecret,
        },
        body: JSON.stringify({
          name,
          profile_urls,
          notes,
        }),
        signal: controller.signal,
      });

      const responseText = await upstreamRes.text();
      if (!upstreamRes.ok) {
        const snippet = responseText.replace(/<[^>]+>/g, ' ').trim().slice(0, 220);
        res.status(422).json({
          error: 'Research workflow failed',
          details: `Make webhook responded with HTTP ${upstreamRes.status}${snippet ? `: ${snippet}` : '.'}`,
        });
        return;
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(responseText) as Record<string, unknown>;
      } catch {
        const snippet = responseText.replace(/<[^>]+>/g, ' ').trim().slice(0, 180);
        res.status(422).json({
          error: 'Research workflow failed',
          details: `Make webhook returned non-JSON output${snippet ? ` ("${snippet}")` : ''}. Ensure your Make Webhook Response module returns JSON with status and target_id.`,
        });
        return;
      }

      const targetId = typeof parsed.target_id === 'string' ? parsed.target_id.trim() : '';
      if (!targetId) {
        res.status(422).json({
          error: 'Research workflow failed',
          details: 'Make webhook JSON response did not include a target_id.',
        });
        return;
      }

      res.status(200).json({
        status: typeof parsed.status === 'string' ? parsed.status : 'complete',
        target_id: targetId,
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        res.status(408).json({
          error: 'Research workflow failed',
          details:
            'Make research request timed out after 120 seconds. Check Make execution history or refresh targets shortly.',
        });
        return;
      }
      res.status(500).json({
        error: 'Research workflow failed',
        details: toSafeErrorDetails(err),
      });
    } finally {
      clearTimeout(timeoutId);
    }
  });

  // 3. GET /api/targets
  app.get('/api/targets', async (_req, res) => {
    const health = getHealthStatus();
    if (!health.supabaseConfigured) {
      res.status(200).json({ targets: [], supabaseConfigured: false });
      return;
    }

    try {
      const targets = await listTargetsWithLatestData();
      res.status(200).json({ targets, supabaseConfigured: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load targets from Supabase.',
      });
    }
  });

  // 4. GET /api/targets/:id
  app.get('/api/targets/:id', async (req, res) => {
    const targetId = req.params.id;
    if (!UUID_REGEX.test(targetId)) {
      res.status(400).json({ error: 'Invalid target ID format.' });
      return;
    }

    try {
      const detail = await getTargetDetailById(targetId);
      if (!detail) {
        res.status(404).json({ error: 'Target not found in Supabase.' });
        return;
      }
      res.status(200).json(detail);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load target details.',
      });
    }
  });

  // 5. POST /api/targets/:id/mark-sent
  app.post('/api/targets/:id/mark-sent', async (req, res) => {
    const targetId = req.params.id;
    if (!UUID_REGEX.test(targetId)) {
      res.status(400).json({ error: 'Invalid target ID format.' });
      return;
    }

    if (req.body?.confirmed !== true) {
      res.status(400).json({
        error: 'Explicit manual confirmation is required before marking a message as sent.',
      });
      return;
    }

    try {
      const updated = await markTargetSent(targetId);
      if (!updated) {
        res.status(404).json({ error: 'Target not found.' });
        return;
      }
      res.status(200).json({ target: updated });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to update target as sent.',
      });
    }
  });

  // 6. POST /api/targets/:id/mark-follow-up-sent
  app.post('/api/targets/:id/mark-follow-up-sent', async (req, res) => {
    const targetId = req.params.id;
    if (!UUID_REGEX.test(targetId)) {
      res.status(400).json({ error: 'Invalid target ID format.' });
      return;
    }

    if (req.body?.confirmed !== true) {
      res.status(400).json({
        error: 'Explicit manual confirmation is required before marking a follow-up as sent.',
      });
      return;
    }

    try {
      const updated = await markTargetFollowUpSent(targetId);
      if (!updated) {
        res.status(404).json({ error: 'Target not found.' });
        return;
      }
      res.status(200).json({ target: updated });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to update target follow-up status.',
      });
    }
  });

  // 7. POST /api/targets/:targetId/generate-drafts
  app.post('/api/targets/:targetId/generate-drafts', async (req, res) => {
    const targetId = req.params.targetId;
    if (!UUID_REGEX.test(targetId)) {
      res.status(400).json({ error: 'Invalid target ID format.' });
      return;
    }

    try {
      const result = await generateAndSaveDraftsForTarget(targetId);
      if (result.status === 'not_found') {
        res.status(404).json({ error: 'Target not found in Supabase.' });
        return;
      }
      if (result.status === 'no_hooks') {
        res.status(422).json({ error: 'No source-backed hooks are available yet.' });
        return;
      }

      res.status(200).json({
        status: 'complete',
        ...result.generated,
        detail: result.detail,
      });
    } catch (err) {
      if (err instanceof DraftGenerationError) {
        const safeStatus =
          err.status === 403 || err.status === 502 || err.status === 503 || err.status === 504
            ? 422
            : err.status;
        res.status(safeStatus).json({ error: err.message });
        return;
      }

      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to generate source-backed drafts.',
      });
    }
  });

  // 8. PATCH /api/drafts/:id
  app.patch('/api/drafts/:id', async (req, res) => {
    const draftId = req.params.id;
    const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
    const targetId =
      typeof req.body?.target_id === 'string' ? req.body.target_id.trim() : undefined;
    const draftType =
      typeof req.body?.draft_type === 'string' ? req.body.draft_type.trim() : undefined;

    if (!body) {
      res.status(400).json({ error: 'Draft body cannot be empty.' });
      return;
    }

    try {
      const updated = await updateOrCreateDraft(draftId, targetId, draftType, body);
      if (!updated) {
        res.status(404).json({ error: 'Draft not found.' });
        return;
      }
      res.status(200).json({ draft: updated });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to save draft edits.',
      });
    }
  });

  // Guarantee /api/* never falls through to SPA/Vite HTML fallback
  app.all('/api/*', (req, res) => {
    res.status(404).json({
      error: 'API route not found',
      details: `${req.method} ${req.path} does not exist.`,
    });
  });

  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const rawStatus =
      typeof (err as { status?: number })?.status === 'number'
        ? (err as { status: number }).status
        : 500;
    const safeStatus =
      rawStatus === 403 || rawStatus === 502 || rawStatus === 503 || rawStatus === 504
        ? 500
        : rawStatus;
    res.status(safeStatus).json({
      error: 'API request failed',
      details: toSafeErrorDetails(err),
    });
  });

  // Register Vite / static SPA fallback ONLY after all API routes
  if (process.env.NODE_ENV !== 'production') {
    let viteHandler: ((req: Request, res: Response, next: NextFunction) => void) | null = null;
    const viteReady = createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    }).then((vite) => {
      viteHandler = vite.middlewares;
    });

    app.use(async (req, res, next) => {
      if (req.path.startsWith('/api')) {
        res.status(404).json({ error: 'API route not found' });
        return;
      }
      if (!viteHandler) {
        await viteReady;
      }
      if (viteHandler) {
        viteHandler(req, res, next);
        return;
      }
      next();
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Ascend AI server listening on ${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
