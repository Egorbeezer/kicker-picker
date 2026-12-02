import {
  MISSING_POSITION_PENALTY,
  OPPONENT_PENALTY,
  PARTNER_PENALTY,
  PARTIAL_BUCKET_PENALTY,
  RANK_LEVEL_MAP,
  RANK_MATCH_DIFF_PENALTY,
  SAME_BUCKET_PENALTY,
  SAME_POSITION_PENALTY,
  UNIVERSAL_PAIR_PENALTY,
  pairKey,
  shuffleInPlace,
} from './config.js';

export function buildPenaltyMaps(previousMatches) {
  const partnerCount = new Map();
  const opponentCount = new Map();

  const inc = (map, a, b) => {
    if (!a || !b || a === b) return;
    const key = pairKey(a, b);
    map.set(key, (map.get(key) || 0) + 1);
  };

  for (const m of previousMatches) {
    if (m.status === 'CANCELLED') continue;
    if (m.stage && m.stage !== 'QUALIFICATION') continue;
    const t1 = [m.team1Player1Id, m.team1Player2Id].filter(Boolean);
    const t2 = [m.team2Player1Id, m.team2Player2Id].filter(Boolean);

    if (t1.length === 2) inc(partnerCount, t1[0], t1[1]);
    if (t2.length === 2) inc(partnerCount, t2[0], t2[1]);

    for (const p1 of t1) {
      for (const p2 of t2) {
        inc(opponentCount, p1, p2);
      }
    }
  }

  return { partnerCount, opponentCount };
}

export function calcTeamBucketPenalty(id1, id2, rolesMap) {
  const r1 = rolesMap.get(id1) || null;
  const r2 = rolesMap.get(id2) || null;
  if (r1 && r2) {
    return r1 === r2 ? SAME_BUCKET_PENALTY : 0;
  }
  if (r1 || r2) {
    return PARTIAL_BUCKET_PENALTY;
  }
  return 0;
}

export function buildPlayerMetaMap(players = []) {
  const map = new Map();
  const levels = [];
  for (const p of players) {
    const rankLevel = p?.playerRank ? (RANK_LEVEL_MAP[p.playerRank] ?? null) : null;
    if (rankLevel !== null) levels.push(rankLevel);
    map.set(p.id, {
      rankLevel,
      position: p?.playerPosition || null,
    });
  }
  const defaultRankLevel =
    levels.length > 0 ? levels.reduce((sum, v) => sum + v, 0) / levels.length : 2.5;
  return { playerMetaMap: map, defaultRankLevel };
}

export function calcTeamPositionPenalty(id1, id2, playerMetaMap) {
  if (!playerMetaMap) return 0;
  const pos1 = playerMetaMap.get(id1)?.position || null;
  const pos2 = playerMetaMap.get(id2)?.position || null;
  if (!pos1 && !pos2) return 0;
  if (!pos1 || !pos2) {
    return pos1 === 'universal' || pos2 === 'universal' ? 0 : MISSING_POSITION_PENALTY;
  }
  if (pos1 === 'universal' && pos2 === 'universal') return UNIVERSAL_PAIR_PENALTY;
  if (pos1 === 'universal' || pos2 === 'universal') return 0;
  return pos1 === pos2 ? SAME_POSITION_PENALTY : 0;
}

export function calcMatchRankPenalty(a, b, c, d, playerMetaMap, defaultRankLevel = 2.5) {
  if (!playerMetaMap) return 0;
  const getLvl = (id) => {
    const lvl = playerMetaMap.get(id)?.rankLevel;
    return lvl !== null && lvl !== undefined ? lvl : defaultRankLevel;
  };
  const team1Sum = getLvl(a) + getLvl(b);
  const team2Sum = getLvl(c) + getLvl(d);
  return Math.abs(team1Sum - team2Sum) * RANK_MATCH_DIFF_PENALTY;
}

/**
 * @param {any[]} order
 * @param {Map<any, any>} partnerCount
 * @param {Map<any, any>} opponentCount
 * @param {Map<any, any> | null} [rolesMap]
 * @param {boolean} [useBuckets]
 * @param {{ useRank?: boolean; usePosition?: boolean; playerMetaMap?: Map<any, any> | null; defaultRankLevel?: number }} [metaOptions]
 */
export function calcArrangementPenalty(
  order,
  partnerCount,
  opponentCount,
  rolesMap = null,
  useBuckets = false,
  metaOptions = {}
) {
  const {
    useRank = false,
    usePosition = false,
    playerMetaMap = null,
    defaultRankLevel = 2.5,
  } = metaOptions || {};

  let total = 0;
  for (let i = 0; i < order.length; i += 4) {
    const a = order[i];
    const b = order[i + 1];
    const c = order[i + 2];
    const d = order[i + 3];

    total += (partnerCount.get(pairKey(a, b)) || 0) * PARTNER_PENALTY;
    total += (partnerCount.get(pairKey(c, d)) || 0) * PARTNER_PENALTY;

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

    total += (opponentCount.get(pairKey(a, c)) || 0) * OPPONENT_PENALTY;
    total += (opponentCount.get(pairKey(a, d)) || 0) * OPPONENT_PENALTY;
    total += (opponentCount.get(pairKey(b, c)) || 0) * OPPONENT_PENALTY;
    total += (opponentCount.get(pairKey(b, d)) || 0) * OPPONENT_PENALTY;
  }
  return total;
}

export function pairRemainingPlayers(list, useBuckets, randomFn, options = {}) {
  const { useRank = false, usePosition = false } = options || {};
  const shuffled = shuffleInPlace([...list], randomFn);

  if (usePosition) {
    const forwards = shuffled.filter((p) => p.playerPosition === 'forward');
    const defenders = shuffled.filter((p) => p.playerPosition === 'defender');
    const universals = shuffled.filter((p) => p.playerPosition === 'universal');
    const unknown = shuffled.filter(
      (p) => !['forward', 'defender', 'universal'].includes(p.playerPosition)
    );

    const { defaultRankLevel } = buildPlayerMetaMap(shuffled);
    const getLvl = (p) =>
      p?.playerRank && RANK_LEVEL_MAP[p.playerRank] !== null && RANK_LEVEL_MAP[p.playerRank] !== undefined
        ? RANK_LEVEL_MAP[p.playerRank]
        : defaultRankLevel;

    if (useRank) {
      forwards.sort((a, b) => getLvl(b) - getLvl(a));
      defenders.sort((a, b) => getLvl(a) - getLvl(b)); // top forward + lower defender for balanced teams
    }

    const teams = [];
    while (forwards.length > 0 && defenders.length > 0) {
      teams.push([forwards.pop(), defenders.pop()]);
    }
    const singleSide = [...forwards, ...defenders];
    while (singleSide.length > 0 && universals.length > 0) {
      teams.push([singleSide.pop(), universals.pop()]);
    }
    const pool = [...singleSide, ...universals, ...unknown];
    if (useRank && pool.length >= 2) {
      pool.sort((a, b) => getLvl(b) - getLvl(a));
      while (pool.length >= 2) {
        teams.push([pool.shift(), pool.pop()]);
      }
    } else {
      for (let i = 0; i + 1 < pool.length; i += 2) {
        teams.push([pool[i], pool[i + 1]]);
      }
      if (pool.length % 2 === 1) {
        return { teams, leftover: pool[pool.length - 1] };
      }
      return { teams, leftover: null };
    }
    return { teams, leftover: pool.length === 1 ? pool[0] : null };
  }

  if (useRank) {
    const { defaultRankLevel } = buildPlayerMetaMap(shuffled);
    const getLvl = (p) =>
      p?.playerRank && RANK_LEVEL_MAP[p.playerRank] !== null && RANK_LEVEL_MAP[p.playerRank] !== undefined
        ? RANK_LEVEL_MAP[p.playerRank]
        : defaultRankLevel;
    const sorted = [...shuffled].sort((a, b) => getLvl(b) - getLvl(a));
    const teams = [];
    while (sorted.length >= 2) {
      teams.push([sorted.shift(), sorted.pop()]);
    }
    return {
      teams,
      leftover: sorted.length === 1 ? sorted[0] : null,
    };
  }

  if (!useBuckets) {
    const teams = [];
    for (let i = 0; i + 1 < shuffled.length; i += 2) {
      teams.push([shuffled[i], shuffled[i + 1]]);
    }
    return {
      teams,
      leftover: shuffled.length % 2 === 1 ? shuffled[shuffled.length - 1] : null,
    };
  }

  const bucketA = shuffled.filter((p) => p.dypRole === 'A');
  const bucketB = shuffled.filter((p) => p.dypRole === 'B');
  const neutral = shuffled.filter((p) => p.dypRole !== 'A' && p.dypRole !== 'B');
  const teams = [];

  while (bucketA.length > 0 && bucketB.length > 0) {
    teams.push([bucketA.pop(), bucketB.pop()]);
  }
  const restWithPreferred = [...bucketA, ...bucketB];
  while (restWithPreferred.length > 0 && neutral.length > 0) {
    teams.push([restWithPreferred.pop(), neutral.pop()]);
  }
  const pool = [...restWithPreferred, ...neutral];
  for (let i = 0; i + 1 < pool.length; i += 2) {
    teams.push([pool[i], pool[i + 1]]);
  }
  return {
    teams,
    leftover: pool.length % 2 === 1 ? pool[pool.length - 1] : null,
  };
}
