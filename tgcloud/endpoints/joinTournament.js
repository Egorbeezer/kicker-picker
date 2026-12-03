import { db, EndpointError } from 'sdk';
import { eq, and, isNull } from 'sdk/db';
import { tournaments, tournamentPlayers, clubPlayers } from '../schema.js';
import {
  upsertUser,
  makeInitials,
  formatPlayerDisplayName,
  getTournamentSnapshot,
} from '../lib/helpers.js';

async function saveJoinedPlayerToClubRoster(tournament, tgUser, displayName, hydratedUser) {
  const normalizedName = displayName.trim().toLowerCase();
  const tournamentVenueId = tournament.venueId ? Number(tournament.venueId) : null;

  if (tournamentVenueId) {
    const existingVenueRoster = await db
      .select()
      .from(clubPlayers)
      .where(eq(clubPlayers.venueId, tournamentVenueId))
      .all();

    const byTgId = existingVenueRoster.find((c) => Number(c.tgId) === Number(tgUser.id));
    if (byTgId) return;

    const byNameWithoutTg = existingVenueRoster.find(
      (c) => !c.tgId && String(c.name || '').trim().toLowerCase() === normalizedName
    );
    if (byNameWithoutTg) {
      await db
        .update(clubPlayers)
        .set({
          tgId: tgUser.id,
          playerRank: hydratedUser?.playerRank ?? byNameWithoutTg.playerRank ?? null,
          playerPosition: hydratedUser?.playerPosition ?? byNameWithoutTg.playerPosition ?? null,
        })
        .where(eq(clubPlayers.id, byNameWithoutTg.id));
    } else {
      await db.insert(clubPlayers).values({
        ownerTgId: Number(tournament.creatorTgId) || tgUser.id,
        venueId: tournamentVenueId,
        name: displayName,
        tgId: tgUser.id,
        dypRole: null,
        playerRank: hydratedUser?.playerRank ?? null,
        playerPosition: hydratedUser?.playerPosition ?? null,
      });
    }
    return;
  }

  const ownerIds = [
    ...new Set(
      [
        Number(tournament.creatorTgId),
        ...(Array.isArray(tournament.coAdminTgIds) ? tournament.coAdminTgIds.map(Number) : []),
      ].filter((id) => Number.isInteger(id) && id > 0 && id !== Number(tgUser.id))
    ),
  ];
  if (ownerIds.length === 0) return;

  for (const ownerTgId of ownerIds) {
    const existingClub = await db
      .select()
      .from(clubPlayers)
      .where(and(eq(clubPlayers.ownerTgId, ownerTgId), isNull(clubPlayers.venueId)))
      .all();

    const byTgId = existingClub.find((c) => Number(c.tgId) === Number(tgUser.id));
    if (byTgId) continue;

    const byNameWithoutTg = existingClub.find(
      (c) => !c.tgId && String(c.name || '').trim().toLowerCase() === normalizedName
    );
    if (byNameWithoutTg) {
      await db
        .update(clubPlayers)
        .set({
          tgId: tgUser.id,
          playerRank: hydratedUser?.playerRank ?? byNameWithoutTg.playerRank ?? null,
          playerPosition: hydratedUser?.playerPosition ?? byNameWithoutTg.playerPosition ?? null,
        })
        .where(eq(clubPlayers.id, byNameWithoutTg.id));
    } else {
      await db.insert(clubPlayers).values({
        ownerTgId,
        venueId: null,
        name: displayName,
        tgId: tgUser.id,
        dypRole: null,
        playerRank: hydratedUser?.playerRank ?? null,
        playerPosition: hydratedUser?.playerPosition ?? null,
      });
    }
  }
}

export default async function (input, ctx) {
  const tgUser = ctx.initData?.user;
  if (!tgUser?.id) throw new EndpointError('Необходима авторизация Telegram', { code: 'UNAUTHORIZED' });

  const hydratedUser = await upsertUser(tgUser);

  const tournamentId = Number(input?.tournamentId);
  if (!Number.isInteger(tournamentId) || tournamentId <= 0) {
    throw new EndpointError('Не указан турнир', { code: 'MISSING_TOURNAMENT' });
  }

  const tournament = await db
    .select()
    .from(tournaments)
    .where(eq(tournaments.id, tournamentId))
    .get();

  if (!tournament) {
    throw new EndpointError('Турнир не найден', { code: 'NOT_FOUND' });
  }
  if (tournament.status === 'FINISHED' || tournament.status === 'PLAYOFF') {
    throw new EndpointError('Регистрация закрыта: турнир уже в плей-офф или завершен', {
      code: 'REGISTRATION_CLOSED',
    });
  }

  const displayName = formatPlayerDisplayName(tgUser);
  const existing = await db
    .select()
    .from(tournamentPlayers)
    .where(and(eq(tournamentPlayers.tournamentId, tournament.id), eq(tournamentPlayers.tgId, tgUser.id)))
    .get();

  if (!existing) {
    const curPlayers = await db
      .select({ id: tournamentPlayers.id, sortOrder: tournamentPlayers.sortOrder })
      .from(tournamentPlayers)
      .where(eq(tournamentPlayers.tournamentId, tournament.id))
      .all();
    const maxSort = curPlayers.reduce((m, p) => Math.max(m, p.sortOrder || 0), curPlayers.length);
    const [inserted] = await db
      .insert(tournamentPlayers)
      .values({
        tournamentId: tournament.id,
        tgId: tgUser.id,
        name: displayName,
        initials: makeInitials(displayName),
        isActive: true,
        isGuest: false,
        playerRank: hydratedUser?.playerRank ?? null,
        playerPosition: hydratedUser?.playerPosition ?? null,
        byesCount: 0,
        sortOrder: maxSort + 1,
        livesLeft: tournament.dypMode === 'last_one_standing' ? tournament.losLives || 3 : null,
      })
      .returning();

    // Protect against concurrent double-join inserts for the same Telegram user
    const sameUserRows = await db
      .select({ id: tournamentPlayers.id })
      .from(tournamentPlayers)
      .where(and(eq(tournamentPlayers.tournamentId, tournament.id), eq(tournamentPlayers.tgId, tgUser.id)))
      .all();
    if (sameUserRows.length > 1) {
      const minId = Math.min(...sameUserRows.map((r) => r.id));
      if (inserted && inserted.id !== minId) {
        await db.delete(tournamentPlayers).where(eq(tournamentPlayers.id, inserted.id));
      }
    }
  } else if (!existing.isActive) {
    await db
      .update(tournamentPlayers)
      .set({ isActive: true })
      .where(eq(tournamentPlayers.id, existing.id));
  }

  await saveJoinedPlayerToClubRoster(tournament, tgUser, displayName, hydratedUser);

  return await getTournamentSnapshot(tournament.id, tgUser.id);
}
