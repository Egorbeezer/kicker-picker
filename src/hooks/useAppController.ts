import { useEffect, useState, useCallback, useRef } from 'react';
import { apiClient, getLivePathFromUrl, getStartTarget, getStartTournamentId, isTelegramEnv } from '../api/client';
import { installFullscreenInsets, installKeyboardInset, notify } from '../utils/telegram';
import { detectSnapshotNotifications, type UnreadDots } from '../utils/snapshotNotifications';
import { installSingleInstanceSync, type SingleInstanceController } from '../utils/singleInstance';
import { applyTheme, currentTheme, hydrateSavedTheme, type Theme } from '../utils/theme';
import { getUnfinishedPastTournamentInfo } from '../utils/date';
import type {
  AppStateResponse,
  CreateTournamentForm,
  TournamentSnapshot,
} from '../types';

/**
 * Централизованный контроллер состояния Mini App:
 * - синхронизация с Telegram WebApp & single-instance защита от дублей;
 * - опрос getState (полный и light-polling раз в 2.5с);
 * - обёртки runLocked/runAction с защитой от двойного нажатия.
 */
export function useAppController() {
  const livePath = getLivePathFromUrl();
  const [loading, setLoading] = useState(!livePath);
  const [initialLoadError, setInitialLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingStatus, setPendingStatus] = useState<string | null>(null);
  const [theme, setTheme] = useState<Theme>(() => currentTheme());
  const [appState, setAppState] = useState<AppStateResponse | null>(null);
  const [selectedTournamentId, setSelectedTournamentId] = useState<number | null>(null);
  const [showHome, setShowHome] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [createdInvite, setCreatedInvite] = useState<{
    id: number;
    name: string;
    publicPath?: string | null;
    scheduledAt?: string | number | null;
    tzOffsetMin?: number;
  } | null>(null);
  const [profileSetupOpen, setProfileSetupOpen] = useState(false);

  const [mode, setMode] = useState<'PLAYER' | 'ADMIN'>('PLAYER');
  const [playerTab, setPlayerTab] = useState<'match' | 'table'>('match');
  const [adminTab, setAdminTab] = useState<'dashboard' | 'players' | 'table' | 'settings'>('dashboard');
  const [unreadDots, setUnreadDots] = useState<UnreadDots>({
    match: false,
    players: false,
    table: false,
  });
  const [pendingAdminMatchId, setPendingAdminMatchId] = useState<number | null>(null);
  const clearPendingAdminMatchId = useCallback(() => setPendingAdminMatchId(null), []);

  const startHandledRef = useRef(false);
  const actionLockRef = useRef(false);
  const supersededRef = useRef(false);
  const singleInstanceRef = useRef<SingleInstanceController | null>(null);
  const selectedTournamentIdRef = useRef<number | null>(selectedTournamentId);
  selectedTournamentIdRef.current = selectedTournamentId;
  const appStateRef = useRef<AppStateResponse | null>(appState);
  appStateRef.current = appState;
  const showHomeRef = useRef(showHome);
  showHomeRef.current = showHome;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const playerTabRef = useRef(playerTab);
  playerTabRef.current = playerTab;
  const adminTabRef = useRef(adminTab);
  adminTabRef.current = adminTab;
  const lastHandledSnapshotRef = useRef<TournamentSnapshot | null>(null);
  const requestSeqRef = useRef(0);
  const snapshotVersionRef = useRef<string | null>(
    appState?.activeTournament?.snapshotVersion ?? null
  );
  snapshotVersionRef.current = appState?.activeTournament?.snapshotVersion ?? null;
  const consecutivePollErrorsRef = useRef(0);
  const pollToastShownRef = useRef(false);
  const staleToastShownRef = useRef(false);

  const processIncomingSnapshot = useCallback(
    (nextSnap: TournamentSnapshot | null, isBackground: boolean, currentUserId?: number | null) => {
      const prevSnap = lastHandledSnapshotRef.current;
      lastHandledSnapshotRef.current = nextSnap;
      if (!isBackground || !prevSnap || !nextSnap) return;
      const diff = detectSnapshotNotifications(prevSnap, nextSnap, currentUserId);
      for (const t of diff.toasts) {
        const onClick =
          t.target === 'match'
            ? () => {
                setShowHome(false);
                setMode('PLAYER');
                setPlayerTab('match');
              }
            : t.target === 'players'
              ? () => {
                  setShowHome(false);
                  if (nextSnap.isAdmin) {
                    setMode('ADMIN');
                    setAdminTab('players');
                  } else {
                    setMode('PLAYER');
                    setPlayerTab('table');
                  }
                }
              : () => {
                  setShowHome(false);
                  if (modeRef.current === 'ADMIN') {
                    setAdminTab('table');
                  } else {
                    setPlayerTab('table');
                  }
                };
        notify(t.message, { variant: t.variant, haptic: t.haptic, onClick });
      }
      const viewingMatch =
        !showHomeRef.current && modeRef.current === 'PLAYER' && playerTabRef.current === 'match';
      const viewingPlayers =
        !showHomeRef.current && modeRef.current === 'ADMIN' && adminTabRef.current === 'players';
      const viewingTable =
        !showHomeRef.current &&
        ((modeRef.current === 'PLAYER' && playerTabRef.current === 'table') ||
          (modeRef.current === 'ADMIN' && adminTabRef.current === 'table'));
      if (
        (diff.dots.match && !viewingMatch) ||
        (diff.dots.players && !viewingPlayers) ||
        (diff.dots.table && !viewingTable)
      ) {
        setUnreadDots((prev) => ({
          match: prev.match || Boolean(diff.dots.match && !viewingMatch),
          players: prev.players || Boolean(diff.dots.players && !viewingPlayers),
          table: prev.table || Boolean(diff.dots.table && !viewingTable),
        }));
      }
    },
    []
  );

  const showError = useCallback((err: unknown) => {
    const msg = err instanceof Error ? err.message : 'Произошла ошибка';
    notify(msg, { variant: 'default', haptic: 'error' });
  }, []);

  const fetchState = useCallback(
    async (tId?: number | null, opts?: { light?: boolean; background?: boolean }): Promise<boolean> => {
      const reqId = ++requestSeqRef.current;
      try {
        if (livePath || !isTelegramEnv()) {
          setLoading(false);
          return true;
        }
        const startTarget = !startHandledRef.current ? getStartTarget() : null;
        if (startTarget && !startHandledRef.current) {
          startHandledRef.current = true;
          try {
            let targetTournamentId = startTarget.tournamentId;
            let joinedViaInvite = false;
            if (!startTarget.matchId) {
              const joined = await apiClient.joinTournament(startTarget.tournamentId);
              if (reqId !== requestSeqRef.current) return true;
              targetTournamentId = joined.tournament.id;
              joinedViaInvite = true;
            }
            selectedTournamentIdRef.current = targetTournamentId;
            setSelectedTournamentId(targetTournamentId);
            setShowHome(false);
            const res = await apiClient.getState({ tournamentId: targetTournamentId });
            if (reqId !== requestSeqRef.current) return true;
            setAppState(res);
            processIncomingSnapshot(res.activeTournament ?? null, false, res.user?.id ?? null);
            if (startTarget.matchId) {
              if (res.activeTournament?.isAdmin) {
                setMode('ADMIN');
                setAdminTab('dashboard');
                setPendingAdminMatchId(startTarget.matchId);
              } else {
                setMode('PLAYER');
                setPlayerTab('match');
              }
            } else if (joinedViaInvite) {
              if (res.activeTournament?.isAdmin) {
                setMode('ADMIN');
                setAdminTab('table');
              } else {
                setMode('PLAYER');
                setPlayerTab('table');
              }
            }
            setInitialLoadError(null);
            consecutivePollErrorsRef.current = 0;
            pollToastShownRef.current = false;
            setLoading(false);
            if (joinedViaInvite) {
              notify('Вы в игре!', { variant: 'success' });
            }
            return true;
          } catch (joinErr) {
            showError(joinErr);
          }
        }

        const effectiveId = tId === undefined ? selectedTournamentIdRef.current : tId;
        const canPollLight = Boolean(opts?.light && effectiveId);
        const pollVersion = canPollLight ? snapshotVersionRef.current : null;
        const res = await apiClient.getState(
          effectiveId
            ? {
                tournamentId: effectiveId,
                ...(canPollLight ? { light: true } : {}),
                ...(pollVersion ? { snapshotVersion: pollVersion } : {}),
              }
            : {}
        );

        if (reqId !== requestSeqRef.current) return true;

        consecutivePollErrorsRef.current = 0;
        pollToastShownRef.current = false;
        setInitialLoadError(null);

        const isBg = Boolean(opts?.background);
        const uid = appStateRef.current?.user.id ?? null;

        if (res.light) {
          if (res.unchanged) {
            setLoading(false);
            return true;
          }
          const prevState = appStateRef.current;
          if (!prevState) {
            const full = await apiClient.getState(effectiveId ? { tournamentId: effectiveId } : {});
            if (reqId !== requestSeqRef.current) return true;
            setAppState(full);
            processIncomingSnapshot(full.activeTournament ?? null, isBg, full.user?.id ?? uid);
          } else {
            const prevStatus = prevState.activeTournament?.tournament.status;
            const nextStatus = res.activeTournament?.tournament.status;
            const needsFullRefresh = Boolean(
              prevStatus && nextStatus && prevStatus !== nextStatus && nextStatus === 'FINISHED'
            );
            setAppState((prev) =>
              prev ? { ...prev, activeTournament: res.activeTournament ?? null } : prev
            );
            if (needsFullRefresh) {
              const full = await apiClient.getState(effectiveId ? { tournamentId: effectiveId } : {});
              if (reqId !== requestSeqRef.current) return true;
              setAppState(full);
              processIncomingSnapshot(full.activeTournament ?? null, isBg, full.user?.id ?? uid);
            } else {
              processIncomingSnapshot(res.activeTournament ?? null, isBg, uid);
            }
          }
        } else {
          setAppState(res);
          processIncomingSnapshot(res.activeTournament ?? null, isBg, res.user?.id ?? uid);
        }

        if (
          res.activeTournament &&
          !selectedTournamentIdRef.current &&
          res.activeTournament.tournament.status !== 'FINISHED'
        ) {
          selectedTournamentIdRef.current = res.activeTournament.tournament.id;
          setSelectedTournamentId(res.activeTournament.tournament.id);
          if (res.activeTournament.isAdmin) {
            setMode('ADMIN');
          }
        }
        return true;
      } catch (err) {
        if (reqId !== requestSeqRef.current) return false;
        const msg = err instanceof Error ? err.message : 'Не удалось загрузить данные';
        if (!opts?.background && !appStateRef.current) {
          setInitialLoadError(msg);
        }
        if (opts?.background) {
          consecutivePollErrorsRef.current += 1;
          if (consecutivePollErrorsRef.current >= 3 && !pollToastShownRef.current) {
            pollToastShownRef.current = true;
            showError(err);
          }
        } else {
          showError(err);
        }
        return false;
      } finally {
        if (reqId === requestSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [showError, livePath, processIncomingSnapshot]
  );

  useEffect(() => {
    const stopInsets = installFullscreenInsets();
    const stopKeyboard = installKeyboardInset();
    hydrateSavedTheme((resolved) => setTheme(resolved));
    if (livePath) {
      return () => {
        stopInsets();
        stopKeyboard();
      };
    }
    const webApp = window.Telegram?.WebApp;
    webApp?.ready?.();
    webApp?.expand?.();
    const user = webApp?.initDataUnsafe?.user;
    if (user && user.allows_write_to_pm !== true && webApp?.requestWriteAccess) {
      const storageKey = `kp_write_req_${user.id}`;
      if (!sessionStorage.getItem(storageKey)) {
        sessionStorage.setItem(storageKey, '1');
        try {
          webApp.requestWriteAccess();
        } catch {
          // ignore unsupported write access prompt
        }
      }
    }
    fetchState();

    const sync = installSingleInstanceSync({
      onSuperseded: () => {
        supersededRef.current = true;
      },
      onActivate: (latestTournamentId) => {
        supersededRef.current = false;
        const targetId =
          latestTournamentId && latestTournamentId !== selectedTournamentIdRef.current
            ? latestTournamentId
            : selectedTournamentIdRef.current;
        if (latestTournamentId && latestTournamentId !== selectedTournamentIdRef.current) {
          setSelectedTournamentId(latestTournamentId);
          setShowHome(false);
        }
        if (isTelegramEnv()) {
          void fetchState(targetId);
        }
      },
    });
    singleInstanceRef.current = sync;
    sync.announce(getStartTournamentId() ?? selectedTournamentIdRef.current);

    return () => {
      sync.cleanup();
      singleInstanceRef.current = null;
      stopInsets();
      stopKeyboard();
    };
  }, [fetchState, livePath]);

  useEffect(() => {
    singleInstanceRef.current?.announce(selectedTournamentId);
  }, [selectedTournamentId]);

  useEffect(() => {
    if (livePath || !isTelegramEnv() || isCreating) return;
    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let pollInFlight = false;

    const getPollDelay = () => {
      const errs = consecutivePollErrorsRef.current;
      if (errs <= 0) return 2500;
      return Math.min(20_000, 2500 * Math.pow(2, errs));
    };

    const scheduleNext = () => {
      if (cancelled) return;
      if (timerId) clearTimeout(timerId);
      timerId = setTimeout(runPoll, getPollDelay());
    };

    const runPoll = () => {
      if (cancelled) return;
      if (document.visibilityState !== 'visible' || supersededRef.current || pollInFlight) {
        scheduleNext();
        return;
      }
      pollInFlight = true;
      const useLight = Boolean(!showHome && selectedTournamentId);
      void fetchState(selectedTournamentId, { light: useLight, background: true }).finally(() => {
        pollInFlight = false;
        scheduleNext();
      });
    };

    let wakeTimerId: ReturnType<typeof setTimeout> | null = null;
    const onReconnectOrWake = () => {
      if (document.visibilityState !== 'visible' || supersededRef.current) return;
      consecutivePollErrorsRef.current = 0;
      pollToastShownRef.current = false;
      if (wakeTimerId) clearTimeout(wakeTimerId);
      wakeTimerId = setTimeout(() => {
        wakeTimerId = null;
        if (!cancelled && document.visibilityState === 'visible' && !supersededRef.current) {
          runPoll();
        }
      }, 250);
    };

    scheduleNext();
    window.addEventListener('online', onReconnectOrWake);
    document.addEventListener('visibilitychange', onReconnectOrWake);

    return () => {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
      if (wakeTimerId) clearTimeout(wakeTimerId);
      window.removeEventListener('online', onReconnectOrWake);
      document.removeEventListener('visibilitychange', onReconnectOrWake);
    };
  }, [fetchState, selectedTournamentId, isCreating, showHome, livePath]);

  useEffect(() => {
    setUnreadDots({ match: false, players: false, table: false });
  }, [selectedTournamentId]);

  useEffect(() => {
    if (showHome) return;
    setUnreadDots((prev) => {
      let next = prev;
      if (mode === 'PLAYER' && playerTab === 'match' && prev.match) {
        next = { ...next, match: false };
      }
      if (mode === 'ADMIN' && adminTab === 'players' && prev.players) {
        next = { ...next, players: false };
      }
      if (
        ((mode === 'PLAYER' && playerTab === 'table') ||
          (mode === 'ADMIN' && adminTab === 'table')) &&
        prev.table
      ) {
        next = { ...next, table: false };
      }
      return next;
    });
  }, [showHome, mode, playerTab, adminTab]);

  const applySnapshot = useCallback((snap: TournamentSnapshot) => {
    requestSeqRef.current += 1;
    selectedTournamentIdRef.current = snap.tournament.id;
    lastHandledSnapshotRef.current = snap;
    setInitialLoadError(null);
    setSelectedTournamentId(snap.tournament.id);
    setAppState((prev) => {
      if (!prev) return prev;
      const list = prev.tournaments || [];
      const exists = list.some((t) => t.id === snap.tournament.id);
      const historyList = prev.tournamentHistory || [];
      const historyExists = historyList.some((t) => t.id === snap.tournament.id);
      return {
        ...prev,
        tournaments: exists
          ? list.map((t) => (t.id === snap.tournament.id ? snap.tournament : t))
          : [snap.tournament, ...list],
        tournamentHistory: historyExists
          ? historyList.map((t) =>
              t.id === snap.tournament.id
                ? {
                    ...t,
                    ...snap.tournament,
                    participantsCount: snap.players.length,
                  }
                : t
            )
          : [
              {
                ...snap.tournament,
                participantsCount: snap.players.length,
                myStats: null,
              },
              ...historyList,
            ],
        activeTournament: snap,
      };
    });
  }, []);

  const runLocked = useCallback(
    async (statusText: string, fn: () => Promise<void>) => {
      if (actionLockRef.current) return;
      actionLockRef.current = true;
      setBusy(true);
      setPendingStatus(statusText);
      try {
        await fn();
      } catch (err) {
        showError(err);
      } finally {
        actionLockRef.current = false;
        setBusy(false);
        setPendingStatus(null);
      }
    },
    [showError]
  );

  const handleCreateTournament = useCallback(
    (form: CreateTournamentForm) =>
      runLocked('Создаём турнир...', async () => {
        const snap = await apiClient.createTournament({ ...form, joinAsPlayer: true });
        applySnapshot(snap);
        setIsCreating(false);
        setShowHome(false);
        setMode('ADMIN');
        setAdminTab('players');
        setCreatedInvite({
          id: snap.tournament.id,
          name: snap.tournament.name,
          publicPath: snap.tournament.publicPath,
          scheduledAt: snap.tournament.scheduledAt,
          tzOffsetMin: snap.tournament.tzOffsetMin,
        });
        if (form.liveEnabled && !snap.tournament.publicPath) {
          notify('Турнир создан, но Live-трансляцию не удалось включить. Попробуйте в настройках', {
            variant: 'default',
            haptic: 'warning',
          });
        } else {
          notify('Турнир создан');
        }
      }),
    [applySnapshot, runLocked]
  );

  const runAction = useCallback(
    (fn: () => Promise<TournamentSnapshot>, statusText = 'Выполняем действие...', successToast?: string) =>
      runLocked(statusText, async () => {
        const snap = await fn();
        applySnapshot(snap);
        if (successToast) notify(successToast);
      }),
    [applySnapshot, runLocked]
  );

  const handleManageClubPlayer = useCallback(
    (params: { action: 'list' | 'add' | 'delete'; id?: number; name?: string }) =>
      runLocked('Обновляем список игроков...', async () => {
        const venueId = appState?.activeTournament?.tournament?.venueId ?? null;
        const res = await apiClient.manageClubPlayer({ ...params, venueId });
        setAppState((prev) => (prev ? { ...prev, clubPlayers: res.clubPlayers } : prev));
        if (params.action === 'add') notify('Игрок добавлен в клуб');
        else if (params.action === 'delete') notify('Игрок удалён из клуба');
      }),
    [runLocked, appState?.activeTournament?.tournament?.venueId]
  );

  const handleCreateVenue = useCallback(
    async (params: {
      city: string;
      name: string;
      address?: string | null;
      yandexUri?: string | null;
      tablesCount?: number | null;
      tableBrands?: string[] | null;
      tableBrandCounts?: Record<string, number> | null;
    }) => {
      const res = await apiClient.createVenue(params);
      setAppState((prev) => (prev ? { ...prev, venues: res.venues } : prev));
      notify(res.alreadyExists ? 'Место уже есть в базе — выбрали его' : 'Место добавлено');
      return res.venue;
    },
    []
  );

  const handleSaveTournamentPreset = useCallback(
    (params: { name: string; isPublic: boolean; settings: Record<string, unknown> }) =>
      runLocked('Сохраняем пресет...', async () => {
        const res = await apiClient.manageTournamentPreset({
          action: 'save',
          name: params.name,
          isPublic: params.isPublic,
          settings: params.settings,
        });
        setAppState((prev) => (prev ? { ...prev, tournamentPresets: res.presets } : prev));
        notify('Пресет сохранён');
      }),
    [runLocked]
  );

  const changeTheme = useCallback((nextTheme: Theme) => {
    setTheme(nextTheme);
    applyTheme(nextTheme);
  }, []);

  const toggleTheme = useCallback(() => {
    changeTheme(theme === 'dark' ? 'light' : 'dark');
  }, [changeTheme, theme]);

  const setClubPlayers = useCallback((clubPlayers: AppStateResponse['clubPlayers']) => {
    setAppState((prev) => (prev ? { ...prev, clubPlayers } : prev));
  }, []);

  const handleSelectTournament = useCallback(
    (tId: number) => {
      const picked = (appState?.tournaments || appState?.tournamentHistory || []).find((t) => t.id === tId);
      const uid = appState?.user.id ?? 0;
      const pickedIsAdmin = Boolean(
        picked &&
          (picked.creatorTgId === uid ||
            (Array.isArray(picked.coAdminTgIds) && picked.coAdminTgIds.includes(uid)))
      );
      selectedTournamentIdRef.current = tId;
      setSelectedTournamentId(tId);
      setShowHome(false);
      setMode(pickedIsAdmin ? 'ADMIN' : 'PLAYER');
      setPlayerTab('match');
      setAdminTab('dashboard');
      fetchState(tId);
    },
    [appState, fetchState]
  );

  const handleGoHome = useCallback(() => {
    const currentStatus = appStateRef.current?.activeTournament?.tournament.status;
    if (currentStatus === 'FINISHED') {
      selectedTournamentIdRef.current = null;
      setSelectedTournamentId(null);
      setAppState((prev) => (prev ? { ...prev, activeTournament: null } : prev));
      setShowHome(false);
      return;
    }
    setShowHome(true);
  }, []);

  const handleUpdateProfile = useCallback(
    async (payload: {
      playerRank: string | null;
      playerPosition: string | null;
      applyToTournament?: boolean;
    }) => {
      await runLocked('Сохраняем профиль...', async () => {
        const res = await apiClient.updateProfile({
          playerRank: payload.playerRank,
          playerPosition: payload.playerPosition,
          ...(selectedTournamentIdRef.current ? { tournamentId: selectedTournamentIdRef.current } : {}),
          ...(payload.applyToTournament !== undefined
            ? { applyToTournament: payload.applyToTournament }
            : {}),
        });
        setAppState((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            user: {
              ...prev.user,
              ...(res.user || {}),
            },
            ...(res.activeTournament ? { activeTournament: res.activeTournament } : {}),
          };
        });
        setProfileSetupOpen(false);
        notify('Настройки профиля сохранены');
      });
    },
    [runLocked]
  );

  useEffect(() => {
    if (!appState || staleToastShownRef.current) return;
    const uid = appState.user?.id;
    if (!uid) return;
    const list =
      appState.tournamentHistory && appState.tournamentHistory.length > 0
        ? appState.tournamentHistory
        : appState.tournaments || [];
    const staleAdmin = list.filter((t) => {
      if (!getUnfinishedPastTournamentInfo(t).isPastUnfinished) return false;
      return (
        Number(t.creatorTgId) === Number(uid) ||
        (Array.isArray(t.coAdminTgIds) && t.coAdminTgIds.map(Number).includes(Number(uid)))
      );
    });
    if (staleAdmin.length === 0) return;
    staleToastShownRef.current = true;
    const target = staleAdmin[0];
    const info = getUnfinishedPastTournamentInfo(target);
    const message =
      staleAdmin.length === 1
        ? info.isYesterday
          ? `Вчерашний турнир «${target.name}» не завершён`
          : `Турнир «${target.name}» от ${info.dateLabel} не завершён`
        : `Не завершено прошлых турниров: ${staleAdmin.length}`;
    notify(message, {
      variant: 'default',
      haptic: 'warning',
      onClick: () => {
        selectedTournamentIdRef.current = target.id;
        setSelectedTournamentId(target.id);
        setShowHome(false);
        setMode('ADMIN');
        setAdminTab('dashboard');
        void fetchState(target.id);
      },
    });
  }, [appState, fetchState]);

  const snapshot = appState?.activeTournament ?? null;
  const hideBottomNav = !snapshot;

  return {
    livePath,
    loading,
    initialLoadError,
    busy,
    pendingStatus,
    theme,
    changeTheme,
    toggleTheme,
    appState,
    setClubPlayers,
    showError,
    snapshot,
    hideBottomNav,
    selectedTournamentId,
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
  };
}
