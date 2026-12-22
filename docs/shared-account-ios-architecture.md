# CHAYNIY TOWN — shared account and iOS preparation

Status: preparation branch; no production backend has been provisioned yet.

## Product decision

Telegram Mini App and the future iOS app share one player account, one spirit collection, one currency/XP balance, and one progression state. A player must not start over when switching clients.

## Current repository findings

- The game is a single-page app in `index.html`.
- Current save key is `tea-spirits-v1`; state is stored in browser `localStorage`.
- Current state includes `coins`, `xp`, `cards`, pack/free counters, hourly reward timestamps, quest/best-answer counters and other progression fields.
- The current Telegram integration reads `Telegram.WebApp.initDataUnsafe.user.id` in the browser and falls back to the literal `demo` user outside Telegram.
- There is no backend, account database, cloud save API, or server-side game authority in the repository.
- `initDataUnsafe` is display/convenience data, not proof of identity. Never accept it as authentication.

## Proposed architecture

Use Supabase (Postgres + Auth + Edge Functions) as the shared backend.

1. **Canonical player record** — a backend-owned UUID identifies the game account.
2. **Linked identities** — a player may have a verified Telegram identity and a verified Apple/Supabase Auth identity. The two identities resolve to the same canonical player.
3. **Telegram authentication** — the Mini App sends the raw `Telegram.WebApp.initData` string to an Edge Function. The function verifies Telegram's HMAC signature with the bot token stored only as a server secret, checks `auth_date` freshness, and extracts the verified Telegram user ID. Never trust `initDataUnsafe`.
4. **iOS authentication** — use native Sign in with Apple, verify the resulting Supabase Auth session server-side, and map that authenticated identity to the same canonical player.
5. **Account linking** — a signed-in player requests a short-lived, single-use pairing code. The other client redeems it only after its own identity has been verified. Show the player which Telegram account / Apple account is being linked and require explicit confirmation. Do not auto-link by display name or unverified email.
6. **Cloud game state** — both clients read/write through Edge Functions. Do not expose the Supabase service-role key in the app. Keep RLS enabled and deny direct client writes to protected progression tables.
7. **Migration** — on first verified Telegram login, offer a one-time import of the existing `tea-spirits-v1` local save. Make it idempotent, retain a backup/export, and define conflict rules before importing into an account that already has cloud progress.
8. **Game integrity** — move currency grants, pack opening, hourly rewards, quest rewards, and collection mutations to server-validated operations. A client-submitted full save is not authoritative; localStorage can be edited by a player.

## Suggested data model

- `players`: canonical player UUID and timestamps.
- `player_identities`: unique (provider, provider_subject) mapping to a player; providers initially `telegram` and `supabase_apple`.
- `player_game_state`: one JSONB state snapshot per player, revision number and updated timestamp. Use optimistic concurrency / revision checks.
- `account_link_codes`: hashed one-time code, owning player, intended provider, expiry and consumed timestamp. Store only a hash of the code.
- `legacy_imports`: one-time import marker and import metadata (never store secrets).

All tables must have RLS enabled. Clients should not receive service-role credentials. Edge Functions validate caller identity and perform privileged operations. Add audit events for linking, imports, purchases and reward grants.

## API contract to implement

- `POST /functions/v1/telegram-session`: verify raw Telegram initData; resolve/create player; return minimal session/profile data.
- `POST /functions/v1/apple-session`: accept an authenticated Supabase user; resolve/create player for that Apple identity.
- `POST /functions/v1/link-code/create`: create short-lived one-time pairing code for an authenticated player.
- `POST /functions/v1/link-code/redeem`: verify second identity, redeem code, attach identity; refuse if it is already linked elsewhere unless a deliberate merge flow is confirmed.
- `GET /functions/v1/game-state`: return canonical state and revision.
- `POST /functions/v1/game-action`: validate and apply a named game action server-side; return updated state/revision.
- `POST /functions/v1/legacy-import`: one-time, bounded migration of the old save with explicit confirmation and conflict policy.

## Build and release path from Windows

- Keep the existing GitHub Pages Mini App working while this branch is prepared.
- Create the Supabase project and configure database migrations / Edge Functions.
- Implement and test Telegram verification and Apple sign-in.
- Add a small shared web/native auth and sync layer to the game.
- Add a Capacitor iOS project and app assets.
- Build/sign iOS in a cloud macOS CI service (for example Codemagic); Windows cannot run Xcode locally.
- Test on TestFlight, then submit through App Store Connect.

## Secrets and owner actions required later

Never commit any of these to Git:
- Telegram bot token.
- Supabase service-role key.
- Apple private key / Sign in with Apple client secret.
- App Store Connect API private key or signing certificates.

The project owner will need to create/configure the Supabase project, provide its public project URL and publishable key, configure Apple Developer credentials after enrollment, and add secrets through the backend/CI secret manager. Do not paste private keys or bot tokens into chat or source files.

## App Review considerations

- Include Sign in with Apple as the iOS account sign-in option because Telegram is a third-party identity in the shared-account design.
- Explain the benefit of account creation (cross-device sync) and allow a meaningful preview before forcing sign-in where practical.
- Provide privacy policy, support contact, account deletion flow, accurate data collection disclosures, and a review account / review instructions if required.
- The iOS app must offer meaningful native/mobile value beyond a thin website wrapper.

## Current status

This branch documents the agreed architecture only. It does not yet create a Supabase project, provision secrets, authenticate users, synchronize saves, or produce an iOS binary. Those steps require project-owner setup and subsequent implementation/testing.


## Approved gameplay roadmap

The owner selected these six gameplay systems for the CHAYNIY TOWN roadmap:

1. **Tea garden** — grow tea bushes, harvest leaves, improve plots and unlock varieties.
2. **Tea ceremony** — interactive brewing with water temperature, steeping time, infusion rounds and a mastery score.
3. **Spirit evolution** — level spirits, earn experience, unlock evolution stages and abilities.
5. **Player tea house** — use a ready-made building that is expanded and improved through upgrades. Players do not freely construct the building or place walls. Progression may unlock rooms, service stations, furniture sets and functional upgrades; visual customization is limited to curated decor and upgrade tiers.
6. **Spirit encyclopedia** — discover lore, origins, tea regions and collection completion rewards.
11. **Tea master tournaments** — weekly competitive events, leaderboards and exclusive cosmetic/collection rewards.

### Gameplay implementation order

- **Phase A — progression foundation:** tea garden and tea house upgrade tracks; define resource sinks/sources and persistent player state.
- **Phase B — repeatable play:** tea ceremony and spirit encyclopedia.
- **Phase C — collection depth:** spirit experience, evolution stages and abilities.
- **Phase D — social competition:** weekly tournaments after server-authoritative game actions, anti-cheat validation and shared account sync are in place.

### Tea house product decision

The tea house is a **ready-made building with upgrades**. It is not a free-build sandbox. Players improve it through a curated upgrade path (for example: tea counter, brewing equipment, seating capacity, storage, visitor comfort and themed decor). Each upgrade must have a clear cost, benefit, unlock condition and visual feedback. Keep the scope suitable for a mobile Mini App.

All selected gameplay progression must ultimately be stored in the canonical cloud player state and changed through server-validated game actions so Telegram and iOS remain synchronized.
