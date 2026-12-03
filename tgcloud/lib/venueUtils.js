const GENERIC_VENUE_WORDS = new Set([
  'бар',
  'гастробар',
  'паб',
  'клуб',
  'кофейня',
  'ресторан',
  'бильярдная',
  'лаунж',
  'кафе',
  'pub',
  'bar',
  'club',
  'lounge',
  'gastrobar',
  'restobar',
]);

const ADDRESS_ABBREVIATIONS = {
  улица: 'ул',
  проспект: 'пр',
  просп: 'пр',
  'пр-т': 'пр',
  набережная: 'наб',
  переулок: 'пер',
  бульвар: 'бул',
  'б-р': 'бул',
  метро: 'м',
  корпус: 'к',
  корп: 'к',
  литера: 'лит',
  строение: 'стр',
};

const ADDRESS_DROP_TOKENS = new Set(['дом', 'д', 'г', 'город', 'россия']);

export function normalizeCityName(city) {
  return String(city || '')
    .trim()
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\s+/g, ' ');
}

export function normalizeVenueName(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[«»"'„“”`]/g, ' ')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractVenueCoreName(name) {
  const clean = normalizeVenueName(name);
  if (!clean) return '';
  const tokens = clean.split(' ').filter(Boolean);
  const filtered = tokens.filter((t) => !GENERIC_VENUE_WORDS.has(t));
  if (filtered.length === 0) return clean;
  const joined = filtered.join(' ');
  return joined.length >= 3 ? joined : clean;
}

export function normalizeVenueAddress(address) {
  const raw = String(address || '')
    .trim()
    .toLowerCase()
    .replace(/ё/g, 'е');
  if (!raw) return '';

  // Remove leading city prefix if present (e.g. "Санкт-Петербург, ..." or "Москва, ...")
  const withoutCity = raw.replace(/^(санкт-петербург|спб|москва|мск)\s*,\s*/i, '');

  // Ignore auxiliary notes after middle dot like "· есть бильярд"
  const mainPart = withoutCity.split('·')[0].trim();

  const tokens = mainPart
    .replace(/[«»"'„“”().,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((t) => ADDRESS_ABBREVIATIONS[t] || t)
    .filter((t) => !ADDRESS_DROP_TOKENS.has(t));

  if (tokens.length === 0) return '';
  return [...tokens].sort().join(' ');
}

export function isSameVenueAddress(addressA, addressB) {
  const normA = normalizeVenueAddress(addressA);
  const normB = normalizeVenueAddress(addressB);
  if (!normA || !normB) return false;
  return normA === normB;
}

function hasDifferentBranchSuffix(nameA, nameB) {
  const matchA = String(nameA || '').match(/\(([^)]+)\)/);
  const matchB = String(nameB || '').match(/\(([^)]+)\)/);
  if (!matchA || !matchB) return false;
  return normalizeVenueName(matchA[1]) !== normalizeVenueName(matchB[1]);
}

export function isSimilarVenueName(nameA, nameB, addressA = '', addressB = '') {
  const cleanA = normalizeVenueName(nameA);
  const cleanB = normalizeVenueName(nameB);
  if (!cleanA || !cleanB) return false;
  if (cleanA === cleanB) return true;

  if (hasDifferentBranchSuffix(nameA, nameB)) return false;

  const normAddrA = normalizeVenueAddress(addressA);
  const normAddrB = normalizeVenueAddress(addressB);
  if (normAddrA && normAddrB && normAddrA !== normAddrB) {
    // Different addresses and different full names -> likely different branches
    return false;
  }

  const coreA = extractVenueCoreName(nameA);
  const coreB = extractVenueCoreName(nameB);
  if (coreA && coreB && coreA === coreB) return true;

  if (coreA.length >= 4 && coreB.length >= 4) {
    if (coreA.includes(coreB) || coreB.includes(coreA)) return true;
  }

  return false;
}
