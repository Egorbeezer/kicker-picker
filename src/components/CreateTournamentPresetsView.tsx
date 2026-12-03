import React from 'react';
import { ChevronRight, SlidersHorizontal, Zap } from 'lucide-react';
import type { PlayoffFormat, SavedTournamentPreset } from '../types';
import { haptic } from '../utils/telegram';
import { TOURNAMENT_MODE_CATALOG } from './InfoTooltip';
import type { TournamentSettingsState } from './TournamentSettingsFields';

export interface TournamentPreset {
  id: string;
  name: string;
  isPublic: boolean;
  isMine?: boolean;
  settings: Partial<TournamentSettingsState> & {
    namePrefix?: string;
    venueId?: number | null;
    venueCity?: string;
    venueName?: string;
  };
  summaryItems: string[];
}

function getTablesWord(count: number): string {
  if (count === 1) return 'стол';
  if (count >= 2 && count <= 4) return 'стола';
  return 'столов';
}

function getPlayoffFormatShort(fmt?: PlayoffFormat): string {
  if (fmt === 'best_of_1') return '1 сет';
  if (fmt === 'best_of_5') return 'Best of 5';
  return 'Best of 3';
}

export function buildPresetSummaryItems(
  settings: Partial<TournamentSettingsState> & {
    venueCity?: string;
    venueName?: string;
  }
): string[] {
  const modeMeta = TOURNAMENT_MODE_CATALOG.find((m) => m.key === settings.dypMode);
  const items: string[] = [];
  if (settings.venueName) {
    items.push(
      settings.venueCity ? `${settings.venueName} (${settings.venueCity})` : settings.venueName
    );
  }
  if (modeMeta) {
    items.push(modeMeta.title);
  }
  if (typeof settings.tablesCount === 'number') {
    items.push(`${settings.tablesCount} ${getTablesWord(settings.tablesCount)}`);
  }
  if (settings.dypMode !== 'elimination') {
    if (typeof settings.targetScore === 'number') {
      items.push(`до ${settings.targetScore} очков`);
    }
    if (settings.autoRounds) items.push('автораунды');
    if (settings.rollingTables) items.push('потоковый запуск');
  }
  if (typeof settings.playoffSize === 'number') {
    items.push(`плейофф топ ${settings.playoffSize}`);
  }
  if (settings.playoffFormat) {
    items.push(getPlayoffFormatShort(settings.playoffFormat));
  }
  if (typeof settings.playoffTargetScore === 'number') {
    items.push(`до ${settings.playoffTargetScore} очков`);
  }
  if (settings.playoffWinByTwo && typeof settings.playoffMaxScore === 'number') {
    items.push(`баланс до ${settings.playoffMaxScore}`);
  }
  return items;
}

export const TOURNAMENT_PRESETS: TournamentPreset[] = [
  {
    id: 'druzhba-dyp',
    name: 'Дружба DYP',
    isPublic: true,
    settings: {
      namePrefix: 'Дружба DYP',
      venueCity: 'Санкт-Петербург',
      venueName: 'Гастробар «Дружба»',
      dypMode: 'monster',
      teamFormat: 'pairs',
      tablesCount: 2,
      targetScore: 7,
      winByTwo: false,
      autoRounds: true,
      rollingTables: true,
      playoffSize: 8,
      playoffFormat: 'best_of_3',
      playoffTargetScore: 5,
      playoffWinByTwo: true,
      playoffMaxScore: 10,
    },
    summaryItems: [
      'Гастробар «Дружба» (Санкт-Петербург)',
      'Monster DYP',
      '2 стола',
      'матч до 7 очков',
      'автораунды',
      'потоковый запуск',
      'плейофф топ 8',
      'Best of 3',
      'До 5 очков',
      'в последнем сете баланс (+2 мяча) до 10 очков',
    ],
  },
];

interface Props {
  savedPresets?: SavedTournamentPreset[];
  onSelectPreset: (preset: TournamentPreset) => void;
  onCustomCreate: () => void;
}

/** Экран выбора сохранённого пресета настроек или ручной настройки нового турнира. */
export const CreateTournamentPresetsView: React.FC<Props> = ({
  savedPresets = [],
  onSelectPreset,
  onCustomCreate,
}) => {
  const allPresets: TournamentPreset[] = [
    ...savedPresets.map((p) => ({
      id: `saved-${p.id}`,
      name: p.name,
      isPublic: Boolean(p.isPublic),
      isMine: p.isMine,
      settings: p.settings,
      summaryItems: buildPresetSummaryItems(p.settings),
    })),
    ...TOURNAMENT_PRESETS,
  ];

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="flex-1 overflow-y-auto px-3.5 py-4 space-y-3">
        <section className="space-y-2">
          <h2 className="text-xs font-semibold text-[var(--muted)] px-1">
            Сохранённые пресеты настроек
          </h2>

          <div className="space-y-2">
            {allPresets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                data-testid={`preset-card-${preset.id}`}
                onClick={() => {
                  haptic('light');
                  onSelectPreset(preset);
                }}
                className="w-full text-left bg-[var(--card)] border border-[var(--border)] rounded-2xl p-3 space-y-1.5 active:scale-[0.99] transition-transform hover:border-[var(--border-strong)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Zap size={14} className="text-[var(--accent-text)] shrink-0" />
                    <span className="text-sm font-bold text-[var(--text)] truncate">
                      {preset.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      data-testid={`preset-scope-${preset.id}`}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold leading-none ${
                        preset.isPublic
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                          : 'bg-[var(--bg-3)] text-[var(--muted)]'
                      }`}
                    >
                      {preset.isPublic ? 'всем' : 'мои'}
                    </span>
                    <ChevronRight size={16} className="text-[var(--muted)] shrink-0" />
                  </div>
                </div>

                <p className="text-[11px] leading-snug text-[var(--muted)] line-clamp-2">
                  {preset.summaryItems.join(' · ')}
                </p>
              </button>
            ))}
          </div>
        </section>

        <button
          type="button"
          onClick={() => {
            haptic('light');
            onCustomCreate();
          }}
          className="w-full py-3 px-4 rounded-full bg-[var(--bg-3)] border border-[var(--border-strong)] text-sm font-semibold text-[var(--text)] inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
        >
          <SlidersHorizontal size={16} />
          <span>Настроить вручную</span>
        </button>
      </div>
    </div>
  );
};
