import { Preferences } from '@capacitor/preferences';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { MockTest, AppSettings, ChapterProgress } from '../types';
import type { ThemeId } from '../types/theme';
import { THEMES } from '../types/theme';
import { DEFAULT_SETTINGS } from '../data/seedData';
import { getCleanInitialSyllabus } from '../data/syllabusData';
import { getDefaultSyllabusTargetDate } from '../utils/spacedRepetition';
import { isElectronRuntime, isNativeCapacitor } from '../utils/platform';

// Augment window object for Electron API bridge
declare global {
  interface Window {
    electronAPI?: {
      getMocks: () => Promise<MockTest[]>;
      saveMocks: (mocks: MockTest[]) => Promise<boolean>;
      getSettings: () => Promise<AppSettings>;
      saveSettings: (settings: AppSettings) => Promise<boolean>;
      getSyllabus: () => Promise<ChapterProgress[] | null>;
      saveSyllabus: (syllabus: ChapterProgress[]) => Promise<boolean>;
      exportData: (content: string, defaultFileName: string, filterName: string, extensions: string[]) => Promise<boolean>;
      importData: () => Promise<string | null>;
      minimizeWindow: () => void;
      maximizeWindow: () => void;
      closeWindow: () => void;
      isMaximized: () => Promise<boolean>;
    };
  }
}

export const STORAGE_KEYS = {
  MOCKS: 'neet_mock_tracker_mocks_v1',
  MOCK_TOMBSTONES: 'neet_mock_tracker_mock_tombstones_v1',
  SETTINGS: 'neet_mock_tracker_settings_v1',
  SYLLABUS: 'neet_mock_tracker_syllabus_v1',
  THEME: 'neet_mock_tracker_theme_v1',
};

function readLocalStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch (e) {
    console.error(`Failed reading localStorage key "${key}":`, e);
    return null;
  }
}

function writeLocalStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch (e) {
    console.error(`Failed saving localStorage key "${key}":`, e);
  }
}

async function readNonElectronKey(key: string): Promise<string | null> {
  if (isNativeCapacitor()) {
    try {
      const { value } = await Preferences.get({ key });
      if (value !== null && value !== undefined) {
        return value;
      }
    } catch (e) {
      console.warn(`Error reading Capacitor Preferences key "${key}", falling back to localStorage:`, e);
    }
  }
  return readLocalStorage(key);
}

async function writeNonElectronKey(key: string, value: string): Promise<void> {
  // Mirror to localStorage for fast synchronous theme boot & backup fallback
  writeLocalStorage(key, value);

  if (isNativeCapacitor()) {
    try {
      await Preferences.set({ key, value });
    } catch (e) {
      console.error(`Failed saving Capacitor Preferences key "${key}":`, e);
    }
  }
}

function isValidThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && value in THEMES;
}

function normalizeSettings(raw: Partial<AppSettings> | null | undefined): AppSettings {
  const merged: AppSettings = {
    ...DEFAULT_SETTINGS,
    syllabusTargetDate: getDefaultSyllabusTargetDate(),
    ...(raw || {}),
  };

  // Migrate legacy default uncustomized name from v0.2 when examYear wasn't yet saved
  if (raw && raw.examYear === undefined && raw.studentName === 'Aspirant 2026') {
    merged.studentName = '';
  }

  if (!merged.examYear || isNaN(Number(merged.examYear))) {
    merged.examYear = DEFAULT_SETTINGS.examYear;
  } else {
    merged.examYear = Number(merged.examYear);
  }

  if (!merged.syllabusTargetDate || !/^\d{4}-\d{2}-\d{2}$/.test(merged.syllabusTargetDate)) {
    merged.syllabusTargetDate = getDefaultSyllabusTargetDate();
  }

  if (!isValidThemeId(merged.theme)) {
    merged.theme = DEFAULT_SETTINGS.theme;
  }

  return merged;
}

function triggerBrowserBlobDownload(content: string, fileName: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Delay revocation so mobile browsers/WebViews finish initiating the download
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function exportFileCrossPlatform(
  content: string,
  fileName: string,
  filterName: string,
  extensions: string[],
  mimeType: string
): Promise<boolean> {
  // 1. Windows Electron Desktop (unchanged IPC flow)
  if (window.electronAPI) {
    return window.electronAPI.exportData(content, fileName, filterName, extensions);
  }

  // 2. Native Android / Capacitor (write to app cache + open native Share sheet; zero storage permissions needed)
  if (isNativeCapacitor()) {
    try {
      const writeResult = await Filesystem.writeFile({
        path: fileName,
        data: content,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
      });

      await Share.share({
        title: fileName,
        url: writeResult.uri,
        dialogTitle: `Save or Share ${fileName}`,
      });
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      // Treat user cancelling the Android share sheet as a clean no-op
      if (/cancel/i.test(message)) {
        return false;
      }
      console.warn('Native export/share failed, falling back to Blob download:', err);
    }
  }

  // 3. Standard Web / Fallback Blob download
  triggerBrowserBlobDownload(content, fileName, mimeType);
  return true;
}

function pickJsonFileViaInput(): Promise<string | null> {
  return new Promise<string | null>((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    // Include application/json and text/plain so Android document pickers don't grey out .json files
    input.accept = '.json,application/json,text/plain';
    input.style.position = 'fixed';
    input.style.left = '-9999px';
    input.style.opacity = '0';

    let settled = false;
    const cleanup = () => {
      if (input.parentNode) {
        input.parentNode.removeChild(input);
      }
    };
    const finish = (value: string | null) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(value);
    };

    input.addEventListener('cancel', () => finish(null), { once: true });
    input.addEventListener(
      'change',
      async (e) => {
        const file = (e.target as HTMLInputElement).files?.[0];
        if (!file) {
          finish(null);
          return;
        }
        try {
          if (typeof file.text === 'function') {
            const text = await file.text();
            finish(text);
          } else {
            const reader = new FileReader();
            reader.onload = (event) => finish(typeof event.target?.result === 'string' ? event.target.result : null);
            reader.onerror = () => finish(null);
            reader.readAsText(file);
          }
        } catch {
          finish(null);
        }
      },
      { once: true }
    );

    document.body.appendChild(input);
    input.click();
  });
}

export const StorageService = {
  getStorageBackend(): 'electron' | 'capacitor' | 'web' {
    if (isElectronRuntime()) return 'electron';
    if (isNativeCapacitor()) return 'capacitor';
    return 'web';
  },

  async getMocks(): Promise<MockTest[]> {
    if (window.electronAPI) {
      try {
        const electronMocks = await window.electronAPI.getMocks();
        if (Array.isArray(electronMocks)) {
          return electronMocks.filter((m) => m && !m.deletedAt);
        }
      } catch (err) {
        console.warn('Error reading from Electron storage, falling back:', err);
      }
    }

    try {
      const stored = await readNonElectronKey(STORAGE_KEYS.MOCKS);
      if (stored !== null) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          return parsed.filter((m) => m && !m.deletedAt);
        }
      }
    } catch (e) {
      console.error('Failed reading mocks:', e);
    }

    return [];
  },

  async saveMocks(mocks: MockTest[]): Promise<void> {
    const cleanMocks = mocks.filter((m) => !m.deletedAt);
    const serialized = JSON.stringify(cleanMocks);

    if (window.electronAPI) {
      writeLocalStorage(STORAGE_KEYS.MOCKS, serialized);
      try {
        await window.electronAPI.saveMocks(cleanMocks);
      } catch (err) {
        console.error('Failed saving to Electron AppData:', err);
      }
      return;
    }

    await writeNonElectronKey(STORAGE_KEYS.MOCKS, serialized);
  },

  async getMockTombstones(): Promise<MockTest[]> {
    try {
      const stored = await readNonElectronKey(STORAGE_KEYS.MOCK_TOMBSTONES);
      if (stored !== null) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          return parsed.filter((m) => m && typeof m.id === 'string' && Boolean(m.deletedAt));
        }
      }
    } catch (e) {
      console.error('Failed reading mock tombstones:', e);
    }
    return [];
  },

  async saveMockTombstones(tombstones: MockTest[]): Promise<void> {
    const serialized = JSON.stringify(tombstones.filter((m) => Boolean(m.deletedAt)));
    await writeNonElectronKey(STORAGE_KEYS.MOCK_TOMBSTONES, serialized);
  },

  async getSettings(): Promise<AppSettings> {
    if (window.electronAPI) {
      try {
        const electronSettings = await window.electronAPI.getSettings();
        if (electronSettings && typeof electronSettings === 'object') {
          return normalizeSettings(electronSettings);
        }
      } catch (err) {
        console.warn('Error reading Electron settings, falling back:', err);
      }
    }

    try {
      const stored = await readNonElectronKey(STORAGE_KEYS.SETTINGS);
      if (stored) {
        const parsed = JSON.parse(stored) as Partial<AppSettings>;
        if (!isValidThemeId(parsed.theme)) {
          const savedTheme = await readNonElectronKey(STORAGE_KEYS.THEME);
          if (isValidThemeId(savedTheme)) {
            parsed.theme = savedTheme;
          }
        }
        return normalizeSettings(parsed);
      }

      const savedTheme = await readNonElectronKey(STORAGE_KEYS.THEME);
      if (isValidThemeId(savedTheme)) {
        return normalizeSettings({ ...DEFAULT_SETTINGS, theme: savedTheme });
      }
    } catch (e) {
      console.error('Failed reading settings:', e);
    }

    return normalizeSettings(DEFAULT_SETTINGS);
  },

  async saveSettings(settings: AppSettings): Promise<void> {
    const serialized = JSON.stringify(settings);

    if (window.electronAPI) {
      writeLocalStorage(STORAGE_KEYS.SETTINGS, serialized);
      if (isValidThemeId(settings.theme)) {
        writeLocalStorage(STORAGE_KEYS.THEME, settings.theme);
      }
      try {
        await window.electronAPI.saveSettings(settings);
      } catch (err) {
        console.error('Failed saving settings to Electron:', err);
      }
      return;
    }

    await writeNonElectronKey(STORAGE_KEYS.SETTINGS, serialized);
    if (isValidThemeId(settings.theme)) {
      await writeNonElectronKey(STORAGE_KEYS.THEME, settings.theme);
    }
  },

  async saveTheme(themeId: ThemeId): Promise<void> {
    if (!isValidThemeId(themeId)) return;
    if (window.electronAPI) {
      writeLocalStorage(STORAGE_KEYS.THEME, themeId);
      return;
    }
    await writeNonElectronKey(STORAGE_KEYS.THEME, themeId);
  },

  async getSyllabus(): Promise<ChapterProgress[]> {
    if (window.electronAPI) {
      try {
        const electronSyllabus = await window.electronAPI.getSyllabus();
        if (Array.isArray(electronSyllabus) && electronSyllabus.length > 0) {
          return electronSyllabus;
        }
      } catch (err) {
        console.warn('Error reading Electron syllabus, falling back:', err);
      }
    }

    try {
      const stored = await readNonElectronKey(STORAGE_KEYS.SYLLABUS);
      if (stored !== null) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (e) {
      console.error('Failed reading syllabus:', e);
    }

    return getCleanInitialSyllabus();
  },

  async saveSyllabus(syllabus: ChapterProgress[]): Promise<void> {
    const serialized = JSON.stringify(syllabus);

    if (window.electronAPI) {
      writeLocalStorage(STORAGE_KEYS.SYLLABUS, serialized);
      try {
        await window.electronAPI.saveSyllabus(syllabus);
      } catch (err) {
        console.error('Failed saving syllabus to Electron:', err);
      }
      return;
    }

    await writeNonElectronKey(STORAGE_KEYS.SYLLABUS, serialized);
  },

  async resetSyllabus(): Promise<ChapterProgress[]> {
    const fresh = getCleanInitialSyllabus();
    await this.saveSyllabus(fresh);
    return fresh;
  },

  async clearAllData(): Promise<ChapterProgress[]> {
    const freshSyllabus = getCleanInitialSyllabus();
    await Promise.all([
      this.saveMocks([]),
      this.saveSyllabus(freshSyllabus),
    ]);
    return freshSyllabus;
  },

  async exportJSON(mocks: MockTest[], settings: AppSettings, syllabus?: ChapterProgress[]): Promise<void> {
    // Strictly export app data only — sync tokens and gistId are stored separately and never included here
    const safeSettings: AppSettings = {
      targetScore: settings.targetScore,
      totalMocksGoal: settings.totalMocksGoal,
      studentName: settings.studentName,
      targetCollege: settings.targetCollege,
      examYear: settings.examYear,
      syllabusTargetDate: settings.syllabusTargetDate,
      theme: settings.theme,
      updatedAt: settings.updatedAt,
    };

    const payload = JSON.stringify({
      version: '0.5.0',
      exportedAt: new Date().toISOString(),
      settings: safeSettings,
      mocks: mocks.filter((m) => !m.deletedAt),
      syllabus: syllabus || undefined,
    }, null, 2);

    const fileName = `neet-os-backup-${new Date().toISOString().slice(0, 10)}.json`;
    await exportFileCrossPlatform(payload, fileName, 'JSON Files', ['json'], 'application/json');
  },

  async exportCSV(mocks: MockTest[]): Promise<void> {
    const headers = [
      'Mock Number',
      'Mock Name',
      'Date',
      'Physics (/180)',
      'Chemistry (/180)',
      'Biology (/360)',
      'Total Marks (/720)',
      'Attempted (/180)',
      'Mistakes',
      'Correct',
      'Unattempted',
      'Accuracy %',
      'Error Analysis Done',
      'Notes'
    ];

    const rows = mocks.map(m => [
      m.mockNumber,
      `"${m.name.replace(/"/g, '""')}"`,
      m.date,
      m.physics,
      m.chemistry,
      m.biology,
      m.total,
      m.attempted,
      m.mistakes,
      m.correct,
      m.unattempted,
      m.accuracy.toFixed(1),
      m.errorAnalysisDone ? 'Yes' : 'No',
      `"${(m.notes || '').replace(/"/g, '""')}"`
    ]);

    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const fileName = `neet-mock-records-${new Date().toISOString().slice(0, 10)}.csv`;
    await exportFileCrossPlatform(csvContent, fileName, 'CSV Files', ['csv'], 'text/csv;charset=utf-8;');
  },

  async importJSON(): Promise<{ mocks: MockTest[]; settings: AppSettings; syllabus?: ChapterProgress[] } | null> {
    let rawContent: string | null = null;

    if (window.electronAPI) {
      rawContent = await window.electronAPI.importData();
    } else {
      rawContent = await pickJsonFileViaInput();
    }

    if (!rawContent) return null;

    try {
      const data = JSON.parse(rawContent);
      if (Array.isArray(data)) {
        return {
          mocks: data.filter((m) => m && typeof m.id === 'string' && !m.deletedAt),
          settings: normalizeSettings(DEFAULT_SETTINGS),
        };
      }
      if (data.mocks && Array.isArray(data.mocks)) {
        return {
          mocks: data.mocks.filter((m: MockTest) => m && typeof m.id === 'string' && !m.deletedAt),
          settings: normalizeSettings(data.settings),
          syllabus: Array.isArray(data.syllabus) ? data.syllabus : undefined,
        };
      }
      throw new Error('Unrecognized mock data format');
    } catch (err) {
      console.error('Failed to parse imported JSON:', err);
      alert('Failed to parse imported JSON file. Please ensure it is a valid NEET Mock Tracker backup.');
      return null;
    }
  }
};
