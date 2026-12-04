import { db, EndpointError } from 'sdk';
import { eq, and } from 'sdk/db';
import { tournaments, tournamentPlayers } from '../schema.js';
import { withdrawTournamentPlayer } from '../lib/helpers.js';
import { syncPublicLiveIfEnabled } from '../lib/publicLive.js';

export default async function (input, ctx) {
  const tgUser = ctx.initData?.user;
  if (!tgUser?.id) throw new EndpointError('Необходима авторизация', { code: 'UNAUTHORIZED' });

  const tournamentId = Number(input?.tournamentId);
  if (!tournamentId) throw new EndpointError('Не указан турнир', { code: 'MISSING_TOURNAMENT' });

  const tournament = await db
    .select()
    .from(tournaments)
    .where(eq(tournaments.id, tournamentId))
    .get();
  if (!tournament) throw new EndpointError('Турнир не найден', { code: 'NOT_FOUND' });
  if (tournament.status === 'PLAYOFF' || tournament.status === 'FINISHED') {
    throw new EndpointError('Нельзя покинуть турнир после начала плей-офф или завершения', {
      code: 'INVALID_STATE',
    });
  }

  const player = await db
    .select()
    .from(tournamentPlayers)
    .where(and(eq(tournamentPlayers.tournamentId, tournamentId), eq(tournamentPlayers.tgId, tgUser.id)))
    .get();

  if (!player) throw new EndpointError('Вы не участвуете в этом турнире', { code: 'NOT_FOUND' });

  const result = await withdrawTournamentPlayer({
    tournament,
    player,
    cancelActiveMatch: true,
    unlinkTgId: true,
  });

  await syncPublicLiveIfEnabled(tournamentId);
  return { ok: true, ...result };
}
