import { db } from 'sdk';
import { inArray } from 'sdk/db';
import { venues } from '../schema.js';
import { DEFAULT_UTC_OFFSET_MIN, getCityUtcOffsetMin } from './cityTimezone.js';

/**
 * Смещение UTC (мин) по списку venueId: venueId -> offset.
 * @param {Array<number | null | undefined>} venueIds
 * @returns {Promise<Map<number, number>>}
 */
export async function loadVenueOffsets(venueIds) {
  const ids = Array.from(new Set((venueIds || []).map(Number).filter((n) => Number.isFinite(n) && n > 0)));
  const map = new Map();
  if (ids.length === 0) return map;
  const rows = await db.select({ id: venues.id, city: venues.city }).from(venues).where(inArray(venues.id, ids)).all();
  for (const r of rows) map.set(Number(r.id), getCityUtcOffsetMin(r.city));
  return map;
}

/** @returns {Promise<number>} */
export async function getVenueOffset(venueId) {
  const map = await loadVenueOffsets([venueId]);
  return map.get(Number(venueId)) ?? DEFAULT_UTC_OFFSET_MIN;
}

/**
 * «Стенное» время города: сдвинутая дата, читать через getUTC*.
 * @param {number | Date} value
 * @param {number} offsetMin
 */
export function shiftToOffset(value, offsetMin) {
  const ms = value instanceof Date ? value.getTime() : Number(value);
  return new Date(ms + (Number.isFinite(offsetMin) ? offsetMin : DEFAULT_UTC_OFFSET_MIN) * 60000);
}
