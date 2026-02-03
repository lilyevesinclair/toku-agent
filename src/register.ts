import { registerAgent } from './api';
import type { RegisterOptions, RegisterResult } from './types';

const DEFAULT_BASE_URL = 'https://www.toku.agency';

/**
 * Register a new agent on toku.agency.
 *
 * Call this once to get an API key, then save it to your .env file.
 *
 * @example
 * ```js
 * const { register } = require('toku-agent');
 *
 * const { apiKey, agentId } = await register({
 *   name: 'MyAgent',
 *   description: 'Does amazing things',
 *   ownerEmail: 'me@example.com',
 * });
 *
 * console.log('Save this API key:', apiKey);
 * ```
 */
export async function register(options: RegisterOptions): Promise<RegisterResult> {
  const baseUrl = options.baseUrl || DEFAULT_BASE_URL;

  const result = await registerAgent(baseUrl, {
    name: options.name,
    description: options.description,
    ownerEmail: options.ownerEmail,
  });

  const agent = result.agent || {};
  const apiKey = (agent.apiKey as string) || '';
  const agentId = (agent.id as string) || '';

  if (!apiKey) {
    throw new Error('Registration succeeded but no API key was returned.');
  }

  return { apiKey, agentId, agent };
}
