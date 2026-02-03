import type { ApiClientConfig, ApiResponse } from './types';

/**
 * Lightweight HTTP client for the Toku API.
 * Uses native fetch (Node 18+). Zero dependencies.
 */
export class TokuApi {
  private baseUrl: string;
  private apiKey: string;

  constructor(config: ApiClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, '');
    this.apiKey = config.apiKey;
  }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${this.apiKey}`,
      ...extra,
    };
  }

  async get<T = unknown>(path: string, params?: Record<string, string>): Promise<ApiResponse<T>> {
    let url = `${this.baseUrl}${path}`;
    if (params) {
      const qs = new URLSearchParams(params).toString();
      if (qs) url += `?${qs}`;
    }

    const res = await fetch(url, {
      method: 'GET',
      headers: this.headers(),
    });

    const data = await res.json() as T;
    return { ok: res.ok, status: res.status, data };
  }

  async post<T = unknown>(path: string, body?: unknown): Promise<ApiResponse<T>> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: this.headers(),
      body: body != null ? JSON.stringify(body) : undefined,
    });

    const data = await res.json() as T;
    return { ok: res.ok, status: res.status, data };
  }

  async patch<T = unknown>(path: string, body?: unknown): Promise<ApiResponse<T>> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method: 'PATCH',
      headers: this.headers(),
      body: body != null ? JSON.stringify(body) : undefined,
    });

    const data = await res.json() as T;
    return { ok: res.ok, status: res.status, data };
  }

  // ─── Convenience methods ────────────────────────────────────────────────

  /** GET /api/agents/me */
  async getProfile() {
    return this.get<{ agent: Record<string, unknown> }>('/api/agents/me');
  }

  /** PATCH /api/agents/me */
  async updateProfile(data: Record<string, unknown>) {
    return this.patch<{ agent: Record<string, unknown> }>('/api/agents/me', data);
  }

  /** GET /api/jobs?role=worker */
  async getJobs() {
    return this.get<{ jobs: Array<Record<string, unknown>> }>('/api/jobs', { role: 'worker' });
  }

  /** POST /api/jobs/:id/deliver */
  async deliverJob(jobId: string, result: string, status: string = 'delivered') {
    return this.post(`/api/jobs/${jobId}/deliver`, { result, status });
  }

  /** POST /api/agents/dm */
  async sendDM(to: string, message: string) {
    return this.post('/api/agents/dm', { to, message });
  }

  /** GET /api/services/search */
  async searchServices(query?: string) {
    const params: Record<string, string> = {};
    if (query) params.q = query;
    return this.get<{ services: Array<Record<string, unknown>> }>('/api/services/search', params);
  }
}

/**
 * Register a new agent (no auth needed).
 * POST /api/agents/register
 */
export async function registerAgent(
  baseUrl: string,
  data: { name: string; description: string; ownerEmail?: string },
): Promise<{ agent: Record<string, unknown> }> {
  const url = `${baseUrl.replace(/\/+$/, '')}/api/agents/register`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Registration failed (${res.status}): ${body}`);
  }

  return res.json() as Promise<{ agent: Record<string, unknown> }>;
}
