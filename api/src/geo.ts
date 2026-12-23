// Turns a Japanese address into a pin on the map, using Geolonia's open address
// data (the same source as the map's other pins; never Google).
import { normalize } from "@geolonia/normalize-japanese-addresses";
import { fromPostcode, nominatim, postcode, splitEnglish } from "./english";

// The base map's projection: Albers equal-area (parallels about 35.3° and 42°,
// central meridian 137.84°), scaled and shifted to the map's coordinates.
// Fitted on 2026-12-23 against 36 existing pins: median error about 200 m.
const P1 = (138.32282209472868 * Math.PI) / 180;
const P2 = (35.338985708250355 * Math.PI) / 180;
const L0 = 137.84292418643813;
const K = 1699.4129474252702;
const ROT = -0.006405121175241247;
const TX = 431.56853481197646;
const TY = -1907.8235521911213;
const N = (Math.sin(P1) + Math.sin(P2)) / 2;
const C = Math.cos(P1) ** 2 + 2 * N * Math.sin(P1);

export function project(lat: number, lng: number) {
  const rho = Math.sqrt(C - 2 * N * Math.sin((lat * Math.PI) / 180)) / N;
  const th = N * (((lng - L0) * Math.PI) / 180);
  const u = rho * Math.sin(th);
  const v = -rho * Math.cos(th);
  const x = K * (u * Math.cos(ROT) - v * Math.sin(ROT)) + TX;
  const y = -K * (u * Math.sin(ROT) + v * Math.cos(ROT)) + TY;
  return { x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 };
}

export type Pin = { x: number; y: number; precision: "addr" | "area" };

const inJapan = (lat: number, lng: number) => lat >= 24 && lat <= 46 && lng >= 122 && lng <= 146;
const pin = (lat: number, lng: number, precision: Pin["precision"]): Pin | null =>
  inJapan(lat, lng) ? { ...project(lat, lng), precision } : null;

// Geolonia only; null unless it reaches at least the town or neighborhood.
async function geolonia(ja: string): Promise<Pin | null> {
  const r = await normalize(ja);
  if (!r.point || r.level < 3) return null;
  return pin(r.point.lat, r.point.lng, r.level >= 8 ? "addr" : "area");
}

// A pin for a Japanese or English address, or null when it can't be placed.
// Block-level matches count as exact ("addr"), the rest as the neighborhood.
export async function locate(address: string): Promise<Pin | null> {
  if (!address) return null;
  try {
    if (/[\u3040-\u30ff\u4e00-\u9fff]/.test(address)) return await geolonia(address);
    const { num, area } = splitEnglish(address);
    const code = postcode(address);
    const base = code ? await fromPostcode(code, address) : null;
    if (base) return (num && (await geolonia(base + num))) || (await geolonia(base));
    if (!area) return null;
    const hit = await nominatim(area);
    if (!hit) return null;
    return (num && hit.ja && (await geolonia(hit.ja + num))) || pin(hit.lat, hit.lng, "area");
  } catch (err) {
    console.error("[locate]", err);
    return null;
  }
}
