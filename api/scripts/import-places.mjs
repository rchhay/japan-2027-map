// One-time import (2026-12-23): moves the places, post links and tips that used
// to live in index.html into Postgres, and re-keys stars from place names to ids.
// Usage: node scripts/import-places.mjs <seed.json>   (reads DATABASE_URL_UNPOOLED from .env)
// The old tables are renamed to *_old, not dropped.
import fs from "node:fs";
import pg from "pg";

for (const l of fs.readFileSync(new URL("../.env", import.meta.url), "utf8").split("\n")) {
  const m = l.match(/^([A-Z_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
}
const D = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const db = new pg.Client({ connectionString: process.env.DATABASE_URL_UNPOOLED });
await db.connect();
try {
  await db.query("BEGIN");
  await db.query(`CREATE TABLE posts (
    id integer PRIMARY KEY, url text NOT NULL, shared_by text NOT NULL)`);
  await db.query(`CREATE TABLE places (
    id bigserial PRIMARY KEY,
    name text NOT NULL,
    category text NOT NULL CHECK (category IN ('cafe','rest','act','shop','stay')),
    region text NOT NULL DEFAULT '',
    area text NOT NULL DEFAULT '',
    kid text NOT NULL DEFAULT '' CHECK (kid IN ('','tod','likely','old')),
    note text NOT NULL DEFAULT '',
    maps_query text NOT NULL DEFAULT '',
    address text NOT NULL DEFAULT '',
    link text NOT NULL DEFAULT '',
    x double precision, y double precision,
    pin_precision text NOT NULL DEFAULT '',
    post_ids integer[] NOT NULL DEFAULT '{}',
    added_by text,
    created_at timestamptz NOT NULL DEFAULT now())`);
  await db.query(`CREATE TABLE extras (
    id serial PRIMARY KEY,
    kind text NOT NULL CHECK (kind IN ('unlocated','tip','other')),
    post_id integer NOT NULL REFERENCES posts(id),
    text text NOT NULL,
    sort integer NOT NULL)`);
  await db.query(`CREATE TABLE place_stars (
    place_id bigint NOT NULL REFERENCES places(id) ON DELETE CASCADE,
    voter text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (place_id, voter))`);

  for (const [i, p] of D.post.entries())
    await db.query("INSERT INTO posts (id, url, shared_by) VALUES ($1, $2, $3)", [i, p.u, p.w]);

  const ids = new Map();
  for (const p of D.P) {
    const r = await db.query(
      `INSERT INTO places (name, category, region, area, kid, note, maps_query, x, y, pin_precision, post_ids)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [p.n, p.c, p.r ?? "", p.a ?? "", p.k ?? "", p.t ?? "", p.q ?? "", p.x ?? null, p.y ?? null, p.pr ?? "", p.p],
    );
    ids.set(p.n, r.rows[0].id);
  }
  // Places added through the form so far.
  const added = await db.query("SELECT * FROM added_places ORDER BY created_at");
  for (const a of added.rows) {
    const r = await db.query(
      `INSERT INTO places (name, category, area, note, address, link, x, y, pin_precision, added_by, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [a.name, a.category, a.city, a.note, a.address, a.link, a.x, a.y, a.pin_precision, a.added_by, a.created_at],
    );
    ids.set(`u${a.id}`, r.rows[0].id);
  }
  let sort = 0;
  for (const [kind, rows] of [["unlocated", D.UN], ["tip", D.TIPS], ["other", D.OTHER]])
    for (const [post, text] of rows)
      await db.query("INSERT INTO extras (kind, post_id, text, sort) VALUES ($1,$2,$3,$4)", [kind, post, text, sort++]);

  const stars = await db.query("SELECT * FROM stars");
  for (const s of stars.rows) {
    const id = ids.get(s.place_key);
    if (!id) throw new Error(`No place for star key ${s.place_key}`);
    await db.query("INSERT INTO place_stars (place_id, voter, created_at) VALUES ($1,$2,$3)", [id, s.voter, s.created_at]);
  }
  await db.query("ALTER TABLE stars RENAME TO stars_old");
  await db.query("ALTER TABLE added_places RENAME TO added_places_old");
  await db.query("COMMIT");
  console.log(`places ${ids.size}, posts ${D.post.length}, stars ${stars.rowCount}, added ${added.rowCount}`);
} catch (e) {
  await db.query("ROLLBACK");
  throw e;
} finally {
  await db.end();
}
