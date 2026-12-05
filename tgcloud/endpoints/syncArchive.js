import { db } from 'sdk';
import { desc, eq, inArray } from 'sdk/db';
import { tournaments, venues } from '../schema.js';
import { publishPublicLivePage, syncFinishedTournamentsArchive } from '../lib/publicLive.js';

export default async function () {
  const finished = await db
    .select({
      id: tournaments.id,
      name: tournaments.name,
      venueId: tournaments.venueId,
      publicPath: tournaments.publicPath,
      finishedAt: tournaments.finishedAt,
    })
    .from(tournaments)
    .where(eq(tournaments.status, 'FINISHED'))
    .orderBy(desc(tournaments.finishedAt), desc(tournaments.id))
    .all();

  const venueIds = Array.from(
    new Set(finished.map((t) => Number(t.venueId)).filter((id) => Number.isFinite(id) && id > 0))
  );
  const venueRows =
    venueIds.length > 0
      ? await db
          .select({ id: venues.id, city: venues.city, name: venues.name })
          .from(venues)
          .where(inArray(venues.id, venueIds))
          .all()
      : [];
  const venueById = new Map(venueRows.map((v) => [Number(v.id), v]));

  const publishedNow = [];
  for (const t of finished) {
    const venue = t.venueId ? venueById.get(Number(t.venueId)) : null;
    const isDruzhba =
      String(t.name || '').toLowerCase().includes('дружб') ||
      String(venue?.name || '').toLowerCase().includes('дружб');
    const hasKpPath = typeof t.publicPath === 'string' && t.publicPath.startsWith('kp_');

    if (isDruzhba && !hasKpPath) {
      const path = await publishPublicLivePage(t.id, { createIfMissing: true });
      publishedNow.push({ id: t.id, name: t.name, path });
    }
  }

  const archive = await syncFinishedTournamentsArchive();
  return {
    finishedCount: finished.length,
    publishedNow,
    archivedCount: archive?.tournaments?.length ?? 0,
    archivedTitles: (archive?.tournaments || []).map((t) => `${t.city} / ${t.venue}: ${t.title}`),
  };
}
