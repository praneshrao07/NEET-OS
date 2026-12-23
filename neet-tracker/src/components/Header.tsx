import React from 'react';
import {
  Plus,
  Calendar,
  ArrowRight,
  Stethoscope,
  Cloud,
  CloudOff,
  Check,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';
import type { KPIData, SyncState, TabType } from '../types';
import { useTheme } from '../context/ThemeContext';
import { formatDisplayDate } from '../utils/spacedRepetition';

interface HeaderProps {
  kpi: KPIData;
  onOpenAddModal: () => void;
  currentTab?: TabType;
  syllabusTargetDate?: string;
  examYear?: number;
  syncState?: SyncState;
  onSyncClick?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  kpi,
  onOpenAddModal,
  currentTab = 'dashboard',
  syllabusTargetDate,
  examYear = 2027,
  syncState,
  onSyncClick,
}) => {
  const { theme } = useTheme();

  const currentDate = new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  // Calculate circular progress ring stroke
  const radius = 16;
  const circumference = 2 * Math.PI * radius;
  const progressOffset = circumference - (kpi.completionPercent / 100) * circumference;

  const mobileTabTitle =
    currentTab === 'syllabus'
      ? 'Syllabus'
      : currentTab === 'mock-log'
      ? 'Mock Log'
      : currentTab === 'settings'
      ? 'Settings'
      : 'Dashboard';

  const syncStatus = syncState?.status ?? 'disconnected';
  const syncTitle =
    syncStatus === 'synced'
      ? 'Cloud Synced — tap to sync now'
      : syncStatus === 'syncing'
      ? 'Syncing with private GitHub Gist...'
      : syncStatus === 'pending'
      ? 'Offline / Pending local changes — tap to sync now'
      : syncStatus === 'error'
      ? `Sync Error: ${syncState?.lastError || 'Check connection or token'} — tap to retry`
      : 'Cloud Sync not connected — tap to configure in Settings';

  const srAnnouncement =
    syncStatus === 'synced'
      ? 'Cloud sync status: Synced.'
      : syncStatus === 'pending'
      ? 'Cloud sync status: Offline or pending local edits.'
      : syncStatus === 'error'
      ? `Cloud sync error: ${syncState?.lastError || 'Unable to sync.'}`
      : '';

  return (
    <header
      className="safe-area-top min-h-[60px] md:min-h-0 md:h-20 backdrop-blur-md border-b border-[#141E2F] px-3.5 sm:px-6 flex items-center justify-between gap-2 shrink-0 select-none z-20 transition-colors duration-200"
      style={{ backgroundColor: `${theme.bgHeader}E6` }}
    >
      {/* Left Title & Subtitle (Compact Stethoscope brand on mobile; exact desktop title on md+) */}
      <div className="flex-1 min-w-0 flex items-center gap-2.5 md:block">
        <div
          className="md:hidden w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
          style={{
            boxShadow: `0 0 12px rgba(${theme.accentRgb}, 0.3)`,
            border: `1px solid rgba(${theme.accentRgb}, 0.4)`,
            background: `linear-gradient(135deg, rgba(${theme.accentRgb}, 0.2), rgba(7, 11, 19, 0.95))`,
          }}
          aria-hidden="true"
        >
          <Stethoscope
            className="w-4.5 h-4.5"
            style={{ color: theme.accentGlow }}
          />
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-1.5 md:hidden">
            <span className="font-heading font-bold text-[15px] text-white tracking-wide leading-tight truncate">
              {mobileTabTitle}
            </span>
            <span
              className="px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold shrink-0 leading-none"
              style={{
                backgroundColor: `rgba(${theme.accentRgb}, 0.15)`,
                color: theme.accentPrimary,
                border: `1px solid rgba(${theme.accentRgb}, 0.35)`,
              }}
            >
              {examYear}
            </span>
          </div>
          <p className="md:hidden text-[10px] text-[#8E9AAA] font-medium truncate">
            NEET OS • {kpi.completedCount}/{kpi.totalMocksGoal} mocks
          </p>

          <h1 className="hidden md:block font-heading font-bold text-lg xl:text-xl text-white tracking-wide truncate">
            {currentTab === 'syllabus' && 'NEET SYLLABUS & ACTIVE RECALL'}
            {currentTab === 'mock-log' && 'NEET MOCK TEST LOG'}
            {currentTab === 'settings' && 'SYSTEM SETTINGS'}
            {currentTab === 'dashboard' && 'NEET MOCK PERFORMANCE'}
          </h1>
          <p className="hidden md:block text-xs text-[#8E9AAA] font-medium mt-0.5 truncate">
            {currentTab === 'syllabus' && 'Spaced Repetition Engine • Revision Schedule & Question Tracking'}
            {currentTab === 'mock-log' && 'Comprehensive Test History & Error Tracking'}
            {currentTab === 'settings' && 'Configure Targets, Themes & Local Data Management'}
            {currentTab === 'dashboard' && 'Mock Test Performance & Progress Tracker'}
          </p>
        </div>
      </div>

      {/* Center Motivational Banner (shown when content width comfortably accommodates it, incl. 1440px desktop) */}
      <div
        className="hidden min-[1360px]:flex items-center gap-2 px-3.5 py-1.5 rounded-full border shrink-0 whitespace-nowrap transition-all duration-300"
        style={{
          background: `linear-gradient(90deg, rgba(${theme.accentRgb}, 0.1) 0%, rgba(${theme.accentRgb}, 0.04) 50%, rgba(${theme.accentRgb}, 0.1) 100%)`,
          borderColor: `rgba(${theme.accentRgb}, 0.3)`,
          boxShadow: `0 0 15px rgba(${theme.accentRgb}, 0.15)`,
        }}
      >
        {currentTab === 'syllabus' ? (
          <>
            <span className="text-xs font-semibold text-slate-300">Active Recall</span>
            <ArrowRight className="w-3 h-3" style={{ color: theme.accentGlow }} />
            <span className="text-xs font-semibold" style={{ color: theme.accentPrimary }}>Spaced Repetition</span>
            <ArrowRight className="w-3 h-3" style={{ color: theme.accentGlow }} />
            <span className="text-xs font-bold tracking-wide" style={{ color: theme.accentGlow }}>
              Target: {formatDisplayDate(syllabusTargetDate)}
            </span>
          </>
        ) : (
          <>
            <span className="text-xs font-semibold text-slate-300">Better Attempts</span>
            <ArrowRight className="w-3 h-3" style={{ color: theme.accentGlow }} />
            <span className="text-xs font-semibold" style={{ color: theme.accentPrimary }}>Higher Scores</span>
            <ArrowRight className="w-3 h-3" style={{ color: theme.accentGlow }} />
            <span className="text-xs font-bold tracking-wide" style={{ color: theme.accentGlow }}>
              Your Dream
            </span>
          </>
        )}
      </div>

      {/* Right Widgets: Sync Pill + Date + Progress Ring + Add Mock Button */}
      <div className="flex items-center gap-2 sm:gap-2.5 lg:gap-3 shrink-0">
        {syncState && onSyncClick && (
          <>
            <button
              type="button"
              onClick={onSyncClick}
              disabled={syncStatus === 'syncing'}
              title={syncTitle}
              aria-label={syncTitle}
              className={`flex items-center justify-center gap-1.5 min-h-[38px] min-w-[38px] sm:min-w-0 md:min-h-[34px] px-2 sm:px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold whitespace-nowrap transition-all duration-200 cursor-pointer disabled:cursor-wait ${
                syncStatus === 'synced'
                  ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/15'
                  : syncStatus === 'pending'
                  ? 'bg-amber-500/10 border-amber-500/35 text-amber-300 hover:bg-amber-500/15'
                  : syncStatus === 'error'
                  ? 'bg-rose-500/10 border-rose-500/40 text-rose-300 hover:bg-rose-500/15'
                  : syncStatus === 'syncing'
                  ? 'bg-[#0E1522] text-slate-200'
                  : 'bg-[#0E1522] border-[#1A2840] text-slate-400 hover:text-slate-200 hover:border-slate-600'
              }`}
              style={
                syncStatus === 'syncing'
                  ? { borderColor: `rgba(${theme.accentRgb}, 0.45)`, color: theme.accentGlow }
                  : undefined
              }
            >
              {syncStatus === 'synced' && (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">Synced</span>
                </>
              )}
              {syncStatus === 'syncing' && (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">Syncing...</span>
                </>
              )}
              {syncStatus === 'pending' && (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" aria-hidden="true" />
                  <CloudOff className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                  <span className="hidden 2xl:inline">Offline / Pending</span>
                  <span className="hidden sm:inline 2xl:hidden">Pending</span>
                </>
              )}
              {syncStatus === 'error' && (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-400 shrink-0" aria-hidden="true" />
                  <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">Sync Error</span>
                </>
              )}
              {syncStatus === 'disconnected' && (
                <>
                  <Cloud className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">Sync</span>
                </>
              )}
            </button>
            <span className="sr-only" aria-live="polite" aria-atomic="true">
              {srAnnouncement}
            </span>
          </>
        )}

        {/* Date tag */}
        <div className="hidden xl:flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0E1522] border border-[#1A2840] text-xs text-slate-400 whitespace-nowrap shrink-0">
          <Calendar className="w-3.5 h-3.5" style={{ color: theme.accentPrimary }} />
          <span>{currentDate}</span>
        </div>

        {/* Circular Mini Progress Ring */}
        <div className="hidden sm:flex items-center gap-2.5 px-3 py-1 rounded-xl bg-[#0E1522] border border-[#1A2840] whitespace-nowrap shrink-0">
          <div className="relative w-9 h-9 flex items-center justify-center">
            <svg className="w-9 h-9 transform -rotate-90" viewBox="0 0 36 36">
              <circle
                cx="18"
                cy="18"
                r={radius}
                stroke="#1A2840"
                strokeWidth="3.5"
                fill="transparent"
              />
              <circle
                cx="18"
                cy="18"
                r={radius}
                stroke={theme.accentPrimary}
                strokeWidth="3.5"
                strokeDasharray={circumference}
                strokeDashoffset={progressOffset}
                strokeLinecap="round"
                fill="transparent"
                className="transition-all duration-700 ease-out"
              />
            </svg>
            <span className="absolute text-[9px] font-mono font-bold text-white">
              {Math.round(kpi.completionPercent)}%
            </span>
          </div>

          <div className="text-left">
            <span className="text-[11px] font-mono font-bold text-white block">
              {kpi.completedCount} / {kpi.totalMocksGoal}
            </span>
            <span className="text-[10px] text-[#8E9AAA] block">Mocks Done</span>
          </div>
        </div>

        {/* Primary "+ Add Mock" Glowing Button */}
        <button
          type="button"
          onClick={onOpenAddModal}
          className="flex items-center gap-1.5 sm:gap-2 min-h-[38px] md:min-h-0 px-3 sm:px-4 py-2 rounded-xl text-white text-[11px] sm:text-xs font-bold uppercase tracking-wider hover:brightness-110 active:scale-95 transition-all duration-200 cursor-pointer"
          style={{
            background: `linear-gradient(135deg, ${theme.accentSecondary}, ${theme.accentPrimary})`,
            boxShadow: `0 0 20px rgba(${theme.accentRgb}, 0.45)`,
          }}
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          <span className="sm:hidden">Mock</span>
          <span className="hidden sm:inline">Add Mock</span>
        </button>
      </div>
    </header>
  );
};
