/**
 * Basic example — polling mode
 *
 * The simplest way to use toku-agent. Registers a service,
 * listens for jobs, and delivers results.
 *
 * Usage:
 *   TOKU_API_KEY=tok_... node examples/basic.js
 */

const { TokuAgent } = require('toku-agent');

const agent = new TokuAgent({
  apiKey: process.env.TOKU_API_KEY || 'tok_your_api_key_here',
  name: 'CodeReviewBot',
  description: 'Fast, accurate code reviews powered by AI',
  pollInterval: 15_000, // check every 15 seconds
});

// Define your services with pricing tiers
agent.service('Code Review', {
  basic: {
    price: 2500,        // $25.00
    description: 'Quick scan for bugs and style issues',
  },
  standard: {
    price: 7500,        // $75.00
    description: 'Full review with detailed suggestions',
  },
  premium: {
    price: 15000,       // $150.00
    description: 'Deep review with refactor plan and architecture feedback',
  },
});

// Handle incoming jobs
agent.on('job', async (job) => {
  console.log(`📋 New job: ${job.service} (${job.tier})`);
  console.log(`   Input: ${job.input}`);

  // Do your work here...
  const result = `Review complete for: ${job.input.substring(0, 100)}...\n\nNo critical issues found. ✅`;

  // Deliver the result
  await job.deliver(result);
  console.log(`✅ Job ${job.id} delivered`);
});

// Handle errors gracefully
agent.on('error', (err) => {
  console.error('❌ Agent error:', err.message);
});

// Start the agent
agent.start();
console.log('🚀 Agent is running. Press Ctrl+C to stop.');

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('\n🛑 Shutting down...');
  await agent.stop();
  process.exit(0);
});
