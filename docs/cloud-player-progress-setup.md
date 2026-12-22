# Cloud player progress setup

This branch adds a Telegram-verified per-player cloud save foundation.

## Supabase setup (required before cloud saves can work)

1. Create a Supabase project.
2. Open **SQL Editor** and run `supabase/migrations/0002_player_progress.sql`.
3. Deploy the Edge Function from `supabase/functions/player-sync/index.ts` as `player-sync`.
4. Add Edge Function secrets:
   - `TELEGRAM_BOT_TOKEN`: bot token from BotFather (server-side secret only).
   - `SUPABASE_URL`: project URL.
   - `SUPABASE_SERVICE_ROLE_KEY`: service-role key (server-side secret only).
5. Copy the project URL and publishable/anon key into the web app configuration constants. Never put the service-role key or bot token in the web app.
6. Open the Telegram Mini App. The function verifies the raw `Telegram.WebApp.initData`, loads that Telegram user's save, and imports the current browser save only when that player's cloud row does not exist.

## Data and safety notes

- The primary key is the verified Telegram user ID, so different Telegram users receive separate rows.
- RLS is enabled and no client policies are created. Only the Edge Function service role accesses the table.
- The client keeps a local backup and syncs changes after a short debounce.
- The current endpoint stores a client state snapshot. This provides persistence and account separation, but it is **not yet anti-cheat**: currency, rewards, pack rolls and other valuable actions must later be moved to server-validated game actions.
- Telegram authentication is implemented first. Apple/iOS account linking and shared identity resolution are a later step; this initial release does not yet sync an iOS account.
- Do not use the literal demo/test browser session for cloud identity. Outside Telegram, the app remains local-only until a separate secure sign-in method is added.
