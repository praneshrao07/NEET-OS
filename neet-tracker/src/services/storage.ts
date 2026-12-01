import type { MockTest, AppSettings, ChapterProgress } from '../types';
import { DEFAULT_SETTINGS } from '../data/seedData';
import { getCleanInitialSyllabus } from '../data/syllabusData';
import { getDefaultSyllabusTargetDate } from '../utils/spacedRepetition';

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

const STORAGE_KEYS = {
  MOCKS: 'neet_mock_tracker_mocks_v1',
  SETTINGS: 'neet_mock_tracker_settings_v1',
  SYLLABUS: 'neet_mock_tracker_syllabus_v1',
};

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

  return merged;
}

export const StorageService = {
  async getMocks(): Promise<MockTest[]> {
    if (window.electronAPI) {
      try {
        const electronMocks = await window.electronAPI.getMocks();
        if (Array.isArray(electronMocks)) {
          return electronMocks;
        }
      } catch (err) {
        console.warn('Error reading from Electron storage, falling back:', err);
      }
    }

    try {
      const stored = localStorage.getItem(STORAGE_KEYS.MOCKS);
      if (stored !== null) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch (e) {
      console.error('Failed reading localStorage mocks:', e);
    }

    return [];
  },

  async saveMocks(mocks: MockTest[]): Promise<void> {
    try {
      localStorage.setItem(STORAGE_KEYS.MOCKS, JSON.stringify(mocks));
    } catch (e) {
      console.error('Failed saving to localStorage:', e);
    }

    if (window.electronAPI) {
      try {
        await window.electronAPI.saveMocks(mocks);
      } catch (err) {
        console.error('Failed saving to Electron AppData:', err);
      }
    }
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
      const stored = localStorage.getItem(STORAGE_KEYS.SETTINGS);
      if (stored) {
        return normalizeSettings(JSON.parse(stored));
      }
    } catch (e) {
      console.error('Failed reading localStorage settings:', e);
    }

    return normalizeSettings(DEFAULT_SETTINGS);
  },

  async saveSettings(settings: AppSettings): Promise<void> {
    try {
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
    } catch (e) {
      console.error('Failed saving settings to localStorage:', e);
    }

    if (window.electronAPI) {
      try {
        await window.electronAPI.saveSettings(settings);
      } catch (err) {
        console.error('Failed saving settings to Electron:', err);
      }
    }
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
      const stored = localStorage.getItem(STORAGE_KEYS.SYLLABUS);
      if (stored !== null) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (e) {
      console.error('Failed reading localStorage syllabus:', e);
    }

    return getCleanInitialSyllabus();
  },

  async saveSyllabus(syllabus: ChapterProgress[]): Promise<void> {
    try {
      localStorage.setItem(STORAGE_KEYS.SYLLABUS, JSON.stringify(syllabus));
    } catch (e) {
      console.error('Failed saving syllabus to localStorage:', e);
    }

    if (window.electronAPI) {
      try {
        await window.electronAPI.saveSyllabus(syllabus);
      } catch (err) {
        console.error('Failed saving syllabus to Electron:', err);
      }
    }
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
    const payload = JSON.stringify({
      version: '0.3.0',
      exportedAt: new Date().toISOString(),
      settings,
      mocks,
      syllabus: syllabus || undefined,
    }, null, 2);

    const fileName = `neet-os-backup-${new Date().toISOString().slice(0, 10)}.json`;

    if (window.electronAPI) {
      await window.electronAPI.exportData(payload, fileName, 'JSON Files', ['json']);
      return;
    }

    // Web fallback
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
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

    if (window.electronAPI) {
      await window.electronAPI.exportData(csvContent, fileName, 'CSV Files', ['csv']);
      return;
    }

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  },

  async importJSON(): Promise<{ mocks: MockTest[]; settings: AppSettings; syllabus?: ChapterProgress[] } | null> {
    let rawContent: string | null = null;

    if (window.electronAPI) {
      rawContent = await window.electronAPI.importData();
    } else {
      rawContent = await new Promise<string | null>((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json';
        input.onchange = (e) => {
          const file = (e.target as HTMLInputElement).files?.[0];
          if (!file) return resolve(null);
          const reader = new FileReader();
          reader.onload = (event) => resolve(event.target?.result as string);
          reader.onerror = () => resolve(null);
          reader.readAsText(file);
        };
        input.click();
      });
    }

    if (!rawContent) return null;

    try {
      const data = JSON.parse(rawContent);
      if (Array.isArray(data)) {
        return { mocks: data, settings: normalizeSettings(DEFAULT_SETTINGS) };
      }
      if (data.mocks && Array.isArray(data.mocks)) {
        return {
          mocks: data.mocks,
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
