import { supabase } from "@/lib/supabase";
import { fromBase64Url, optimizedImage } from "@/lib/images";

// Gamla bildadresser (/api/bild?w=..&src=..) finns kvar hos sökmotorer och i
// sparade sidor. De skickas vidare till /bild, som gör själva jobbet.

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  let url = "";
  try {
    url = fromBase64Url(new URL(request.url).searchParams.get("src") ?? "");
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  if (!/^https?:\/\//i.test(url)) return new Response("Bad request", { status: 400 });

  const { data, error } = await supabase.from("events").select("event_id").eq("image_url", url).limit(1);
  if (error) return new Response("Upstream error", { status: 502 });
  if (!data?.length) return new Response("Not found", { status: 404 });

  const requested = Number(new URL(request.url).searchParams.get("w"));
  const width = requested <= 320 ? 320 : requested <= 640 ? 640 : requested <= 960 ? 960 : 1600;
  return new Response(null, {
    status: 301,
    headers: {
      Location: optimizedImage(data[0].event_id, url, width),
      "Cache-Control": "public, max-age=604800, s-maxage=31536000",
    },
  });
}
