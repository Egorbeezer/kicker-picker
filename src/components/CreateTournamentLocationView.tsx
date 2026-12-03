import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Loader2, MapPin, Plus, Search, X } from 'lucide-react';
import { apiClient } from '../api/client';
import { RUSSIAN_CITIES } from '../data/russianCities';
import { KICKER_TABLE_BRANDS } from '../data/tableBrands';
import type { PlaceSuggestion, Venue } from '../types';
import { haptic } from '../utils/telegram';
import { Modal } from './Modal';

function getTablesWord(count: number): string {
  if (count === 1) return 'стол';
  if (count >= 2 && count <= 4) return 'стола';
  return 'столов';
}

interface Props {
  venues: Venue[];
  selectedVenue: Venue | null;
  onSelectVenue: (venue: Venue | null) => void;
  onCreateVenue: (payload: {
    city: string;
    name: string;
    address?: string | null;
    yandexUri?: string | null;
    tablesCount?: number | null;
    tableBrands?: string[] | null;
    tableBrandCounts?: Record<string, number> | null;
  }) => Promise<Venue | null>;
}

/** Экран выбора города и места (бара/клуба) при создании турнира. */
export const CreateTournamentLocationView: React.FC<Props> = ({
  venues,
  selectedVenue,
  onSelectVenue,
  onCreateVenue,
}) => {
  const [cityQuery, setCityQuery] = useState(selectedVenue?.city || '');
  const [selectedCity, setSelectedCity] = useState(selectedVenue?.city || '');

  const [addOpen, setAddOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [searchingYandex, setSearchingYandex] = useState(false);
  const [yandexStatus, setYandexStatus] = useState<
    'idle' | 'not_found' | 'limit_reached' | 'rate_limited' | 'error'
  >('idle');
  const [placeName, setPlaceName] = useState('');
  const [nameEditedManually, setNameEditedManually] = useState(false);
  const [placeAddress, setPlaceAddress] = useState('');
  const [addressEditedManually, setAddressEditedManually] = useState(false);
  const [addressSuggestions, setAddressSuggestions] = useState<PlaceSuggestion[]>([]);
  const [searchingAddress, setSearchingAddress] = useState(false);
  const [placeUri, setPlaceUri] = useState<string | null>(null);
  const [brandCounts, setBrandCounts] = useState<Record<string, number>>({});
  const [savingPlace, setSavingPlace] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const clientCacheRef = useRef<Map<string, PlaceSuggestion[]>>(new Map());

  const cityOptions = useMemo(() => {
    const cityStats = new Map<string, { label: string; score: number }>();
    for (const v of venues) {
      const c = String(v.city || '').trim();
      const key = c.toLowerCase();
      if (!c) continue;
      const prev = cityStats.get(key);
      const weight = (v.tournamentsCount || 0) + 1;
      if (prev) {
        prev.score += weight;
      } else {
        cityStats.set(key, { label: c, score: weight });
      }
    }

    const sortedSavedCities = Array.from(cityStats.values())
      .sort((a, b) => b.score - a.score || a.label.localeCompare(b.label, 'ru'))
      .map((x) => x.label);

    const seen = new Set<string>(sortedSavedCities.map((c) => c.toLowerCase()));
    const list = [...sortedSavedCities];
    for (const c of RUSSIAN_CITIES) {
      const key = c.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        list.push(c);
      }
    }
    const q = cityQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((c) => c.toLowerCase().includes(q));
  }, [venues, cityQuery]);

  const activeCity = selectedCity.trim() || cityQuery.trim();

  const venuesInCity = useMemo(() => {
    if (!activeCity) return [];
    const key = activeCity.toLowerCase();
    return venues
      .filter((v) => String(v.city || '').trim().toLowerCase() === key)
      .sort(
        (a, b) =>
          (b.tournamentsCount || 0) - (a.tournamentsCount || 0) ||
          String(a.name || '').localeCompare(String(b.name || ''), 'ru')
      );
  }, [venues, activeCity]);

  useEffect(() => {
    if (!addOpen || !nameEditedManually || yandexStatus === 'limit_reached') return;
    const q = placeName.trim();
    if (q.length < 3) {
      setSuggestions([]);
      setSearchingYandex(false);
      setYandexStatus('idle');
      return;
    }

    const cacheKey = `biz::${activeCity.toLowerCase()}::${q.toLowerCase()}`;
    const cached = clientCacheRef.current.get(cacheKey);
    if (cached) {
      setSuggestions(cached);
      setSearchingYandex(false);
      setYandexStatus(cached.length === 0 ? 'not_found' : 'idle');
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearchingYandex(true);
      setYandexStatus('idle');
      try {
        const res = await apiClient.searchVenues({ city: activeCity, query: q, mode: 'biz' });
        if (cancelled) return;
        const items = Array.isArray(res?.results) ? res.results : [];
        if (res?.limitReached) {
          setSuggestions([]);
          setYandexStatus('limit_reached');
        } else if (res?.rateLimited) {
          setSuggestions([]);
          setYandexStatus('rate_limited');
        } else if (res?.unavailable) {
          setSuggestions([]);
          setYandexStatus('error');
        } else {
          clientCacheRef.current.set(cacheKey, items);
          setSuggestions(items);
          setYandexStatus(items.length === 0 ? 'not_found' : 'idle');
        }
      } catch {
        if (!cancelled) {
          setSuggestions([]);
          setYandexStatus('error');
        }
      } finally {
        if (!cancelled) setSearchingYandex(false);
      }
    }, 500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [addOpen, nameEditedManually, placeName, activeCity, yandexStatus]);

  useEffect(() => {
    if (!addOpen || !addressEditedManually || yandexStatus === 'limit_reached') return;
    const q = placeAddress.trim();
    if (q.length < 4) {
      setAddressSuggestions([]);
      setSearchingAddress(false);
      return;
    }

    const cacheKey = `address::${activeCity.toLowerCase()}::${q.toLowerCase()}`;
    const cached = clientCacheRef.current.get(cacheKey);
    if (cached) {
      setAddressSuggestions(cached);
      setSearchingAddress(false);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearchingAddress(true);
      try {
        const res = await apiClient.searchVenues({ city: activeCity, query: q, mode: 'address' });
        if (cancelled) return;
        if (res?.limitReached) {
          setAddressSuggestions([]);
          setYandexStatus('limit_reached');
        } else if (!res?.unavailable && !res?.rateLimited) {
          const items = Array.isArray(res?.results) ? res.results : [];
          clientCacheRef.current.set(cacheKey, items);
          setAddressSuggestions(items);
        }
      } catch {
        if (!cancelled) setAddressSuggestions([]);
      } finally {
        if (!cancelled) setSearchingAddress(false);
      }
    }, 600);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [addOpen, addressEditedManually, placeAddress, activeCity, yandexStatus]);

  const openAddModal = () => {
    haptic('light');
    setSuggestions([]);
    setYandexStatus('idle');
    setPlaceName('');
    setNameEditedManually(false);
    setPlaceAddress('');
    setAddressEditedManually(false);
    setAddressSuggestions([]);
    setPlaceUri(null);
    setBrandCounts({});
    setSaveError(null);
    setAddOpen(true);
  };

  const toggleBrand = (brand: string) => {
    haptic('light');
    setBrandCounts((prev) => {
      if (prev[brand]) {
        const next = { ...prev };
        delete next[brand];
        return next;
      }
      return { ...prev, [brand]: 1 };
    });
  };

  const changeBrandCount = (brand: string, delta: number) => {
    haptic('light');
    setBrandCounts((prev) => {
      const current = prev[brand] || 1;
      const nextCount = Math.max(1, Math.min(20, current + delta));
      return { ...prev, [brand]: nextCount };
    });
  };

  const handleSelectSuggestion = (item: PlaceSuggestion) => {
    haptic('light');
    setPlaceName(item.title);
    setNameEditedManually(false);
    setPlaceAddress(item.address);
    setAddressEditedManually(false);
    setAddressSuggestions([]);
    setPlaceUri(item.uri);
    setSuggestions([]);
    setYandexStatus('idle');
  };

  const handleSelectAddressSuggestion = (item: PlaceSuggestion) => {
    haptic('light');
    setPlaceAddress(item.address || item.title);
    setAddressEditedManually(false);
    setAddressSuggestions([]);
    if (!placeUri && item.uri) setPlaceUri(item.uri);
  };

  const handleSavePlace = async () => {
    const city = activeCity.trim();
    const name = placeName.trim();
    if (!city || !name) {
      setSaveError('Укажите название места');
      return;
    }
    haptic('light');
    setSavingPlace(true);
    setSaveError(null);
    const brandEntries = Object.entries(brandCounts).filter(([, c]) => c > 0);
    const totalTables = brandEntries.reduce((sum, [, c]) => sum + c, 0);
    try {
      const created = await onCreateVenue({
        city,
        name,
        address: placeAddress.trim() || null,
        yandexUri: placeUri,
        tablesCount: totalTables > 0 ? Math.min(20, totalTables) : null,
        tableBrands: brandEntries.length > 0 ? brandEntries.map(([b]) => b) : null,
        tableBrandCounts: brandEntries.length > 0 ? brandCounts : null,
      });
      if (created) {
        setAddOpen(false);
        onSelectVenue(created);
      }
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Не удалось сохранить место');
    } finally {
      setSavingPlace(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="flex-1 overflow-y-auto px-3.5 py-4 space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[var(--text)]">Город и место</h2>
            {selectedVenue && (
              <span className="text-xs font-semibold text-[var(--accent)] truncate max-w-[180px]">
                {selectedVenue.name}
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            База постоянных игроков и составов сохраняется отдельно для каждого места.
          </p>
        </div>

        <div className="bg-[var(--bg-2)] border border-[var(--border)] rounded-2xl p-3 space-y-2.5">
          <label className="block text-xs font-semibold text-[var(--muted)]">Город</label>
          <div className="relative">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)] pointer-events-none"
            />
            <input
              type="text"
              value={cityQuery}
              onChange={(e) => {
                setCityQuery(e.target.value);
                setSelectedCity(e.target.value);
              }}
              placeholder="Введите или выберите город"
              className="w-full h-10 pl-9 pr-8 rounded-xl bg-[var(--bg-3)] border border-[var(--border)] text-sm text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)]"
            />
            {cityQuery && (
              <button
                type="button"
                onClick={() => {
                  haptic('light');
                  setCityQuery('');
                  setSelectedCity('');
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)]"
                aria-label="Очистить город"
              >
                <X size={15} />
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {cityOptions.slice(0, 10).map((city) => {
              const isSelected = activeCity.toLowerCase() === city.toLowerCase();
              return (
                <button
                  key={city}
                  type="button"
                  onClick={() => {
                    haptic('light');
                    setCityQuery(city);
                    setSelectedCity(city);
                  }}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                    isSelected
                      ? 'bg-[var(--accent)] text-[var(--on-accent)] border-[var(--accent)]'
                      : 'bg-[var(--bg-3)] text-[var(--text)] border-[var(--border)]'
                  }`}
                >
                  {city}
                </button>
              );
            })}
          </div>
        </div>

        {activeCity && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--muted)]">
                Места в г. {activeCity}
              </span>
              <button
                type="button"
                onClick={openAddModal}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--accent)] text-[var(--on-accent)] text-xs font-bold active:scale-95 transition-transform"
              >
                <Plus size={14} />
                Добавить место
              </button>
            </div>

            {venuesInCity.length > 0 ? (
              <div className="space-y-2">
                {venuesInCity.map((venue) => {
                  const isCurrent = selectedVenue?.id === venue.id;
                  return (
                    <button
                      key={venue.id}
                      type="button"
                      onClick={() => {
                        haptic('light');
                        onSelectVenue(venue);
                      }}
                      className={`w-full text-left bg-[var(--bg-2)] rounded-2xl p-3.5 border active:scale-[0.99] transition-transform flex items-center justify-between gap-3 ${
                        isCurrent ? 'border-[var(--accent)]' : 'border-[var(--border)]'
                      }`}
                    >
                      <div className="min-w-0 flex items-start gap-2.5">
                        <div className="w-8 h-8 rounded-xl bg-[var(--bg-3)] border border-[var(--border)] inline-flex items-center justify-center text-[var(--accent)] shrink-0 mt-0.5">
                          <MapPin size={15} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[var(--text)] truncate">
                            {venue.name}
                          </div>
                          {venue.address && (
                            <div className="text-xs text-[var(--muted)] line-clamp-2 leading-snug mt-0.5">
                              {venue.address}
                            </div>
                          )}
                          {(venue.tablesCount ||
                            (venue.tableBrands && venue.tableBrands.length > 0) ||
                            (venue.tableBrandCounts &&
                              Object.keys(venue.tableBrandCounts).length > 0)) && (
                            <div className="text-[11px] text-[var(--muted)] truncate mt-0.5">
                              {venue.tableBrandCounts &&
                              Object.keys(venue.tableBrandCounts).length > 0
                                ? Object.entries(venue.tableBrandCounts)
                                    .map(([brand, count]) => `${count} ${brand}`)
                                    .join(', ')
                                : [
                                    venue.tablesCount
                                      ? `${venue.tablesCount} ${getTablesWord(venue.tablesCount)}`
                                      : null,
                                    venue.tableBrands && venue.tableBrands.length > 0
                                      ? venue.tableBrands.join(', ')
                                      : null,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                            </div>
                          )}
                        </div>
                      </div>
                      <ChevronRight size={18} className="text-[var(--muted)] shrink-0" />
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="bg-[var(--bg-2)] border border-[var(--border)] rounded-2xl p-4 text-center">
                <p className="text-xs text-[var(--muted)]">
                  В этом городе пока нет сохранённых мест.
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="shrink-0 bg-[var(--bg)] border-t border-[var(--border)] px-3.5 pt-3 pb-[calc(28px+max(env(safe-area-inset-bottom,0px),var(--tg-inset-bottom,0px)))]">
        <button
          type="button"
          onClick={() => {
            haptic('light');
            onSelectVenue(null);
          }}
          className="w-full py-3 rounded-full bg-[var(--bg-3)] text-sm font-semibold text-[var(--text)] inline-flex items-center justify-center active:scale-[0.98] transition-transform"
        >
          Пропустить (без места)
        </button>
      </div>

      {addOpen && (
        <Modal
          onClose={() => {
            if (!savingPlace) setAddOpen(false);
          }}
          title={`Новое место · ${activeCity}`}
          swipeToClose={false}
        >
        <div className="space-y-3">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[var(--muted)]">
              Название места
            </label>
            <div className="relative">
              <input
                type="text"
                value={placeName}
                onChange={(e) => {
                  setPlaceName(e.target.value);
                  setNameEditedManually(true);
                }}
                placeholder="Например: Бар Дружба"
                maxLength={80}
                className="w-full h-10 px-3 pr-8 rounded-xl bg-[var(--bg-3)] border border-[var(--border)] text-sm text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)]"
              />
              {searchingYandex && (
                <Loader2
                  size={15}
                  className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-[var(--accent)]"
                />
              )}
            </div>

            {suggestions.length > 0 && (
              <div className="bg-[var(--bg-3)] border border-[var(--border)] rounded-xl divide-y divide-[var(--border)] max-h-48 overflow-y-auto">
                {suggestions.map((item, idx) => (
                  <button
                    key={`${item.title}-${idx}`}
                    type="button"
                    onClick={() => handleSelectSuggestion(item)}
                    className="w-full text-left px-3 py-2 hover:bg-[var(--bg-2)] transition-colors"
                  >
                    <div className="text-xs font-bold text-[var(--text)] truncate">
                      {item.title}
                    </div>
                    {item.address && (
                      <div className="text-[11px] text-[var(--muted)] truncate mt-0.5">
                        {item.address}
                      </div>
                    )}
                  </button>
                ))}
              </div>
            )}

            {yandexStatus === 'limit_reached' && (
              <p className="text-[11px] text-[var(--muted)]">
                Дневной лимит подсказок Яндекс Карт исчерпан — заполните название и адрес вручную.
              </p>
            )}

            {yandexStatus === 'not_found' && (
              <p className="text-[11px] text-[var(--muted)]">
                На Яндекс Картах не найдено — можно сохранить с введённым названием и адресом.
              </p>
            )}

            {yandexStatus === 'rate_limited' && (
              <p className="text-[11px] text-[var(--muted)]">
                Слишком частые запросы. Подождите пару секунд или введите адрес вручную.
              </p>
            )}

            {yandexStatus === 'error' && (
              <p className="text-[11px] text-[var(--muted)]">
                Подсказки Яндекс Карт временно недоступны — введите данные вручную.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[var(--muted)]">
              Адрес (необязательно)
            </label>
            <div className="relative">
              <input
                type="text"
                value={placeAddress}
                onChange={(e) => {
                  setPlaceAddress(e.target.value);
                  setAddressEditedManually(true);
                }}
                placeholder="Улица, дом"
                maxLength={160}
                className="w-full h-10 px-3 pr-8 rounded-xl bg-[var(--bg-3)] border border-[var(--border)] text-sm text-[var(--text)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)]"
              />
              {searchingAddress && (
                <Loader2
                  size={15}
                  className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-[var(--accent)]"
                />
              )}
            </div>
            {addressSuggestions.length > 0 && (
              <div className="bg-[var(--bg-3)] border border-[var(--border)] rounded-xl divide-y divide-[var(--border)] max-h-36 overflow-y-auto">
                {addressSuggestions.map((item, idx) => (
                  <button
                    key={`addr-${item.title}-${idx}`}
                    type="button"
                    onClick={() => handleSelectAddressSuggestion(item)}
                    className="w-full text-left px-3 py-2 hover:bg-[var(--bg-2)] transition-colors"
                  >
                    <div className="text-xs font-medium text-[var(--text)] truncate">
                      {item.address || item.title}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-[var(--muted)]">
                Столы для кикера
              </label>
              {Object.keys(brandCounts).length > 0 && (
                <span className="text-[11px] font-semibold text-[var(--muted)]">
                  Всего: {Object.values(brandCounts).reduce((sum, n) => sum + n, 0)}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5 py-0.5">
              {KICKER_TABLE_BRANDS.map((brand) => {
                const active = Boolean(brandCounts[brand]);
                return (
                  <button
                    key={brand}
                    type="button"
                    onClick={() => toggleBrand(brand)}
                    aria-pressed={active}
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                      active
                        ? 'bg-[var(--accent)] text-[var(--on-accent)] border-[var(--accent)]'
                        : 'bg-[var(--bg-3)] text-[var(--text)] border-[var(--border)]'
                    }`}
                  >
                    {brand}
                  </button>
                );
              })}
            </div>

            {Object.keys(brandCounts).length > 0 && (
              <div className="space-y-1.5 pt-1">
                {Object.entries(brandCounts).map(([brand, count]) => (
                  <div
                    key={`count-${brand}`}
                    className="flex items-center justify-between gap-2 bg-[var(--bg-3)] border border-[var(--border)] rounded-xl px-3 py-1.5"
                  >
                    <span className="text-xs font-semibold text-[var(--text)] truncate">
                      {brand}
                    </span>
                    <div className="inline-flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => changeBrandCount(brand, -1)}
                        disabled={count <= 1}
                        className="w-7 h-7 rounded-lg bg-[var(--bg-2)] border border-[var(--border)] text-sm font-bold text-[var(--text)] disabled:opacity-40"
                        aria-label={`Уменьшить количество столов ${brand}`}
                      >
                        −
                      </button>
                      <span className="min-w-[20px] text-center text-sm font-bold text-[var(--text)]">
                        {count}
                      </span>
                      <button
                        type="button"
                        onClick={() => changeBrandCount(brand, 1)}
                        disabled={count >= 20}
                        className="w-7 h-7 rounded-lg bg-[var(--bg-2)] border border-[var(--border)] text-sm font-bold text-[var(--text)] disabled:opacity-40"
                        aria-label={`Увеличить количество столов ${brand}`}
                      >
                        +
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {saveError && (
            <p className="text-xs font-semibold text-[var(--danger)]">{saveError}</p>
          )}

          <button
            type="button"
            disabled={savingPlace || !placeName.trim()}
            onClick={handleSavePlace}
            className="w-full h-11 rounded-2xl bg-[var(--accent)] text-[var(--on-accent)] text-sm font-bold disabled:opacity-50 inline-flex items-center justify-center gap-2 active:scale-[0.99] transition-transform"
          >
            {savingPlace && <Loader2 size={16} className="animate-spin" />}
            Сохранить и выбрать
          </button>
        </div>
        </Modal>
      )}
    </div>
  );
};
