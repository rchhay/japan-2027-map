// English addresses, such as Google's "3 Chome-6-4 Nipponbashi, Naniwa Ward,
// Osaka, 556-0005, Japan". The postcode gives the Japanese area name (Japan Post
// data via jp-postal-code-api), then Geolonia places the street number. Without
// a postcode, OpenStreetMap's Nominatim finds the area instead (rougher; data
// © OpenStreetMap contributors, ODbL). At most one request to each per added
// place, within Nominatim's policy (max 1/s, identifying User-Agent).
const UA = "japan-2027-map/1.0 (trip planning map)";

export type Hit = { lat: number; lng: number; ja: string };

export async function nominatim(q: string): Promise<Hit | null> {
  const u = new URL("https://nominatim.openstreetmap.org/search");
  u.search = new URLSearchParams({ q, countrycodes: "jp", format: "jsonv2", limit: "1", "accept-language": "ja" }).toString();
  const r = await fetch(u, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) return null;
  const [h] = (await r.json()) as { lat: string; lon: string; display_name: string }[];
  if (!h) return null;
  // "銀座二丁目, 中央区, 東京都, 104-0061, 日本" -> "東京都中央区銀座"
  const parts = h.display_name.split(",").map((s) => s.trim()).filter((s) => s && s !== "日本" && !/^\d{3}-?\d{4}$/.test(s));
  const ja = parts.reverse().join("").replace(/[一二三四五六七八九十]+丁目$/, "");
  return { lat: +h.lat, lng: +h.lon, ja };
}

export function postcode(address: string) {
  const m = address.match(/(?:〒\s*)?\b(\d{3})-?(\d{4})\b/);
  return m ? m[1] + m[2] : "";
}

type PostAddr = { ja: { prefecture: string; address1: string; address2: string }; en: { address2: string } };

// Japanese area for a postcode ("5560005" -> "大阪府大阪市浪速区日本橋"). When a
// postcode covers several towns, pick the one named in the English address.
export async function fromPostcode(code: string, english: string): Promise<string | null> {
  const r = await fetch(`https://jp-postal-code-api.ttskch.com/api/v1/${code}.json`, {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) return null;
  const { addresses = [] } = (await r.json()) as { addresses?: PostAddr[] };
  const low = english.toLowerCase().replace(/[^a-z]/g, "");
  const named = (a: PostAddr) => {
    const t = a.en.address2.toLowerCase().replace(/[^a-z]/g, "").replace(/(chou|cho|machi)$/, "");
    return t.length > 2 && low.includes(t);
  };
  const a = addresses.find(named) ?? addresses[0];
  return a ? a.ja.prefecture + a.ja.address1 + a.ja.address2.replace(/（.*）$/, "") : null;
}

// Split "2-14-5 Ginza, Chuo City, Tokyo 104-0061, Japan" into the street number
// ("2-14-5") and the area ("Ginza, Chuo City, Tokyo").
export function splitEnglish(address: string) {
  let s = address.replace(/〒?\s*\d{3}-?\d{4}/g, " ").replace(/,?\s*Japan\s*$/i, "");
  const m = s.match(/\b(\d{1,4})(?:\s*-?\s*chome)?(?:\s*-\s*|\s+)(\d{1,4})(?:\s*-\s*(\d{1,4}))?\b/i) ?? s.match(/\b(\d{1,4})\b/);
  const num = m ? m.slice(1).filter(Boolean).join("-") : "";
  if (m) s = s.slice(0, m.index) + " " + s.slice(m.index! + m[0].length);
  const area = s.replace(/\s+/g, " ").replace(/^[\s,]+|[\s,]+$/g, "").replace(/\s*,\s*,/g, ",");
  return { num, area };
}
