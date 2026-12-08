import { Router } from 'express';
import { supabaseConfigured, claudeConfigured } from '../../config/env.js';
import { supabase } from '../../lib/supabase.js';

export const healthRouter = Router();

/** Public. Reports whether each dependency is configured and (for the database) reachable. */
healthRouter.get('/', async (_req, res) => {
  const out = { status: 'ok', supabase: supabaseConfigured ? 'configured' : 'not_configured', claude: claudeConfigured ? 'configured' : 'not_configured' };
  if (supabaseConfigured) {
    const { error } = await supabase().from('app_settings').select('key').limit(1);
    out.database = error ? 'unreachable' : 'ok';
    if (error) out.status = 'degraded';
  }
  res.json(out);
});
