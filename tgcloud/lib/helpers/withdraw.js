import { db } from 'sdk';
import { eq, and, inArray } from 'sdk/db';
import { tournamentPlayers, matches } from '../../schema.js';
import { clearConfirmMessages } from './notifications.js';
import {
  createNextQualificationRound,
  fillRollingTables,
  createPlayoffFirstRound,
} from './engine.js';

/**
 * Выписывает участника из турнира:
 * - при cancelActiveMatch=true отменяет его активные матчи (PLAYING / WAITING_CONFIRM),
 *   очищает сообщения подтверждения и при включённых autoRounds/rollingTables двигает раунд дальше;
 * - при unlinkTgId=true (самостоятельный выход) удаляет запись без матчей или отвязывает tgId;
 * - при unlinkTgId=false (выписка админом) ставит игрока на паузу (isActive=false), сохраняя возможность вернуть его.
 */
export async function withdrawTournamentPlayer({
  tournament,
  player,
  cancelActiveMatch = true,
  unlinkTgId = true,
}) {
  const allMatches = await db
    .select()
    .from(matches)
    .where(eq(matches.tournamentId, tournament.id))
    .all();

  const playerMatches = allMatches.filter(
    (m) =>
      m.team1Player1Id === player.id ||
      m.team1Player2Id === player.id ||
      m.team2Player1Id === player.id ||
      m.team2Player2Id === player.id
  );

  const activeMatches = playerMatches.filter(
    (m) => m.status === 'PLAYING' || m.status === 'WAITING_CONFIRM'
  );

  const cancelledQualRounds = new Set();

  if (cancelActiveMatch && activeMatches.length > 0) {
    for (const m of activeMatches) {
      const updated = await db
        .update(matches)
        .set({
          status: 'CANCELLED',
          score1: 0,
          score2: 0,
          setsWon1: 0,
          setsWon2: 0,
          setsHistory: null,
          submittedByTeam: null,
          submittedByTgId: null,
          confirmMessages: null,
          finishedAt: new Date(),
        })
        .where(and(eq(matches.id, m.id), inArray(matches.status, ['PLAYING', 'WAITING_CONFIRM'])))
        .returning();

      if (Array.isArray(updated) && updated.length > 0) {
        await clearConfirmMessages({
          match: m,
          replacementText: `🚫 Матч отменён: участник ${player.name} выписался из турнира (Стол ${m.tableNumber}).`,
        });
        if (m.stage === 'QUALIFICATION') {
          cancelledQualRounds.add(m.roundNumber);
        }
      }
    }
  }

  const hasMatches = playerMatches.length > 0;

  if (unlinkTgId) {
    if (hasMatches) {
      await db
        .update(tournamentPlayers)
        .set({ tgId: null, isActive: false, isGuest: true })
        .where(eq(tournamentPlayers.id, player.id));
    } else {
      await db.delete(tournamentPlayers).where(eq(tournamentPlayers.id, player.id));
    }
  } else {
    await db
      .update(tournamentPlayers)
      .set({ isActive: false })
      .where(eq(tournamentPlayers.id, player.id));
  }

  if (
    cancelledQualRounds.size > 0 &&
    (tournament.autoRounds || tournament.pendingPlayoff)
  ) {
    if (tournament.rollingTables && !tournament.pendingPlayoff) {
      await fillRollingTables(tournament);
    } else {
      for (const roundNumber of cancelledQualRounds) {
        const qualRoundMatches = await db
          .select()
          .from(matches)
          .where(
            tournament.rollingTables
              ? and(eq(matches.tournamentId, tournament.id), eq(matches.stage, 'QUALIFICATION'))
              : and(
                  eq(matches.tournamentId, tournament.id),
                  eq(matches.stage, 'QUALIFICATION'),
                  eq(matches.roundNumber, roundNumber)
                )
          )
          .all();
        const allDone =
          qualRoundMatches.length > 0 &&
          qualRoundMatches.every((m) => m.status === 'FINISHED' || m.status === 'CANCELLED');
        if (allDone) {
          if (tournament.pendingPlayoff) {
            await createPlayoffFirstRound(tournament, { silentIfLowPlayers: true });
          } else {
            await createNextQualificationRound(tournament, { silentIfLowPlayers: true });
          }
          break;
        }
      }
    }
  }

  return {
    softPaused: unlinkTgId ? hasMatches : true,
    cancelledActiveMatch: cancelActiveMatch && activeMatches.length > 0,
  };
}
