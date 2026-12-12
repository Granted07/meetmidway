import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";

const migration = readdirSync("supabase/migrations").filter((name) => name.endsWith(".sql"))
  .sort().map((name) => readFileSync("supabase/migrations/" + name, "utf8")).join("\n");

test("upgrade populated rooms, enforce membership, reclaim searches and clear shared data", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const host = randomUUID(), guest = randomUUID(), outsider = randomUUID();
  const as = async (id: string) => db.exec(`reset role; set role authenticated; set request.user_id = '${id}';`);
  const service = async () => db.exec("reset role; set role service_role;");
  async function value(sql: string) {
    const { rows } = await db.query<Record<string, unknown>>(sql);
    return Object.values(rows[0])[0];
  }
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key);
    grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql stable as
      $$ select current_setting('request.user_id',true)::uuid $$;
    insert into auth.users values ('${host}'), ('${guest}'), ('${outsider}');
  `);
  // Populate the three pre-upgrade tables using only our baseline declarations.
  const baseline = migration.match(/create table if not exists public\.(sessions|participants|join_attempts) \([\s\S]*?\n\);/g);
  assert.equal(baseline?.length, 3);
  await db.exec(baseline!.join("\n") + `
    insert into sessions(code,host_id) values('BEF2R','${host}');
    insert into participants(session_id,user_id,display_name,color_index)
      select id, host_id, 'Original', 0 from sessions;
    insert into join_attempts(user_id) values ('${guest}');
    create policy legacy_read on sessions for select to authenticated using (true);
  `);
  await db.exec(migration);
  assert.equal(await value("select count(*) from join_attempts"), 1);
  await as(host);
  assert.equal(await value("select display_name from participants"), "Original");
  const code = await value("select mm_enter_room('Host')");
  assert.match(String(code), /^[A-Z0-9]{5}$/);
  const room = await value(`select id from sessions where code='${code}'`);
  const setPin = (lat: number) => db.exec(`update participants set lat=${lat},lon=20,label='Area' where session_id='${room}'`);
  await setPin(10);
  await as(outsider);
  // Generated codes exclude zero, so this cannot accidentally match the host's room.
  for (let i = 0; i < 12; i++) assert.equal(await value("select mm_enter_room('Visitor','00000')"), null);
  await assert.rejects(value("select mm_enter_room('Visitor','00000')"), /rate_limited/);
  assert.equal(await value("select count(*) from sessions"), 0);
  assert.equal(await value("select count(*) from participants"), 0);
  await assert.rejects(value("select reserve_provider_calls('places',1,2,4)"), /permission denied/);
  await as(guest);
  assert.equal(await value(`select mm_enter_room('Guest','${code}')`), room);
  await setPin(12);
  assert.equal(await value(`select lat from participants where user_id='${host}'`), 10);
  assert.equal((await db.query("update sessions set goal='total' returning id")).rows.length, 0);
  await assert.rejects(value(`select mm_end_room('${code}')`), /not_allowed/);
  await service();
  const revision = () => value(`select revision from sessions where id='${room}'`);
  const v = await revision();
  const claim = (id: string, rev: unknown) => value(`select claim_meeting('${code}','${host}',${rev},'${id}')`);
  const old = randomUUID(), fresh = randomUUID();
  assert.equal((await claim(old, v) as {people: unknown[]}).people.length, 2);
  assert.equal(await claim(fresh, v), null);
  await db.exec(`update sessions set search_until=now()-interval '2 seconds' where id='${room}'`);
  assert.ok(await claim(fresh, v));
  const save = (id: string) => db.query(`update sessions set status='done', result='{}', result_at=now(),
    search_id=null, search_until=null where search_id='${id}' and status='searching' returning id`);
  assert.equal((await save(old)).rows.length, 0);
  await as(guest);
  await setPin(13);
  await service();
  assert.equal((await save(fresh)).rows.length, 0);
  assert.equal(await claim(old,v), null);
  assert.ok(await claim(fresh,await revision()));
  assert.equal((await save(fresh)).rows.length, 1);
  await as(host);
  await db.exec(`update sessions set goal='total' where id='${room}'`);
  assert.ok(await value(`select result from sessions where id='${room}'`));
  await db.exec(`update sessions set venue_type='park' where id='${room}'`);
  assert.equal(await value(`select result from sessions where id='${room}'`), null);
  await service();
  assert.ok(await claim(old, await revision()));
  await save(old);
  await as(guest);
  assert.equal((await db.query("delete from participants returning user_id")).rows.length, 1);
  assert.equal(await value("select count(*) from sessions"), 0);
  await as(host);
  assert.equal(await value(`select result from sessions where id='${room}'`), null);
  await value(`select mm_end_room('${code}')`);
  assert.equal(await value(`select lat from participants where session_id='${room}'`), null);
  await db.exec(`reset role; update participants set lat=12,lon=10,label='Old location'
    where session_id=(select id from sessions where code='BEF2R');
    update sessions set expires_at=now()-interval '1 day' where code='BEF2R';
    select mm_private.expire_rooms();`);
  assert.equal(await value("select status from sessions where code='BEF2R'"), "ended");
  assert.equal(await value("select count(*) from participants where lat is not null"), 0);
  await service();
  assert.equal(await value("select reserve_provider_calls('places',2,2,3)"), true);
  assert.equal(await value("select reserve_provider_calls('places',1,2,3)"), false);
  assert.equal(await value("select reserve_provider_calls('places',2,5,3)"), false);
  assert.equal(await value("select reserve_provider_calls('places',1,5,3)"), true);
});
