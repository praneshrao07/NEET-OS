import React, { useState, useEffect, useRef, useCallback } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { TitleBar } from './components/TitleBar';
import { Sidebar } from './components/Sidebar';
import { BottomNav } from './components/BottomNav';
import { Header } from './components/Header';
import { Dashboard } from './components/Dashboard';
import { MockLog } from './components/MockLog';
import { Settings } from './components/Settings';
import { AddMockModal } from './components/AddMockModal';
import { SyllabusTracker } from './components/SyllabusTracker';
import type {
  MockTest,
  AppSettings,
  TabType,
  ChapterProgress,
  SyncConfig,
  SyncState,
} from './types';
import { DEFAULT_SETTINGS } from './data/seedData';
import { getCleanInitialSyllabus } from './data/syllabusData';
import { StorageService } from './services/storage';
import { computeKPIData } from './utils/calculations';
import { isNativeCapacitor } from './utils/platform';
import {
  clearSyncConfig,
  connectAndSyncGist,
  deriveSyncState,
  forcePullGistToLocal,
  forcePushLocalToGist,
  loadSyncConfig,
  saveSyncConfig,
  syncWithSmartMerge,
  type LocalSyncSnapshot,
  type MergedSyncResult,
} from './utils/gistSync';
import {
  getChapterDueStatus,
  logRevisionForChapter,
  undoRevisionForChapter,
  resetChapterProgress,
} from './utils/spacedRepetition';
import { ThemeProvider, useTheme } from './context/ThemeContext';

const AUTO_PUSH_DEBOUNCE_MS = 3000;
const FOREGROUND_SYNC_MIN_GAP_MS = 4000;

const INITIAL_SYNC_CONFIG: SyncConfig = {
  githubToken: '',
  gistId: null,
  lastSyncedAt: null,
  pendingSync: false,
  settingsUpdatedAt: null,
};

const INITIAL_SYNC_STATE: SyncState = {
  status: 'disconnected',
  isConnected: false,
  gistId: null,
  lastSyncedAt: null,
  pendingSync: false,
  lastError: null,
};

const AppContent: React.FC<{
  mocks: MockTest[];
  syllabus: ChapterProgress[];
  settings: AppSettings;
  settingsSyncKey: number;
  themeSyncKey: number;
  syncState: SyncState;
  onSyncNow: () => Promise<void>;
  onConnectSync: (token: string) => Promise<{ ok: boolean; error?: string; message?: string }>;
  onDisconnectSync: () => Promise<void>;
  onForcePush: () => Promise<{ ok: boolean; error?: string }>;
  onForcePull: () => Promise<{ ok: boolean; error?: string }>;
  onSaveMock: (mock: Omit<MockTest, 'id' | 'mockNumber'> & { id?: string; mockNumber?: number }) => Promise<void>;
  onDeleteMock: (id: string) => Promise<void>;
  onToggleErrorAnalysis: (id: string) => Promise<void>;
  onSaveSettings: (settings: AppSettings) => Promise<void>;
  onUpdateSyllabusTargetDate: (dateStr: string) => Promise<void>;
  onResetMocks: (mocks: MockTest[]) => Promise<void>;
  onClearAllData: () => Promise<void>;
  onUpdateChapter: (id: string, updates: Partial<ChapterProgress>) => Promise<void>;
  onLogRevision: (id: string) => Promise<void>;
  onUndoRevision: (id: string) => Promise<void>;
  onResetChapter: (id: string) => Promise<void>;
  onResetSyllabus: () => Promise<void>;
  onExportJSON: () => Promise<void>;
  onImportJSON: () => Promise<void>;
  onExportCSV: () => Promise<void>;
}> = ({
  mocks,
  syllabus,
  settings,
  settingsSyncKey,
  themeSyncKey,
  syncState,
  onSyncNow,
  onConnectSync,
  onDisconnectSync,
  onForcePush,
  onForcePull,
  onSaveMock,
  onDeleteMock,
  onToggleErrorAnalysis,
  onSaveSettings,
  onUpdateSyllabusTargetDate,
  onResetMocks,
  onClearAllData,
  onUpdateChapter,
  onLogRevision,
  onUndoRevision,
  onResetChapter,
  onResetSyllabus,
  onExportJSON,
  onImportJSON,
  onExportCSV,
}) => {
  const { theme, setTheme } = useTheme();
  const [currentTab, setCurrentTab] = useState<TabType>('dashboard');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingMock, setEditingMock] = useState<MockTest | null>(null);
  const examYear = settings.examYear || 2027;

  // Keep latest state in refs for the Capacitor hardware back button listener
  const isAddModalOpenRef = useRef(isAddModalOpen);
  const currentTabRef = useRef(currentTab);
  useEffect(() => {
    isAddModalOpenRef.current = isAddModalOpen;
  }, [isAddModalOpen]);
  useEffect(() => {
    currentTabRef.current = currentTab;
  }, [currentTab]);

  // Sync theme if a backup JSON or remote Gist sync changed settings.theme
  useEffect(() => {
    if (themeSyncKey > 0 && settings.theme) {
      setTheme(settings.theme);
    }
  }, [themeSyncKey, settings.theme, setTheme]);

  // Handle native Android hardware back button cleanly
  useEffect(() => {
    if (!isNativeCapacitor()) return;
    let removed = false;
    let resolvedHandle: { remove: () => Promise<void> } | null = null;
    void CapacitorApp.addListener('backButton', () => {
      if (isAddModalOpenRef.current) {
        setIsAddModalOpen(false);
        setEditingMock(null);
      } else if (currentTabRef.current !== 'dashboard') {
        setCurrentTab('dashboard');
      } else {
        void CapacitorApp.exitApp();
      }
    }).then((handle) => {
      if (removed) {
        void handle.remove();
      } else {
        resolvedHandle = handle;
      }
    });
    return () => {
      removed = true;
      if (resolvedHandle) {
        void resolvedHandle.remove();
      }
    };
  }, []);

  // Compute live KPIs
  const kpi = computeKPIData(mocks, settings);

  // Active recall due today count for navigation badge
  const dueTodayCount = syllabus.filter(
    (c) => getChapterDueStatus(c).status === 'due-today'
  ).length;

  // Next mock number
  const nextMockNumber = mocks.length > 0
    ? Math.max(...mocks.map((m) => m.mockNumber)) + 1
    : 1;

  const handleHeaderSyncClick = () => {
    if (!syncState.isConnected) {
      setCurrentTab('settings');
      return;
    }
    void onSyncNow();
  };

  return (
    <div
      className="flex flex-col h-dvh md:h-screen w-screen text-[#F5F7FA] overflow-hidden select-none transition-colors duration-250"
      style={{ backgroundColor: theme.bgPrimary }}
    >
      {/* Top Desktop Window Bar (hidden on Android / mobile non-Electron) */}
      <TitleBar examYear={examYear} />

      {/* Main App Body */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Desktop Navigation Sidebar */}
        <Sidebar
          currentTab={currentTab}
          onSelectTab={setCurrentTab}
          settings={settings}
          onOpenSettings={() => setCurrentTab('settings')}
          dueTodayCount={dueTodayCount}
        />

        {/* Workspace Area: Header + Active Tab Content */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          <Header
            kpi={kpi}
            currentTab={currentTab}
            syllabusTargetDate={settings.syllabusTargetDate}
            examYear={examYear}
            syncState={syncState}
            onSyncClick={handleHeaderSyncClick}
            onOpenAddModal={() => {
              setEditingMock(null);
              setIsAddModalOpen(true);
            }}
          />

          <main className="flex-1 min-h-0 min-w-0 overflow-hidden flex flex-col">
            {currentTab === 'dashboard' && (
              <Dashboard
                mocks={mocks}
                kpi={kpi}
                settings={settings}
                onOpenAddModal={() => {
                  setEditingMock(null);
                  setIsAddModalOpen(true);
                }}
                onToggleErrorAnalysis={onToggleErrorAnalysis}
              />
            )}

            {currentTab === 'syllabus' && (
              <SyllabusTracker
                syllabus={syllabus}
                syllabusTargetDate={settings.syllabusTargetDate}
                onUpdateTargetDate={onUpdateSyllabusTargetDate}
                onUpdateChapter={onUpdateChapter}
                onLogRevision={onLogRevision}
                onUndoRevision={onUndoRevision}
                onResetChapter={onResetChapter}
                onResetSyllabus={onResetSyllabus}
              />
            )}

            {currentTab === 'mock-log' && (
              <MockLog
                mocks={mocks}
                examYear={examYear}
                targetScore={settings.targetScore}
                onOpenAddModal={() => {
                  setEditingMock(null);
                  setIsAddModalOpen(true);
                }}
                onEditMock={(mock) => {
                  setEditingMock(mock);
                  setIsAddModalOpen(true);
                }}
                onDeleteMock={onDeleteMock}
                onToggleErrorAnalysis={onToggleErrorAnalysis}
                onExportCSV={onExportCSV}
              />
            )}

            {currentTab === 'settings' && (
              <Settings
                key={settingsSyncKey}
                settings={settings}
                mocks={mocks}
                syncState={syncState}
                onConnectSync={onConnectSync}
                onDisconnectSync={onDisconnectSync}
                onSyncNow={onSyncNow}
                onForcePush={onForcePush}
                onForcePull={onForcePull}
                onSaveSettings={onSaveSettings}
                onExportJSON={onExportJSON}
                onImportJSON={onImportJSON}
                onExportCSV={onExportCSV}
                onResetMocks={onResetMocks}
                onClearAllData={onClearAllData}
                onResetSyllabus={onResetSyllabus}
              />
            )}
          </main>
        </div>
      </div>

      {/* Mobile Bottom Navigation Bar (< 768px) */}
      <BottomNav
        currentTab={currentTab}
        onSelectTab={setCurrentTab}
        dueTodayCount={dueTodayCount}
      />

      {/* Add / Edit Mock Test Modal */}
      <AddMockModal
        isOpen={isAddModalOpen}
        onClose={() => {
          setIsAddModalOpen(false);
          setEditingMock(null);
        }}
        onSave={onSaveMock}
        editingMock={editingMock}
        nextMockNumber={nextMockNumber}
        examYear={examYear}
      />
    </div>
  );
};

export const App: React.FC = () => {
  const [mocks, setMocks] = useState<MockTest[]>([]);
  const [tombstones, setTombstones] = useState<MockTest[]>([]);
  const [syllabus, setSyllabus] = useState<ChapterProgress[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [settingsSyncKey, setSettingsSyncKey] = useState(0);
  const [themeSyncKey, setThemeSyncKey] = useState(0);
  const [syncState, setSyncState] = useState<SyncState>(INITIAL_SYNC_STATE);
  const [isLoading, setIsLoading] = useState(true);

  // Refs holding latest state for async sync triggers and debounced auto-push
  const mocksRef = useRef<MockTest[]>([]);
  const tombstonesRef = useRef<MockTest[]>([]);
  const syllabusRef = useRef<ChapterProgress[]>([]);
  const settingsRef = useRef<AppSettings>(DEFAULT_SETTINGS);
  const syncConfigRef = useRef<SyncConfig>(INITIAL_SYNC_CONFIG);

  const editGenerationRef = useRef(0);
  const syncInFlightRef = useRef(false);
  const rerunAfterFlightRef = useRef(false);
  const debounceTimerRef = useRef<number | null>(null);
  const lastSyncAttemptMsRef = useRef(0);

  useEffect(() => {
    mocksRef.current = mocks;
  }, [mocks]);
  useEffect(() => {
    tombstonesRef.current = tombstones;
  }, [tombstones]);
  useEffect(() => {
    syllabusRef.current = syllabus;
  }, [syllabus]);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const buildLocalSnapshot = useCallback((): LocalSyncSnapshot => ({
    activeMocks: mocksRef.current,
    tombstones: tombstonesRef.current,
    syllabus: syllabusRef.current,
    settings: settingsRef.current,
    settingsUpdatedAt: syncConfigRef.current.settingsUpdatedAt || settingsRef.current.updatedAt || null,
  }), []);

  const applyMergedLocally = useCallback(async (merged: MergedSyncResult, preserveThemeIfSame = true) => {
    const prevTheme = settingsRef.current.theme;
    mocksRef.current = merged.activeMocks;
    tombstonesRef.current = merged.tombstones;
    syllabusRef.current = merged.syllabus;
    settingsRef.current = merged.settings;

    setMocks(merged.activeMocks);
    setTombstones(merged.tombstones);
    setSyllabus(merged.syllabus);
    setSettings(merged.settings);
    setSettingsSyncKey((k) => k + 1);
    if (!preserveThemeIfSame || merged.settings.theme !== prevTheme) {
      setThemeSyncKey((k) => k + 1);
    }

    await Promise.all([
      StorageService.saveMocks(merged.activeMocks),
      StorageService.saveMockTombstones(merged.tombstones),
      StorageService.saveSyllabus(merged.syllabus),
      StorageService.saveSettings(merged.settings),
    ]);
  }, []);

  const clearDebounceTimer = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

  const runSyncRef = useRef<(opts?: { force?: boolean }) => Promise<{ ok: boolean; error?: string }>>(
    async () => ({ ok: false })
  );

  const scheduleDebouncedPush = useCallback(() => {
    clearDebounceTimer();
    const cfg = syncConfigRef.current;
    if (!cfg.githubToken || !cfg.gistId) return;

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setSyncState(deriveSyncState(cfg, 'pending', null));
      return;
    }

    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      void runSyncRef.current({ force: true });
    }, AUTO_PUSH_DEBOUNCE_MS);
  }, [clearDebounceTimer]);

  const runSyncNow = useCallback(async (opts?: { force?: boolean }): Promise<{ ok: boolean; error?: string }> => {
    const cfg = syncConfigRef.current;
    if (!cfg.githubToken || !cfg.gistId) {
      setSyncState(deriveSyncState(cfg, 'disconnected', null));
      return { ok: false, error: 'Cloud Sync is not connected.' };
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setSyncState(deriveSyncState(cfg, 'pending', null));
      return { ok: false, error: 'Offline — changes queued locally.' };
    }

    const nowMs = Date.now();
    if (
      !opts?.force &&
      !cfg.pendingSync &&
      nowMs - lastSyncAttemptMsRef.current < FOREGROUND_SYNC_MIN_GAP_MS
    ) {
      return { ok: true };
    }

    if (syncInFlightRef.current) {
      rerunAfterFlightRef.current = true;
      return { ok: true };
    }

    clearDebounceTimer();
    syncInFlightRef.current = true;
    lastSyncAttemptMsRef.current = nowMs;
    const startGen = editGenerationRef.current;

    setSyncState(deriveSyncState(cfg, 'syncing', null));

    try {
      const { outcome, config: nextCfg } = await syncWithSmartMerge(cfg, buildLocalSnapshot());
      const editedDuringSync = editGenerationRef.current !== startGen;

      if (outcome.ok) {
        if (editedDuringSync) {
          // Preserve local edits made mid-flight and schedule another debounced sync
          const updatedCfg: SyncConfig = {
            ...nextCfg,
            pendingSync: true,
          };
          syncConfigRef.current = updatedCfg;
          await saveSyncConfig(updatedCfg);
          setSyncState(deriveSyncState(updatedCfg, 'pending', null));
          scheduleDebouncedPush();
        } else {
          syncConfigRef.current = nextCfg;
          if (outcome.merged?.localChanged) {
            await applyMergedLocally(outcome.merged);
          }
          setSyncState(outcome.state);
        }
        return { ok: true };
      }

      setSyncState(outcome.state);
      return { ok: false, error: outcome.error };
    } finally {
      syncInFlightRef.current = false;
      if (rerunAfterFlightRef.current) {
        rerunAfterFlightRef.current = false;
        scheduleDebouncedPush();
      }
    }
  }, [applyMergedLocally, buildLocalSnapshot, clearDebounceTimer, scheduleDebouncedPush]);

  useEffect(() => {
    runSyncRef.current = runSyncNow;
  }, [runSyncNow]);

  const markLocalEdit = useCallback(async (settingsTimestamp?: string) => {
    editGenerationRef.current += 1;
    const cfg = syncConfigRef.current;
    const isConnected = Boolean(cfg.githubToken && cfg.gistId);

    const nextCfg: SyncConfig = {
      ...cfg,
      pendingSync: isConnected ? true : cfg.pendingSync,
      settingsUpdatedAt: settingsTimestamp ?? cfg.settingsUpdatedAt ?? null,
    };
    syncConfigRef.current = nextCfg;

    if (isConnected) {
      await saveSyncConfig(nextCfg);
      setSyncState(deriveSyncState(nextCfg, 'pending', null));
      scheduleDebouncedPush();
    } else if (settingsTimestamp) {
      await saveSyncConfig(nextCfg);
    }
  }, [scheduleDebouncedPush]);

  // Initialize data & sync config on mount (strictly zero-data on fresh launch)
  useEffect(() => {
    let active = true;
    async function initData() {
      let loadedConfig: SyncConfig = { ...INITIAL_SYNC_CONFIG };
      try {
        const [loadedMocks, loadedTombstones, loadedSettings, loadedSyllabus, cfg] = await Promise.all([
          StorageService.getMocks(),
          StorageService.getMockTombstones(),
          StorageService.getSettings(),
          StorageService.getSyllabus(),
          loadSyncConfig(),
        ]);
        if (!active) return;
        const safeMocks = Array.isArray(loadedMocks) ? loadedMocks : [];
        const safeTombstones = Array.isArray(loadedTombstones) ? loadedTombstones : [];
        const safeSettings = loadedSettings || DEFAULT_SETTINGS;
        const safeSyllabus =
          Array.isArray(loadedSyllabus) && loadedSyllabus.length > 0
            ? loadedSyllabus
            : getCleanInitialSyllabus();

        loadedConfig = cfg;
        mocksRef.current = safeMocks;
        tombstonesRef.current = safeTombstones;
        settingsRef.current = safeSettings;
        syllabusRef.current = safeSyllabus;
        syncConfigRef.current = cfg;

        setMocks(safeMocks);
        setTombstones(safeTombstones);
        setSettings(safeSettings);
        setSyllabus(safeSyllabus);
        setSyncState(deriveSyncState(cfg));
      } catch (err) {
        console.error('Error loading initial data:', err);
        setMocks([]);
        setTombstones([]);
        setSyllabus(getCleanInitialSyllabus());
      } finally {
        if (active) {
          setIsLoading(false);
          if (
            loadedConfig.githubToken &&
            loadedConfig.gistId &&
            (typeof navigator === 'undefined' || navigator.onLine)
          ) {
            void runSyncRef.current({ force: true });
          }
        }
      }
    }
    void initData();
    return () => {
      active = false;
      clearDebounceTimer();
    };
  }, [clearDebounceTimer]);

  // Automatic pull & reconcile triggers: online, visibilitychange, and Capacitor appStateChange
  useEffect(() => {
    const handleOnline = () => {
      const cfg = syncConfigRef.current;
      if (cfg.githubToken && cfg.gistId) {
        void runSyncRef.current({ force: true });
      }
    };

    const handleOffline = () => {
      const cfg = syncConfigRef.current;
      if (cfg.githubToken && cfg.gistId) {
        setSyncState(deriveSyncState(cfg, 'pending', null));
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        const cfg = syncConfigRef.current;
        if (cfg.githubToken && cfg.gistId && navigator.onLine) {
          void runSyncRef.current();
        }
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    let removed = false;
    let appStateHandle: { remove: () => Promise<void> } | null = null;
    if (isNativeCapacitor()) {
      void CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          const cfg = syncConfigRef.current;
          if (cfg.githubToken && cfg.gistId && navigator.onLine) {
            void runSyncRef.current();
          }
        }
      }).then((handle) => {
        if (removed) {
          void handle.remove();
        } else {
          appStateHandle = handle;
        }
      });
    }

    return () => {
      removed = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (appStateHandle) {
        void appStateHandle.remove();
      }
    };
  }, []);

  // Keep browser/window title synchronized with selected examYear
  useEffect(() => {
    document.title = `NEET OS | UG ${settings.examYear || 2027} Mock Analytics`;
  }, [settings.examYear]);

  // Cloud Sync UI Handlers
  const handleConnectSync = async (token: string) => {
    clearDebounceTimer();
    setSyncState((prev) => ({ ...prev, status: 'syncing', lastError: null }));
    const { outcome, config } = await connectAndSyncGist(token, buildLocalSnapshot());
    if (outcome.ok) {
      syncConfigRef.current = config;
      lastSyncAttemptMsRef.current = Date.now();
      if (outcome.merged?.localChanged) {
        await applyMergedLocally(outcome.merged);
      }
      setSyncState(outcome.state);
      return {
        ok: true,
        message: outcome.merged?.localChanged
          ? 'Connected and merged cloud data seamlessly.'
          : 'Connected and synced to private GitHub Gist.',
      };
    }
    setSyncState(outcome.state);
    return { ok: false, error: outcome.error };
  };

  const handleDisconnectSync = async () => {
    clearDebounceTimer();
    const cleared = await clearSyncConfig();
    syncConfigRef.current = cleared;
    setSyncState(deriveSyncState(cleared, 'disconnected', null));
  };

  const handleManualSyncNow = async () => {
    await runSyncNow({ force: true });
  };

  const handleForcePush = async () => {
    clearDebounceTimer();
    const cfg = syncConfigRef.current;
    setSyncState(deriveSyncState(cfg, 'syncing', null));
    const { outcome, config } = await forcePushLocalToGist(cfg, buildLocalSnapshot());
    syncConfigRef.current = config;
    setSyncState(outcome.state);
    lastSyncAttemptMsRef.current = Date.now();
    return { ok: outcome.ok, error: outcome.error };
  };

  const handleForcePull = async () => {
    clearDebounceTimer();
    const cfg = syncConfigRef.current;
    setSyncState(deriveSyncState(cfg, 'syncing', null));
    const { outcome, config } = await forcePullGistToLocal(cfg);
    if (outcome.ok && outcome.merged) {
      syncConfigRef.current = config;
      await applyMergedLocally(outcome.merged, false);
      setSyncState(outcome.state);
      lastSyncAttemptMsRef.current = Date.now();
      return { ok: true };
    }
    setSyncState(outcome.state);
    return { ok: false, error: outcome.error };
  };

  // Local-first Data Handlers (stamp updatedAt + tombstones + queue debounced sync)
  const handleSaveMock = async (
    mockData: Omit<MockTest, 'id' | 'mockNumber'> & { id?: string; mockNumber?: number }
  ) => {
    const now = new Date().toISOString();
    let updatedMocks: MockTest[];
    let nextTombstones = tombstonesRef.current;

    if (mockData.id) {
      updatedMocks = mocksRef.current.map((m) =>
        m.id === mockData.id
          ? ({ ...mockData, id: m.id, mockNumber: m.mockNumber, updatedAt: now, deletedAt: undefined } as MockTest)
          : m
      );
      nextTombstones = nextTombstones.filter((t) => t.id !== mockData.id);
    } else {
      const nextMockNumber = mocksRef.current.length > 0
        ? Math.max(...mocksRef.current.map((m) => m.mockNumber)) + 1
        : 1;

      const newMock: MockTest = {
        ...mockData,
        id: `mock-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        mockNumber: nextMockNumber,
        updatedAt: now,
      };
      updatedMocks = [...mocksRef.current, newMock];
    }

    mocksRef.current = updatedMocks;
    tombstonesRef.current = nextTombstones;
    setMocks(updatedMocks);
    setTombstones(nextTombstones);
    await Promise.all([
      StorageService.saveMocks(updatedMocks),
      StorageService.saveMockTombstones(nextTombstones),
    ]);
    await markLocalEdit();
  };

  const handleDeleteMock = async (id: string) => {
    const now = new Date().toISOString();
    const target = mocksRef.current.find((m) => m.id === id);
    const updatedMocks = mocksRef.current.filter((m) => m.id !== id);
    const nextTombstones = target
      ? [
          ...tombstonesRef.current.filter((t) => t.id !== id),
          { ...target, updatedAt: now, deletedAt: now },
        ]
      : tombstonesRef.current;

    mocksRef.current = updatedMocks;
    tombstonesRef.current = nextTombstones;
    setMocks(updatedMocks);
    setTombstones(nextTombstones);
    await Promise.all([
      StorageService.saveMocks(updatedMocks),
      StorageService.saveMockTombstones(nextTombstones),
    ]);
    await markLocalEdit();
  };

  const handleToggleErrorAnalysis = async (id: string) => {
    const now = new Date().toISOString();
    const updated = mocksRef.current.map((m) =>
      m.id === id ? { ...m, errorAnalysisDone: !m.errorAnalysisDone, updatedAt: now } : m
    );
    mocksRef.current = updated;
    setMocks(updated);
    await StorageService.saveMocks(updated);
    await markLocalEdit();
  };

  const handleSaveSettings = async (newSettings: AppSettings) => {
    const now = new Date().toISOString();
    const stamped: AppSettings = { ...newSettings, updatedAt: now };
    settingsRef.current = stamped;
    setSettings(stamped);
    await StorageService.saveSettings(stamped);
    await markLocalEdit(now);
  };

  const handleUpdateSyllabusTargetDate = async (dateStr: string) => {
    const now = new Date().toISOString();
    const updated: AppSettings = {
      ...settingsRef.current,
      syllabusTargetDate: dateStr,
      updatedAt: now,
    };
    settingsRef.current = updated;
    setSettings(updated);
    await StorageService.saveSettings(updated);
    await markLocalEdit(now);
  };

  const handleResetMocks = async (newMocks: MockTest[]) => {
    const now = new Date().toISOString();
    const incomingIds = new Set(newMocks.map((m) => m.id));
    const removedTombstones = mocksRef.current
      .filter((m) => !incomingIds.has(m.id))
      .map((m) => ({ ...m, updatedAt: now, deletedAt: now }));
    const nextTombstones = [
      ...tombstonesRef.current.filter((t) => !incomingIds.has(t.id)),
      ...removedTombstones,
    ];
    const stampedMocks = newMocks.map((m) => ({ ...m, updatedAt: now, deletedAt: undefined }));

    mocksRef.current = stampedMocks;
    tombstonesRef.current = nextTombstones;
    setMocks(stampedMocks);
    setTombstones(nextTombstones);
    await Promise.all([
      StorageService.saveMocks(stampedMocks),
      StorageService.saveMockTombstones(nextTombstones),
    ]);
    await markLocalEdit();
  };

  const handleClearAllData = async () => {
    const now = new Date().toISOString();
    const clearedTombstones = [
      ...tombstonesRef.current,
      ...mocksRef.current.map((m) => ({ ...m, updatedAt: now, deletedAt: now })),
    ];
    // Deduplicate tombstones by id keeping latest
    const dedupMap = new Map<string, MockTest>();
    for (const t of clearedTombstones) {
      dedupMap.set(t.id, t);
    }
    const nextTombstones = Array.from(dedupMap.values());

    const freshSyllabus = getCleanInitialSyllabus().map((ch) => ({ ...ch, updatedAt: now }));

    mocksRef.current = [];
    tombstonesRef.current = nextTombstones;
    syllabusRef.current = freshSyllabus;
    setMocks([]);
    setTombstones(nextTombstones);
    setSyllabus(freshSyllabus);

    await Promise.all([
      StorageService.saveMocks([]),
      StorageService.saveMockTombstones(nextTombstones),
      StorageService.saveSyllabus(freshSyllabus),
    ]);
    await markLocalEdit();
  };

  // Syllabus Handlers
  const handleUpdateChapter = async (id: string, updates: Partial<ChapterProgress>) => {
    const now = new Date().toISOString();
    const updated = syllabusRef.current.map((c) =>
      c.id === id ? { ...c, ...updates, updatedAt: now } : c
    );
    syllabusRef.current = updated;
    setSyllabus(updated);
    await StorageService.saveSyllabus(updated);
    await markLocalEdit();
  };

  const handleLogRevision = async (id: string) => {
    const now = new Date().toISOString();
    const updated = syllabusRef.current.map((c) =>
      c.id === id ? { ...logRevisionForChapter(c), updatedAt: now } : c
    );
    syllabusRef.current = updated;
    setSyllabus(updated);
    await StorageService.saveSyllabus(updated);
    await markLocalEdit();
  };

  const handleUndoRevision = async (id: string) => {
    const now = new Date().toISOString();
    const updated = syllabusRef.current.map((c) =>
      c.id === id ? { ...undoRevisionForChapter(c), updatedAt: now } : c
    );
    syllabusRef.current = updated;
    setSyllabus(updated);
    await StorageService.saveSyllabus(updated);
    await markLocalEdit();
  };

  const handleResetChapter = async (id: string) => {
    const now = new Date().toISOString();
    const updated = syllabusRef.current.map((c) =>
      c.id === id ? { ...resetChapterProgress(c), updatedAt: now } : c
    );
    syllabusRef.current = updated;
    setSyllabus(updated);
    await StorageService.saveSyllabus(updated);
    await markLocalEdit();
  };

  const handleResetSyllabus = async () => {
    const now = new Date().toISOString();
    const fresh = getCleanInitialSyllabus().map((ch) => ({ ...ch, updatedAt: now }));
    syllabusRef.current = fresh;
    setSyllabus(fresh);
    await StorageService.saveSyllabus(fresh);
    await markLocalEdit();
  };

  const handleExportJSON = async () => {
    await StorageService.exportJSON(mocksRef.current, settingsRef.current, syllabusRef.current);
  };

  const handleImportJSON = async () => {
    const imported = await StorageService.importJSON();
    if (imported) {
      const now = new Date().toISOString();
      const importedIds = new Set(imported.mocks.map((m) => m.id));
      const removedTombstones = mocksRef.current
        .filter((m) => !importedIds.has(m.id))
        .map((m) => ({ ...m, updatedAt: now, deletedAt: now }));
      const nextTombstones = [
        ...tombstonesRef.current.filter((t) => !importedIds.has(t.id)),
        ...removedTombstones,
      ];
      const stampedMocks = imported.mocks.map((m) => ({ ...m, updatedAt: now, deletedAt: undefined }));
      const stampedSettings: AppSettings = { ...imported.settings, updatedAt: now };

      mocksRef.current = stampedMocks;
      tombstonesRef.current = nextTombstones;
      settingsRef.current = stampedSettings;
      setMocks(stampedMocks);
      setTombstones(nextTombstones);
      setSettings(stampedSettings);
      setSettingsSyncKey((k) => k + 1);
      setThemeSyncKey((k) => k + 1);

      await Promise.all([
        StorageService.saveMocks(stampedMocks),
        StorageService.saveMockTombstones(nextTombstones),
        StorageService.saveSettings(stampedSettings),
      ]);

      if (imported.syllabus && imported.syllabus.length > 0) {
        const stampedSyllabus = imported.syllabus.map((c) => ({ ...c, updatedAt: now }));
        syllabusRef.current = stampedSyllabus;
        setSyllabus(stampedSyllabus);
        await StorageService.saveSyllabus(stampedSyllabus);
      }
      await markLocalEdit(now);
      alert(`Successfully imported backup!`);
    }
  };

  const handleExportCSV = async () => {
    await StorageService.exportCSV(mocksRef.current);
  };

  if (isLoading) {
    return (
      <div className="h-screen w-screen bg-[#05070B] flex flex-col items-center justify-center text-white">
        <div className="w-12 h-12 rounded-xl bg-blue-600/20 border border-[#00A8FF]/50 flex items-center justify-center animate-pulse shadow-[0_0_20px_rgba(0,168,255,0.4)]">
          <span className="text-[#00A8FF] font-bold text-lg font-heading">N</span>
        </div>
        <p className="mt-4 text-xs font-mono text-slate-400">Initializing NEET OS Engine...</p>
      </div>
    );
  }

  return (
    <ThemeProvider initialThemeId={settings.theme}>
      <AppContent
        mocks={mocks}
        syllabus={syllabus}
        settings={settings}
        settingsSyncKey={settingsSyncKey}
        themeSyncKey={themeSyncKey}
        syncState={syncState}
        onSyncNow={handleManualSyncNow}
        onConnectSync={handleConnectSync}
        onDisconnectSync={handleDisconnectSync}
        onForcePush={handleForcePush}
        onForcePull={handleForcePull}
        onSaveMock={handleSaveMock}
        onDeleteMock={handleDeleteMock}
        onToggleErrorAnalysis={handleToggleErrorAnalysis}
        onSaveSettings={handleSaveSettings}
        onUpdateSyllabusTargetDate={handleUpdateSyllabusTargetDate}
        onResetMocks={handleResetMocks}
        onClearAllData={handleClearAllData}
        onUpdateChapter={handleUpdateChapter}
        onLogRevision={handleLogRevision}
        onUndoRevision={handleUndoRevision}
        onResetChapter={handleResetChapter}
        onResetSyllabus={handleResetSyllabus}
        onExportJSON={handleExportJSON}
        onImportJSON={handleImportJSON}
        onExportCSV={handleExportCSV}
      />
    </ThemeProvider>
  );
};

export default App;
