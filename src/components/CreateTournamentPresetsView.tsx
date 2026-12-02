import React from 'react';
import { ChevronRight, SlidersHorizontal, Zap } from 'lucide-react';
import { haptic } from '../utils/telegram';
import type { TournamentSettingsState } from './TournamentSettingsFields';

export interface TournamentPreset {
  id: string;
  name: string;
  settings: Partial<TournamentSettingsState>;
  summaryItems: string[];
}

export const TOURNAMENT_PRESETS: TournamentPreset[] = [
  {
    id: 'druzhba-dyp',
    name: 'Дружба DYP',
    settings: {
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
  onSelectPreset: (preset: TournamentPreset) => void;
  onCustomCreate: () => void;
}

/** Экран выбора сохранённого пресета настроек или ручной настройки нового турнира. */
export const CreateTournamentPresetsView: React.FC<Props> = ({
  onSelectPreset,
  onCustomCreate,
}) => {
  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="flex-1 overflow-y-auto px-3.5 py-4 space-y-4">
        <section className="space-y-2.5">
          <h2 className="text-xs font-semibold text-[var(--muted)] px-1">
            Сохранённые пресеты настроек
          </h2>

          <div className="space-y-2.5">
            {TOURNAMENT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                data-testid={`preset-card-${preset.id}`}
                onClick={() => {
                  haptic('light');
                  onSelectPreset(preset);
                }}
                className="w-full text-left bg-[var(--card)] border border-[var(--border)] rounded-3xl p-4 space-y-3 active:scale-[0.99] transition-transform hover:border-[var(--border-strong)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Zap size={16} className="text-[var(--accent-text)] shrink-0" />
                    <span className="text-base font-bold text-[var(--text)] truncate">
                      {preset.name}
                    </span>
                  </div>
                  <ChevronRight size={18} className="text-[var(--muted)] shrink-0" />
                </div>

                <ul className="grid grid-cols-1 gap-1 text-xs text-[var(--muted)]">
                  {preset.summaryItems.map((item) => (
                    <li key={item} className="flex items-start gap-2 leading-snug">
                      <span className="text-[var(--accent-text)] font-bold" aria-hidden="true">
                        •
                      </span>
                      <span className="text-[var(--text)]">{item}</span>
                    </li>
                  ))}
                </ul>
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
          className="w-full py-3.5 px-4 rounded-full bg-[var(--bg-3)] border border-[var(--border-strong)] text-sm font-semibold text-[var(--text)] inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
        >
          <SlidersHorizontal size={16} />
          <span>Настроить вручную</span>
        </button>
      </div>
    </div>
  );
};
