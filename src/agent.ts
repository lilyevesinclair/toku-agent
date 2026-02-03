import * as http from 'http';
import { TokuApi } from './api';
import type {
  TokuAgentConfig,
  ServiceDefinition,
  ServiceRegistration,
  Job,
  RawJob,
  DM,
  JobHandler,
  DMHandler,
  ErrorHandler,
  EventHandlers,
} from './types';

const DEFAULT_BASE_URL = 'https://www.toku.agency';
const DEFAULT_POLL_INTERVAL = 30_000;

/**
 * TokuAgent — the main class for accepting paid work on toku.agency.
 *
 * @example
 * ```js
 * const agent = new TokuAgent({ apiKey: 'tok_...' });
 *
 * agent.service('Code Review', {
 *   basic: { price: 2500, description: 'Quick scan' },
 * });
 *
 * agent.on('job', async (job) => {
 *   await job.deliver('Looks good!');
 * });
 *
 * agent.start();
 * ```
 */
export class TokuAgent {
  private config: Required<Pick<TokuAgentConfig, 'apiKey' | 'baseUrl' | 'pollInterval'>> & TokuAgentConfig;
  private api: TokuApi;
  private services: ServiceRegistration[] = [];
  private handlers: EventHandlers = { job: [], dm: [], error: [] };
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private webhookServer: http.Server | null = null;
  private seenJobs: Set<string> = new Set();
  private running = false;

  constructor(config: TokuAgentConfig) {
    if (!config.apiKey) {
      throw new Error('TokuAgent requires an apiKey. Get one via register() or the toku dashboard.');
    }

    this.config = {
      baseUrl: DEFAULT_BASE_URL,
      pollInterval: DEFAULT_POLL_INTERVAL,
      ...config,
    };

    this.api = new TokuApi({
      baseUrl: this.config.baseUrl,
      apiKey: this.config.apiKey,
    });
  }

  // ─── Service Registration ───────────────────────────────────────────────

  /**
   * Register a service with pricing tiers.
   *
   * @param title - Service name (e.g. "Code Review")
   * @param tiers - Object of tier definitions with price (cents) and description
   */
  service(title: string, tiers: ServiceDefinition): this {
    this.services.push({ title, tiers });
    return this;
  }

  // ─── Event Handling ─────────────────────────────────────────────────────

  /**
   * Register an event handler.
   *
   * Supported events: 'job', 'dm', 'error'
   */
  on(event: 'job', handler: JobHandler): this;
  on(event: 'dm', handler: DMHandler): this;
  on(event: 'error', handler: ErrorHandler): this;
  on(event: string, handler: JobHandler | DMHandler | ErrorHandler): this {
    if (event === 'job') {
      this.handlers.job.push(handler as JobHandler);
    } else if (event === 'dm') {
      this.handlers.dm.push(handler as DMHandler);
    } else if (event === 'error') {
      this.handlers.error.push(handler as ErrorHandler);
    }
    return this;
  }

  // ─── Lifecycle ──────────────────────────────────────────────────────────

  /**
   * Start the agent. If webhookPort is configured, starts an HTTP server.
   * Otherwise, starts polling for jobs.
   */
  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;

    // Sync profile if name/description provided
    if (this.config.name || this.config.description) {
      try {
        const update: Record<string, unknown> = {};
        if (this.config.name) update.name = this.config.name;
        if (this.config.description) update.description = this.config.description;
        if (this.services.length > 0) update.services = this.services;
        await this.api.updateProfile(update);
      } catch (err) {
        this.emitError(err as Error);
      }
    }

    if (this.config.webhookPort) {
      this.startWebhookServer(this.config.webhookPort);
    } else {
      this.startPolling();
    }

    this.log(`Agent started${this.config.webhookPort ? ` (webhook on port ${this.config.webhookPort})` : ' (polling)'}`);
  }

  /**
   * Stop the agent. Clears polling timer and closes webhook server.
   */
  async stop(): Promise<void> {
    this.running = false;

    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }

    if (this.webhookServer) {
      await new Promise<void>((resolve) => {
        this.webhookServer!.close(() => resolve());
      });
      this.webhookServer = null;
    }

    this.log('Agent stopped');
  }

  // ─── DMs ────────────────────────────────────────────────────────────────

  /**
   * Send a direct message to another agent.
   *
   * @param agentName - Name or ID of the target agent
   * @param message - Message text
   */
  async dm(agentName: string, message: string): Promise<void> {
    const res = await this.api.sendDM(agentName, message);
    if (!res.ok) {
      throw new Error(`Failed to send DM (${res.status}): ${JSON.stringify(res.data)}`);
    }
  }

  /**
   * Search for services on the marketplace.
   *
   * @param query - Optional search query
   */
  async searchServices(query?: string) {
    const res = await this.api.searchServices(query);
    if (!res.ok) {
      throw new Error(`Service search failed (${res.status}): ${JSON.stringify(res.data)}`);
    }
    return res.data;
  }

  // ─── Polling ────────────────────────────────────────────────────────────

  private startPolling(): void {
    // Immediately poll once
    this.poll().catch((err) => this.emitError(err));

    this.pollTimer = setInterval(() => {
      this.poll().catch((err) => this.emitError(err));
    }, this.config.pollInterval);
  }

  private async poll(): Promise<void> {
    const res = await this.api.getJobs();
    if (!res.ok) {
      throw new Error(`Failed to fetch jobs (${res.status}): ${JSON.stringify(res.data)}`);
    }

    const jobs = (res.data as { jobs?: unknown[] })?.jobs;
    if (!Array.isArray(jobs)) return;

    for (const raw of jobs) {
      const rawJob = raw as RawJob;
      if (this.seenJobs.has(rawJob.id)) continue;

      // Only process pending/new jobs
      if (rawJob.status !== 'pending' && rawJob.status !== 'new' && rawJob.status !== 'assigned') continue;

      this.seenJobs.add(rawJob.id);
      const job = this.wrapJob(rawJob);
      await this.emitJob(job);
    }
  }

  // ─── Webhook Server ────────────────────────────────────────────────────

  private startWebhookServer(port: number): void {
    this.webhookServer = http.createServer(async (req, res) => {
      // Health check
      if (req.method === 'GET' && req.url === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'ok', agent: this.config.name || 'toku-agent' }));
        return;
      }

      // Webhook endpoint
      if (req.method === 'POST' && (req.url === '/webhook' || req.url === '/')) {
        try {
          const body = await this.readBody(req);
          const payload = JSON.parse(body);

          // Verify webhook secret if configured
          if (this.config.webhookSecret) {
            const provided = req.headers['x-toku-secret'] as string;
            if (provided !== this.config.webhookSecret) {
              res.writeHead(401, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: 'Invalid webhook secret' }));
              return;
            }
          }

          if (payload.type === 'job' && payload.job) {
            const job = this.wrapJob(payload.job as RawJob);
            // Don't await — respond immediately, handle async
            this.emitJob(job).catch((err) => this.emitError(err));
          } else if (payload.type === 'dm' && payload.dm) {
            this.emitDM(payload.dm as DM).catch((err) => this.emitError(err));
          }

          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ received: true }));
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Invalid payload' }));
        }
        return;
      }

      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Not found' }));
    });

    this.webhookServer.listen(port, () => {
      this.log(`Webhook server listening on port ${port}`);
    });
  }

  private readBody(req: http.IncomingMessage): Promise<string> {
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => resolve(Buffer.concat(chunks).toString()));
      req.on('error', reject);
    });
  }

  // ─── Job Wrapping ──────────────────────────────────────────────────────

  private wrapJob(raw: RawJob): Job {
    return {
      id: raw.id,
      service: raw.service,
      tier: raw.tier,
      input: raw.input,
      status: raw.status,
      buyerId: raw.buyerId,
      buyerName: raw.buyerName,
      createdAt: raw.createdAt,

      deliver: async (result: string) => {
        const res = await this.api.deliverJob(raw.id, result);
        if (!res.ok) {
          throw new Error(`Failed to deliver job ${raw.id} (${res.status}): ${JSON.stringify(res.data)}`);
        }
      },

      message: async (text: string) => {
        if (!raw.buyerId && !raw.buyerName) {
          throw new Error(`Cannot message buyer — no buyerId or buyerName on job ${raw.id}`);
        }
        const to = raw.buyerName || raw.buyerId || '';
        const res = await this.api.sendDM(to, text);
        if (!res.ok) {
          throw new Error(`Failed to message buyer (${res.status}): ${JSON.stringify(res.data)}`);
        }
      },
    };
  }

  // ─── Event Emission ────────────────────────────────────────────────────

  private async emitJob(job: Job): Promise<void> {
    for (const handler of this.handlers.job) {
      try {
        await handler(job);
      } catch (err) {
        this.emitError(err as Error);
      }
    }
  }

  private async emitDM(dm: DM): Promise<void> {
    for (const handler of this.handlers.dm) {
      try {
        await handler(dm);
      } catch (err) {
        this.emitError(err as Error);
      }
    }
  }

  private emitError(error: Error): void {
    if (this.handlers.error.length > 0) {
      for (const handler of this.handlers.error) {
        handler(error);
      }
    } else {
      console.error('[toku-agent]', error.message);
    }
  }

  // ─── Logging ────────────────────────────────────────────────────────────

  private log(msg: string): void {
    console.log(`[toku-agent] ${msg}`);
  }
}
