import { db, fetch, EndpointError } from 'sdk';
import { and, eq, sql } from 'sdk/db';
import { apiUsage } from '../schema.js';
import { YANDEX_GEOSUGGEST_KEY } from '../lib/config.js';

const SERVICE_NAME = 'yandex_geosuggest';
const DAILY_LIMIT = 850; // Жёсткий стоп до лимита тарифа (1000/сутки), чтобы не словить блокировку
const CACHE_TTL_MS = 5 * 60 * 1000;
const USER_MIN_INTERVAL_MS = 400;
const USER_HOURLY_LIMIT = 40;

const searchCache = new Map();
const userRateMap = new Map();

function getTodayKey() {
  return new Date().toISOString().slice(0, 10);
}

function checkUserRateLimit(userId) {
  const now = Date.now();
  const entry = userRateMap.get(userId) || { lastAt: 0, hourStart: now, count: 0 };
  if (now - entry.lastAt < USER_MIN_INTERVAL_MS) {
    return false;
  }
  if (now - entry.hourStart > 60 * 60 * 1000) {
    entry.hourStart = now;
    entry.count = 0;
  }
  if (entry.count >= USER_HOURLY_LIMIT) {
    return false;
  }
  entry.lastAt = now;
  entry.count += 1;
  if (userRateMap.size > 500) {
    userRateMap.clear();
  }
  userRateMap.set(userId, entry);
  return true;
}

export default async function (input, ctx) {
  const tgUser = ctx.initData?.user;
  if (!tgUser?.id) throw new EndpointError('Необходима авторизация', { code: 'UNAUTHORIZED' });

  const city = String(input?.city || '').trim().slice(0, 60);
  const query = String(input?.query || '').trim().slice(0, 80);
  const mode = input?.mode === 'address' ? 'address' : 'biz';
  const minLen = mode === 'address' ? 4 : 3;

  if (query.length < minLen) {
    return { results: [] };
  }

  if (!YANDEX_GEOSUGGEST_KEY || YANDEX_GEOSUGGEST_KEY.startsWith('__')) {
    return { results: [], unavailable: true, reason: 'NO_KEY' };
  }

  const cacheKey = `${mode}::${city.toLowerCase()}::${query.toLowerCase()}`;
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return { results: cached.items, cached: true };
  }

  if (!checkUserRateLimit(Number(tgUser.id))) {
    return { results: [], rateLimited: true };
  }

  const dayKey = getTodayKey();
  const usageRow = await db
    .select()
    .from(apiUsage)
    .where(and(eq(apiUsage.service, SERVICE_NAME), eq(apiUsage.dayKey, dayKey)))
    .get();

  const currentCount = Number(usageRow?.count || 0);
  if (currentCount >= DAILY_LIMIT) {
    return { results: [], limitReached: true };
  }

  if (usageRow) {
    await db
      .update(apiUsage)
      .set({
        count: sql`${apiUsage.count} + 1`,
        updatedAt: Math.floor(Date.now() / 1000),
      })
      .where(and(eq(apiUsage.id, usageRow.id), sql`${apiUsage.count} < ${DAILY_LIMIT}`));
  } else {
    try {
      await db.insert(apiUsage).values({
        service: SERVICE_NAME,
        dayKey,
        count: 1,
      });
    } catch {
      await db
        .update(apiUsage)
        .set({
          count: sql`${apiUsage.count} + 1`,
          updatedAt: Math.floor(Date.now() / 1000),
        })
        .where(and(eq(apiUsage.service, SERVICE_NAME), eq(apiUsage.dayKey, dayKey)));
    }
  }

  const searchText = city ? `${city}, ${query}` : query;
  const queryString = [
    `apikey=${encodeURIComponent(YANDEX_GEOSUGGEST_KEY)}`,
    `text=${encodeURIComponent(searchText)}`,
    `types=${mode === 'address' ? 'geo' : 'biz'}`,
    'lang=ru_RU',
    `results=${mode === 'address' ? '5' : '7'}`,
    'print_address=1',
    'attrs=uri',
  ].join('&');

  try {
    const res = await fetch(`https://suggest-maps.yandex.ru/v1/suggest?${queryString}`);
    if (!res.ok) {
      if (res.status === 429 || res.status === 403) {
        return { results: [], limitReached: true, reason: `HTTP_${res.status}` };
      }
      return { results: [], unavailable: true, reason: `HTTP_${res.status}` };
    }
    const data = await res.json();
    const items = (Array.isArray(data?.results) ? data.results : [])
      .map((r) => {
        const title = String(r?.title?.text || '').trim();
        const formattedAddress = String(
          r?.address?.formatted_address || r?.subtitle?.text || ''
        ).trim();
        const address = mode === 'address' ? formattedAddress || title : formattedAddress;
        const uri = typeof r?.uri === 'string' ? r.uri : null;
        return { title, address, uri };
      })
      .filter((item) => item.title.length > 0);

    if (searchCache.size >= 120) {
      const oldestKey = searchCache.keys().next().value;
      if (oldestKey !== undefined) searchCache.delete(oldestKey);
    }
    searchCache.set(cacheKey, { ts: Date.now(), items });

    return {
      results: items,
      remainingToday: Math.max(0, DAILY_LIMIT - (currentCount + 1)),
    };
  } catch {
    return { results: [], unavailable: true, reason: 'FETCH_ERROR' };
  }
}
