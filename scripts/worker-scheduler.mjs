const base = (process.env.APP_BASE_URL ?? '').replace(/\/+$/, '');
const secret = process.env.CRON_SECRET;
const interval = Number(process.env.WORKER_INTERVAL_MS ?? 60_000);
const requestTimeout = Number(process.env.WORKER_REQUEST_TIMEOUT_MS ?? 50_000);

if (!base || !secret) throw new Error('APP_BASE_URL and CRON_SECRET are required for the worker scheduler.');
if (!Number.isFinite(interval) || interval < 15_000) throw new Error('WORKER_INTERVAL_MS must be at least 15000.');
if (!Number.isFinite(requestTimeout) || requestTimeout < 1000) throw new Error('WORKER_REQUEST_TIMEOUT_MS must be at least 1000.');

let stopping = false;
let running = false;
let timer;

function log(level, message, details = {}) {
  process.stdout.write(JSON.stringify({ timestamp: new Date().toISOString(), level, message, ...details }) + '\n');
}

async function tick() {
  if (stopping || running) return;
  running = true;
  const startedAt = Date.now();
  try {
    const response = await fetch(`${base}/api/internal/observability/worker`, {
      method: 'POST',
      headers: { authorization: `Bearer ${secret}`, accept: 'application/json' },
      signal: AbortSignal.timeout(requestTimeout),
      cache: 'no-store',
    });
    const body = await response.text();
    if (!response.ok) throw new Error(`Worker returned HTTP ${response.status}: ${body.slice(0, 500)}`);
    log('info', 'Observability worker completed', { durationMs: Date.now() - startedAt, response: body.slice(0, 1500) });
  } catch (error) {
    log('error', 'Observability worker request failed', { durationMs: Date.now() - startedAt, error: error instanceof Error ? error.message : String(error) });
  } finally {
    running = false;
    if (!stopping) timer = setTimeout(tick, interval);
  }
}

function shutdown(signal) {
  stopping = true;
  if (timer) clearTimeout(timer);
  log('info', 'Worker scheduler shutting down', { signal });
  const deadline = setTimeout(() => process.exit(1), requestTimeout + 2_000);
  deadline.unref();
  const wait = () => {
    if (!running) process.exit(0);
    setTimeout(wait, 250);
  };
  wait();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
log('info', 'Worker scheduler started', { base, intervalMs: interval });
tick();
