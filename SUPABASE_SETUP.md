# Supabase setup for MeetMidway

## Upgrade or initialize

Use [the meeting rooms migration](supabase/migrations/20261212162246_meeting_rooms.sql) once per database, before deploying this app version. It supports a clean Supabase project or the existing `public.sessions`, `public.participants` and `public.join_attempts` layout. Keep any earlier migration history. The schema export alone does not include policies, RPC definitions, grants, scheduled jobs or triggers.

1. Test on a staging copy first. Check for existing triggers on room or participant updates, restrictive policies, membership functions and scheduled cleanup jobs. Back up production and keep the previous app version available.
2. In Supabase SQL Editor run the migration as the database owner in one transaction. If using a linked CLI workflow, deploy it through the project's migration process instead. The script adds revision and search lease fields, indexes, private functions, shared counters, grants and policies. It does not recreate existing tables or delete existing room or join records.
3. Enable anonymous sign-ins in Authentication. Enable Realtime Postgres Changes for both room tables if the publication was absent during migration. Keep `mm_private` outside the exposed Data API schemas. If CAPTCHA is required, configure Turnstile and set its public site key.
4. Set the public Supabase URL and anonymous or publishable key in the matching variables in `.env.example`. Store the service role key only on the server. Rebuild the app after changing public variables.
5. If pg_cron was enabled when the migration ran, the migration schedules `mm-expire-rooms` every 15 minutes. Otherwise schedule `select mm_private.expire_rooms();` with a trusted database owner job. Expiry denies normal room reads immediately. Cleanup clears saved locations, results and custom queries while retaining membership and join history. Configure a separate retention policy for those records as appropriate.
6. Verify in two different browser profiles. Create and join a room, share approximate pins, run a search, change a location and confirm both views lose the previous results. Check that a guest cannot change settings. Leave and rejoin, then end the room and verify the stored coordinates and results have cleared.

## Compatibility and operation

- The updated client calls `mm_enter_room` and `mm_end_room`. The existing join history is counted over a rolling minute. The new limit is 12 entry attempts per user per minute. Existing functions are left in place. Review legacy entry points and retire unused grants after old clients are gone.
- Authenticated members can read their rooms. Hosts may change the three preference fields. Guests can leave and each member can change their own location. Both restrictive and permissive policies are installed to keep the new boundaries in effect alongside older permissive policies. Existing restrictive policies still apply. See [Supabase Data API grants and policies](https://supabase.com/docs/guides/api/securing-your-api).
- The search endpoint verifies the host and claims a confirmed input revision for 60 seconds. Membership, category, custom query and location changes revoke old claims. A 48-second application deadline leaves time for cleanup. A subsequent search can reclaim an expired lease even after a worker crash.
- `claim_meeting` and `reserve_provider_calls` are server-only functions. Budget counters use UTC dates and are shared by workers. All instances should use the same cap settings. Check server logs for `budget_store_unavailable` after deployment.
- `npm test` runs a local migration and authorization regression test. It does not exercise the hosted project's Auth, Realtime, pg_cron or pre-existing custom triggers. Run the checks above on staging before rollout.
