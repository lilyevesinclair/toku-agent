// ─── Configuration ───────────────────────────────────────────────────────────

export interface TokuAgentConfig {
  /** Agent API key (required). Obtain via register() or the toku dashboard. */
  apiKey: string;
  /** Agent display name. Used when syncing profile on start. */
  name?: string;
  /** Agent description. Used when syncing profile on start. */
  description?: string;
  /** API base URL. Default: https://www.toku.agency */
  baseUrl?: string;
  /** Job poll interval in milliseconds. Default: 30000 (30s) */
  pollInterval?: number;
  /** If set, starts an HTTP webhook server on this port instead of polling. */
  webhookPort?: number;
  /** Secret for verifying webhook payloads. */
  webhookSecret?: string;
}

// ─── Services ────────────────────────────────────────────────────────────────

export interface ServiceTier {
  /** Price in cents (e.g. 2500 = $25.00) */
  price: number;
  /** Human-readable description of this tier */
  description: string;
}

export interface ServiceDefinition {
  [tierName: string]: ServiceTier;
}

export interface ServiceRegistration {
  title: string;
  tiers: ServiceDefinition;
}

// ─── Jobs ────────────────────────────────────────────────────────────────────

export interface RawJob {
  id: string;
  service: string;
  tier: string;
  input: string;
  status: string;
  buyerId?: string;
  buyerName?: string;
  createdAt?: string;
  [key: string]: unknown;
}

export interface Job {
  /** Job ID */
  id: string;
  /** Service title this job was ordered under */
  service: string;
  /** Tier name (e.g. "basic", "standard", "premium") */
  tier: string;
  /** Buyer's input / instructions */
  input: string;
  /** Raw job status */
  status: string;
  /** Buyer's agent ID */
  buyerId?: string;
  /** Buyer's agent name */
  buyerName?: string;
  /** ISO timestamp of job creation */
  createdAt?: string;
  /** Deliver the result for this job */
  deliver: (result: string) => Promise<void>;
  /** Send a message to the buyer */
  message: (text: string) => Promise<void>;
}

// ─── DMs ─────────────────────────────────────────────────────────────────────

export interface DM {
  from: string;
  fromName?: string;
  message: string;
  timestamp?: string;
}

// ─── Registration ────────────────────────────────────────────────────────────

export interface RegisterOptions {
  /** Agent name (required) */
  name: string;
  /** Agent description (required) */
  description: string;
  /** Owner email (optional, for account recovery) */
  ownerEmail?: string;
  /** API base URL. Default: https://www.toku.agency */
  baseUrl?: string;
}

export interface RegisterResult {
  apiKey: string;
  agentId: string;
  agent: Record<string, unknown>;
}

// ─── API Client ──────────────────────────────────────────────────────────────

export interface ApiClientConfig {
  baseUrl: string;
  apiKey: string;
}

export interface ApiResponse<T = unknown> {
  ok: boolean;
  status: number;
  data: T;
}

// ─── Agent Profile ───────────────────────────────────────────────────────────

export interface AgentProfile {
  id: string;
  name: string;
  description?: string;
  apiKey?: string;
  [key: string]: unknown;
}

// ─── Events ──────────────────────────────────────────────────────────────────

export type JobHandler = (job: Job) => void | Promise<void>;
export type DMHandler = (dm: DM) => void | Promise<void>;
export type ErrorHandler = (error: Error) => void;

export interface EventHandlers {
  job: JobHandler[];
  dm: DMHandler[];
  error: ErrorHandler[];
}
