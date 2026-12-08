import 'dotenv/config';
import { z } from 'zod';

// Treat empty strings (e.g. "KEY=" in .env) as "not set".
const raw = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ''));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  RESUME_BUCKET: z.string().default('resumes'),
  ANTHROPIC_API_KEY: z.string().optional(),
  CLAUDE_MODEL: z.string().default('claude-sonnet-5-5'),
  // Shown in job descriptions. Optional: when empty the writer says "we" and never names a company.
  COMPANY_NAME: z.string().optional(),
  // Profile suggestions (Apify). The token stays on the server. Discovery is also off until a person switches it on.
  APIFY_TOKEN: z.string().optional(),
  APIFY_BASE_URL: z.string().url().default('https://api.apify.com/v2'), // only changed in tests
  APIFY_ACTOR_ID: z.string().default('data-slayer/linkedin-people-search'),
  DISCOVERY_MAX_RESULTS: z.coerce.number().int().min(1).max(50).default(25),
  DISCOVERY_MAX_RUNS_PER_DAY: z.coerce.number().int().min(1).max(100).default(10),
});

const parsed = schema.safeParse(raw);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const supabaseConfigured = Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
export const claudeConfigured = Boolean(env.ANTHROPIC_API_KEY);
export const apifyConfigured = Boolean(env.APIFY_TOKEN);
