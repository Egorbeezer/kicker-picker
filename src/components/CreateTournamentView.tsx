import React, { useMemo, useRef, useState } from 'react';
import { BookmarkPlus, ChevronLeft, ChevronRight, Loader2, Radio } from 'lucide-react';
import type { CreateTournamentForm, PlayoffFormat, Venue } from '../types';
import { getCityUtcOffsetMin } from '../data/cityTimezones';
import {
  combineLocalDateAndTime,
  extractTournamentNamePrefix,
  formatDateYmd,
} from '../utils/date';
import { haptic } from '../utils/telegram';
import { TOURNAMENT_MODE_CATALOG } from './InfoTooltip';
import { Modal } from './Modal';
import { Toggle } from './Toggle';
import {
  BooleanToggleRow,
  TournamentFormatCard,
  TournamentPlayoffCard,
  TournamentQualificationCard,
  TournamentTablesCard,
  TournamentTimersCard,
  type TournamentSettingsState,
} from './TournamentSettingsFields';

type PresetSettingsPayload = Partial<TournamentSettingsState> & {
  namePrefix?: string;
  venueId?: number | null;
  venueCity?: string;
  venueName?: string;
};

interface Props {
  defaultName: string;
  selectedVenue?: Venue | null;
  initialSettings?: PresetSettingsPayload;
  initialStepIndex?: number;
  onSubmit: (form: CreateTournamentForm) => Promise<void>;
  onSavePreset?: (payload: {
    name: string;
    isPublic: boolean;
    settings: PresetSettingsPayload;
  }) => Promise<void>;
  onCancel?: () => void;
  busy: boolean;
}

type WizardStepId = 'format' | 'qualification' | 'playoff' | 'tables_playoff' | 'launch';

interface WizardStep {
  id: WizardStepId;
  title: string;
  short: string;
}

function getPlayoffFormatLabel(fmt: PlayoffFormat): string {
  if (fmt === 'best_of_1') return '1 сет';
  if (fmt === 'best_of_3') return 'Best of 3';
  return 'Best of 5';
}

function getTablesWord(count: number): string {
  if (count === 1) return 'стол';
  if (count >= 2 && count <= 4) return 'стола';
  return 'столов';
}

const PRESET_SETTING_KEYS: Array<keyof TournamentSettingsState> = [
  'dypMode',
  'teamFormat',
  'tablesCount',
  'targetScore',
  'winByTwo',
  'maxScore',
  'autoRounds',
  'rollingTables',
  'roundRobinLoops',
  'losLives',
  'useBuckets',
  'useRank',
  'usePosition',
  'playoffSize',
  'thirdPlaceMatch',
  'playoffFormat',
  'playoffTargetScore',
  'playoffWinByTwo',
  'playoffMaxScore',
  'longMatchAlertMin',
  'scoreReminderMin',
];

function extractPresetSettings(
  s: TournamentSettingsState,
  venue?: Venue | null
): PresetSettingsPayload {
  const out: PresetSettingsPayload = {};
  for (const key of PRESET_SETTING_KEYS) {
    (out as Record<string, unknown>)[key] = s[key];
  }
  const namePrefix = extractTournamentNamePrefix(s.name);
  if (namePrefix) {
    out.namePrefix = namePrefix;
  }
  if (venue) {
    out.venueId = venue.id;
    out.venueCity = venue.city;
    out.venueName = venue.name;
  }
  return out;
}

/** Постраничный мастер создания нового турнира. */
export const CreateTournamentView: React.FC<Props> = ({
  defaultName,
  selectedVenue = null,
  initialSettings,
  initialStepIndex = 0,
  onSubmit,
  onSavePreset,
  onCancel,
  busy,
}) => {
  const venueOffsetMin = useMemo(
    () => getCityUtcOffsetMin(selectedVenue?.city ?? initialSettings?.venueCity),
    [selectedVenue?.city, initialSettings?.venueCity]
  );
  const todayYmd = useMemo(() => formatDateYmd(new Date(), venueOffsetMin), [venueOffsetMin]);

  const buildInitialState = (): TournamentSettingsState => {
    const resolvedName =
      initialSettings?.name ??
      (initialSettings?.namePrefix?.trim() ? initialSettings.namePrefix.trim() : defaultName);
    return {
      tablesCount: initialSettings?.tablesCount ?? selectedVenue?.tablesCount ?? 2,
      disabledTables: [],
      autoRounds: true,
      rollingTables: false,
      dypMode: 'monster',
      teamFormat: 'pairs',
      roundRobinLoops: 1,
      losLives: 3,
      useBuckets: false,
      useRank: false,
      usePosition: false,
      targetScore: 7,
      winByTwo: false,
      maxScore: 9,
      playoffSize: 8,
      thirdPlaceMatch: true,
      playoffFormat: 'best_of_3',
      playoffTargetScore: 5,
      playoffWinByTwo: false,
      playoffMaxScore: 7,
      longMatchAlertMin: 15,
      scoreReminderMin: 3,
      ...initialSettings,
      name: resolvedName,
      scheduledDate: initialSettings?.scheduledDate || '',
      scheduledTime: initialSettings?.scheduledTime || '',
    };
  };

  const [settings, setSettings] = useState<TournamentSettingsState>(buildInitialState);
  const [dateError, setDateError] = useState<string | null>(null);
  const [baselineSettings, setBaselineSettings] = useState<PresetSettingsPayload>(() => {
    const base = extractPresetSettings(buildInitialState());
    if (initialSettings?.venueId) {
      base.venueId = initialSettings.venueId;
      if (initialSettings.venueCity) base.venueCity = initialSettings.venueCity;
      if (initialSettings.venueName) base.venueName = initialSettings.venueName;
    }
    return base;
  });
  const [liveEnabled, setLiveEnabled] = useState(true);
  const [stepIndex, setStepIndex] = useState(initialStepIndex);
  const [submitting, setSubmitting] = useState(false);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [presetIsPublic, setPresetIsPublic] = useState(false);
  const [savingPreset, setSavingPreset] = useState(false);
  const submitLockRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const launchDateInputRef = useRef<HTMLInputElement>(null);

  const hasSettingsChanged = useMemo(() => {
    const currentPrefix = extractTournamentNamePrefix(settings.name);
    const basePrefix = baselineSettings.namePrefix || '';
    if (currentPrefix !== basePrefix) return true;
    if ((selectedVenue?.id ?? null) !== (baselineSettings.venueId ?? null)) return true;
    return PRESET_SETTING_KEYS.some((key) => settings[key] !== baselineSettings[key]);
  }, [settings, baselineSettings, selectedVenue?.id]);

  const isLocked = busy || submitting;
  const selectedModeMeta =
    TOURNAMENT_MODE_CATALOG.find((m) => m.key === settings.dypMode) || TOURNAMENT_MODE_CATALOG[0];
  const isElimination = settings.dypMode === 'elimination';
  const effectiveTeamFormat = selectedModeMeta.supportsSingles ? settings.teamFormat : 'pairs';
  const showBucketsOption = selectedModeMeta.supportsBuckets && effectiveTeamFormat === 'pairs';

  const steps: WizardStep[] = useMemo(() => {
    if (isElimination) {
      return [
        { id: 'format', title: 'Формат', short: 'Формат' },
        { id: 'tables_playoff', title: 'Столы и плей-офф', short: 'Сетка' },
        { id: 'launch', title: 'Запуск', short: 'Запуск' },
      ];
    }
    return [
      { id: 'format', title: 'Формат', short: 'Формат' },
      { id: 'qualification', title: 'Столы и отбор', short: 'Отбор' },
      { id: 'playoff', title: 'Плей-офф', short: 'Плей-офф' },
      { id: 'launch', title: 'Запуск', short: 'Запуск' },
    ];
  }, [isElimination]);

  const safeStepIndex = Math.min(stepIndex, steps.length - 1);
  const currentStep = steps[safeStepIndex];
  const isFirstStep = safeStepIndex === 0;
  const isLastStep = safeStepIndex === steps.length - 1;

  const goToStep = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(steps.length - 1, nextIdx));
    haptic('light');
    setStepIndex(clamped);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  };

  const handlePatch = (patch: Partial<TournamentSettingsState>) => {
    if (patch.scheduledDate) {
      setDateError(null);
    }
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLastStep) {
      goToStep(safeStepIndex + 1);
      return;
    }
    if (!settings.scheduledDate) {
      haptic('error');
      setDateError('Укажите дату проведения турнира');
      launchDateInputRef.current?.focus();
      launchDateInputRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (isLocked || submitLockRef.current) return;
    submitLockRef.current = true;
    setSubmitting(true);
    try {
      await onSubmit({
        name: settings.name.trim() || defaultName,
        venueId: selectedVenue?.id ?? null,
        scheduledAt: combineLocalDateAndTime(
          settings.scheduledDate,
          settings.scheduledTime || '19:00',
          venueOffsetMin
        ),
        tables: settings.tablesCount,
        autoRounds: isElimination ? false : settings.autoRounds,
        rollingTables:
          ['monster', 'whist', 'last_one_standing'].includes(settings.dypMode) && !isElimination
            ? settings.rollingTables
            : false,
        dypMode: settings.dypMode,
        teamFormat: effectiveTeamFormat,
        roundRobinLoops: settings.dypMode === 'round_robin' ? settings.roundRobinLoops : 1,
        losLives: settings.dypMode === 'last_one_standing' ? settings.losLives : 3,
        skipQualification: isElimination,
        longMatchAlertMin: settings.longMatchAlertMin,
        scoreReminderMin: settings.scoreReminderMin,
        useBuckets: showBucketsOption ? settings.useBuckets : false,
        useRank: showBucketsOption ? settings.useRank : false,
        usePosition: showBucketsOption ? settings.usePosition : false,
        targetScore: settings.targetScore,
        winByTwo: settings.winByTwo,
        maxScore: settings.winByTwo
          ? Math.max(settings.targetScore, settings.maxScore)
          : settings.targetScore,
        playoffSize: settings.playoffSize,
        thirdPlaceMatch: settings.thirdPlaceMatch,
        playoffFormat: settings.playoffFormat,
        playoffTargetScore: settings.playoffTargetScore,
        playoffWinByTwo: settings.playoffWinByTwo,
        playoffMaxScore: settings.playoffWinByTwo
          ? Math.max(settings.playoffTargetScore, settings.playoffMaxScore)
          : settings.playoffTargetScore,
        liveEnabled,
      });
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const teamLabel = effectiveTeamFormat === 'single' ? '1×1' : '2×2';
  const formatExtra =
    settings.dypMode === 'round_robin'
      ? ` · ${settings.roundRobinLoops} ${settings.roundRobinLoops === 1 ? 'круг' : 'круга'}`
      : settings.dypMode === 'last_one_standing'
        ? ` · ${settings.losLives} жизн.`
        : '';

  const qualSummary = `${settings.tablesCount} ${getTablesWord(settings.tablesCount)}, до ${settings.targetScore}${
    settings.winByTwo ? ` (баланс до ${settings.maxScore})` : ''
  } голов${settings.autoRounds ? ', авто-раунды' : ''}${
    ['monster', 'whist', 'last_one_standing'].includes(settings.dypMode) && settings.rollingTables
      ? ', потоковый запуск'
      : ''
  }${showBucketsOption && settings.useRank ? ', учёт ранга' : ''}${
    showBucketsOption && settings.usePosition ? ', учёт позиции' : ''
  }`;

  const playoffSummary = `Топ-${settings.playoffSize}, ${getPlayoffFormatLabel(settings.playoffFormat)}, до ${settings.playoffTargetScore}${
    settings.playoffWinByTwo
      ? settings.playoffFormat === 'best_of_1'
        ? ` (баланс до ${settings.playoffMaxScore})`
        : ` (баланс в посл. сете до ${settings.playoffMaxScore})`
      : ''
  }${settings.thirdPlaceMatch ? ', матч за 3-е место' : ''}`;

  const summaryRows = [
    { label: 'Название', value: settings.name.trim() || defaultName, jumpTo: 0 },
    ...(selectedVenue
      ? [
          {
            label: 'Место',
            value: `${selectedVenue.name} (${selectedVenue.city})`,
            jumpTo: 0,
          },
        ]
      : []),
    {
      label: 'Формат',
      value: `${selectedModeMeta.emoji} ${selectedModeMeta.title} (${teamLabel}${formatExtra})`,
      jumpTo: 0,
    },
    ...(isElimination
      ? [{ label: 'Столы', value: `${settings.tablesCount} ${getTablesWord(settings.tablesCount)}`, jumpTo: 1 }]
      : [{ label: 'Отбор', value: qualSummary, jumpTo: 1 }]),
    { label: 'Плей-офф', value: playoffSummary, jumpTo: isElimination ? 1 : 2 },
  ];

  return (
    <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
      {/* Полоса прогресса по шагам */}
      <div className="shrink-0 bg-[var(--bg)] border-b border-[var(--border)] px-3.5 py-2.5">
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="text-xs font-bold text-[var(--text)]">{currentStep.title}</span>
          <span className="text-[11px] font-semibold text-[var(--muted)]">
            Шаг {safeStepIndex + 1} из {steps.length}
          </span>
        </div>
        <div
          className="grid gap-1.5"
          style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}
        >
          {steps.map((st, idx) => {
            const isDone = idx < safeStepIndex;
            const isCurrent = idx === safeStepIndex;
            return (
              <button
                key={st.id}
                type="button"
                disabled={isLocked}
                onClick={() => goToStep(idx)}
                className="text-left focus:outline-none disabled:opacity-60"
                aria-current={isCurrent ? 'step' : undefined}
              >
                <div
                  className={`h-1.5 rounded-full transition-colors duration-150 ease-out ${
                    isCurrent
                      ? 'bg-[var(--accent-text)]'
                      : isDone
                        ? 'bg-[var(--accent)]'
                        : 'bg-[var(--bg-3)]'
                  }`}
                />
                <div
                  className={`text-[10px] font-semibold mt-1 truncate ${
                    isCurrent ? 'text-[var(--accent-text)]' : 'text-[var(--muted)]'
                  }`}
                >
                  {idx + 1}. {st.short}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Скроллящееся содержимое активного шага */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-3.5 py-3.5 space-y-3">
        {currentStep.id === 'format' && (
          <TournamentFormatCard
            value={settings}
            onChange={handlePatch}
            namePlaceholder={defaultName}
            minDate={todayYmd}
            disabled={isLocked}
          />
        )}

        {currentStep.id === 'qualification' && (
          <>
            <TournamentTablesCard value={settings} onChange={handlePatch} disabled={isLocked} />
            <TournamentQualificationCard
              value={settings}
              onChange={handlePatch}
              disabled={isLocked}
            />
          </>
        )}

        {currentStep.id === 'playoff' && (
          <TournamentPlayoffCard value={settings} onChange={handlePatch} disabled={isLocked} />
        )}

        {currentStep.id === 'tables_playoff' && (
          <>
            <TournamentTablesCard value={settings} onChange={handlePatch} disabled={isLocked} />
            <TournamentPlayoffCard value={settings} onChange={handlePatch} disabled={isLocked} />
          </>
        )}

        {currentStep.id === 'launch' && (
          <>
            <div className="bg-[var(--card)] border border-[var(--border)] rounded-3xl p-4">
              <div className="grid grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] gap-2">
                <div className="min-w-0">
                  <label
                    htmlFor="launch-date-input"
                    className="block text-xs font-medium text-[var(--muted)] mb-1"
                  >
                    Дата проведения
                  </label>
                  <input
                    ref={launchDateInputRef}
                    id="launch-date-input"
                    data-testid="launch-date-input"
                    type="date"
                    min={todayYmd}
                    disabled={isLocked}
                    aria-invalid={Boolean(dateError)}
                    aria-describedby={dateError ? 'launch-date-error' : undefined}
                    value={settings.scheduledDate || ''}
                    onChange={(e) => handlePatch({ scheduledDate: e.target.value })}
                    className={`block w-full min-w-0 max-w-full box-border appearance-none bg-[var(--bg)] border rounded-2xl px-2.5 py-2 text-[13px] leading-tight text-[var(--text)] focus:outline-none disabled:opacity-60 ${
                      dateError
                        ? 'border-rose-500 ring-2 ring-rose-500/20 focus:border-rose-500 focus:ring-rose-500/20'
                        : 'border-[var(--border)] focus:border-[#2ea6ff] focus:ring-2 focus:ring-[var(--accent-soft)]'
                    }`}
                  />
                </div>
                <div className="min-w-0">
                  <label
                    htmlFor="launch-time-input"
                    className="block text-xs font-medium text-[var(--muted)] mb-1"
                  >
                    Время
                  </label>
                  <input
                    id="launch-time-input"
                    data-testid="launch-time-input"
                    type="time"
                    disabled={isLocked}
                    value={settings.scheduledTime || ''}
                    onChange={(e) => handlePatch({ scheduledTime: e.target.value })}
                    className="block w-full min-w-0 max-w-full box-border appearance-none bg-[var(--bg)] border border-[var(--border)] rounded-2xl px-2.5 py-2 text-[13px] leading-tight text-[var(--text)] focus:outline-none focus:border-[#2ea6ff] focus:ring-2 focus:ring-[var(--accent-soft)] disabled:opacity-60"
                  />
                </div>
              </div>
              {dateError && (
                <p
                  id="launch-date-error"
                  data-testid="launch-date-error"
                  role="alert"
                  className="mt-2 text-xs font-medium text-rose-500"
                >
                  {dateError}
                </p>
              )}
            </div>

            <div className="bg-[var(--card)] border border-[var(--border)] rounded-3xl p-4 space-y-2.5">
              <div className="text-xs font-semibold text-[var(--muted)]">Итоговые параметры</div>
              <div className="divide-y divide-[var(--border)]">
                {summaryRows.map((row) => (
                  <div
                    key={row.label}
                    className="py-2 first:pt-0 last:pb-0 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] text-[var(--muted)]">{row.label}</div>
                      <div className="text-xs font-semibold text-[var(--text)] mt-0.5 leading-snug">
                        {row.value}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() => goToStep(row.jumpTo)}
                      className="text-[11px] font-semibold px-2 py-1 rounded-lg bg-[#2ea6ff]/12 text-[#2ea6ff] shrink-0 active:scale-95 transition-transform disabled:opacity-50"
                    >
                      Изм.
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-[var(--card)] border border-[var(--border)] rounded-3xl p-4">
              <BooleanToggleRow
                label={
                  <span className="inline-flex items-center gap-1.5">
                    <Radio
                      size={15}
                      className={liveEnabled ? 'text-emerald-500' : 'text-[var(--muted)]'}
                    />
                    <span>Live-трансляция</span>
                  </span>
                }
                description="Публичная ссылка с табло, таблицей и сеткой для любого браузера и ТВ"
                value={liveEnabled}
                disabled={isLocked}
                ariaLabel="Включить Live-трансляцию"
                onChange={setLiveEnabled}
              />
            </div>

            <TournamentTimersCard
              value={settings}
              onChange={handlePatch}
              disabled={isLocked}
              defaultExpanded={false}
            />

            {hasSettingsChanged && onSavePreset && (
              <button
                type="button"
                data-testid="save-preset-btn"
                disabled={isLocked}
                onClick={() => {
                  haptic('light');
                  setPresetName('');
                  setPresetIsPublic(false);
                  setSaveModalOpen(true);
                }}
                className="w-full py-3 px-4 rounded-full bg-[var(--bg-3)] border border-[var(--border-strong)] text-sm font-semibold text-[var(--text)] inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-transform disabled:opacity-50"
              >
                <BookmarkPlus size={16} />
                <span>Сохранить настройки</span>
              </button>
            )}
          </>
        )}
      </div>

      {/* Нижняя панель навигации по шагам */}
      <div className="shrink-0 bg-[var(--bg)] border-t border-[var(--border)] px-3.5 pt-3 pb-[calc(28px+max(env(safe-area-inset-bottom,0px),var(--tg-inset-bottom,0px)))] flex items-center gap-2.5">
        {(!isFirstStep || onCancel) && (
          <button
            type="button"
            disabled={isLocked}
            onClick={() => {
              if (isFirstStep) {
                haptic('light');
                onCancel?.();
              } else {
                goToStep(safeStepIndex - 1);
              }
            }}
            className="flex-1 py-3 rounded-full bg-[var(--bg-3)] text-sm font-semibold text-[var(--text)] inline-flex items-center justify-center gap-1 active:scale-[0.98] transition-transform disabled:opacity-50"
          >
            <ChevronLeft size={16} />
            <span>Назад</span>
          </button>
        )}

        {!isLastStep ? (
          <button
            key="wizard-next-btn"
            type="button"
            disabled={isLocked}
            onClick={() => goToStep(safeStepIndex + 1)}
            className="flex-[2] py-3 rounded-full bg-[var(--accent)] text-[var(--on-accent)] font-bold text-sm inline-flex items-center justify-center gap-1 active:scale-[0.98] transition-transform disabled:opacity-50"
          >
            <span>Далее</span>
            <ChevronRight size={16} />
          </button>
        ) : (
          <button
            key="wizard-submit-btn"
            type="submit"
            disabled={isLocked}
            className="flex-[2] py-3 rounded-full bg-[var(--accent)] text-[var(--on-accent)] font-bold text-sm inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-transform disabled:opacity-50"
          >
            {isLocked && <Loader2 size={16} className="animate-spin" />}
            {isLocked ? 'Создаём турнир...' : 'Создать турнир'}
          </button>
        )}
      </div>

      {saveModalOpen && (
        <Modal
          title="Сохранить пресет"
          onClose={() => {
            if (!savingPreset) setSaveModalOpen(false);
          }}
          hideClose
          footer={
            <>
              <button
                type="button"
                disabled={savingPreset}
                onClick={() => setSaveModalOpen(false)}
                className="btn modal-close"
              >
                Отмена
              </button>
              <button
                type="button"
                data-testid="confirm-save-preset-btn"
                disabled={savingPreset || !presetName.trim()}
                onClick={async () => {
                  const trimmed = presetName.trim();
                  if (!trimmed || !onSavePreset || savingPreset) return;
                  setSavingPreset(true);
                  try {
                    const nextPresetSettings = extractPresetSettings(settings, selectedVenue);
                    await onSavePreset({
                      name: trimmed,
                      isPublic: presetIsPublic,
                      settings: nextPresetSettings,
                    });
                    setBaselineSettings(nextPresetSettings);
                    setSaveModalOpen(false);
                  } finally {
                    setSavingPreset(false);
                  }
                }}
                className="btn btn-primary"
              >
                {savingPreset ? 'Сохраняем...' : 'Сохранить'}
              </button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="preset-name-input"
                className="block text-xs font-semibold text-[var(--muted)]"
              >
                Название пресета
              </label>
              <input
                id="preset-name-input"
                type="text"
                maxLength={60}
                value={presetName}
                disabled={savingPreset}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder="Например: Вечерний DYP"
                className="w-full px-3.5 py-2.5 rounded-2xl bg-[var(--bg)] border border-[var(--border-strong)] text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent-text)]"
              />
            </div>

            <div className="flex items-center justify-between gap-3 py-1">
              <span className="text-sm font-medium text-[var(--text)]">Доступна всем</span>
              <Toggle
                checked={presetIsPublic}
                disabled={savingPreset}
                ariaLabel="Доступна всем"
                onChange={(next) => {
                  haptic('light');
                  setPresetIsPublic(next);
                }}
              />
            </div>
          </div>
        </Modal>
      )}
    </form>
  );
};
