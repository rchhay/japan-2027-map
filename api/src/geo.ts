// Turns a Japanese address into a pin on the map, using Geolonia's open address
// data (the same source as the map's other pins; never Google).
import { normalize } from "@geolonia/normalize-japanese-addresses";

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

// A pin for the address, or null when it can't be placed at least to the
// town or neighborhood. Block-level matches count as exact ("addr").
export async function locate(address: string): Promise<Pin | null> {
  if (!address) return null;
  try {
    const r = await normalize(address);
    const pt = r.point;
    if (!pt || r.level < 3) return null;
    if (pt.lat < 24 || pt.lat > 46 || pt.lng < 122 || pt.lng > 146) return null;
    return { ...project(pt.lat, pt.lng), precision: r.level >= 8 ? "addr" : "area" };
  } catch (err) {
    console.error("[locate]", err);
    return null;
  }
}
