/**
 * Eventbilder kommer från arrangörernas egna sajter och är ibland enorma
 * (flera MB stora PNG:er) trots att de visas som små kort. optimizedImage()
 * pekar om dem till /bild/<event>/<version>-<bredd>.webp, som skalar ner och
 * gör om till WebP en gång och sedan sparar resultatet i Vercels ISR-cache.
 */

// Bredder som /bild accepterar. Varje bredd är en egen fil att räkna fram och
// spara, så håll listan kort.
export const IMAGE_WIDTHS = [320, 640, 960, 1600] as const;
export type ImageWidth = (typeof IMAGE_WIDTHS)[number];

/** Kort kod för bild-URL:en. Byts eventets bild får den en ny adress, så gamla bilder visas aldrig. */
export function imageVersion(url: string): string {
  // FNV-1a, 32 bitar. Behöver bara skilja ett events bilder åt, inte vara säker.
  let hash = 0x811c9dc5;
  for (let i = 0; i < url.length; i++) {
    hash ^= url.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

export function optimizedImage(eventId: string, url: string | null | undefined, width: ImageWidth): string {
  if (!url) return "/placeholder.svg";
  // Lokala filer (t.ex. /placeholder.svg) och data-URL:er lämnas orörda
  if (!/^https?:\/\//i.test(url)) return url;
  return `/bild/${encodeURIComponent(eventId)}/${imageVersion(url)}-${width}.webp`;
}

/** srcset för bilder som kan visas i olika storlekar (t.ex. eventsidans huvudbild) */
export function optimizedSrcSet(
  eventId: string,
  url: string | null | undefined,
  widths: readonly ImageWidth[],
): string | undefined {
  if (!url || !/^https?:\/\//i.test(url)) return undefined;
  return widths.map((w) => `${optimizedImage(eventId, url, w)} ${w}w`).join(", ");
}

/** Tolkar filnamnet i /bild/<event>/<version>-<bredd>.webp. Null om bredden inte är tillåten. */
export function parseImageFile(file: string): { version: string; width: ImageWidth } | null {
  const match = /^([0-9a-z]{1,7})-(\d{3,4})\.webp$/.exec(file);
  if (!match) return null;
  const width = Number(match[2]) as ImageWidth;
  return IMAGE_WIDTHS.includes(width) ? { version: match[1], width } : null;
}

// Käll-URL:en i de gamla /api/bild-adresserna är base64url-kodad
export function fromBase64Url(value: string): string {
  const b64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}
