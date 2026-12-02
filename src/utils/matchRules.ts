import type { MatchItem, Tournament } from '../types';

export function isPlayoffDecidingSet(
  tournament: Pick<Tournament, 'playoffFormat'>,
  match: Pick<MatchItem, 'stage' | 'status' | 'setsWon1' | 'setsWon2' | 'setsHistory'>
): boolean {
  if (match.stage !== 'PLAYOFF') return false;
  const format = tournament.playoffFormat || 'best_of_1';
  if (format === 'best_of_1') return true;
  const neededSets = format === 'best_of_5' ? 3 : 2;
  if (match.status === 'FINISHED') {
    const setsCount =
      Array.isArray(match.setsHistory) && match.setsHistory.length > 0
        ? match.setsHistory.length
        : (match.setsWon1 || 0) + (match.setsWon2 || 0);
    return setsCount === 2 * neededSets - 1;
  }
  return (match.setsWon1 || 0) === neededSets - 1 && (match.setsWon2 || 0) === neededSets - 1;
}

export function getMatchMaxPickerScore(
  tournament: Pick<
    Tournament,
    | 'targetScore'
    | 'winByTwo'
    | 'maxScore'
    | 'playoffFormat'
    | 'playoffTargetScore'
    | 'playoffWinByTwo'
    | 'playoffMaxScore'
  >,
  match: Pick<MatchItem, 'stage' | 'status' | 'setsWon1' | 'setsWon2' | 'setsHistory'>
): number {
  if (match.stage === 'PLAYOFF') {
    const useBalance =
      Boolean(tournament.playoffWinByTwo) && isPlayoffDecidingSet(tournament, match);
    return useBalance ? tournament.playoffMaxScore : tournament.playoffTargetScore;
  }
  return tournament.winByTwo ? tournament.maxScore : tournament.targetScore;
}
