import React, { useState, useEffect } from 'react';
import {
  Settings as SettingsIcon,
  Save,
  Download,
  Upload,
  RefreshCw,
  RotateCcw,
  Trash2,
  CheckCircle2,
  FileSpreadsheet,
  Info,
  BookOpen,
  Palette,
  Check,
  AlertTriangle,
  Calendar,
  X,
  Cloud,
  CloudOff,
  Eye,
  EyeOff,
  AlertCircle,
  Link2,
  Unlink,
  ArrowUpCircle,
  ArrowDownCircle,
} from 'lucide-react';
import type { AppSettings, MockTest, SyncState } from '../types';
import type { ThemeId } from '../types/theme';
import { INITIAL_MOCK_TESTS } from '../data/seedData';
import { useTheme } from '../context/ThemeContext';
import { getDefaultSyllabusTargetDate } from '../utils/spacedRepetition';
import { formatLastSynced, truncateGistId } from '../utils/gistSync';

interface SettingsProps {
  settings: AppSettings;
  mocks: MockTest[];
  syncState?: SyncState;
  onConnectSync?: (token: string) => Promise<{ ok: boolean; error?: string; message?: string }>;
  onDisconnectSync?: () => Promise<void>;
  onSyncNow?: () => Promise<void>;
  onForcePush?: () => Promise<{ ok: boolean; error?: string }>;
  onForcePull?: () => Promise<{ ok: boolean; error?: string }>;
  onSaveSettings: (settings: AppSettings) => void;
  onExportJSON: () => void;
  onImportJSON: () => void;
  onExportCSV: () => void;
  onResetMocks: (mocks: MockTest[]) => void;
  onClearAllData: () => Promise<void>;
  onResetSyllabus?: () => Promise<void>;
}

type ConfirmModalKind =
  | 'clear-all'
  | 'load-samples'
  | 'reset-syllabus'
  | 'force-push'
  | 'force-pull'
  | 'disconnect-sync'
  | null;

const EXAM_YEAR_OPTIONS = [2026, 2027, 2028, 2029, 2030];

export const Settings: React.FC<SettingsProps> = ({
  settings,
  mocks,
  syncState,
  onConnectSync,
  onDisconnectSync,
  onSyncNow,
  onForcePush,
  onForcePull,
  onSaveSettings,
  onExportJSON,
  onImportJSON,
  onExportCSV,
  onResetMocks,
  onClearAllData,
  onResetSyllabus,
}) => {
  const { theme, themeId, setTheme, availableThemes } = useTheme();
  const [targetScore, setTargetScore] = useState(settings.targetScore);
  const [totalMocksGoal, setTotalMocksGoal] = useState(settings.totalMocksGoal);
  const [studentName, setStudentName] = useState(settings.studentName);
  const [targetCollege, setTargetCollege] = useState(settings.targetCollege);
  const [examYear, setExamYear] = useState(settings.examYear || 2027);
  const [syllabusTargetDate, setSyllabusTargetDate] = useState(
    settings.syllabusTargetDate || getDefaultSyllabusTargetDate()
  );
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [confirmModal, setConfirmModal] = useState<ConfirmModalKind>(null);
  const [isProcessingModal, setIsProcessingModal] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  // Cloud Sync UI state (PAT is kept only in ephemeral state until connected & cleared)
  const [tokenInput, setTokenInput] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [syncLocalError, setSyncLocalError] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);

  const isSyncConnected = Boolean(syncState?.isConnected);
  const isSyncBusy = isConnecting || syncState?.status === 'syncing';

  const showActionFeedback = (msg: string) => {
    setActionFeedback(msg);
    setTimeout(() => {
      setActionFeedback((curr) => (curr === msg ? null : curr));
    }, 3200);
  };

  const showSyncNotice = (msg: string) => {
    setSyncLocalError(null);
    setSyncNotice(msg);
    setTimeout(() => {
      setSyncNotice((curr) => (curr === msg ? null : curr));
    }, 4000);
  };

  useEffect(() => {
    if (!confirmModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isProcessingModal) {
        setConfirmModal(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmModal, isProcessingModal]);

  const handleSelectTheme = (newThemeId: ThemeId) => {
    setTheme(newThemeId);
    onSaveSettings({
      ...settings,
      theme: newThemeId,
    });
  };

  const handleExamYearChange = (newYear: number) => {
    setExamYear(newYear);
    onSaveSettings({
      ...settings,
      examYear: newYear,
    });
  };

  const handleSyllabusDateChange = (newDate: string) => {
    setSyllabusTargetDate(newDate);
    if (/^\d{4}-\d{2}-\d{2}$/.test(newDate)) {
      onSaveSettings({
        ...settings,
        syllabusTargetDate: newDate,
      });
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(syllabusTargetDate)
      ? syllabusTargetDate
      : getDefaultSyllabusTargetDate();
    onSaveSettings({
      targetScore: Number(targetScore) || 650,
      totalMocksGoal: Number(totalMocksGoal) || 200,
      studentName: studentName.trim(),
      targetCollege: targetCollege.trim() || 'Top Government Medical College',
      examYear: Number(examYear) || 2027,
      syllabusTargetDate: validDate,
      theme: themeId,
    });
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 2500);
  };

  const handleConnectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onConnectSync) return;
    const trimmed = tokenInput.trim();
    if (!trimmed) {
      setSyncLocalError('Please enter a GitHub Personal Access Token with the "gist" scope.');
      return;
    }
    setIsConnecting(true);
    setSyncLocalError(null);
    setSyncNotice(null);
    try {
      const res = await onConnectSync(trimmed);
      if (res.ok) {
        setTokenInput('');
        setShowToken(false);
        showSyncNotice(res.message || 'Connected and synced to your private GitHub Gist.');
      } else {
        setSyncLocalError(res.error || 'Could not connect to GitHub Gist.');
      }
    } finally {
      setIsConnecting(false);
    }
  };

  const handleManualSyncClick = async () => {
    if (!onSyncNow || isSyncBusy) return;
    setSyncLocalError(null);
    await onSyncNow();
  };

  const handleConfirmModalAction = async () => {
    if (!confirmModal) return;
    setIsProcessingModal(true);
    try {
      if (confirmModal === 'clear-all') {
        await onClearAllData();
        showActionFeedback('All mock tests and syllabus progress wiped clean to zero.');
      } else if (confirmModal === 'load-samples') {
        onResetMocks(INITIAL_MOCK_TESTS);
        showActionFeedback('Loaded 18 sample mock tests.');
      } else if (confirmModal === 'reset-syllabus') {
        await onResetSyllabus?.();
        showActionFeedback('All 73 syllabus chapters reset to Not Started.');
      } else if (confirmModal === 'force-push') {
        const res = await onForcePush?.();
        if (res?.ok) {
          showSyncNotice('Cloud Gist overwritten with your local device data.');
        } else {
          setSyncLocalError(res?.error || 'Force push failed. Local data is safe.');
        }
      } else if (confirmModal === 'force-pull') {
        const res = await onForcePull?.();
        if (res?.ok) {
          showSyncNotice('Local device updated from your private GitHub Gist.');
        } else {
          setSyncLocalError(res?.error || 'Force pull failed. Local data was not changed.');
        }
      } else if (confirmModal === 'disconnect-sync') {
        await onDisconnectSync?.();
        setTokenInput('');
        setShowToken(false);
        showSyncNotice('Cloud Sync disconnected. Your local data remains intact.');
      }
      setConfirmModal(null);
    } finally {
      setIsProcessingModal(false);
    }
  };

  const yearChoices = EXAM_YEAR_OPTIONS.includes(examYear)
    ? EXAM_YEAR_OPTIONS
    : [...EXAM_YEAR_OPTIONS, examYear].sort((a, b) => a - b);

  return (
    <div
      className="flex-1 overflow-y-auto px-3.5 sm:px-6 py-4 md:py-5 mobile-scroll-clearance space-y-5 sm:space-y-6 custom-scrollbar transition-colors duration-250"
      style={{ backgroundColor: theme.bgPrimary }}
    >
      {/* Header */}
      <div>
        <h2 className="font-heading font-bold text-lg text-white tracking-wide flex items-center gap-2">
          <SettingsIcon className="w-5 h-5" style={{ color: theme.accentPrimary }} />
          System Preferences & Scoring Blueprint
        </h2>
        <p className="text-xs text-[#8E9AAA] mt-0.5">
          Configure color themes, score benchmarks, storage backups, and examination parameters
        </p>
      </div>

      {/* ---------------- THEME PICKER SECTION ---------------- */}
      <div className="card-panel p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
          <h3 className="font-heading font-bold text-sm text-white flex items-center gap-2">
            <Palette className="w-4 h-4" style={{ color: theme.accentPrimary }} />
            Luxury Dark Color Themes
          </h3>
          <span
            className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold"
            style={{
              backgroundColor: `rgba(${theme.accentRgb}, 0.15)`,
              color: theme.accentPrimary,
              border: `1px solid rgba(${theme.accentRgb}, 0.35)`,
            }}
          >
            Active: {theme.name}
          </span>
        </div>
        <p className="text-xs text-slate-400 mb-4">
          Select your preferred dark luxury aesthetic. Graphs, gauge rings, buttons, and glow effects dynamically adapt instantly.
        </p>

        {/* 5 Theme Cards Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-3">
          {availableThemes.map((t) => {
            const isSelected = t.id === themeId;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => handleSelectTheme(t.id)}
                className={`relative p-3 sm:p-3.5 rounded-xl text-left transition-all duration-200 cursor-pointer flex flex-col justify-between overflow-hidden group last:col-span-2 sm:last:col-span-1 ${
                  isSelected ? 'scale-[1.02]' : 'hover:scale-[1.01]'
                }`}
                style={{
                  backgroundColor: t.bgPanel,
                  border: isSelected
                    ? `2px solid ${t.accentPrimary}`
                    : `1px solid rgba(${t.accentRgb}, 0.2)`,
                  boxShadow: isSelected
                    ? `0 0 20px rgba(${t.accentRgb}, 0.35)`
                    : 'none',
                }}
              >
                {/* Background accent tint */}
                <div
                  className="absolute -top-6 -right-6 w-20 h-20 rounded-full blur-xl pointer-events-none opacity-20 transition-opacity group-hover:opacity-40"
                  style={{ backgroundColor: t.accentPrimary }}
                ></div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="font-heading font-bold text-xs text-white">
                      {t.name}
                    </span>
                    {isSelected ? (
                      <span
                        className="w-4 h-4 rounded-full flex items-center justify-center text-white"
                        style={{ backgroundColor: t.accentPrimary }}
                      >
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                      </span>
                    ) : (
                      <span
                        className="w-3.5 h-3.5 rounded-full border opacity-40 group-hover:opacity-80"
                        style={{ borderColor: t.accentPrimary }}
                      ></span>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-400 line-clamp-1 mb-3">
                    {t.tagline}
                  </p>
                </div>

                {/* 4 Color Swatch Circles */}
                <div className="flex items-center gap-1.5 pt-2 border-t border-white/5">
                  {t.previewColors.map((color, index) => (
                    <div
                      key={index}
                      className="w-4 h-4 rounded-full border border-white/20 shadow-sm"
                      style={{ backgroundColor: color }}
                      title={`Color ${index + 1}: ${color}`}
                    />
                  ))}
                  <span
                    className="ml-auto text-[9px] font-mono font-semibold uppercase tracking-wider"
                    style={{ color: t.accentPrimary }}
                  >
                    {isSelected ? 'ACTIVE' : 'SELECT'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* ---------------- 2-COLUMN SETTINGS BODY ---------------- */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left Column: Target Configuration Form */}
        <div className="space-y-6">
          <div className="card-panel p-5">
            <h3 className="font-heading font-bold text-sm text-white mb-1 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: theme.accentPrimary }}></span>
              Target Benchmarks & Identity
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              Customize your target score and 200-mock milestone goals.
            </p>

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Target Score (Max 720)
                </label>
                <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
                  <input
                    type="number"
                    inputMode="numeric"
                    min="400"
                    max="720"
                    value={targetScore}
                    onChange={(e) => setTargetScore(Number(e.target.value))}
                    className="w-32 sm:w-36 px-3.5 py-2 rounded-xl bg-[#0E1522] border border-[#1A2840] font-mono font-bold text-lg text-white focus:outline-none"
                    required
                  />
                  <span className="text-xs text-[#8E9AAA]">
                    Recommended for AIIMS / Top State GMCs: <strong className="text-white">650–680+</strong>
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Total Mocks Milestone Goal
                </label>
                <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
                  <input
                    type="number"
                    inputMode="numeric"
                    min="10"
                    max="500"
                    value={totalMocksGoal}
                    onChange={(e) => setTotalMocksGoal(Number(e.target.value))}
                    className="w-32 sm:w-36 px-3.5 py-2 rounded-xl bg-[#0E1522] border border-[#1A2840] font-mono font-bold text-lg text-white focus:outline-none"
                    required
                  />
                  <span className="text-xs text-[#8E9AAA]">
                    Standard recommended practice regimen: <strong className="text-white">200 Mocks</strong>
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Exam Year
                  </label>
                  <select
                    value={examYear}
                    onChange={(e) => handleExamYearChange(Number(e.target.value))}
                    className="w-full min-h-[42px] sm:min-h-0 px-3 py-2 rounded-xl bg-[#0E1522] border border-[#1A2840] font-mono font-bold text-xs text-white focus:outline-none cursor-pointer"
                  >
                    {yearChoices.map((yr) => (
                      <option key={yr} value={yr} className="bg-[#0B1018] text-white">
                        NEET UG {yr}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" style={{ color: theme.accentPrimary }} />
                    Syllabus Target Completion Date
                  </label>
                  <input
                    type="date"
                    value={syllabusTargetDate}
                    onChange={(e) => handleSyllabusDateChange(e.target.value)}
                    style={{ colorScheme: 'dark' }}
                    className="w-full min-h-[42px] sm:min-h-0 px-3 py-2 rounded-xl bg-[#0E1522] border border-[#1A2840] font-mono text-xs text-white focus:outline-none cursor-pointer"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Candidate Name
                  </label>
                  <input
                    type="text"
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder={`Aspirant ${examYear}`}
                    className="w-full min-h-[42px] sm:min-h-0 px-3 py-2 rounded-xl bg-[#0E1522] border border-[#1A2840] text-xs text-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Dream Medical Institution
                  </label>
                  <input
                    type="text"
                    value={targetCollege}
                    onChange={(e) => setTargetCollege(e.target.value)}
                    placeholder="e.g. AIIMS New Delhi / MAMC"
                    className="w-full min-h-[42px] sm:min-h-0 px-3 py-2 rounded-xl bg-[#0E1522] border border-[#1A2840] text-xs text-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="pt-2 flex flex-wrap items-center justify-between gap-2.5">
                <button
                  type="submit"
                  className="flex items-center gap-2 min-h-[42px] sm:min-h-0 px-5 py-2.5 rounded-xl text-white text-xs font-bold uppercase tracking-wider hover:brightness-110 active:scale-95 transition-all cursor-pointer"
                  style={{
                    background: `linear-gradient(135deg, ${theme.accentSecondary}, ${theme.accentPrimary})`,
                    boxShadow: `0 0 15px rgba(${theme.accentRgb}, 0.4)`,
                  }}
                >
                  <Save className="w-4 h-4 stroke-[2.5]" />
                  <span>Save Benchmarks</span>
                </button>

                {saveSuccess && (
                  <span className="flex items-center gap-1.5 text-xs text-emerald-400 font-semibold animate-in fade-in">
                    <CheckCircle2 className="w-4 h-4" />
                    Settings saved successfully!
                  </span>
                )}
              </div>
            </form>
          </div>

          {/* Backup & Persistence Panel */}
          <div className="card-panel p-4 sm:p-5">
            <h3 className="font-heading font-bold text-sm text-white mb-1 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: theme.accentGlow }}></span>
              Data Persistence & Local JSON Storage
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              {typeof window !== 'undefined' && window.electronAPI
                ? 'All mocks are stored securely offline in your Windows AppData directory. Back up or restore anytime.'
                : 'All mocks, syllabus progress, and settings are stored securely offline on your device. Back up or restore anytime.'}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
              {/* Export JSON */}
              <button
                type="button"
                onClick={onExportJSON}
                className="flex items-center justify-center gap-2 min-h-[44px] sm:min-h-0 p-3 rounded-xl bg-[#0E1522] border border-[#1A2840] hover:border-slate-500 text-xs font-semibold text-slate-200 hover:text-white transition-all cursor-pointer"
              >
                <Download className="w-4 h-4" style={{ color: theme.accentPrimary }} />
                <span>Export JSON Backup</span>
              </button>

              {/* Import JSON */}
              <button
                type="button"
                onClick={onImportJSON}
                className="flex items-center justify-center gap-2 min-h-[44px] sm:min-h-0 p-3 rounded-xl bg-[#0E1522] border border-[#1A2840] hover:border-slate-500 text-xs font-semibold text-slate-200 hover:text-white transition-all cursor-pointer"
              >
                <Upload className="w-4 h-4" style={{ color: theme.accentGlow }} />
                <span>Import JSON Backup</span>
              </button>

              {/* Export CSV */}
              <button
                type="button"
                onClick={onExportCSV}
                className="flex items-center justify-center gap-2 min-h-[44px] sm:min-h-0 p-3 rounded-xl bg-[#0E1522] border border-[#1A2840] hover:border-emerald-500/60 text-xs font-semibold text-slate-200 hover:text-white transition-all cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                <span>Export Complete CSV</span>
              </button>

              {/* Reset to 18 realistic sample mocks (Strictly Manual) */}
              <button
                type="button"
                onClick={() => setConfirmModal('load-samples')}
                className="flex items-center justify-center gap-2 min-h-[44px] sm:min-h-0 p-3 rounded-xl bg-[#0E1522] border border-[#1A2840] hover:border-amber-500/60 text-xs font-semibold text-slate-200 hover:text-white transition-all cursor-pointer"
              >
                <RefreshCw className="w-4 h-4 text-amber-400" />
                <span>Load 18 Sample Mocks</span>
              </button>

              {/* Reset Syllabus Schedule */}
              {onResetSyllabus && (
                <button
                  type="button"
                  onClick={() => setConfirmModal('reset-syllabus')}
                  className="flex items-center justify-center gap-2 min-h-[44px] sm:min-h-0 p-3 rounded-xl bg-[#0E1522] border border-[#1A2840] hover:border-cyan-500/60 text-xs font-semibold text-slate-200 hover:text-white transition-all cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 text-cyan-400" />
                  <span>Reset Syllabus Schedule</span>
                </button>
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-[#141F32] flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
              <span className="text-[11px] text-slate-500">
                Currently tracking: <strong className="text-slate-300 font-mono">{mocks.length}</strong> mocks
              </span>
              {actionFeedback && (
                <span className="text-[11px] text-emerald-400 font-medium flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  {actionFeedback}
                </span>
              )}
              <button
                type="button"
                onClick={() => setConfirmModal('clear-all')}
                className="min-h-[36px] sm:min-h-0 text-xs text-rose-400 hover:text-rose-300 flex items-center gap-1 hover:underline cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear All Data
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: NEET UG Examination Blueprint */}
        <div className="space-y-6">
          <div className="card-panel p-5">
            <h3 className="font-heading font-bold text-sm text-white mb-1 flex items-center gap-2">
              <BookOpen className="w-4 h-4" style={{ color: theme.accentPrimary }} />
              NEET (UG) {examYear} Official Pattern & Blueprint
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              National Testing Agency (NTA) official 720-marks framework
            </p>

            <div className="space-y-3 text-xs">
              {/* Physics */}
              <div className="p-3 rounded-xl bg-[#090F1A] border border-cyan-900/30">
                <div className="flex justify-between items-center mb-1">
                  <span className="font-bold text-cyan-400">1. Physics</span>
                  <span className="font-mono font-bold text-white">45 Qs | 180 Marks</span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Mechanics, Electrodynamics, Optics, Modern Physics, Thermodynamics.
                </p>
                <div className="mt-1.5 flex gap-2 text-[10px] font-mono text-cyan-300/80">
                  <span>+4 Correct</span>
                  <span>-1 Incorrect</span>
                  <span>0 Unattempted</span>
                </div>
              </div>

              {/* Chemistry */}
              <div className="p-3 rounded-xl bg-[#090F1A] border border-blue-900/30">
                <div className="flex justify-between items-center mb-1">
                  <span className="font-bold text-blue-400">2. Chemistry</span>
                  <span className="font-mono font-bold text-white">45 Qs | 180 Marks</span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Physical Chemistry, Inorganic Chemistry, Organic Reaction Mechanisms.
                </p>
                <div className="mt-1.5 flex gap-2 text-[10px] font-mono text-blue-300/80">
                  <span>+4 Correct</span>
                  <span>-1 Incorrect</span>
                  <span>0 Unattempted</span>
                </div>
              </div>

              {/* Biology */}
              <div className="p-3 rounded-xl bg-[#090F1A] border border-purple-900/30">
                <div className="flex justify-between items-center mb-1">
                  <span className="font-bold text-purple-400">3. Biology (Botany + Zoology)</span>
                  <span className="font-mono font-bold text-white">90 Qs | 360 Marks</span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Botany (45 Qs - 180 M) & Zoology (45 Qs - 180 M): Genetics, Ecology, Human Physiology.
                </p>
                <div className="mt-1.5 flex gap-2 text-[10px] font-mono text-purple-300/80">
                  <span>+4 Correct</span>
                  <span>-1 Incorrect</span>
                  <span>0 Unattempted</span>
                </div>
              </div>

              {/* Total Summary */}
              <div
                className="p-3 rounded-xl border transition-colors duration-300"
                style={{
                  background: `linear-gradient(90deg, rgba(${theme.accentRgb}, 0.12) 0%, rgba(${theme.accentRgb}, 0.04) 100%)`,
                  borderColor: `rgba(${theme.accentRgb}, 0.3)`,
                }}
              >
                <div className="flex justify-between items-center text-sm font-bold text-white">
                  <span>Total Examination</span>
                  <span className="font-mono" style={{ color: theme.accentGlow }}>
                    180 Questions | 720 Marks
                  </span>
                </div>
                <div className="mt-2 text-[11px] text-slate-300 space-y-1">
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Duration: 200 Minutes (3 Hours 20 Minutes)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Info className="w-3.5 h-3.5" style={{ color: theme.accentPrimary }} />
                    <span>Passing benchmark for Top GMCs: 650+ out of 720</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Cloud Sync (Private GitHub Gist) Card */}
          <div className="card-panel p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
              <h3 className="font-heading font-bold text-sm text-white flex items-center gap-2">
                {syncState?.status === 'pending' ? (
                  <CloudOff className="w-4 h-4 text-amber-400" />
                ) : syncState?.status === 'error' ? (
                  <AlertCircle className="w-4 h-4 text-rose-400" />
                ) : (
                  <Cloud
                    className="w-4 h-4"
                    style={{
                      color:
                        syncState?.status === 'synced'
                          ? '#34D399'
                          : theme.accentPrimary,
                    }}
                  />
                )}
                Cloud Sync (GitHub Gist)
              </h3>
              <span
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border ${
                  syncState?.status === 'synced'
                    ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
                    : syncState?.status === 'syncing'
                    ? 'bg-[#0E1522] border-slate-600 text-slate-200'
                    : syncState?.status === 'pending'
                    ? 'bg-amber-500/10 border-amber-500/35 text-amber-300'
                    : syncState?.status === 'error'
                    ? 'bg-rose-500/10 border-rose-500/40 text-rose-300'
                    : 'bg-[#0E1522] border-[#1A2840] text-slate-400'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    syncState?.status === 'synced'
                      ? 'bg-emerald-400'
                      : syncState?.status === 'syncing'
                      ? 'bg-sky-400 animate-pulse'
                      : syncState?.status === 'pending'
                      ? 'bg-amber-400'
                      : syncState?.status === 'error'
                      ? 'bg-rose-400'
                      : 'bg-slate-500'
                  }`}
                  aria-hidden="true"
                />
                {syncState?.status === 'synced'
                  ? 'Synced'
                  : syncState?.status === 'syncing'
                  ? 'Syncing...'
                  : syncState?.status === 'pending'
                  ? 'Offline / Pending'
                  : syncState?.status === 'error'
                  ? 'Sync Error'
                  : 'Not Connected'}
              </span>
            </div>
            <p className="text-xs text-slate-400 mb-4">
              Free, offline-first two-way sync between Windows &amp; Android using a private secret GitHub Gist.
            </p>

            {!isSyncConnected ? (
              <form onSubmit={handleConnectSubmit} className="space-y-3">
                <div>
                  <label
                    htmlFor="github-pat-input"
                    className="block text-xs font-semibold text-slate-300 mb-1.5"
                  >
                    GitHub Personal Access Token (<code className="font-mono text-[11px] text-slate-200">gist</code> scope)
                  </label>
                  <div className="relative flex items-center">
                    <input
                      id="github-pat-input"
                      type={showToken ? 'text' : 'password'}
                      value={tokenInput}
                      onChange={(e) => {
                        setTokenInput(e.target.value);
                        if (syncLocalError) setSyncLocalError(null);
                      }}
                      placeholder="ghp_... or github_pat_..."
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      aria-describedby="github-pat-hint"
                      disabled={isConnecting}
                      className="w-full min-h-[42px] sm:min-h-0 pl-3.5 pr-11 py-2.5 rounded-xl bg-[#0E1522] border border-[#1A2840] focus:border-slate-500 font-mono text-xs text-white placeholder:text-slate-500 focus:outline-none disabled:opacity-60"
                    />
                    <button
                      type="button"
                      onClick={() => setShowToken((prev) => !prev)}
                      aria-pressed={showToken}
                      aria-label={showToken ? 'Hide token' : 'Show token'}
                      className="absolute right-1.5 min-h-[34px] min-w-[34px] sm:min-h-[30px] sm:min-w-[30px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
                    >
                      {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <p id="github-pat-hint" className="text-[11px] text-[#8E9AAA] mt-1.5">
                    Stored only on this device (excluded from JSON backups). Auto-discovers or creates your secret <code className="font-mono text-slate-300">neet-os-sync.json</code> gist.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={isConnecting || !tokenInput.trim()}
                  className="flex items-center justify-center gap-2 min-h-[42px] sm:min-h-0 w-full sm:w-auto px-4 py-2.5 rounded-xl text-white text-xs font-bold uppercase tracking-wider hover:brightness-110 active:scale-95 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  style={{
                    background: `linear-gradient(135deg, ${theme.accentSecondary}, ${theme.accentPrimary})`,
                    boxShadow: `0 0 15px rgba(${theme.accentRgb}, 0.35)`,
                  }}
                >
                  {isConnecting ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Link2 className="w-4 h-4 stroke-[2.25]" />
                  )}
                  <span>{isConnecting ? 'Connecting...' : 'Connect & Sync'}</span>
                </button>
              </form>
            ) : (
              <div className="space-y-3.5">
                {/* Metadata Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-xl bg-[#090F1A] border border-[#1A2840]">
                    <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block">
                      Last Synced
                    </span>
                    <span className="text-xs font-mono font-bold text-white mt-0.5 block">
                      {formatLastSynced(syncState?.lastSyncedAt)}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-[#090F1A] border border-[#1A2840]">
                    <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block">
                      Linked Secret Gist ID
                    </span>
                    <span
                      className="text-xs font-mono font-bold mt-0.5 block truncate"
                      style={{ color: theme.accentGlow }}
                      title="Truncated private GitHub Gist identifier"
                    >
                      {truncateGistId(syncState?.gistId)}
                    </span>
                  </div>
                </div>

                {/* Primary Controls */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleManualSyncClick}
                    disabled={isSyncBusy}
                    className="flex items-center justify-center gap-2 min-h-[42px] sm:min-h-0 px-4 py-2 rounded-xl text-white text-xs font-bold uppercase tracking-wider hover:brightness-110 active:scale-95 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-wait"
                    style={{
                      background: `linear-gradient(135deg, ${theme.accentSecondary}, ${theme.accentPrimary})`,
                      boxShadow: `0 0 14px rgba(${theme.accentRgb}, 0.3)`,
                    }}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSyncBusy ? 'animate-spin' : ''}`} />
                    <span>{isSyncBusy ? 'Syncing...' : 'Sync Now'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setConfirmModal('disconnect-sync')}
                    disabled={isSyncBusy}
                    className="flex items-center justify-center gap-1.5 min-h-[42px] sm:min-h-0 px-3.5 py-2 rounded-xl bg-[#0E1522] border border-[#1A2840] hover:border-rose-500/50 text-xs font-semibold text-slate-300 hover:text-rose-300 transition-all cursor-pointer disabled:opacity-50"
                  >
                    <Unlink className="w-3.5 h-3.5" />
                    <span>Disconnect</span>
                  </button>
                </div>

                {/* Advanced Safety Controls */}
                <div className="pt-3 border-t border-[#141F32]">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block mb-2">
                    Advanced Safety Controls
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setConfirmModal('force-push')}
                      disabled={isSyncBusy}
                      className="flex items-center justify-center gap-1.5 min-h-[42px] sm:min-h-0 px-3 py-2 rounded-xl bg-[#0E1522] border border-[#1A2840] hover:border-amber-500/55 text-xs font-semibold text-slate-200 hover:text-amber-200 transition-all cursor-pointer disabled:opacity-50"
                    >
                      <ArrowUpCircle className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>Force Push Local → Cloud</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmModal('force-pull')}
                      disabled={isSyncBusy}
                      className="flex items-center justify-center gap-1.5 min-h-[42px] sm:min-h-0 px-3 py-2 rounded-xl bg-[#0E1522] border border-[#1A2840] hover:border-cyan-500/55 text-xs font-semibold text-slate-200 hover:text-cyan-200 transition-all cursor-pointer disabled:opacity-50"
                    >
                      <ArrowDownCircle className="w-4 h-4 text-cyan-400 shrink-0" />
                      <span>Force Pull Cloud → Local</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Inline status / error feedback */}
            {syncNotice && (
              <div
                role="status"
                aria-live="polite"
                className="mt-3 p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-300 flex items-start gap-2"
              >
                <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                <span>{syncNotice}</span>
              </div>
            )}
            {(syncLocalError || (syncState?.status === 'error' && syncState?.lastError)) && (
              <div
                role="alert"
                className="mt-3 p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/35 text-[11px] text-rose-300 flex items-start gap-2"
              >
                <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                <span>{syncLocalError || syncState?.lastError}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Confirmation Modal */}
      {confirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-confirm-title"
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl bg-[#080D16] p-5 sm:p-6 space-y-4 shadow-2xl"
            style={{
              border:
                confirmModal === 'clear-all' || confirmModal === 'disconnect-sync'
                  ? '1px solid rgba(244, 63, 94, 0.45)'
                  : `1px solid rgba(${theme.accentRgb}, 0.4)`,
              boxShadow:
                confirmModal === 'clear-all' || confirmModal === 'disconnect-sync'
                  ? '0 0 35px rgba(244, 63, 94, 0.2)'
                  : `0 0 35px rgba(${theme.accentRgb}, 0.25)`,
            }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    confirmModal === 'clear-all' || confirmModal === 'disconnect-sync'
                      ? 'bg-rose-500/15 border border-rose-500/40 text-rose-400'
                      : 'bg-amber-500/15 border border-amber-500/40 text-amber-400'
                  }`}
                >
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h4 id="settings-confirm-title" className="font-heading font-bold text-base text-white">
                    {confirmModal === 'clear-all'
                      ? 'Clear All Data & Reset to Zero?'
                      : confirmModal === 'load-samples'
                      ? 'Load 18 Sample Mock Tests?'
                      : confirmModal === 'reset-syllabus'
                      ? 'Reset All 73 Syllabus Chapters?'
                      : confirmModal === 'force-push'
                      ? 'Force Push Local → Cloud?'
                      : confirmModal === 'force-pull'
                      ? 'Force Pull Cloud → Local?'
                      : 'Disconnect Cloud Sync?'}
                  </h4>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {confirmModal === 'clear-all'
                      ? 'This action permanently wipes your tracking records.'
                      : confirmModal === 'load-samples'
                      ? 'Optional demonstration data for testing analytics.'
                      : confirmModal === 'reset-syllabus'
                      ? 'Clears progress across Physics, Chemistry & Biology.'
                      : confirmModal === 'force-push'
                      ? 'Overwrites your private GitHub Gist without merging.'
                      : confirmModal === 'force-pull'
                      ? 'Replaces this device’s data with the cloud snapshot.'
                      : 'Removes your stored token and Gist link from this device.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close confirmation dialog"
                onClick={() => setConfirmModal(null)}
                disabled={isProcessingModal}
                className="min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 flex items-center justify-center p-1 text-slate-400 hover:text-white rounded-lg transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {confirmModal === 'clear-all' && (
              <div className="p-3.5 rounded-xl bg-rose-950/20 border border-rose-500/25 text-xs text-slate-300 space-y-1.5">
                <p className="font-semibold text-rose-300">The following will be reset cleanly to zero:</p>
                <ul className="list-disc list-inside space-y-1 text-slate-300">
                  <li>All logged mock tests will be permanently removed (<span className="font-mono text-white">0 mocks</span>).</li>
                  <li>All syllabus chapters reset to <span className="font-mono text-white">Not Started</span>, <span className="font-mono text-white">0 questions</span>, <span className="font-mono text-white">R0</span> revisions, and no due dates.</li>
                  <li>No sample or placeholder data will be repopulated.</li>
                </ul>
              </div>
            )}

            {confirmModal === 'load-samples' && (
              <p className="text-xs text-slate-300 leading-relaxed">
                This will replace your current mock test list with 18 realistic sample NEET mocks. Export a JSON backup first if you want to keep existing records.
              </p>
            )}

            {confirmModal === 'reset-syllabus' && (
              <p className="text-xs text-slate-300 leading-relaxed">
                This will reset all 73 chapters back to <strong className="text-white">Not Started</strong> with <strong className="text-white">0 questions solved</strong>, <strong className="text-white">0 revisions</strong>, and cleared recall dates. Your mock test records will remain untouched.
              </p>
            )}

            {confirmModal === 'force-push' && (
              <p className="text-xs text-slate-300 leading-relaxed">
                This skips smart merging and overwrites <code className="font-mono text-white">neet-os-sync.json</code> in your private GitHub Gist with the exact mocks, syllabus, settings, and theme currently on this device. Any newer unsynced changes from another device in the cloud will be replaced.
              </p>
            )}

            {confirmModal === 'force-pull' && (
              <p className="text-xs text-slate-300 leading-relaxed">
                This skips smart merging and replaces all local mocks, syllabus progress, settings, and theme on this device with the latest snapshot stored in your private GitHub Gist. Export a JSON backup first if you have unsynced local edits you want to keep.
              </p>
            )}

            {confirmModal === 'disconnect-sync' && (
              <p className="text-xs text-slate-300 leading-relaxed">
                Your GitHub Personal Access Token and linked Gist ID will be removed from this device. Your local mocks, syllabus progress, and remote secret gist will <strong className="text-white">not</strong> be deleted.
              </p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                disabled={isProcessingModal}
                className="min-h-[40px] sm:min-h-0 px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:text-white bg-[#0E1522] border border-[#1A2840] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmModalAction}
                disabled={isProcessingModal}
                className={`min-h-[40px] sm:min-h-0 px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider text-white transition-all cursor-pointer ${
                  confirmModal === 'clear-all' || confirmModal === 'disconnect-sync'
                    ? 'bg-rose-600 hover:bg-rose-500 shadow-[0_0_15px_rgba(244,63,94,0.35)]'
                    : 'hover:brightness-110'
                }`}
                style={
                  confirmModal !== 'clear-all' && confirmModal !== 'disconnect-sync'
                    ? {
                        background: `linear-gradient(135deg, ${theme.accentSecondary}, ${theme.accentPrimary})`,
                        boxShadow: `0 0 15px rgba(${theme.accentRgb}, 0.35)`,
                      }
                    : undefined
                }
              >
                {isProcessingModal
                  ? 'Working...'
                  : confirmModal === 'clear-all'
                  ? 'Wipe Everything to Zero'
                  : confirmModal === 'load-samples'
                  ? 'Load Sample Mocks'
                  : confirmModal === 'reset-syllabus'
                  ? 'Reset Syllabus'
                  : confirmModal === 'force-push'
                  ? 'Overwrite Cloud Gist'
                  : confirmModal === 'force-pull'
                  ? 'Replace Local Data'
                  : 'Disconnect Sync'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
