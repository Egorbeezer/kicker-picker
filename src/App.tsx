import React, { useEffect, useState } from 'react';
import {
  Trophy,
  Gamepad2,
  Settings,
  Users,
  Home,
  Share2,
  CheckCircle2,
  Radio,
  Sun,
  Moon,
} from 'lucide-react';
import { apiClient, isTelegramEnv } from './api/client';
import {
  shareLiveUrlInTelegram,
  shareTournamentInTelegram,
} from './utils/share';
import { openTelegramChat, SUPPORT_BUTTON } from './support';
import { haptic, notify } from './utils/telegram';
import { useAppController } from './hooks/useAppController';
import { ActionStatusBanner } from './components/ActionStatusBanner';
import { PlayerMatchView } from './components/PlayerMatchView';
import { LeaderboardView } from './components/LeaderboardView';
import { WiseAdminDashboardView } from './components/wise/WiseAdminDashboardView';
import { WiseAdminPlayersView } from './components/wise/WiseAdminPlayersView';
import { WiseAdminSettingsView } from './components/wise/WiseAdminSettingsView';
import { BottomNav, type BottomNavItem } from './components/BottomNav';
import { Brand } from './components/Brand';
import { Modal } from './components/Modal';
import { ToastHost } from './components/ToastHost';
import { SupportHeaderButton } from './components/SupportHeaderButton';
import { HomeView } from './components/HomeView';
import { CreateTournamentPresetsView } from './components/CreateTournamentPresetsView';
import { CreateTournamentLocationView } from './components/CreateTournamentLocationView';
import { CreateTournamentView } from './components/CreateTournamentView';
import type { TournamentSettingsState } from './components/TournamentSettingsFields';
import type { Venue } from './types';
import { PublicLiveView } from './components/PublicLiveView';
import { ProfileSetupModal } from './components/ProfileSetupModal';
import { needsProfileOnboarding } from './utils/playerMeta';

export default function App() {
  const {
    livePath,
    loading,
    initialLoadError,
    busy,
    pendingStatus,
    theme,
    toggleTheme,
    appState,
    setClubPlayers,
    showError,
    snapshot,
    hideBottomNav,
    setSelectedTournamentId,
    showHome,
    setShowHome,
    handleGoHome,
    isCreating,
    setIsCreating,
    createdInvite,
    setCreatedInvite,
    profileSetupOpen,
    setProfileSetupOpen,
    handleUpdateProfile,
    mode,
    setMode,
    playerTab,
    setPlayerTab,
    adminTab,
    setAdminTab,
    unreadDots,
    pendingAdminMatchId,
    clearPendingAdminMatchId,
    fetchState,
    applySnapshot,
    runLocked,
    runAction,
    handleCreateTournament,
    handleManageClubPlayer,
    handleCreateVenue,
    handleSaveTournamentPreset,
    handleSelectTournament,
  } = useAppController();

  const [createStep, setCreateStep] = useState<'presets' | 'location' | 'wizard'>('presets');
  const [selectedVenue, setSelectedVenue] = useState<Venue | null>(null);
  const [createPreset, setCreatePreset] = useState<{
    id: string;
    settings: Partial<TournamentSettingsState> & {
      namePrefix?: string;
      venueId?: number | null;
      venueCity?: string;
      venueName?: string;
    };
    stepIndex: number;
  } | null>(null);

  const openCreateFlow = () => {
    setCreatePreset(null);
    setSelectedVenue(null);
    setCreateStep('presets');
    setIsCreating(true);
  };

  useEffect(() => {
    document.documentElement.dataset.wiseV2 = 'true';
    return () => {
      delete document.documentElement.dataset.wiseV2;
    };
  }, []);

  if (livePath) {
    return (
      <PublicLiveView
        publicPath={livePath}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    );
  }

  if (!isTelegramEnv()) {
    return (
      <div className="w-full max-w-md mx-auto h-[100dvh] bg-[var(--bg)] text-white flex flex-col items-center justify-center p-6 text-center">
        <ToastHost />
        <ActionStatusBanner pendingStatus={pendingStatus} />
        <Trophy size={56} className="text-[#2ea6ff] mb-4" />
        <h1 className="text-2xl mb-2">
          <Brand />
        </h1>
        <p className="text-sm text-[var(--muted)] mb-6">
          Это Telegram Mini App на базе Telegram Serverless. Откройте приложение через бота{' '}
          <a
            href="https://t.me/kickerpickerbot"
            className="text-[#2ea6ff] underline font-semibold"
          >
            @kickerpickerbot
          </a>{' '}
          для автоматической авторизации и работы с турнирами.
        </p>
        <button
          type="button"
          onClick={() => openTelegramChat()}
          className="w-full max-w-xs py-3 px-4 rounded-2xl bg-[var(--bg-3)] border border-[var(--border-strong)] text-[var(--text)] text-sm font-semibold active:scale-95 transition-transform"
        >
          {SUPPORT_BUTTON}
        </button>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="w-full max-w-md mx-auto h-[100dvh] bg-[var(--bg)] text-white flex flex-col items-center justify-center gap-3">
        <ToastHost />
        <ActionStatusBanner pendingStatus={pendingStatus} />
        <span className="loading loading-spinner text-[#2ea6ff]" />
        <Brand className="text-lg mt-1" />
        <span className="text-xs text-[var(--muted)]">Загрузка турнира...</span>
      </div>
    );
  }

  if (initialLoadError && !appState) {
    return (
      <div className="w-full max-w-md mx-auto h-[100dvh] bg-[var(--bg)] text-[var(--text)] flex flex-col items-center justify-center p-6 text-center gap-3">
        <ToastHost />
        <ActionStatusBanner pendingStatus={pendingStatus} />
        <Trophy size={48} className="text-[#2ea6ff]" />
        <Brand className="text-xl" />
        <div className="text-sm font-bold">Не удалось загрузить данные</div>
        <p className="text-xs text-[var(--muted)] max-w-xs">{initialLoadError}</p>
        <button
          type="button"
          onClick={() => {
            haptic('light');
            void fetchState();
          }}
          className="btn btn-primary px-6 py-2.5 text-sm"
        >
          Повторить
        </button>
        <button
          type="button"
          onClick={() => openTelegramChat()}
          className="w-full max-w-xs py-2.5 px-4 rounded-2xl bg-[var(--bg-3)] border border-[var(--border-strong)] text-[var(--text)] text-sm font-semibold active:scale-95 transition-transform"
        >
          {SUPPORT_BUTTON}
        </button>
      </div>
    );
  }

  if (isCreating) {
    const defaultTournamentName = 'Турнир';
    const isPresetsScreen = createStep === 'presets';
    const isLocationScreen = createStep === 'location';

    return (
      <div className="w-full max-w-md mx-auto h-[100dvh] bg-[var(--bg)] text-[var(--text)] flex flex-col relative overflow-hidden">
        <ToastHost />
        <ActionStatusBanner pendingStatus={pendingStatus} />
        <div className="bg-[var(--bg)] border-b border-[var(--border)] px-3 pb-2.5 pt-[calc(8px+var(--tg-inset-top,0px))] flex items-center justify-between gap-2 z-20 shrink-0">
          <button
            type="button"
            onClick={() => {
              haptic('light');
              setIsCreating(false);
              setShowHome(true);
            }}
            className="w-10 h-10 rounded-full bg-[var(--bg-3)] border border-[var(--border-strong)] inline-flex items-center justify-center text-[var(--text)] active:scale-95 transition-transform shrink-0"
            aria-label="На главную"
            title="На главную"
          >
            <Home size={18} />
          </button>
          <span className="text-sm font-bold text-[var(--text)]">Новый турнир</span>
          <SupportHeaderButton />
        </div>
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {isPresetsScreen ? (
            <CreateTournamentPresetsView
              savedPresets={appState?.tournamentPresets}
              onSelectPreset={(preset) => {
                setCreatePreset({
                  id: preset.id,
                  settings: preset.settings,
                  stepIndex: 3,
                });
                const savedVenueId = preset.settings.venueId ? Number(preset.settings.venueId) : null;
                const savedVenueCity = String(preset.settings.venueCity || '').trim().toLowerCase();
                const savedVenueName = String(preset.settings.venueName || '').trim().toLowerCase();
                const matchedVenue =
                  (savedVenueId
                    ? appState?.venues?.find((v) => v.id === savedVenueId)
                    : undefined) ||
                  (savedVenueName
                    ? appState?.venues?.find(
                        (v) =>
                          String(v.name || '').trim().toLowerCase() === savedVenueName &&
                          (!savedVenueCity ||
                            String(v.city || '').trim().toLowerCase() === savedVenueCity)
                      )
                    : undefined) ||
                  (savedVenueId && preset.settings.venueName
                    ? {
                        id: savedVenueId,
                        city: preset.settings.venueCity || '',
                        name: preset.settings.venueName,
                        address: null,
                      }
                    : null);
                if (matchedVenue) {
                  setSelectedVenue(matchedVenue);
                  setCreateStep('wizard');
                  return;
                }
                setSelectedVenue(null);
                setCreateStep('location');
              }}
              onCustomCreate={() => {
                setCreatePreset(null);
                setSelectedVenue(null);
                setCreateStep('location');
              }}
            />
          ) : isLocationScreen ? (
            <CreateTournamentLocationView
              venues={appState?.venues || []}
              selectedVenue={selectedVenue}
              onSelectVenue={(venue) => {
                setSelectedVenue(venue);
                setCreateStep('wizard');
              }}
              onCreateVenue={handleCreateVenue}
            />
          ) : (
            <CreateTournamentView
              key={createPreset ? `preset-${createPreset.id}` : 'custom'}
              defaultName={defaultTournamentName}
              selectedVenue={selectedVenue}
              initialSettings={createPreset?.settings}
              initialStepIndex={createPreset?.stepIndex}
              busy={busy}
              onSubmit={handleCreateTournament}
              onSavePreset={handleSaveTournamentPreset}
              onCancel={() => setCreateStep('location')}
            />
          )}
        </div>
      </div>
    );
  }

  const homeTournaments =
    appState?.tournamentHistory && appState.tournamentHistory.length > 0
      ? appState.tournamentHistory
      : (appState?.tournaments || []).map((t) => ({
          ...t,
          participantsCount: 0,
          myStats: null,
        }));
  const fullUserName = appState?.user
    ? [appState.user.first_name, appState.user.last_name].filter(Boolean).join(' ') ||
      appState.user.username ||
      'Игрок'
    : 'Игрок';
  const myLeaderboardAvatar = snapshot
    ? snapshot.leaderboard.find((r) => r.playerId === snapshot.myPlayerId)?.avatarUrl
    : null;
  const userAvatarUrl = appState?.user.avatarUrl || myLeaderboardAvatar || null;

  const isHomeVisible = !snapshot || showHome;

  const navItems: BottomNavItem[] = !snapshot
    ? []
    : mode === 'PLAYER'
      ? [
          {
            id: 'home',
            label: 'Домой',
            icon: <Home size={20} />,
            active: showHome,
            onClick: () => {
              haptic('light');
              handleGoHome();
            },
          },
          {
            id: 'match',
            label: snapshot.tournament.status === 'FINISHED' ? 'Итоги' : 'Матч',
            icon: <Gamepad2 size={20} />,
            active: !showHome && playerTab === 'match',
            dot: snapshot.myCurrentMatch?.status === 'WAITING_CONFIRM' || unreadDots.match,
            onClick: () => {
              haptic('light');
              setShowHome(false);
              setPlayerTab('match');
            },
          },
          {
            id: 'table',
            label: 'Таблица',
            icon: <Trophy size={20} />,
            active: !showHome && playerTab === 'table',
            dot: unreadDots.table,
            onClick: () => {
              haptic('light');
              setShowHome(false);
              setPlayerTab('table');
            },
          },
        ]
      : [
          {
            id: 'home',
            label: 'Домой',
            icon: <Home size={20} />,
            active: showHome,
            onClick: () => {
              haptic('light');
              handleGoHome();
            },
          },
          {
            id: 'dashboard',
            label: 'Матчи',
            icon: <Gamepad2 size={20} />,
            active: !showHome && adminTab === 'dashboard',
            onClick: () => {
              haptic('light');
              setShowHome(false);
              setAdminTab('dashboard');
            },
          },
          {
            id: 'players',
            label: 'Участники',
            icon: <Users size={20} />,
            active: !showHome && adminTab === 'players',
            dot: unreadDots.players,
            onClick: () => {
              haptic('light');
              setShowHome(false);
              setAdminTab('players');
            },
          },
          {
            id: 'table',
            label: 'Таблица',
            icon: <Trophy size={20} />,
            active: !showHome && adminTab === 'table',
            dot: unreadDots.table,
            onClick: () => {
              haptic('light');
              setShowHome(false);
              setAdminTab('table');
            },
          },
          {
            id: 'settings',
            label: 'Настройки',
            icon: <Settings size={20} />,
            active: !showHome && adminTab === 'settings',
            onClick: () => {
              haptic('light');
              setShowHome(false);
              setAdminTab('settings');
            },
          },
        ];

  return (
    <div className="w-full max-w-md mx-auto h-[100dvh] bg-[var(--bg)] text-[var(--text)] flex flex-col relative overflow-hidden">
      <ToastHost />
      <ActionStatusBanner pendingStatus={pendingStatus} />

      <div
        data-testid={isHomeVisible ? 'home-header' : 'app-header'}
        className="bg-[var(--bg)] border-b border-[var(--border)] px-3 pb-2.5 pt-[calc(8px+var(--tg-inset-top,0px))] flex items-center justify-between gap-2 z-20 shrink-0"
      >
        <div className="flex items-center gap-2 min-w-0 pl-1">
          <Brand className="text-lg truncate" />
        </div>

        <div className="flex items-center gap-2 shrink-0" data-testid="header-right-group">
          {isHomeVisible && (
            <button
              type="button"
              onClick={() => {
                haptic('light');
                toggleTheme();
              }}
              className="w-10 h-10 rounded-full bg-[var(--bg-3)] border border-[var(--border-strong)] flex items-center justify-center text-[var(--text)] active:scale-95 shrink-0"
              aria-label={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
              title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
              data-testid="header-theme-btn"
            >
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          )}
          <SupportHeaderButton />

          {snapshot?.isAdmin && (
            <div className="flex bg-[var(--bg-2)] rounded-full p-1 border border-[var(--border)] text-sm font-bold shrink-0">
              <button
                type="button"
                onClick={() => {
                  setMode('PLAYER');
                  setShowHome(false);
                }}
                className={`relative px-3 py-2 min-h-[38px] rounded-full transition-colors flex items-center justify-center ${
                  mode === 'PLAYER' ? 'bg-[var(--accent)] text-[var(--on-accent)]' : 'text-[var(--muted)]'
                }`}
              >
                Игрок
                {mode === 'ADMIN' &&
                  (unreadDots.match || snapshot.myCurrentMatch?.status === 'WAITING_CONFIRM') && (
                    <span
                      data-testid="mode-player-dot"
                      className="absolute top-1 right-1.5 w-2 h-2 rounded-full bg-[#ef4444]"
                    />
                  )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('ADMIN');
                  setShowHome(false);
                }}
                className={`px-3 py-2 min-h-[38px] rounded-full transition-colors flex items-center justify-center ${
                  mode === 'ADMIN' ? 'bg-[var(--accent)] text-[var(--on-accent)]' : 'text-[var(--muted)]'
                }`}
              >
                Админ
              </button>
            </div>
          )}
        </div>
      </div>

      <div className={`flex-1 min-h-0 overflow-hidden relative ${hideBottomNav ? 'no-dock' : ''}`}>
        {!snapshot ? (
          <div className="h-full overflow-y-auto px-3 pt-4 pb-6">
            <HomeView
              tournaments={homeTournaments}
              currentTournamentId={null}
              currentUserId={appState?.user?.id ?? null}
              playerProfile={appState?.playerProfile ?? null}
              playerRank={appState?.user?.playerRank ?? null}
              playerPosition={appState?.user?.playerPosition ?? null}
              userName={fullUserName}
              userAvatarUrl={userAvatarUrl}
              onSelectTournament={handleSelectTournament}
              onCreateTournament={openCreateFlow}
              onEditProfileSettings={() => setProfileSetupOpen(true)}
            />
          </div>
        ) : showHome ? (
          <div className="h-full overflow-y-auto px-3 pt-4 content-dock-pad">
            <HomeView
              tournaments={homeTournaments}
              currentTournamentId={snapshot.tournament.id}
              currentUserId={appState?.user?.id ?? null}
              playerProfile={appState?.playerProfile ?? null}
              playerRank={appState?.user?.playerRank ?? null}
              playerPosition={appState?.user?.playerPosition ?? null}
              userName={fullUserName}
              userAvatarUrl={userAvatarUrl}
              onSelectTournament={handleSelectTournament}
              onCreateTournament={openCreateFlow}
              onEditProfileSettings={() => setProfileSetupOpen(true)}
            />
          </div>
        ) : mode === 'PLAYER' ? (
          <>
            {playerTab === 'match' && (
              <PlayerMatchView
                snapshot={snapshot}
                busy={busy}
                onSubmitScore={(matchId, score1, score2) =>
                  runAction(
                    async () => {
                      const res = await apiClient.submitScore({ matchId, score1, score2 });
                      if (res.alreadySubmitted) {
                        notify('Этот счёт уже отправлен и ждёт подтверждения', {
                          variant: 'default',
                          haptic: 'light',
                        });
                      } else if (
                        res.notifiedCount === 0 &&
                        res.myCurrentMatch?.status === 'WAITING_CONFIRM'
                      ) {
                        showError(
                          new Error(
                            'Соперники ещё не разрешили сообщения от бота @kickerpickerbot. Нажмите «Напомнить» после запуска бота или подтвердите счёт на экране соперника.'
                          )
                        );
                      } else if (res.myCurrentMatch?.status === 'WAITING_CONFIRM') {
                        notify('Счёт отправлен на подтверждение');
                      } else {
                        notify('Счёт занесён');
                      }
                      return res;
                    },
                    'Отправляем счёт...'
                  )
                }
                onConfirmScore={(matchId, action) =>
                  runAction(
                    async () => {
                      const res = await apiClient.confirmScore({ matchId, action });
                      if (action === 'confirm') {
                        notify('Счёт занесён');
                      } else {
                        notify('Спор отправлен, матч возвращён в игру', {
                          variant: 'default',
                          haptic: 'warning',
                        });
                      }
                      return res;
                    },
                    action === 'confirm' ? 'Подтверждаем счёт...' : 'Оспариваем счёт...'
                  )
                }
                onRemindConfirm={(matchId) =>
                  runLocked('Отправляем напоминание...', async () => {
                    const res = await apiClient.remindConfirm(matchId);
                    if (res.sentCount === 0) {
                      showError(
                        new Error(
                          'Бот не может написать сопернику: попросите его открыть @kickerpickerbot и нажать /start.'
                        )
                      );
                    } else {
                      notify('Напоминание отправлено');
                    }
                  })
                }
              />
            )}
            {playerTab === 'table' && (
              <LeaderboardView
                snapshot={snapshot}
                busy={busy}
                onLeave={() =>
                  runLocked('Выписываем из турнира...', async () => {
                    await apiClient.leaveTournament(snapshot.tournament.id);
                    setSelectedTournamentId(null);
                    setMode('PLAYER');
                    setPlayerTab('match');
                    setShowHome(true);
                    await fetchState(null);
                    notify('Вы выписались из турнира');
                  })
                }
              />
            )}
          </>
        ) : (
          <>
            {adminTab === 'dashboard' && (
              <WiseAdminDashboardView
                snapshot={snapshot}
                busy={busy}
                initialMatchId={pendingAdminMatchId}
                onInitialMatchHandled={clearPendingAdminMatchId}
                onStartRound={() =>
                  runAction(
                    () => apiClient.startRound(snapshot.tournament.id),
                    'Запускаем раунд...',
                    'Раунд запущен'
                  )
                }
                onStartPlayoff={(options) =>
                  runAction(
                    () => apiClient.startPlayoff(snapshot.tournament.id, options),
                    'Запускаем плей-офф...',
                    'Плей-офф запущен'
                  )
                }
                onCancelPendingPlayoff={() =>
                  runAction(
                    () => apiClient.startPlayoff(snapshot.tournament.id, true),
                    'Отменяем переход в плей-офф...',
                    'Переход в плей-офф отменён'
                  )
                }
                onFinishTournament={(reopen) =>
                  runAction(
                    () => apiClient.finishTournament(snapshot.tournament.id, reopen),
                    reopen ? 'Возвращаем турнир в игру...' : 'Завершаем турнир...',
                    reopen ? 'Турнир возобновлён' : 'Турнир завершён'
                  )
                }
                onDeleteLastRound={() =>
                  runAction(
                    () => apiClient.deleteLastRound(snapshot.tournament.id),
                    'Удаляем раунд...',
                    'Последний раунд удалён'
                  )
                }
                onAdminSaveMatch={(matchId, score1, score2) =>
                  runAction(
                    async () => {
                      const res = await apiClient.submitScore({
                        matchId,
                        score1,
                        score2,
                        forceAdmin: true,
                      });
                      notify('Счёт занесён');
                      return res;
                    },
                    'Сохраняем счёт...'
                  )
                }
                onAdminManageMatch={(params) =>
                  runAction(
                    () => apiClient.adminManageMatch(params),
                    'Обновляем матч...',
                    params.action === 'set_table'
                      ? 'Стол обновлён'
                      : params.action === 'reset'
                        ? 'Счёт сброшен'
                        : 'Статус матча обновлён'
                  )
                }
                onToggleDisabledTable={(tNum) => {
                  const current = Array.isArray(snapshot.tournament.disabledTables)
                    ? snapshot.tournament.disabledTables
                    : [];
                  const next = current.includes(tNum)
                    ? current.filter((x) => x !== tNum)
                    : [...current, tNum].sort((a, b) => a - b);
                  if (next.length >= snapshot.tournament.tablesCount) {
                    showError(new Error('Хотя бы один стол должен оставаться активным'));
                    return Promise.resolve();
                  }
                  return runAction(
                    () =>
                      apiClient.updateTournament({
                        tournamentId: snapshot.tournament.id,
                        disabledTables: next,
                      }),
                    'Обновляем столы...',
                    next.includes(tNum) ? 'Стол отключён' : 'Стол включён'
                  );
                }}
                onToggleLive={(enabled) =>
                  runAction(
                    () => apiClient.publishLive(snapshot.tournament.id, enabled),
                    enabled ? 'Включаем Live-ссылку...' : 'Выключаем Live-ссылку...',
                    enabled ? 'Live-трансляция включена' : 'Live-трансляция выключена'
                  )
                }
                onOpenSettings={() => setAdminTab('settings')}
                onRefresh={async () => {
                  await fetchState(snapshot.tournament.id);
                }}
              />
            )}
            {adminTab === 'players' && (
              <WiseAdminPlayersView
                snapshot={snapshot}
                busy={busy}
                clubPlayers={appState?.clubPlayers || []}
                onAddGuest={async (payload) => {
                  await runAction(
                    () => apiClient.addGuestPlayer(snapshot.tournament.id, payload),
                    'Добавляем участников...',
                    'Участники добавлены'
                  );
                  if (typeof payload !== 'string' && payload.saveToClub !== false) {
                    apiClient
                      .manageClubPlayer({ action: 'list' })
                      .then((res) => setClubPlayers(res.clubPlayers))
                      .catch(() => {});
                  }
                }}
                onManagePlayer={(params) => {
                  const playerToastMap: Record<string, string> = {
                    rename: 'Имя сохранено',
                    substitute: 'Участник заменён',
                    delete: 'Участник удалён',
                    delete_player: 'Участник удалён',
                    withdraw_player: 'Участник выписан из турнира',
                    set_role: 'Корзина обновлена',
                    move: 'Порядок сохранён',
                    move_seeding: 'Порядок сохранён',
                    toggle_coadmin: 'Права обновлены',
                    set_meta: 'Данные участника сохранены',
                  };
                  return runAction(
                    () =>
                      apiClient.managePlayer({
                        tournamentId: snapshot.tournament.id,
                        ...params,
                      }),
                    'Обновляем участника...',
                    playerToastMap[params.action] || 'Сохранено'
                  );
                }}
                onToggleActive={(playerId) =>
                  runAction(
                    () => apiClient.togglePlayerActive(snapshot.tournament.id, playerId),
                    'Обновляем статус...',
                    'Статус участника обновлён'
                  )
                }
                onManageClubPlayer={handleManageClubPlayer}
                onStartRound={(opts) =>
                  runAction(
                    () => apiClient.startRound(snapshot.tournament.id, opts),
                    'Запускаем раунд...',
                    'Раунд запущен'
                  )
                }
              />
            )}
            {adminTab === 'table' && (
              <LeaderboardView
                snapshot={snapshot}
                busy={busy}
                onSaveTableConfig={(tableConfig) =>
                  runAction(
                    () =>
                      apiClient.updateTournament({
                        tournamentId: snapshot.tournament.id,
                        tableConfig,
                      }),
                    'Сохраняем настройки таблицы...',
                    'Настройки таблицы сохранены'
                  )
                }
              />
            )}
            {adminTab === 'settings' && (
              <WiseAdminSettingsView
                snapshot={snapshot}
                busy={busy}
                onBack={() => setAdminTab('dashboard')}
                onSave={(payload) =>
                  runAction(
                    () => apiClient.updateTournament(payload),
                    'Сохраняем настройки...',
                    'Настройки сохранены'
                  )
                }
                onToggleLive={(enabled) =>
                  runAction(
                    () => apiClient.publishLive(snapshot.tournament.id, enabled),
                    enabled ? 'Включаем Live-ссылку...' : 'Выключаем Live-ссылку...',
                    enabled ? 'Live-трансляция включена' : 'Live-трансляция выключена'
                  )
                }
                onTransferAdmin={(playerId) =>
                  runLocked('Передаём права организатора...', async () => {
                    const snap = await apiClient.transferAdmin(snapshot.tournament.id, playerId);
                    applySnapshot(snap);
                    if (!snap.isAdmin) {
                      setMode('PLAYER');
                      setPlayerTab('match');
                    }
                    notify('Права организатора переданы');
                  })
                }
                onDelete={() =>
                  runLocked('Удаляем турнир...', async () => {
                    await apiClient.deleteTournament(snapshot.tournament.id);
                    setSelectedTournamentId(null);
                    setMode('PLAYER');
                    setPlayerTab('match');
                    setShowHome(true);
                    setAdminTab('dashboard');
                    await fetchState(null);
                    notify('Турнир удалён');
                  })
                }
              />
            )}
          </>
        )}
      </div>

      {!hideBottomNav && <BottomNav items={navItems} />}

      {createdInvite && (
        <Modal
          title={
            <span className="flex items-center gap-2">
              <CheckCircle2 size={20} className="text-[#34c759]" /> Турнир создан!
            </span>
          }
          onClose={() => setCreatedInvite(null)}
          closeLabel="Перейти к участникам"
          footer={
            <>
              <button
                type="button"
                onClick={() => shareTournamentInTelegram(createdInvite)}
                className="btn btn-primary w-full py-3.5 text-sm shadow-[0_4px_20px_rgba(46,166,255,0.35)]"
              >
                <Share2 size={17} /> Пригласить
              </button>
              {createdInvite.publicPath && (
                <button
                  type="button"
                  onClick={() =>
                    shareLiveUrlInTelegram({
                      name: createdInvite.name,
                      publicPath: createdInvite.publicPath!,
                      scheduledAt: createdInvite.scheduledAt,
                      tzOffsetMin: createdInvite.tzOffsetMin,
                    })
                  }
                  className="w-full py-3 px-4 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-500 font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
                >
                  <Radio size={17} /> Поделиться Live-трансляцией
                </button>
              )}
            </>
          }
        >
          <p className="text-xs text-[var(--muted)]">
            Отправьте приглашение игрокам, чтобы они автоматически попали в «{createdInvite.name}».
          </p>
          {createdInvite.publicPath && (
            <p className="text-xs text-emerald-500 font-medium flex items-center gap-1.5">
              <Radio size={14} className="shrink-0" />
              Live-трансляция включена. Поделиться ссылкой можно кнопкой ниже.
            </p>
          )}
        </Modal>
      )}
      {(() => {
        const inActiveTournament = Boolean(
          snapshot && snapshot.myPlayerId && snapshot.tournament.status !== 'FINISHED'
        );
        const canOnboard = Boolean(inActiveTournament && !showHome && !isCreating);
        const onboarding = canOnboard
          ? needsProfileOnboarding(snapshot?.tournament, appState?.user)
          : { needRank: false, needPosition: false, needed: false };
        const isOnboarding = onboarding.needed;
        const isOpen = isOnboarding || profileSetupOpen;
        if (!isOpen) return null;
        return (
          <ProfileSetupModal
            open={isOpen}
            mode={isOnboarding ? 'onboarding' : 'edit'}
            tournamentName={snapshot?.tournament.name}
            activeTournamentName={inActiveTournament ? snapshot?.tournament.name : undefined}
            requireRank={onboarding.needRank}
            requirePosition={onboarding.needPosition}
            initialRank={appState?.user?.playerRank ?? null}
            initialPosition={appState?.user?.playerPosition ?? null}
            busy={busy}
            onSave={handleUpdateProfile}
            onClose={() => setProfileSetupOpen(false)}
          />
        );
      })()}
    </div>
  );
}
