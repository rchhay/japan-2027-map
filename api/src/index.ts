// Voting API for the Japan 2027 map: stars and places added by the group.
// Every /api route checks a name from ALLOWED_NAMES and the shared TRIP_PASSCODE.
// GET /stars is public and read-only: star initials only, so signed-out visitors see them.
// Both live only in the function's environment, never in the page or the repo.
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

async function starsByPlace() {
  const r = await pool.query<{ place_key: string; voter: string }>(
    "SELECT place_key, voter FROM stars ORDER BY created_at",
  );
  return r.rows.filter((x) => NAMES.includes(x.voter)); // skip names since removed
}
const grouped = (rows: { place_key: string; voter: string }[]) => {
  const out: Record<string, string[]> = {};
  for (const r of rows) (out[r.place_key] ??= []).push(initialsFor(r.voter));
  return out;
};

app.get("/stars", async (c) => c.json({ stars: grouped(await starsByPlace()) }));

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
  const [stars, places] = await Promise.all([
    starsByPlace(),
    pool.query(
      "SELECT id, name, category, city, link, note, added_by, address, x, y, pin_precision FROM added_places ORDER BY created_at",
    ),
  ]);
  return {
    me: initialsFor(voter),
    stars: grouped(stars),
    mine: stars.filter((r) => r.voter === voter).map((r) => r.place_key),
    places: places.rows.map((p) => ({
      key: `u${p.id}`,
      n: p.name,
      c: p.category,
      a: p.city,
      link: p.link,
      t: p.note,
      by: NAMES.includes(p.added_by) ? initialsFor(p.added_by) : "",
      addr: p.address,
      ...(p.x != null && p.y != null ? { x: p.x, y: p.y, pr: p.pin_precision } : {}),
    })),
  };
}

// Login check and the shared data in one call.
app.get("/api/state", async (c) => c.json(await state(c.get("voter"))));

app.post("/api/star", async (c) => {
  const body = await c.req.json().catch(() => null);
  const key = typeof body?.place === "string" ? body.place.trim() : "";
  if (!key || key.length > 200) return c.json({ error: "Unknown place." }, 400);
  if (/^u\d+$/.test(key)) {
    const r = await pool.query("SELECT 1 FROM added_places WHERE id = $1", [key.slice(1)]);
    if (!r.rowCount) return c.json({ error: "Unknown place." }, 400);
  }
  if (body.on) {
    await pool.query(
      "INSERT INTO stars (place_key, voter) VALUES ($1, $2) ON CONFLICT DO NOTHING",
      [key, c.get("voter")],
    );
  } else {
    await pool.query("DELETE FROM stars WHERE place_key = $1 AND voter = $2", [key, c.get("voter")]);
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
    "SELECT 1 FROM added_places WHERE lower(name) = lower($1) AND lower(city) = lower($2)",
    [name, city],
  );
  if (dup.rowCount) return c.json({ error: "That place is already on the list." }, 409);
  const pin = await locate(address);
  await pool.query(
    `INSERT INTO added_places (name, category, city, link, note, added_by, address, x, y, pin_precision)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [name, category, city, link, note, c.get("voter"), address, pin?.x ?? null, pin?.y ?? null, pin?.precision ?? ""],
  );
  return c.json({ ...(await state(c.get("voter"))), located: !!pin, triedAddress: !!address }, 201);
});

export default app;
