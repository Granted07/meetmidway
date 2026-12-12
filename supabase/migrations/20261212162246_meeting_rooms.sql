-- Baseline for a fresh project, plus additive columns for the original room tables.
create schema if not exists mm_private;
revoke all on schema mm_private from public, anon;
grant usage on schema mm_private to authenticated, service_role;

create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  code text unique not null check (code ~ '^[A-Z0-9]{5}$'),
  host_id uuid not null references auth.users(id),
  venue_type text not null default 'cafe' check (venue_type in ('cafe','restaurant','park','pub','club')),
  custom_query text not null default '' check (length(custom_query) <= 80),
  goal text not null default 'fair' check (goal in ('fair','total')),
  status text not null default 'open' check (status in ('open','searching','done','ended')),
  result jsonb, result_at timestamptz, last_error text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours'
);
alter table public.sessions
  add column if not exists revision bigint not null default 0,
  add column if not exists search_id uuid,
  add column if not exists search_until timestamptz;
create index if not exists mm_sessions_host on public.sessions(host_id);
create index if not exists mm_sessions_expiry on public.sessions(expires_at);

create table if not exists public.participants (
  session_id uuid not null references public.sessions(id),
  user_id uuid not null references auth.users(id),
  display_name text not null check (length(trim(display_name)) between 1 and 30),
  color_index smallint not null check (color_index between 0 and 7),
  lat double precision check (lat between -90 and 90),
  lon double precision check (lon between -180 and 180),
  label text check (length(label) <= 200),
  joined_at timestamptz not null default now(),
  primary key(session_id, user_id),
  check ((lat is null and lon is null and label is null) or
         (lat is not null and lon is not null and label is not null))
);
create index if not exists mm_memberships on public.participants(user_id, session_id);
alter table public.sessions enable row level security;
alter table public.participants enable row level security;
revoke all on public.sessions, public.participants from public, anon, authenticated;
grant select on public.sessions, public.participants to authenticated;
grant update(venue_type, custom_query, goal) on public.sessions to authenticated;
grant update(lat, lon, label), delete on public.participants to authenticated;
grant select, update on public.sessions to service_role;
grant select on public.participants to service_role;

-- Membership lookup must avoid recursive policy evaluation.
create function mm_private.member(room uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.participants p join public.sessions s on p.session_id=s.id
    where p.session_id=room and p.user_id=(select auth.uid()) and s.expires_at > now()
  )
$$;
revoke all on function mm_private.member(uuid) from public, anon;
grant execute on function mm_private.member(uuid) to authenticated;

-- Existing permissive policies are ORed by Postgres. Keep membership and
-- ownership mandatory even when such a policy already exists.
create policy mm_session_boundary on public.sessions as restrictive for select to authenticated
  using (mm_private.member(id));
create policy mm_participant_boundary on public.participants as restrictive for select to authenticated
  using (mm_private.member(session_id));
create policy mm_read_sessions on public.sessions for select to authenticated using (true);
create policy mm_read_participants on public.participants for select to authenticated using (true);
create policy mm_allow_settings on public.sessions for update to authenticated using (true);
create policy mm_host_settings on public.sessions as restrictive for update to authenticated
  using (host_id=(select auth.uid()) and expires_at>now() and status<>'ended'
    and (status<>'searching' or search_until is null or search_until<=now()))
  with check (host_id=(select auth.uid()) and expires_at>now() and status<>'ended'
    and (status<>'searching' or search_until is null or search_until<=now()));
create policy mm_allow_location on public.participants for update to authenticated using (true);
create policy mm_own_location on public.participants as restrictive for update to authenticated
  using (user_id=(select auth.uid()) and exists (
    select 1 from public.sessions s where s.id=session_id and s.status <> 'ended' and s.expires_at>now()))
  with check (user_id=(select auth.uid()) and mm_private.member(session_id));
create policy mm_allow_exit on public.participants for delete to authenticated using (true);
create policy mm_guest_exit on public.participants as restrictive for delete to authenticated
  using (user_id=(select auth.uid()) and exists (
    select 1 from public.sessions s where s.id=session_id and s.host_id <> (select auth.uid())));

-- Settings and membership changes revoke any in-flight claim in the same transaction.
create function mm_private.reset_result() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.venue_type,new.custom_query) is distinct from (old.venue_type,old.custom_query)
     or new.revision <> old.revision or new.status='ended' then
    new.revision := old.revision + 1;
    if new.status <> 'ended' then new.status := 'open'; end if;
    new.result := null; new.result_at := null; new.last_error := null;
    new.search_id := null; new.search_until := null;
  end if;
  return new;
end $$;
create trigger mm_reset_result before update on public.sessions
for each row execute function mm_private.reset_result();

create function mm_private.participants_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.sessions set revision=revision+1
    where id=coalesce(new.session_id,old.session_id) and status <> 'ended' and expires_at>now();
  if not found and tg_op <> 'DELETE' and new.lat is not null then raise exception 'session_ended'; end if;
  return null;
end $$;
revoke all on function mm_private.participants_changed() from public, anon, authenticated;
create trigger mm_participants_changed after insert or delete or update of lat,lon,label,display_name
on public.participants for each row execute function mm_private.participants_changed();

-- RPCs are the only client entry points for joining, creating and ending.
create table if not exists public.join_attempts (
  user_id uuid not null references auth.users(id),
  attempted_at timestamptz not null default now()
);
create index if not exists mm_join_history on public.join_attempts(user_id,attempted_at);
alter table public.join_attempts enable row level security;
revoke all on public.join_attempts from public, anon, authenticated;
create function mm_private.enter_room(p_name text, p_code text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  room public.sessions%rowtype;
  slot smallint;
  tries int;
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if caller is null then raise exception 'not_allowed'; end if;
  if p_name is null or length(trim(p_name)) not between 1 and 30 then raise exception 'invalid_name'; end if;
  -- Serialize attempts per caller, counting history from the legacy RPC too.
  perform pg_advisory_xact_lock(hashtextextended(caller::text, 0));
  select count(*) into tries from public.join_attempts
    where user_id=caller and attempted_at > now()-interval '1 minute';
  if tries >= 12 then raise exception 'rate_limited'; end if;
  insert into public.join_attempts(user_id) values(caller);
  if p_code is null then
    for i in 1..5 loop
      insert into public.sessions(host_id,code)
      values(caller,(select string_agg(substr(alphabet,1+floor(random()*length(alphabet))::int,1),'') from generate_series(1,5)))
      on conflict(code) do nothing returning * into room;
      exit when found;
    end loop;
    if room.id is null then raise exception 'try_again'; end if;
  else
    select * into room from public.sessions
      where code=upper(p_code) and status <> 'ended' and expires_at>now() for update;
    if not found then return null; end if;
    if exists(select 1 from public.participants where session_id=room.id and user_id=caller)
      then return room.id::text; end if;
  end if;
  select i into slot from generate_series(0,7) i
    where not exists(select 1 from public.participants where session_id=room.id and color_index=i)
    order by i limit 1;
  if slot is null then raise exception 'session_full'; end if;
  insert into public.participants(session_id,user_id,display_name,color_index)
    values(room.id,caller,trim(p_name),slot);
  return case when p_code is null then room.code else room.id::text end;
end $$;

create function mm_private.end_room(p_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare room uuid;
begin
  if auth.uid() is null then raise exception 'not_allowed'; end if;
  update public.sessions set status='ended' where code=p_code and host_id=auth.uid()
    returning id into room;
  if room is null then raise exception 'not_allowed'; end if;
  update public.participants set lat=null,lon=null,label=null where session_id=room;
end $$;
create function public.mm_enter_room(p_name text, p_code text default null) returns text
language sql security invoker set search_path = '' as $$ select mm_private.enter_room(p_name,p_code) $$;
create function public.mm_end_room(p_code text) returns void
language sql security invoker set search_path = '' as $$ select mm_private.end_room(p_code) $$;
revoke all on function mm_private.enter_room(text,text), mm_private.end_room(text),
  public.mm_enter_room(text,text), public.mm_end_room(text) from public, anon;
grant execute on function mm_private.enter_room(text,text), mm_private.end_room(text),
  public.mm_enter_room(text,text), public.mm_end_room(text) to authenticated;

-- An expired lease can be reclaimed. A worker can only finish its own lease.
create function public.claim_meeting(p_code text, p_host uuid, p_revision bigint, p_search uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare room public.sessions%rowtype;
begin
  update public.sessions set status='searching', search_id=p_search,
    search_until=now()+interval '60 seconds', last_error=null, result=null, result_at=null
    where code=p_code and host_id=p_host and revision=p_revision and expires_at>now()
    and (status in ('open','done') or (status='searching' and (search_until is null or search_until<=now())))
    returning * into room;
  if not found then return null; end if;
  return jsonb_build_object('id',room.id,'venue_type',room.venue_type,'custom_query',room.custom_query,
    'people',(select jsonb_agg(jsonb_build_object('lat',lat,'lon',lon,
      'label',display_name,'colorIndex',color_index) order by color_index)
      from public.participants where session_id=room.id and lat is not null and lon is not null));
end $$;
revoke all on function public.claim_meeting(text,uuid,bigint,uuid) from public,anon,authenticated;
grant execute on function public.claim_meeting(text,uuid,bigint,uuid) to service_role;

-- One row per SKU. Both counters are reserved under the same lock.
create table mm_private.provider_usage (
  provider text primary key, day date not null, daily int not null, monthly int not null
);
alter table mm_private.provider_usage enable row level security;
grant select,insert,update on mm_private.provider_usage to service_role;
create function public.reserve_provider_calls(p_provider text,p_amount int,p_day_cap int,p_month_cap int)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  today date := (now() at time zone 'UTC')::date;
  usage mm_private.provider_usage%rowtype;
begin
  if p_amount < 1 or p_amount is null or p_day_cap is null or p_month_cap is null then return false; end if;
  insert into mm_private.provider_usage values(p_provider,today,0,0) on conflict do nothing;
  select * into usage from mm_private.provider_usage where provider=p_provider for update;
  if usage.day <> today then usage.daily := 0; end if;
  if date_trunc('month',usage.day) <> date_trunc('month',today) then usage.monthly := 0; end if;
  if usage.daily > p_day_cap-p_amount or usage.monthly > p_month_cap-p_amount then return false; end if;
  update mm_private.provider_usage set day=today, daily=usage.daily+p_amount, monthly=usage.monthly+p_amount
    where provider=p_provider;
  return true;
end $$;
revoke all on function public.reserve_provider_calls(text,int,int,int) from public,anon,authenticated;
grant execute on function public.reserve_provider_calls(text,int,int,int) to service_role;

-- Preserve the room and membership history, clear sensitive fields after expiry.
create function mm_private.expire_rooms() returns void
language plpgsql security invoker set search_path = '' as $$
begin
  update public.sessions set status='ended', custom_query=''
    where expires_at<=now() and (status<>'ended' or result is not null or custom_query<>'');
  update public.participants p set lat=null,lon=null,label=null
    from public.sessions s where s.id=p.session_id and s.expires_at<=now()
    and (p.lat is not null or p.lon is not null or p.label is not null);
end $$;
revoke all on function mm_private.expire_rooms() from public, anon, authenticated;

do $$
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime') then
    if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='sessions') then
      alter publication supabase_realtime add table public.sessions;
    end if;
    if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='participants') then
      alter publication supabase_realtime add table public.participants;
    end if;
  end if;
  if exists(select 1 from pg_extension where extname='pg_cron') then
    perform cron.schedule('mm-expire-rooms','*/15 * * * *','select mm_private.expire_rooms()');
  end if;
end $$;
