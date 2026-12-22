import React, { useState, useMemo } from 'react';
import {
  Search,
  Plus,
  Download,
  Trash2,
  Edit2,
  CheckCircle2,
  XCircle,
  FileSpreadsheet,
  ArrowUpDown
} from 'lucide-react';
import type { MockTest } from '../types';
import { useTheme } from '../context/ThemeContext';

interface MockLogProps {
  mocks: MockTest[];
  examYear?: number;
  targetScore?: number;
  onOpenAddModal: () => void;
  onEditMock: (mock: MockTest) => void;
  onDeleteMock: (id: string) => void;
  onToggleErrorAnalysis: (id: string) => void;
  onExportCSV: () => void;
}

export const MockLog: React.FC<MockLogProps> = ({
  mocks,
  examYear = 2027,
  targetScore = 650,
  onOpenAddModal,
  onEditMock,
  onDeleteMock,
  onToggleErrorAnalysis,
  onExportCSV,
}) => {
  const { theme } = useTheme();
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'done' | 'pending'>('all');
  const [sortField, setSortField] = useState<'mockNumber' | 'date' | 'total' | 'accuracy'>('mockNumber');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 15;

  // Filter and sort mocks
  const filteredMocks = useMemo(() => {
    return mocks
      .filter((mock) => {
        const matchesSearch =
          mock.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          mock.mockNumber.toString().includes(searchTerm) ||
          mock.date.includes(searchTerm);

        if (!matchesSearch) return false;

        if (statusFilter === 'done') return mock.errorAnalysisDone;
        if (statusFilter === 'pending') return !mock.errorAnalysisDone;
        return true;
      })
      .sort((a, b) => {
        let valA: number | string = a[sortField];
        let valB: number | string = b[sortField];

        if (sortField === 'date') {
          valA = new Date(a.date).getTime();
          valB = new Date(b.date).getTime();
        }

        if (sortOrder === 'asc') {
          return valA > valB ? 1 : -1;
        } else {
          return valA < valB ? 1 : -1;
        }
      });
  }, [mocks, searchTerm, statusFilter, sortField, sortOrder]);

  const totalPages = Math.ceil(filteredMocks.length / pageSize) || 1;
  const paginatedMocks = filteredMocks.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  const toggleSort = (field: 'mockNumber' | 'date' | 'total' | 'accuracy') => {
    if (sortField === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortOrder('desc');
    }
  };

  return (
    <div
      className="flex-1 overflow-y-auto px-3.5 sm:px-6 py-4 md:py-5 mobile-scroll-clearance space-y-4 custom-scrollbar flex flex-col transition-colors duration-250"
      style={{ backgroundColor: theme.bgPrimary }}
    >
      {/* Top Action & Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h2 className="font-heading font-bold text-lg text-white tracking-wide flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5" style={{ color: theme.accentPrimary }} />
            Mock Log Registry
          </h2>
          <p className="text-xs text-[#8E9AAA] mt-0.5">
            Complete records of all attempted NEET (UG) {examYear} practice tests
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onExportCSV}
            className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 min-h-[40px] md:min-h-0 px-3 py-2 rounded-xl bg-[#0E1522] border border-[#1A2840] text-xs font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer"
            title="Download CSV for Excel / Sheets"
          >
            <Download className="w-3.5 h-3.5" style={{ color: theme.accentGlow }} />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={onOpenAddModal}
            className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 min-h-[40px] md:min-h-0 px-4 py-2 rounded-xl text-white text-xs font-bold uppercase tracking-wider hover:brightness-110 active:scale-95 transition-all cursor-pointer"
            style={{
              background: `linear-gradient(135deg, ${theme.accentSecondary}, ${theme.accentPrimary})`,
              boxShadow: `0 0 15px rgba(${theme.accentRgb}, 0.4)`,
            }}
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>Log Mock</span>
          </button>
        </div>
      </div>

      {/* Search and Secondary Filter Row */}
      <div className="card-panel p-3 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 sm:gap-3">
        {/* Search Input */}
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder="Search by test name, # or date..."
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setCurrentPage(1);
            }}
            className="w-full min-h-[40px] sm:min-h-0 pl-9 pr-3 py-1.5 rounded-lg bg-[#070A0F] border border-[#141F32] text-xs text-white placeholder-slate-500 focus:outline-none"
            style={{ borderColor: undefined }}
          />
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
          <div className="grid grid-cols-3 sm:flex items-center w-full sm:w-auto bg-[#070A0F] border border-[#141F32] rounded-lg p-0.5 text-xs">
            <button
              type="button"
              onClick={() => { setStatusFilter('all'); setCurrentPage(1); }}
              className="min-h-[36px] sm:min-h-0 px-2 sm:px-3 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap"
              style={
                statusFilter === 'all'
                  ? { backgroundColor: theme.accentPrimary, color: '#ffffff', fontWeight: 600 }
                  : { color: '#8E9AAA' }
              }
            >
              All ({mocks.length})
            </button>
            <button
              type="button"
              onClick={() => { setStatusFilter('done'); setCurrentPage(1); }}
              className="min-h-[36px] sm:min-h-0 px-2 sm:px-3 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap"
              style={
                statusFilter === 'done'
                  ? { backgroundColor: theme.accentPrimary, color: '#ffffff', fontWeight: 600 }
                  : { color: '#8E9AAA' }
              }
            >
              Analyzed ({mocks.filter(m => m.errorAnalysisDone).length})
            </button>
            <button
              type="button"
              onClick={() => { setStatusFilter('pending'); setCurrentPage(1); }}
              className="min-h-[36px] sm:min-h-0 px-2 sm:px-3 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap"
              style={
                statusFilter === 'pending'
                  ? { backgroundColor: theme.accentPrimary, color: '#ffffff', fontWeight: 600 }
                  : { color: '#8E9AAA' }
              }
            >
              Pending ({mocks.filter(m => !m.errorAnalysisDone).length})
            </button>
          </div>
        </div>
      </div>

      {/* Main Data Registry: Card-Stacked on Mobile (< 768px), Table on Desktop (md+) */}
      <div className="card-panel overflow-hidden md:flex-1 flex flex-col">
        {/* Mobile Sort Bar */}
        <div className="md:hidden px-3 py-2 border-b border-[#141F32] bg-[#090F1A] flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-[#8E9AAA] font-semibold uppercase tracking-wider shrink-0 mr-0.5 text-[10px]">
            Sort:
          </span>
          {(
            [
              { key: 'mockNumber', label: 'Mock #' },
              { key: 'date', label: 'Date' },
              { key: 'total', label: 'Total' },
              { key: 'accuracy', label: 'Accuracy' },
            ] as const
          ).map((item) => {
            const active = sortField === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => toggleSort(item.key)}
                className="inline-flex items-center gap-1 min-h-[32px] px-2 rounded-lg font-medium shrink-0 transition-colors cursor-pointer"
                style={
                  active
                    ? {
                        backgroundColor: `rgba(${theme.accentRgb}, 0.18)`,
                        color: theme.accentGlow,
                        border: `1px solid rgba(${theme.accentRgb}, 0.4)`,
                      }
                    : {
                        backgroundColor: '#0E1522',
                        color: '#8E9AAA',
                        border: '1px solid #1A2840',
                      }
                }
              >
                <span>{item.label}</span>
                {active && <span className="text-[9px]">{sortOrder === 'asc' ? '↑' : '↓'}</span>}
              </button>
            );
          })}
        </div>

        {/* Mobile Card-Stacked Layout */}
        <div className="md:hidden divide-y divide-[#141E2F]/80">
          {paginatedMocks.length === 0 ? (
            <div className="py-12 px-4 text-center text-slate-500 text-xs font-sans">
              No mock tests found matching your filters.
            </div>
          ) : (
            paginatedMocks.map((mock) => {
              const isTargetMet = mock.total >= targetScore;
              return (
                <article key={mock.id} className="p-3.5 space-y-3">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span
                          className="px-1.5 py-0.5 rounded font-mono font-bold text-[10px] shrink-0"
                          style={{
                            backgroundColor: `rgba(${theme.accentRgb}, 0.15)`,
                            color: theme.accentPrimary,
                            border: `1px solid rgba(${theme.accentRgb}, 0.35)`,
                          }}
                        >
                          #{mock.mockNumber}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400">{mock.date}</span>
                      </div>
                      <h3 className="text-sm font-semibold text-white leading-snug break-words">
                        {mock.name}
                      </h3>
                    </div>

                    <div
                      className={`px-2.5 py-1.5 rounded-xl font-mono text-center shrink-0 border ${
                        isTargetMet
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                          : 'bg-white/5 text-white border-slate-700'
                      }`}
                    >
                      <span className="text-base font-extrabold leading-none block">{mock.total}</span>
                      <span className="text-[9px] text-slate-400 block mt-0.5">/ 720</span>
                    </div>
                  </div>

                  {/* Subject Scores Grid */}
                  <div className="grid grid-cols-3 gap-2 font-mono text-center">
                    <div className="p-2 rounded-lg bg-[#090E17] border border-[#141F32]">
                      <span className="text-[9px] text-cyan-400 uppercase block font-sans font-semibold">Physics</span>
                      <span className="text-xs font-bold text-white">{mock.physics}</span>
                      <span className="text-[9px] text-slate-500">/180</span>
                    </div>
                    <div className="p-2 rounded-lg bg-[#090E17] border border-[#141F32]">
                      <span className="text-[9px] text-blue-400 uppercase block font-sans font-semibold">Chem</span>
                      <span className="text-xs font-bold text-white">{mock.chemistry}</span>
                      <span className="text-[9px] text-slate-500">/180</span>
                    </div>
                    <div className="p-2 rounded-lg bg-[#090E17] border border-[#141F32]">
                      <span className="text-[9px] text-purple-400 uppercase block font-sans font-semibold">Biology</span>
                      <span className="text-xs font-bold text-white">{mock.biology}</span>
                      <span className="text-[9px] text-slate-500">/360</span>
                    </div>
                  </div>

                  {/* Attempt & Accuracy Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono px-1">
                    <span className="text-slate-300">
                      Att: <strong className="text-white">{mock.attempted}</strong>
                      <span className="text-slate-500">/180</span>
                    </span>
                    <span className="text-rose-400">
                      Mistakes: <strong>{mock.mistakes}</strong>
                    </span>
                    <span className="text-emerald-400 font-bold">
                      Acc: {mock.accuracy.toFixed(1)}%
                    </span>
                  </div>

                  {mock.notes && (
                    <p className="text-[11px] text-slate-400 bg-[#090E17]/70 border border-[#141F32] rounded-lg px-2.5 py-1.5 leading-relaxed">
                      {mock.notes}
                    </p>
                  )}

                  {/* Thumb-Friendly Actions Row */}
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onToggleErrorAnalysis(mock.id)}
                      className={`flex-1 min-h-[40px] px-3 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        mock.errorAnalysisDone
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                          : 'bg-[#090E17] border-[#1A2840] text-slate-300'
                      }`}
                    >
                      {mock.errorAnalysisDone ? (
                        <>
                          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                          <span>Analysis Done</span>
                        </>
                      ) : (
                        <>
                          <XCircle className="w-4 h-4 text-amber-400" />
                          <span>Mark Analyzed</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onEditMock(mock)}
                      aria-label={`Edit Mock #${mock.mockNumber}`}
                      className="min-h-[40px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#090E17] border border-[#1A2840] text-slate-300 hover:text-white cursor-pointer"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (confirm(`Delete Mock #${mock.mockNumber} (${mock.name})?`)) {
                          onDeleteMock(mock.id);
                        }
                      }}
                      aria-label={`Delete Mock #${mock.mockNumber}`}
                      className="min-h-[40px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#090E17] border border-[#1A2840] text-slate-400 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>

        {/* Desktop Data Table (unchanged on >= 768px) */}
        <div
          tabIndex={0}
          role="region"
          aria-label="Mock test log table"
          className="hidden md:block overflow-x-auto custom-scrollbar flex-1"
        >
          <table className="w-full text-left border-collapse text-xs select-none">
            <thead>
              <tr className="bg-[#090F1A] border-b border-[#141F32] text-[#8E9AAA] font-semibold uppercase tracking-wider text-[10px]">
                <th
                  onClick={() => toggleSort('mockNumber')}
                  className="py-3 px-3.5 cursor-pointer hover:text-white transition-colors"
                >
                  <div className="flex items-center gap-1">
                    <span>Mock #</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </div>
                </th>
                <th className="py-3 px-3">Mock Name</th>
                <th
                  onClick={() => toggleSort('date')}
                  className="py-3 px-3 cursor-pointer hover:text-white transition-colors"
                >
                  <div className="flex items-center gap-1">
                    <span>Date</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </div>
                </th>
                <th className="py-3 px-3 text-cyan-400">Physics (/180)</th>
                <th className="py-3 px-3 text-blue-400">Chemistry (/180)</th>
                <th className="py-3 px-3 text-purple-400">Biology (/360)</th>
                <th
                  onClick={() => toggleSort('total')}
                  className="py-3 px-3 cursor-pointer hover:text-white transition-colors text-white font-bold"
                >
                  <div className="flex items-center gap-1">
                    <span>Total (/720)</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </div>
                </th>
                <th className="py-3 px-3 text-slate-300">Attempted</th>
                <th className="py-3 px-3 text-rose-400">Mistakes</th>
                <th
                  onClick={() => toggleSort('accuracy')}
                  className="py-3 px-3 cursor-pointer hover:text-white transition-colors text-emerald-400"
                >
                  <div className="flex items-center gap-1">
                    <span>Accuracy</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </div>
                </th>
                <th className="py-3 px-3 text-center">Error Analysis</th>
                <th className="py-3 px-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#121B2A] font-mono">
              {paginatedMocks.length === 0 ? (
                <tr>
                  <td colSpan={12} className="py-12 text-center text-slate-500 font-sans">
                    No mock tests found matching your filters.
                  </td>
                </tr>
              ) : (
                paginatedMocks.map((mock) => {
                  const isTargetMet = mock.total >= targetScore;
                  return (
                    <tr
                      key={mock.id}
                      className="hover:bg-white/5 transition-colors group"
                    >
                      {/* Mock # */}
                      <td className="py-3 px-3.5 font-bold" style={{ color: theme.accentPrimary }}>
                        #{mock.mockNumber}
                      </td>

                      {/* Name */}
                      <td className="py-3 px-3 font-sans font-medium text-white max-w-[200px] truncate">
                        <span title={mock.name}>{mock.name}</span>
                        {mock.notes && (
                          <span
                            className="block text-[10px] text-slate-500 truncate"
                            title={mock.notes}
                          >
                            {mock.notes}
                          </span>
                        )}
                      </td>

                      {/* Date */}
                      <td className="py-3 px-3 text-slate-400 text-[11px]">
                        {mock.date}
                      </td>

                      {/* Physics */}
                      <td className="py-3 px-3 text-cyan-300 font-semibold">
                        {mock.physics}
                      </td>

                      {/* Chemistry */}
                      <td className="py-3 px-3 text-blue-300 font-semibold">
                        {mock.chemistry}
                      </td>

                      {/* Biology */}
                      <td className="py-3 px-3 text-purple-300 font-semibold">
                        {mock.biology}
                      </td>

                      {/* Total */}
                      <td className="py-3 px-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded font-bold text-xs ${
                            isTargetMet
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                              : 'bg-white/10 text-white border border-slate-700'
                          }`}
                        >
                          {mock.total}
                        </span>
                      </td>

                      {/* Attempted */}
                      <td className="py-3 px-3 text-slate-300">
                        {mock.attempted} <span className="text-slate-600">/ 180</span>
                      </td>

                      {/* Mistakes */}
                      <td className="py-3 px-3 text-rose-400 font-semibold">
                        {mock.mistakes}
                      </td>

                      {/* Accuracy */}
                      <td className="py-3 px-3 text-emerald-400 font-bold">
                        {mock.accuracy.toFixed(1)}%
                      </td>

                      {/* Error Analysis Checkbox */}
                      <td className="py-3 px-3 text-center">
                        <button
                          onClick={() => onToggleErrorAnalysis(mock.id)}
                          className="inline-flex items-center justify-center p-1 rounded hover:bg-slate-800 transition-colors cursor-pointer"
                          title={
                            mock.errorAnalysisDone
                              ? 'Error Analysis Completed (Click to toggle)'
                              : 'Pending Error Analysis (Click to mark done)'
                          }
                        >
                          {mock.errorAnalysisDone ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 fill-emerald-400/20" />
                          ) : (
                            <XCircle className="w-4 h-4 text-slate-500 hover:text-amber-400" />
                          )}
                        </button>
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-3.5 text-right font-sans">
                        <div className="flex items-center justify-end gap-1 opacity-80 group-hover:opacity-100 transition-opacity">
                          <button
                            onClick={() => onEditMock(mock)}
                            className="p-1.5 text-slate-400 hover:text-white rounded-lg transition-colors cursor-pointer"
                            title="Edit Mock Record"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => {
                              if (confirm(`Delete Mock #${mock.mockNumber} (${mock.name})?`)) {
                                onDeleteMock(mock.id);
                              }
                            }}
                            className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
                            title="Delete Mock Record"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="p-3 border-t border-[#141F32] bg-[#090F1A] flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-400 font-sans">
          <div>
            Showing <span className="text-white font-mono font-semibold">{paginatedMocks.length}</span> of{' '}
            <span className="text-white font-mono font-semibold">{filteredMocks.length}</span> mocks
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="min-h-[36px] sm:min-h-0 px-3 sm:px-2.5 py-1 rounded bg-[#0E1626] border border-[#1A2840] disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-800 text-xs font-medium cursor-pointer"
            >
              Previous
            </button>
            <span className="px-2 font-mono text-xs text-slate-300">
              Page {currentPage} of {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="min-h-[36px] sm:min-h-0 px-3 sm:px-2.5 py-1 rounded bg-[#0E1626] border border-[#1A2840] disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-800 text-xs font-medium cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
