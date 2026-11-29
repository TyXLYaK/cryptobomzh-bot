# Supabase deployment

This folder contains the first cloud backend slice: Telegram authentication,
identity-bound save snapshots, and a leaderboard that only exposes verified
scores. Client snapshots are explicitly not authoritative game state.

## Prepare a Supabase project

1. Install the Supabase CLI and authenticate with `supabase login`.
2. Link this project with `supabase link --project-ref <project-ref>`.
3. Apply the versioned schema with `supabase db push`.
4. Set Edge Function secrets in the CLI, not in frontend `.env`:

   ```sh
   supabase secrets set TELEGRAM_BOT_TOKEN=<bot-token>
   supabase secrets set SESSION_SECRET=<random-secret-at-least-32-chars>
   supabase secrets set ALLOWED_ORIGINS=https://<your-mini-app-host>
   ```

   `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are supplied by Supabase
   Edge Functions. Never put the service-role key in a `VITE_` variable.

5. Deploy with `supabase functions deploy game-api`.
6. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for the frontend build.

The Edge Function verifies Telegram `initData` using the bot token, then issues
a 30-day signed session token for API calls. The service-role key remains
inside the Edge Function. Direct browser access to the database is denied by
RLS; the Edge Function returns only the public leaderboard projection.

## Current security boundary

`/sync` is a recovery snapshot only. It does not write leaderboard scores.
Scores become visible only when a trusted server-side game command updates
`players.score_verified`. Until all economy-changing actions are moved to
server commands, local gameplay and its saves are still client-controlled and
must not be treated as cheat-proof.

The local Bun + PGlite server remains for development. For local auth testing,
copy `.env.example` to `.env`; `DEV_AUTH=1` is accepted only outside production.
