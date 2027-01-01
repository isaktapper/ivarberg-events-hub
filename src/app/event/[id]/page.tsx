import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import EventDetail from "@/views/EventDetail";
import { getEventById, getEventRelations } from "@/lib/server-data";
import { getAllCategories } from "@/types/event";
import { getSite } from "@/config/site.server";
import { limitPageCache } from "@/lib/page-cache";
import { isPastEvent } from "@/services/eventService";

// Varje sida renderas vid första besöket och cachas sedan. Tom
// generateStaticParams = inget byggs i förväg, men sidan blir ISR i stället för
// att renderas vid varje besök.
//
// Passerade event ändras inte och ligger kvar i 30 dagar. De stod för ungefär
// 70 % av omrenderingarna i december 2026, mest på grund av sökmotorer och
// AI-botar. Övriga sidor får FRESH_SECONDS via limitPageCache.
export const revalidate = 2592000;
const FRESH_SECONDS = 300;

export function generateStaticParams() {
  return [];
}

// generateMetadata och sidan delar samma hämtning
const loadEvent = cache((id: string) => getEventById(id));

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const [event, site] = await Promise.all([loadEvent(id), getSite()]);
  if (!event) {
    return { title: `Evenemang hittades inte | ${site.name}`, robots: { index: false } };
  }
  const city = site.cityName;

  // Samma texter som SPA:n satte via react-helmet
  const cleanDescription = event.description.replace(/[#*_\[\]`]/g, "").replace(/\n+/g, " ");
  const seoDescription = `${event.title} i ${city} - ${event.date.toLocaleDateString("sv-SE")}${
    event.time ? ` kl ${event.time}` : ""
  }. ${cleanDescription.substring(0, 120)}...`;
  const eventUrl = `${site.url}/event/${id}`;

  return {
    title: `${event.title} - Evenemang i ${city} | ${site.name}`,
    description: seoDescription,
    keywords: `${event.title}, evenemang ${city}, ${getAllCategories(event).join(", ")}, event ${city}, ${city} evenemang`,
    alternates: { canonical: eventUrl },
    openGraph: {
      title: `${event.title} - ${site.name}`,
      description: seoDescription,
      type: "website",
      url: eventUrl,
      images: [event.image],
      locale: "sv_SE",
    },
    twitter: {
      card: "summary_large_image",
      title: `${event.title} - ${site.name}`,
      description: seoDescription,
      images: [event.image],
    },
  };
}

export default async function EventPage({ params }: Props) {
  const { id } = await params;
  const event = await loadEvent(id);
  if (!event) {
    await limitPageCache(FRESH_SECONDS);
    notFound();
  }

  const relations = await getEventRelations(event);
  // Saknas tipsen har hämtningen troligen misslyckats: prova igen snart
  if (!isPastEvent(event) || relations.similar.length === 0) await limitPageCache(FRESH_SECONDS);
  // key: ny komponentinstans per event (t.ex. vid klick i "Liknande evenemang")
  return <EventDetail key={id} initialEvent={event} initialRelations={relations} />;
}
