import { db, EndpointError } from 'sdk';
import { and, desc, eq, isNull } from 'sdk/db';
import { clubPlayers, tournaments, venues } from '../schema.js';
import { isTournamentAdmin } from '../lib/helpers.js';

async function assertVenueAccess(venueId, tgUserId) {
  const venue = await db.select().from(venues).where(eq(venues.id, venueId)).get();
  if (!venue) {
    throw new EndpointError('Место не найдено', { code: 'VENUE_NOT_FOUND' });
  }
  if (Number(venue.creatorTgId) === Number(tgUserId)) return;
  const venueTournaments = await db
    .select()
    .from(tournaments)
    .where(eq(tournaments.venueId, venueId))
    .all();
  const isAdmin = venueTournaments.some((t) => isTournamentAdmin(t, tgUserId));
  if (!isAdmin) {
    throw new EndpointError('Нет доступа к базе игроков этого места', { code: 'FORBIDDEN' });
  }
}

export default async function (input, ctx) {
  const tgUser = ctx.initData?.user;
  if (!tgUser?.id) throw new EndpointError('Необходима авторизация', { code: 'UNAUTHORIZED' });

  const action = String(input?.action || 'list');
  const rawVenueId = input?.venueId !== undefined && input?.venueId !== null ? Number(input.venueId) : null;
  const venueId = rawVenueId !== null && Number.isInteger(rawVenueId) && rawVenueId > 0 ? rawVenueId : null;

  if (venueId) {
    await assertVenueAccess(venueId, tgUser.id);
  }

  if (action === 'add') {
    const name = String(input?.name || '').trim().slice(0, 60);
    if (!name) throw new EndpointError('Введите имя игрока', { code: 'INVALID_NAME' });
    const dypRole = input?.dypRole === 'A' || input?.dypRole === 'B' ? input.dypRole : null;
    const rawTgId = input?.tgId !== undefined && input?.tgId !== null ? Number(input.tgId) : null;
    const playerTgId = rawTgId !== null && Number.isInteger(rawTgId) && rawTgId > 0 ? rawTgId : null;

    const existing = venueId
      ? await db.select().from(clubPlayers).where(eq(clubPlayers.venueId, venueId)).all()
      : await db
          .select()
          .from(clubPlayers)
          .where(and(eq(clubPlayers.ownerTgId, tgUser.id), isNull(clubPlayers.venueId)))
          .all();

    const duplicate = existing.find((c) => c.name.trim().toLowerCase() === name.toLowerCase());
    if (!duplicate) {
      await db.insert(clubPlayers).values({
        ownerTgId: tgUser.id,
        venueId,
        name,
        tgId: playerTgId,
        dypRole,
      });
    }
  } else if (action === 'delete') {
    const id = Number(input?.id);
    const existing = await db
      .select()
      .from(clubPlayers)
      .where(eq(clubPlayers.id, id))
      .get();
    if (!existing) {
      throw new EndpointError('Игрок не найден', { code: 'NOT_FOUND' });
    }
    if (venueId) {
      if (Number(existing.venueId) !== venueId) {
        throw new EndpointError('Игрок не найден', { code: 'NOT_FOUND' });
      }
    } else if (existing.ownerTgId !== tgUser.id || existing.venueId) {
      throw new EndpointError('Игрок не найден', { code: 'NOT_FOUND' });
    }
    await db.delete(clubPlayers).where(eq(clubPlayers.id, id));
  }

  const list = venueId
    ? await db
        .select()
        .from(clubPlayers)
        .where(eq(clubPlayers.venueId, venueId))
        .orderBy(desc(clubPlayers.id))
        .all()
    : await db
        .select()
        .from(clubPlayers)
        .where(and(eq(clubPlayers.ownerTgId, tgUser.id), isNull(clubPlayers.venueId)))
        .orderBy(desc(clubPlayers.id))
        .all();

  return { clubPlayers: list };
}
