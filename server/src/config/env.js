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
  // Claude on Microsoft Foundry. FOUNDRY_ENDPOINT may be the base (.../anthropic) or the full .../anthropic/v1/messages URL.
  FOUNDRY_API_KEY: z.string().optional(),
  FOUNDRY_ENDPOINT: z.string().url().default('https://keyterm-extraction-evals.services.ai.azure.com/anthropic/v1/messages'),
  AI_MODEL: z.string().default('claude-sonnet-5-5'),
  // Shown in job descriptions. Optional: when empty the writer says "we" and never names a company.
  COMPANY_NAME: z.string().optional(),
  // Optional email sending (https://resend.com). Without these, interview slot links are shown to the team to share.
  // LinkedIn and Indeed search through Apify actors (see modules/sourcing/apify.js).
  // Which profile sources the Find profiles tab uses: linkedin, indeed (comma separated). Indeed is off for now.
  SOURCING_SOURCES: z.string().default('linkedin'),
  APIFY_TOKEN: z.string().optional(),
  APIFY_LINKEDIN_ACTOR: z.string().optional(),
  APIFY_INDEED_ACTOR: z.string().optional(),
  APIFY_LINKEDIN_INPUT: z.string().optional(),
  APIFY_INDEED_INPUT: z.string().optional(),
  // Microsoft 365 calendar (Azure app registration, application permissions Calendars.ReadWrite, optionally Mail.Send).
  AZURE_TENANT_ID: z.string().optional(),
  AZURE_CLIENT_ID: z.string().optional(),
  AZURE_CLIENT_SECRET: z.string().optional(),
  AZURE_MAIL_SENDER: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  MAIL_FROM: z.string().optional(),
});

const parsed = schema.safeParse(raw);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const supabaseConfigured = Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
export const aiConfigured = Boolean(env.FOUNDRY_API_KEY);
