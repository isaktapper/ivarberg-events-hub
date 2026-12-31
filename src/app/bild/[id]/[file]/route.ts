import { unstable_cache } from "next/cache";
import sharp from "sharp";
import { imageVersion, optimizedImage, parseImageFile } from "@/lib/images";

// Skalar ner en eventbild och gör om den till WebP. Svaret sparas i ISR-cachen,
// som är beständig och delas av alla regioner. En vanlig s-maxage-cache räcker
// inte: bilder som sällan visas kastas, och varje region har sin egen cache
// (80 % av anropen missade den i december 2026). Se src/lib/images.ts.

// Tom generateStaticParams + force-static = inget byggs i förväg, varje bild
// räknas fram vid första besöket och sparas sedan. Läs aldrig request här, då
// går det inte att spara svaret.
export const dynamic = "force-static";
export const revalidate = false;
export const maxDuration = 30;

export function generateStaticParams() {
  return [];
}

const MAX_SOURCE_BYTES = 30 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 15_000;
const ONE_YEAR = 31_536_000;
const RETRY_AFTER = 3600;

// Sänker cachetiden för just det här svaret, så att ett tillfälligt fel (källan
// nere, eventet inte publicerat än) prövas igen efter en timme.
const shortLived = unstable_cache(async () => true, ["bild-short-lived"], { revalidate: RETRY_AFTER });

async function temporary(status: 302 | 404, location?: string) {
  await shortLived();
  return new Response(null, {
    status,
    headers: {
      ...(location ? { Location: location } : {}),
      "Cache-Control": `public, max-age=300, s-maxage=${RETRY_AFTER}`,
    },
  });
}

// Bara bilder som hör till ett event hämtas, så att tjänsten inte kan användas
// som öppen proxy. no-store: raden får aldrig komma från Next:s datacache, då
// skulle en utbytt bild inte hittas. Kastar vid fel, så att felet inte sparas.
async function getImageUrl(eventId: string): Promise<string | null> {
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  const res = await fetch(
    `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/events?event_id=eq.${encodeURIComponent(eventId)}&select=image_url&limit=1`,
    { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: "no-store", signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
  );
  if (!res.ok) throw new Error(`Kunde inte hämta bildadressen för ${eventId}: HTTP ${res.status}`);
  const rows = (await res.json()) as { image_url: string | null }[];
  return rows[0]?.image_url ?? null;
}

async function resize(url: string, width: number): Promise<Buffer | null> {
  try {
    const source = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
        Accept: "image/avif,image/webp,image/*,*/*;q=0.8",
      },
    });
    if (!source.ok || Number(source.headers.get("content-length") ?? 0) > MAX_SOURCE_BYTES) return null;

    const input = Buffer.from(await source.arrayBuffer());
    if (input.byteLength > MAX_SOURCE_BYTES) return null;

    return await sharp(input, { failOn: "none", limitInputPixels: 100_000_000 })
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 78 })
      .toBuffer();
  } catch {
    return null;
  }
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string; file: string }> }) {
  const { id, file } = await params;
  const parsed = parseImageFile(file);
  if (!parsed) return temporary(404);

  const url = await getImageUrl(id);
  if (!url || !/^https?:\/\//i.test(url)) return temporary(404);
  // Eventet har fått en ny bild sedan sidan renderades
  if (imageVersion(url) !== parsed.version) return temporary(302, optimizedImage(id, url, parsed.width));

  const output = await resize(url, parsed.width);
  // Går något fel visas originalbilden
  if (!output) return temporary(302, url);

  return new Response(new Uint8Array(output), {
    headers: {
      "Content-Type": "image/webp",
      // Adressen byts när bilden byts, så svaret får sparas hur länge som helst
      "Cache-Control": `public, max-age=${ONE_YEAR}, s-maxage=${ONE_YEAR}, immutable`,
    },
  });
}
