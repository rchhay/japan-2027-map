// API for the Japan 2027 map: the places, post links and tips, stars, and places
// added by the group. GET /places is public and read-only (the chat's places,
// with star initials). Every /api route checks a name from ALLOWED_NAMES and the
// shared TRIP_PASSCODE; both live only in the function's environment, never in
// the page or the repo. Places added through the form are shown only after sign-in.
import { Hono } from "hono";
import { cors } from "hono/cors";
import { Pool } from "pg";
import { attachDatabasePool } from "@neon/functions";
import { createHash, timingSafeEqual } from "node:crypto";
import { locate } from "./geo";

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
attachDatabasePool(pool);

const NAMES = (process.env.ALLOWED_NAMES ?? "")
  .split(",")
  .map((n) => n.trim())
  .filter(Boolean);
const digest = (s: string) => createHash("sha256").update(s).digest();
const PASS = digest(process.env.TRIP_PASSCODE ?? "");
const HAS_PASS = !!process.env.TRIP_PASSCODE;

const CATEGORIES = ["cafe", "rest", "act", "shop", "stay"];
const ORIGINS = [/^https:\/\/rchhay\.github\.io$/, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/];

// Initials shown in the page. Initials stay unique: if two names share a first
// letter, both get two letters.
function initialsFor(name: string): string {
  const first = name[0].toUpperCase();
  const clash = NAMES.some((n) => n !== name && n[0].toUpperCase() === first);
  return clash ? name.slice(0, 2) : first;
}

// Slow down guessing: at most 10 failed checks per caller per 10 minutes (per isolate).
const fails = new Map<string, { n: number; t: number }>();
const WINDOW = 10 * 60 * 1000;
function tooMany(ip: string) {
  const f = fails.get(ip);
  return !!f && Date.now() - f.t < WINDOW && f.n >= 10;
}
function failed(ip: string) {
  const f = fails.get(ip);
  if (!f || Date.now() - f.t >= WINDOW) fails.set(ip, { n: 1, t: Date.now() });
  else f.n++;
}

type Env = { Variables: { voter: string } };
const app = new Hono<Env>();

app.use(
  "*",
  cors({
    origin: (o) => (ORIGINS.some((r) => r.test(o)) ? o : null),
    allowMethods: ["GET", "POST", "OPTIONS"],
    allowHeaders: ["Content-Type", "X-Voter", "X-Passcode"],
    maxAge: 86400,
  }),
);

app.get("/healthz", (c) => c.text("ok"));

type PlaceRow = {
  id: string; name: string; category: string; region: string; area: string; kid: string;
  note: string; maps_query: string; address: string; link: string; x: number | null;
  y: number | null; pin_precision: string; post_ids: number[]; added_by: string | null;
};

// The shape the page uses (short keys, as in the old embedded data).
const placeJson = (p: PlaceRow) => ({
  id: Number(p.id),
  n: p.name,
  c: p.category,
  r: p.region,
  a: p.area,
  k: p.kid,
  t: p.note,
  q: p.maps_query || [p.name, p.area].filter(Boolean).join(" "),
  p: p.post_ids,
  ...(p.link ? { link: p.link } : {}),
  ...(p.address ? { addr: p.address } : {}),
  ...(p.x != null && p.y != null ? { x: p.x, y: p.y, pr: p.pin_precision } : {}),
  ...(p.added_by ? { add: NAMES.includes(p.added_by) ? initialsFor(p.added_by) : "" } : {}),
});

async function starRows() {
  const r = await pool.query<{ place_id: string; voter: string }>(
    "SELECT place_id, voter FROM place_stars ORDER BY created_at",
  );
  return r.rows.filter((x) => NAMES.includes(x.voter)); // skip names since removed
}
const grouped = (rows: { place_id: string; voter: string }[]) => {
  const out: Record<string, string[]> = {};
  for (const r of rows) (out[r.place_id] ??= []).push(initialsFor(r.voter));
  return out;
};

// Just the stars, for the page's background refresh (small, public, read-only).
app.get("/stars", async (c) => c.json({ stars: grouped(await starRows()) }));

// Everything a visitor sees without signing in.
app.get("/places", async (c) => {
  const [places, posts, extras, stars] = await Promise.all([
    pool.query<PlaceRow>("SELECT * FROM places WHERE added_by IS NULL ORDER BY id"),
    pool.query("SELECT id, url, shared_by FROM posts ORDER BY id"),
    pool.query("SELECT kind, post_id, text FROM extras ORDER BY sort"),
    starRows(),
  ]);
  const ex = (k: string) => extras.rows.filter((e) => e.kind === k).map((e) => [e.post_id, e.text]);
  return c.json({
    P: places.rows.map(placeJson),
    post: posts.rows.map((p) => ({ id: p.id, u: p.url, w: p.shared_by })),
    UN: ex("unlocated"),
    TIPS: ex("tip"),
    OTHER: ex("other"),
    stars: grouped(stars),
  });
});

app.use("/api/*", async (c, next) => {
  const ip = c.req.header("x-forwarded-for")?.split(",")[0].trim() || "?";
  if (tooMany(ip)) return c.json({ error: "Too many tries. Wait a few minutes." }, 429);
  const name = (c.req.header("x-voter") ?? "").trim().toLowerCase();
  const pass = c.req.header("x-passcode") ?? "";
  const voter = NAMES.find((n) => n.toLowerCase() === name);
  const passOk = HAS_PASS && timingSafeEqual(digest(pass), PASS);
  if (!voter || !passOk) {
    failed(ip);
    return c.json({ error: "That name and passcode don’t match." }, 401);
  }
  c.set("voter", voter);
  await next();
});

async function state(voter: string) {
  const [stars, added] = await Promise.all([
    starRows(),
    pool.query<PlaceRow>("SELECT * FROM places WHERE added_by IS NOT NULL ORDER BY created_at, id"),
  ]);
  return {
    me: initialsFor(voter),
    stars: grouped(stars),
    mine: stars.filter((r) => r.voter === voter).map((r) => Number(r.place_id)),
    added: added.rows.map(placeJson),
  };
}

// Login check, plus stars and the added places.
app.get("/api/state", async (c) => c.json(await state(c.get("voter"))));

app.post("/api/star", async (c) => {
  const body = await c.req.json().catch(() => null);
  const id = Number(body?.place);
  if (!Number.isSafeInteger(id) || id <= 0) return c.json({ error: "Unknown place." }, 400);
  const r = await pool.query("SELECT 1 FROM places WHERE id = $1", [id]);
  if (!r.rowCount) return c.json({ error: "Unknown place." }, 400);
  if (body.on) {
    await pool.query("INSERT INTO place_stars (place_id, voter) VALUES ($1, $2) ON CONFLICT DO NOTHING", [id, c.get("voter")]);
  } else {
    await pool.query("DELETE FROM place_stars WHERE place_id = $1 AND voter = $2", [id, c.get("voter")]);
  }
  return c.json(await state(c.get("voter")));
});

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

app.post("/api/places", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const name = text(b.name, 120);
  const category = text(b.category, 10);
  const city = text(b.city, 80);
  const link = text(b.link, 500);
  const note = text(b.note, 500);
  const address = text(b.address, 200);
  if (!name) return c.json({ error: "Give the place a name." }, 400);
  if (!CATEGORIES.includes(category)) return c.json({ error: "Pick a type." }, 400);
  if (link) {
    let ok = false;
    try {
      ok = ["http:", "https:"].includes(new URL(link).protocol);
    } catch {}
    if (!ok) return c.json({ error: "The link should start with https://" }, 400);
  }
  const dup = await pool.query(
    "SELECT 1 FROM places WHERE lower(name) = lower($1) AND (added_by IS NULL OR lower(area) = lower($2))",
    [name, city],
  );
  if (dup.rowCount) return c.json({ error: "That place is already on the list." }, 409);
  const pin = await locate(address);
  await pool.query(
    `INSERT INTO places (name, category, area, link, note, added_by, address, x, y, pin_precision)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [name, category, city, link, note, c.get("voter"), address, pin?.x ?? null, pin?.y ?? null, pin?.precision ?? ""],
  );
  return c.json({ ...(await state(c.get("voter"))), located: !!pin, triedAddress: !!address }, 201);
});

export default app;
