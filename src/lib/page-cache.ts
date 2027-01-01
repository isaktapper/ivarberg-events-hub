/**
 * Styr hur länge sidorna ligger i ISR-cachen.
 *
 * Next ger en sida den kortaste cachetiden av sidans egen `revalidate` och allt
 * den hämtar. En hämtning med revalidate 60 i layouten gör alltså att hela
 * sidan byggs om varje minut, vad sidan själv än säger.
 */

import { unstable_cache } from "next/cache";

const THIRTY_DAYS = 2_592_000;

/** Sänker cachetiden för den sida som renderas just nu (kan aldrig höja den). */
export async function limitPageCache(seconds: number): Promise<void> {
  await unstable_cache(async () => true, ["page-cache-limit", String(seconds)], { revalidate: seconds })();
}

/**
 * Som unstable_cache, men sänker inte sidans cachetid. Datan hämtas på nytt när
 * tidsfönstret (freshSeconds) tar slut, eftersom fönstret ingår i nyckeln.
 */
export function cachedForPages<T>(load: () => Promise<T>, key: string[], freshSeconds: number, tags: string[]): Promise<T> {
  const window = Math.floor(Date.now() / 1000 / freshSeconds);
  return unstable_cache(load, [...key, String(window)], { revalidate: THIRTY_DAYS, tags })();
}
