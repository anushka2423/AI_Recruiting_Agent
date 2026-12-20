import { createApp } from './app.js';
import { env, supabaseConfigured, aiConfigured } from './config/env.js';

const server = createApp().listen(env.PORT, () => {
  console.log(`API listening on http://localhost:${env.PORT}`);
  console.log(`  Supabase: ${supabaseConfigured ? 'configured' : 'NOT configured (set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY)'}`);
  console.log(`  AI:       ${aiConfigured ? 'configured (Claude on Foundry)' : 'not configured (set FOUNDRY_API_KEY; job descriptions fall back to a plain template)'}`);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') console.error(`Port ${env.PORT} is already in use. Stop the other process or change PORT in server/.env (and VITE_API_PROXY in client/.env).`);
  else console.error(err);
  process.exit(1);
});
