import React, { useState, useEffect, useRef } from 'react';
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
import type { MockTest, AppSettings, TabType, ChapterProgress } from './types';
import { DEFAULT_SETTINGS } from './data/seedData';
import { getCleanInitialSyllabus } from './data/syllabusData';
import { StorageService } from './services/storage';
import { computeKPIData } from './utils/calculations';
import { isNativeCapacitor } from './utils/platform';
import {
  getChapterDueStatus,
  logRevisionForChapter,
  undoRevisionForChapter,
  resetChapterProgress,
} from './utils/spacedRepetition';
import { ThemeProvider, useTheme } from './context/ThemeContext';

const AppContent: React.FC<{
  mocks: MockTest[];
  syllabus: ChapterProgress[];
  settings: AppSettings;
  settingsSyncKey: number;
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

  // Sync theme if a backup JSON changed settings.theme
  useEffect(() => {
    if (settingsSyncKey > 0 && settings.theme) {
      setTheme(settings.theme);
    }
  }, [settingsSyncKey, settings.theme, setTheme]);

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
  const [syllabus, setSyllabus] = useState<ChapterProgress[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [settingsSyncKey, setSettingsSyncKey] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  // Initialize data on mount (strictly zero-data on fresh launch)
  useEffect(() => {
    async function initData() {
      try {
        const [loadedMocks, loadedSettings, loadedSyllabus] = await Promise.all([
          StorageService.getMocks(),
          StorageService.getSettings(),
          StorageService.getSyllabus(),
        ]);
        setMocks(Array.isArray(loadedMocks) ? loadedMocks : []);
        setSettings(loadedSettings || DEFAULT_SETTINGS);
        setSyllabus(
          Array.isArray(loadedSyllabus) && loadedSyllabus.length > 0
            ? loadedSyllabus
            : getCleanInitialSyllabus()
        );
      } catch (err) {
        console.error('Error loading initial data:', err);
        setMocks([]);
        setSyllabus(getCleanInitialSyllabus());
      } finally {
        setIsLoading(false);
      }
    }
    initData();
  }, []);

  // Keep browser/window title synchronized with selected examYear
  useEffect(() => {
    document.title = `NEET OS | UG ${settings.examYear || 2027} Mock Analytics`;
  }, [settings.examYear]);

  // Handlers
  const handleSaveMock = async (
    mockData: Omit<MockTest, 'id' | 'mockNumber'> & { id?: string; mockNumber?: number }
  ) => {
    let updatedMocks: MockTest[];

    if (mockData.id) {
      // Editing existing
      updatedMocks = mocks.map((m) =>
        m.id === mockData.id
          ? ({ ...mockData, id: m.id, mockNumber: m.mockNumber } as MockTest)
          : m
      );
    } else {
      // Adding new
      const nextMockNumber = mocks.length > 0
        ? Math.max(...mocks.map((m) => m.mockNumber)) + 1
        : 1;

      const newMock: MockTest = {
        ...mockData,
        id: `mock-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
        mockNumber: nextMockNumber,
      };
      updatedMocks = [...mocks, newMock];
    }

    setMocks(updatedMocks);
    await StorageService.saveMocks(updatedMocks);
  };

  const handleDeleteMock = async (id: string) => {
    const updated = mocks.filter((m) => m.id !== id);
    setMocks(updated);
    await StorageService.saveMocks(updated);
  };

  const handleToggleErrorAnalysis = async (id: string) => {
    const updated = mocks.map((m) =>
      m.id === id ? { ...m, errorAnalysisDone: !m.errorAnalysisDone } : m
    );
    setMocks(updated);
    await StorageService.saveMocks(updated);
  };

  const handleSaveSettings = async (newSettings: AppSettings) => {
    setSettings(newSettings);
    await StorageService.saveSettings(newSettings);
  };

  const handleUpdateSyllabusTargetDate = async (dateStr: string) => {
    const updated: AppSettings = {
      ...settings,
      syllabusTargetDate: dateStr,
    };
    setSettings(updated);
    await StorageService.saveSettings(updated);
  };

  const handleResetMocks = async (newMocks: MockTest[]) => {
    setMocks(newMocks);
    await StorageService.saveMocks(newMocks);
  };

  const handleClearAllData = async () => {
    const freshSyllabus = await StorageService.clearAllData();
    setMocks([]);
    setSyllabus(freshSyllabus);
  };

  // Syllabus Handlers
  const handleUpdateChapter = async (id: string, updates: Partial<ChapterProgress>) => {
    const updated = syllabus.map((c) => (c.id === id ? { ...c, ...updates } : c));
    setSyllabus(updated);
    await StorageService.saveSyllabus(updated);
  };

  const handleLogRevision = async (id: string) => {
    const updated = syllabus.map((c) => (c.id === id ? logRevisionForChapter(c) : c));
    setSyllabus(updated);
    await StorageService.saveSyllabus(updated);
  };

  const handleUndoRevision = async (id: string) => {
    const updated = syllabus.map((c) => (c.id === id ? undoRevisionForChapter(c) : c));
    setSyllabus(updated);
    await StorageService.saveSyllabus(updated);
  };

  const handleResetChapter = async (id: string) => {
    const updated = syllabus.map((c) => (c.id === id ? resetChapterProgress(c) : c));
    setSyllabus(updated);
    await StorageService.saveSyllabus(updated);
  };

  const handleResetSyllabus = async () => {
    const fresh = await StorageService.resetSyllabus();
    setSyllabus(fresh);
  };

  const handleExportJSON = async () => {
    await StorageService.exportJSON(mocks, settings, syllabus);
  };

  const handleImportJSON = async () => {
    const imported = await StorageService.importJSON();
    if (imported) {
      setMocks(imported.mocks);
      setSettings(imported.settings);
      setSettingsSyncKey((k) => k + 1);
      await StorageService.saveMocks(imported.mocks);
      await StorageService.saveSettings(imported.settings);
      if (imported.syllabus && imported.syllabus.length > 0) {
        setSyllabus(imported.syllabus);
        await StorageService.saveSyllabus(imported.syllabus);
      }
      alert(`Successfully imported backup!`);
    }
  };

  const handleExportCSV = async () => {
    await StorageService.exportCSV(mocks);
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
