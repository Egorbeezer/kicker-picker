import { db, EndpointError } from 'sdk';
import { eq, and, ne } from 'sdk/db';
import { users, tournaments, tournamentPlayers, clubPlayers } from '../schema.js';
import { normalizePlayerRank, normalizePlayerPosition } from '../lib/dyp.js';
import { upsertUser, getTournamentSnapshot } from '../lib/helpers.js';

export default async function (input, ctx) {
  const tgUser = ctx.initData?.user;
  if (!tgUser?.id) {
    throw new EndpointError('Необходима авторизация Telegram', { code: 'UNAUTHORIZED' });
  }

  const currentUser = await upsertUser(tgUser);

  const updates = {};
  if (input?.playerRank !== undefined) {
    if (input.playerRank === null || input.playerRank === '') {
      updates.playerRank = null;
    } else {
      const normalized = normalizePlayerRank(input.playerRank);
      if (!normalized) {
        throw new EndpointError('Некорректный ранг игрока', { code: 'INVALID_RANK' });
      }
      updates.playerRank = normalized;
    }
  }

  if (input?.playerPosition !== undefined) {
    if (input.playerPosition === null || input.playerPosition === '') {
      updates.playerPosition = null;
    } else {
      const normalized = normalizePlayerPosition(input.playerPosition);
      if (!normalized) {
        throw new EndpointError('Некорректная позиция игрока', { code: 'INVALID_POSITION' });
      }
      updates.playerPosition = normalized;
    }
  }

  if (Object.keys(updates).length > 0) {
    await db.update(users).set(updates).where(eq(users.tgId, tgUser.id));

    // Синхронизируем ранг/позицию в незавершённых турнирах и пуле клубов
    const activeEntries = await db
      .select({
        id: tournamentPlayers.id,
        tournamentStatus: tournaments.status,
      })
      .from(tournamentPlayers)
      .innerJoin(tournaments, eq(tournamentPlayers.tournamentId, tournaments.id))
      .where(and(eq(tournamentPlayers.tgId, tgUser.id), ne(tournaments.status, 'FINISHED')))
      .all();

    for (const entry of activeEntries) {
      await db.update(tournamentPlayers).set(updates).where(eq(tournamentPlayers.id, entry.id));
    }

    await db.update(clubPlayers).set(updates).where(eq(clubPlayers.tgId, tgUser.id));
  }

  const nextUser = {
    ...(currentUser || tgUser),
    playerRank:
      updates.playerRank !== undefined ? updates.playerRank : (currentUser?.playerRank ?? null),
    playerPosition:
      updates.playerPosition !== undefined
        ? updates.playerPosition
        : (currentUser?.playerPosition ?? null),
  };

  const tournamentId = input?.tournamentId ? Number(input.tournamentId) : null;
  const activeTournament =
    tournamentId && Number.isInteger(tournamentId) && tournamentId > 0
      ? await getTournamentSnapshot(tournamentId, tgUser.id)
      : null;

  return {
    user: nextUser,
    activeTournament,
  };
}
