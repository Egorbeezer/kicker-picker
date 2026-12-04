/**
 * Facade re-exporting DYP tournament engine modules.
 */
export {
  DEFAULT_TABLE_COLUMNS,
  DEFAULT_ROLLING_TABLE_COLUMNS,
  VALID_PLAYER_RANKS,
  VALID_PLAYER_POSITIONS,
  normalizePlayerRank,
  normalizePlayerPosition,
  normalizeTableConfig,
  validateMatchScore,
} from './dyp/config.js';
export { buildPenaltyMaps, generateDypRound, generateSingleTableMatch } from './dyp/rounds.js';
export { computeLeaderboard, toEpochMs, computeTournamentTimings } from './dyp/standings.js';
export { generatePlayoffFirstRound, getNextPlayoffMatches } from './dyp/playoff.js';
