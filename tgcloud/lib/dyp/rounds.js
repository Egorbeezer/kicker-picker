import {
  OPPONENT_PENALTY,
  PARTNER_PENALTY,
  pairKey,
  shuffleInPlace,
} from './config.js';
import {
  buildPenaltyMaps,
  buildPlayerMetaMap,
  calcArrangementPenalty,
  calcMatchRankPenalty,
  calcTeamBucketPenalty,
  calcTeamPositionPenalty,
  pairRemainingPlayers,
} from './penalties.js';
import { generateRoundRobinRound } from './roundRobin.js';
import { generateSwissRound } from './swiss.js';

export { buildPenaltyMaps };

function generateClassicDypRound({
  active,
  previousMatches,
  usableTables,
  useBuckets,
  useRank = false,
  usePosition = false,
  randomFn,
}) {
  const byId = new Map(active.map((p) => [p.id, p]));
  const assigned = new Set();
  const lockedTeams = [];

  const sortedPrev = [...previousMatches].sort((a, b) => (b.id || 0) - (a.id || 0));
  for (const m of sortedPrev) {
    if (m.status === 'CANCELLED') continue;
    if (m.stage && m.stage !== 'QUALIFICATION') continue;
    for (const [id1, id2] of [
      [m.team1Player1Id, m.team1Player2Id],
      [m.team2Player1Id, m.team2Player2Id],
    ]) {
      if (!id1 || !id2 || id1 === id2) continue;
      if (!byId.has(id1) || !byId.has(id2)) continue;
      if (assigned.has(id1) || assigned.has(id2)) continue;
      assigned.add(id1);
      assigned.add(id2);
      lockedTeams.push([byId.get(id1), byId.get(id2)]);
    }
  }

  const unassigned = active.filter((p) => !assigned.has(p.id));
  const { teams: newTeams, leftover } = pairRemainingPlayers(unassigned, useBuckets, randomFn, {
    useRank,
    usePosition,
  });
  const allTeams = [...lockedTeams, ...newTeams];

  const rankedTeams = shuffleInPlace([...allTeams], randomFn).sort((tA, tB) => {
    const byesA = (tA[0].byesCount || 0) + (tA[1].byesCount || 0);
    const byesB = (tB[0].byesCount || 0) + (tB[1].byesCount || 0);
    return byesB - byesA;
  });

  const playingTeamCount = Math.min(usableTables.length * 2, Math.floor(rankedTeams.length / 2) * 2);
  if (playingTeamCount < 2) {
    throw new Error('Для генерации раунда нужно минимум 4 активных игрока');
  }

  const playingTeams = rankedTeams.slice(0, playingTeamCount);
  const restingTeams = rankedTeams.slice(playingTeamCount);
  const byePlayerIds = [
    ...restingTeams.flatMap((t) => [t[0].id, t[1].id]),
    ...(leftover ? [leftover.id] : []),
  ];

  const { opponentCount } = buildPenaltyMaps(previousMatches);
  const { playerMetaMap, defaultRankLevel } = useRank
    ? buildPlayerMetaMap(active)
    : { playerMetaMap: null, defaultRankLevel: 2.5 };

  const calcTeamOppPenalty = (teamsList) => {
    let total = 0;
    for (let i = 0; i < teamsList.length; i += 2) {
      const [a, b] = teamsList[i];
      const [c, d] = teamsList[i + 1];
      total += (opponentCount.get(pairKey(a.id, c.id)) || 0) * OPPONENT_PENALTY;
      total += (opponentCount.get(pairKey(a.id, d.id)) || 0) * OPPONENT_PENALTY;
      total += (opponentCount.get(pairKey(b.id, c.id)) || 0) * OPPONENT_PENALTY;
      total += (opponentCount.get(pairKey(b.id, d.id)) || 0) * OPPONENT_PENALTY;
      if (useRank && playerMetaMap) {
        total += calcMatchRankPenalty(a.id, b.id, c.id, d.id, playerMetaMap, defaultRankLevel);
      }
    }
    return total;
  };

  let bestTeams = [...playingTeams];
  let bestPenalty = calcTeamOppPenalty(bestTeams);
  for (let iter = 0; iter < 250 && bestPenalty > 0; iter++) {
    const candidate = shuffleInPlace([...playingTeams], randomFn);
    const p = calcTeamOppPenalty(candidate);
    if (p < bestPenalty) {
      bestPenalty = p;
      bestTeams = candidate;
    }
  }

  const pairings = [];
  for (let i = 0; i < bestTeams.length; i += 2) {
    pairings.push({
      tableNumber: usableTables[i / 2],
      team1: [bestTeams[i][0].id, bestTeams[i][1].id],
      team2: [bestTeams[i + 1][0].id, bestTeams[i + 1][1].id],
    });
  }

  return {
    pairings,
    byePlayerIds,
    penalty: bestPenalty,
  };
}

/**
 * Генерирует один матч для освободившегося стола в поточном режиме (rolling DYP).
 * Выбирает свободных активных игроков с наименьшим числом сыгранных матчей,
 * не давая быстрому столу обогнать медленный более чем на `maxSpread` игр.
 * @param {{
 *   players: any[];
 *   busyPlayerIds?: number[];
 *   previousMatches?: any[];
 *   tableNumber: number;
 *   dypMode?: string;
 *   teamFormat?: string;
 *   useBuckets?: boolean;
 *   useRank?: boolean;
 *   usePosition?: boolean;
 *   maxSpread?: number;
 *   randomFn?: () => number;
 * }} params
 */
export function generateSingleTableMatch({
  players,
  busyPlayerIds = [],
  previousMatches = [],
  tableNumber,
  dypMode = 'monster',
  teamFormat = 'pairs',
  useBuckets = false,
  useRank = false,
  usePosition = false,
  maxSpread = 2,
  randomFn = Math.random,
}) {
  const busySet = new Set(busyPlayerIds);
  const active = players.filter((p) => p.isActive);
  const free = active.filter((p) => !busySet.has(p.id));
  const needed = teamFormat === 'single' ? 2 : 4;
  if (free.length < needed) return null;

  const gamesMap = buildGamesPlayedMap(previousMatches);
  let minPlayingGames = Infinity;
  for (const p of active) {
    if (busySet.has(p.id)) {
      const g = gamesMap.get(p.id) || 0;
      if (g < minPlayingGames) minPlayingGames = g;
    }
  }

  const orderedFree = sortBySeedOrByes(free, false, randomFn, gamesMap);
  const lowestFreeGames = gamesMap.get(orderedFree[0].id) || 0;

  if (Number.isFinite(minPlayingGames) && lowestFreeGames - minPlayingGames > maxSpread) {
    return null;
  }

  const eligible = orderedFree.filter((p) => (gamesMap.get(p.id) || 0) <= lowestFreeGames + 1);
  const pool = eligible.length >= needed ? eligible : orderedFree;
  const candidateSlice = pool.slice(0, Math.min(pool.length, needed * 2));

  const { partnerCount, opponentCount } = buildPenaltyMaps(previousMatches);
  const partnerWeight = dypMode === 'whist' ? 5000 : PARTNER_PENALTY;
  const opponentWeight = dypMode === 'whist' ? 1500 : OPPONENT_PENALTY;
  const rolesMap = new Map(active.map((p) => [p.id, p.dypRole || null]));
  const { playerMetaMap, defaultRankLevel } =
    useRank || usePosition ? buildPlayerMetaMap(active) : { playerMetaMap: null, defaultRankLevel: 2.5 };

  const minGamesInSlice = gamesMap.get(candidateSlice[0].id) || 0;
  const scoreCandidate = (ids) => {
    let pen = 0;
    for (const id of ids) {
      pen += ((gamesMap.get(id) || 0) - minGamesInSlice) * 25;
    }
    if (teamFormat === 'single') {
      pen += (opponentCount.get(pairKey(ids[0], ids[1])) || 0) * opponentWeight;
      if (useRank && playerMetaMap) {
        const r1 = playerMetaMap.get(ids[0])?.rankLevel ?? defaultRankLevel;
        const r2 = playerMetaMap.get(ids[1])?.rankLevel ?? defaultRankLevel;
        pen += Math.abs(r1 - r2) * 80;
      }
      return pen;
    }
    pen += (partnerCount.get(pairKey(ids[0], ids[1])) || 0) * partnerWeight;
    pen += (partnerCount.get(pairKey(ids[2], ids[3])) || 0) * partnerWeight;
    pen += (opponentCount.get(pairKey(ids[0], ids[2])) || 0) * opponentWeight;
    pen += (opponentCount.get(pairKey(ids[0], ids[3])) || 0) * opponentWeight;
    pen += (opponentCount.get(pairKey(ids[1], ids[2])) || 0) * opponentWeight;
    pen += (opponentCount.get(pairKey(ids[1], ids[3])) || 0) * opponentWeight;
    if (useBuckets && rolesMap) {
      pen += calcTeamBucketPenalty(ids[0], ids[1], rolesMap);
      pen += calcTeamBucketPenalty(ids[2], ids[3], rolesMap);
    }
    if (usePosition && playerMetaMap) {
      pen += calcTeamPositionPenalty(ids[0], ids[1], playerMetaMap);
      pen += calcTeamPositionPenalty(ids[2], ids[3], playerMetaMap);
    }
    if (useRank && playerMetaMap) {
      pen += calcMatchRankPenalty(ids[0], ids[1], ids[2], ids[3], playerMetaMap, defaultRankLevel);
    }
    return pen;
  };

  const candIds = candidateSlice.map((p) => p.id);
  let bestIds = candIds.slice(0, needed);
  let bestPen = scoreCandidate(bestIds);
  const iters = candidateSlice.length <= needed ? 12 : 250;
  for (let i = 0; i < iters; i++) {
    const picked = shuffleInPlace([...candIds], randomFn).slice(0, needed);
    const pen = scoreCandidate(picked);
    if (pen < bestPen) {
      bestPen = pen;
      bestIds = picked;
      if (bestPen === 0) break;
    }
  }

  if (teamFormat === 'single') {
    return {
      tableNumber,
      team1: [bestIds[0]],
      team2: [bestIds[1]],
      penalty: bestPen,
    };
  }
  return {
    tableNumber,
    team1: [bestIds[0], bestIds[1]],
    team2: [bestIds[2], bestIds[3]],
    penalty: bestPen,
  };
}

function buildGamesPlayedMap(previousMatches = []) {
  const games = new Map();
  for (const m of previousMatches) {
    if (!m || m.status === 'CANCELLED') continue;
    if (m.stage && m.stage !== 'QUALIFICATION') continue;
    const ids = [
      ...(Array.isArray(m.team1Ids) ? m.team1Ids : [m.team1Player1Id, m.team1Player2Id]),
      ...(Array.isArray(m.team2Ids) ? m.team2Ids : [m.team2Player1Id, m.team2Player2Id]),
    ].filter(Boolean);
    for (const id of ids) {
      games.set(id, (games.get(id) || 0) + 1);
    }
  }
  return games;
}

/**
 * @param {any[]} list
 * @param {boolean | undefined} preserveOrder
 * @param {() => number} randomFn
 * @param {Map<number, number> | null} [gamesMap=null]
 */
function sortBySeedOrByes(list, preserveOrder, randomFn, gamesMap = null) {
  const compareFair = (a, b) => {
    if (gamesMap && gamesMap.size > 0) {
      const gamesDiff = (gamesMap.get(a.id) || 0) - (gamesMap.get(b.id) || 0);
      if (gamesDiff !== 0) return gamesDiff;
    }
    return (b.byesCount || 0) - (a.byesCount || 0);
  };
  if (preserveOrder) {
    return [...list].sort((a, b) => {
      const fairDiff = compareFair(a, b);
      if (fairDiff !== 0) return fairDiff;
      return (a.sortOrder ?? a.id) - (b.sortOrder ?? b.id);
    });
  }
  const shuffled = shuffleInPlace([...list], randomFn);
  shuffled.sort(compareFair);
  return shuffled;
}

/**
 * @param {{ active: any[]; previousMatches?: any[]; usableTables: number[]; preserveOrder?: boolean; randomFn: () => number }} params
 */
function generateSingleRandomRound({
  active,
  previousMatches = [],
  usableTables,
  preserveOrder,
  randomFn,
}) {
  if (active.length < 2) {
    throw new Error('Для одиночного раунда 1×1 нужно минимум 2 активных игрока');
  }
  const gamesMap = buildGamesPlayedMap(previousMatches);
  const ordered = sortBySeedOrByes(active, preserveOrder, randomFn, gamesMap);
  const playingCount = Math.min(usableTables.length * 2, Math.floor(ordered.length / 2) * 2);
  const playing = ordered.slice(0, playingCount);
  const resting = ordered.slice(playingCount);

  let bestOrder = playing;
  let bestPenalty = 0;

  if (!preserveOrder && previousMatches.length > 0 && playing.length >= 4) {
    const { opponentCount } = buildPenaltyMaps(previousMatches);
    const calcSinglePenalty = (arr) => {
      let total = 0;
      for (let i = 0; i < arr.length; i += 2) {
        total += (opponentCount.get(pairKey(arr[i].id, arr[i + 1].id)) || 0) * OPPONENT_PENALTY;
      }
      return total;
    };
    bestPenalty = calcSinglePenalty(bestOrder);
    for (let iter = 0; iter < 150 && bestPenalty > 0; iter++) {
      const candidate = shuffleInPlace([...playing], randomFn);
      const p = calcSinglePenalty(candidate);
      if (p < bestPenalty) {
        bestPenalty = p;
        bestOrder = candidate;
      }
    }
  }

  const pairings = [];
  for (let i = 0; i < bestOrder.length; i += 2) {
    pairings.push({
      tableNumber: usableTables[i / 2],
      team1: [bestOrder[i].id, null],
      team2: [bestOrder[i + 1].id, null],
    });
  }
  return {
    pairings,
    byePlayerIds: resting.map((p) => p.id),
    penalty: bestPenalty,
  };
}

/**
 * @param {{ active: any[]; previousMatches?: any[]; usableTables: number[]; teamFormat?: string; preserveOrder?: boolean; randomFn: () => number }} params
 */
function generateRandomDypRound({
  active,
  previousMatches = [],
  usableTables,
  teamFormat,
  preserveOrder,
  randomFn,
}) {
  if (teamFormat === 'single') {
    return generateSingleRandomRound({ active, previousMatches, usableTables, preserveOrder, randomFn });
  }
  const ordered = sortBySeedOrByes(active, preserveOrder, randomFn);
  const playingCount = Math.min(usableTables.length * 4, Math.floor(ordered.length / 4) * 4);
  if (playingCount < 4) {
    throw new Error('Для генерации раунда нужно минимум 4 активных игрока');
  }
  const playing = ordered.slice(0, playingCount);
  const resting = ordered.slice(playingCount);
  const pairings = [];
  for (let i = 0; i < playing.length; i += 4) {
    pairings.push({
      tableNumber: usableTables[i / 4],
      team1: [playing[i].id, playing[i + 1].id],
      team2: [playing[i + 2].id, playing[i + 3].id],
    });
  }
  return {
    pairings,
    byePlayerIds: resting.map((p) => p.id),
    penalty: 0,
  };
}

/**
 * @param {{
 *   players: any[];
 *   previousMatches?: any[];
 *   tablesCount?: number;
 *   activeTables?: number[] | null;
 *   dypMode?: string;
 *   teamFormat?: string;
 *   roundRobinLoops?: number;
 *   roundNumber?: number;
 *   losLives?: number;
 *   useBuckets?: boolean;
 *   useRank?: boolean;
 *   usePosition?: boolean;
 *   preserveOrder?: boolean;
 *   randomFn?: () => number;
 * }} params
 */
export function generateDypRound({
  players,
  previousMatches = [],
  tablesCount = 2,
  activeTables = null,
  dypMode = 'monster',
  teamFormat = 'pairs',
  roundRobinLoops = 1,
  roundNumber = 1,
  losLives = 3,
  useBuckets = false,
  useRank = false,
  usePosition = false,
  preserveOrder = false,
  randomFn = Math.random,
}) {
  let active = players.filter((p) => p.isActive);

  if (dypMode === 'last_one_standing') {
    active = active.filter((p) => (p.livesLeft ?? losLives) > 0);
    if (active.length <= 1) {
      return { done: true, pairings: [], byePlayerIds: [], penalty: 0 };
    }
  }

  const minNeeded =
    teamFormat === 'single' || (dypMode === 'last_one_standing' && active.length <= 3) ? 2 : 4;
  if (active.length < minNeeded) {
    throw new Error(
      minNeeded === 2
        ? 'Для генерации раунда нужно минимум 2 активных игрока'
        : 'Для генерации раунда нужно минимум 4 активных игрока'
    );
  }

  const usableTables = Array.isArray(activeTables)
    ? activeTables
    : Array.from({ length: Math.max(1, tablesCount) }, (_, i) => i + 1);

  if (usableTables.length === 0) {
    throw new Error('Нет активных столов — включите хотя бы один стол');
  }

  if (dypMode === 'classic') {
    if (teamFormat === 'single') {
      return generateSingleRandomRound({
        active,
        previousMatches,
        usableTables,
        preserveOrder,
        randomFn,
      });
    }
    return generateClassicDypRound({
      active,
      previousMatches,
      usableTables,
      useBuckets,
      useRank,
      usePosition,
      randomFn,
    });
  }

  if (dypMode === 'random_dyp') {
    return generateRandomDypRound({
      active,
      previousMatches,
      usableTables,
      teamFormat,
      preserveOrder,
      randomFn,
    });
  }

  if (dypMode === 'round_robin') {
    return generateRoundRobinRound({
      active,
      previousMatches,
      usableTables,
      teamFormat,
      roundRobinLoops,
      roundNumber,
      useBuckets,
      useRank,
      usePosition,
      preserveOrder,
      randomFn,
    });
  }

  if (dypMode === 'swiss') {
    return generateSwissRound({
      active,
      previousMatches,
      usableTables,
      teamFormat,
      useBuckets,
      useRank,
      usePosition,
      preserveOrder,
      randomFn,
    });
  }

  if (dypMode === 'last_one_standing' && (teamFormat === 'single' || active.length <= 3)) {
    return generateSingleRandomRound({
      active,
      previousMatches,
      usableTables,
      preserveOrder,
      randomFn,
    });
  }

  if (teamFormat === 'single') {
    return generateSingleRandomRound({
      active,
      previousMatches,
      usableTables,
      preserveOrder,
      randomFn,
    });
  }

  const maxTables = usableTables.length;
  const playingCount = Math.min(maxTables * 4, Math.floor(active.length / 4) * 4);

  // Fair byes: players with fewest games played (and most byes on tie) play first
  const gamesMap = buildGamesPlayedMap(previousMatches);
  const shuffled = sortBySeedOrByes(active, preserveOrder, randomFn, gamesMap);

  const playing = shuffled.slice(0, playingCount);
  const resting = shuffled.slice(playingCount);
  const playingIds = playing.map((p) => p.id);
  const rolesMap = new Map(active.map((p) => [p.id, p.dypRole || null]));
  const { playerMetaMap, defaultRankLevel } =
    useRank || usePosition ? buildPlayerMetaMap(active) : { playerMetaMap: null, defaultRankLevel: 2.5 };

  const { partnerCount, opponentCount } = buildPenaltyMaps(previousMatches);
  const partnerWeight = dypMode === 'whist' ? 5000 : PARTNER_PENALTY;
  const opponentWeight = dypMode === 'whist' ? 1500 : OPPONENT_PENALTY;

  const calcWeightedPenalty = (order) => {
    if (dypMode !== 'whist') {
      return calcArrangementPenalty(order, partnerCount, opponentCount, rolesMap, useBuckets, {
        useRank,
        usePosition,
        playerMetaMap,
        defaultRankLevel,
      });
    }
    let total = 0;
    for (let i = 0; i < order.length; i += 4) {
      const a = order[i];
      const b = order[i + 1];
      const c = order[i + 2];
      const d = order[i + 3];
      total += (partnerCount.get(pairKey(a, b)) || 0) * partnerWeight;
      total += (partnerCount.get(pairKey(c, d)) || 0) * partnerWeight;
      if (useBuckets && rolesMap) {
        total += calcTeamBucketPenalty(a, b, rolesMap);
        total += calcTeamBucketPenalty(c, d, rolesMap);
      }
      if (usePosition && playerMetaMap) {
        total += calcTeamPositionPenalty(a, b, playerMetaMap);
        total += calcTeamPositionPenalty(c, d, playerMetaMap);
      }
      if (useRank && playerMetaMap) {
        total += calcMatchRankPenalty(a, b, c, d, playerMetaMap, defaultRankLevel);
      }
      total += (opponentCount.get(pairKey(a, c)) || 0) * opponentWeight;
      total += (opponentCount.get(pairKey(a, d)) || 0) * opponentWeight;
      total += (opponentCount.get(pairKey(b, c)) || 0) * opponentWeight;
      total += (opponentCount.get(pairKey(b, d)) || 0) * opponentWeight;
    }
    return total;
  };

  let bestOrder = [...playingIds];
  let bestPenalty = calcWeightedPenalty(bestOrder);

  if (!preserveOrder) {
    const iterations = playingIds.length <= 8 ? 350 : 900;
    for (let iter = 0; iter < iterations; iter++) {
      const candidate = shuffleInPlace([...playingIds], randomFn);
      const penalty = calcWeightedPenalty(candidate);
      if (penalty < bestPenalty) {
        bestPenalty = penalty;
        bestOrder = candidate;
        if (bestPenalty === 0) break;
      }
    }

    // Local 2-opt swap refinement if penalty is still > 0
    if (bestPenalty > 0 && bestOrder.length > 4) {
      let improved = true;
      let passes = 0;
      while (improved && passes < 5) {
        improved = false;
        passes++;
        for (let i = 0; i < bestOrder.length; i++) {
          for (let j = i + 1; j < bestOrder.length; j++) {
            if (Math.floor(i / 4) === Math.floor(j / 4) && Math.floor(i / 2) === Math.floor(j / 2)) {
              continue;
            }
            [bestOrder[i], bestOrder[j]] = [bestOrder[j], bestOrder[i]];
            const p = calcWeightedPenalty(bestOrder);
            if (p < bestPenalty) {
              bestPenalty = p;
              improved = true;
            } else {
              [bestOrder[i], bestOrder[j]] = [bestOrder[j], bestOrder[i]];
            }
          }
        }
      }
    }
  }

  const pairings = [];
  for (let i = 0; i < bestOrder.length; i += 4) {
    pairings.push({
      tableNumber: usableTables[i / 4],
      team1: [bestOrder[i], bestOrder[i + 1]],
      team2: [bestOrder[i + 2], bestOrder[i + 3]],
    });
  }

  return {
    pairings,
    byePlayerIds: resting.map((p) => p.id),
    penalty: bestPenalty,
  };
}
