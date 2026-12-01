import type {
  ChapterProgress,
  ChapterDueInfo,
  SyllabusSummary,
  SyllabusSubjectSummary,
  SubjectType,
} from '../types';

/**
 * Returns today's date in YYYY-MM-DD local format
 */
export function getTodayDateString(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Returns default syllabus target completion date (YYYY-MM-DD): Dec 31 of the current year
 */
export function getDefaultSyllabusTargetDate(): string {
  const today = new Date();
  return `${today.getFullYear()}-12-31`;
}

/**
 * Formats a YYYY-MM-DD date string into a concise display label (e.g., "Dec 31, 2026")
 */
export function formatDisplayDate(dateStr?: string): string {
  const target =
    dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
      ? dateStr
      : getDefaultSyllabusTargetDate();
  const parsed = parseDateString(target);
  if (isNaN(parsed.getTime())) return target;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * Parses YYYY-MM-DD into a midnight-normalized Date object
 */
export function parseDateString(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

/**
 * Adds N days to a date string (YYYY-MM-DD) or Date object, returning YYYY-MM-DD
 */
export function addDays(baseDate: string | Date, days: number): string {
  const date = typeof baseDate === 'string' ? parseDateString(baseDate) : new Date(baseDate);
  date.setDate(date.getDate() + days);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Spaced Repetition Intervals per specification:
 * - Initial Study / Rev 0 completion -> R1 in +3 days
 * - R1 completion -> R2 in +7 days
 * - R2 completion -> R3 in +15 days
 * - R3 completion -> R4 in +30 days
 * - R4+ completion -> R5+ in +30 days
 */
export function getRevisionIntervalDays(completedRevisionCount: number): number {
  switch (completedRevisionCount) {
    case 0:
      return 3; // R0 done -> R1 in 3 days
    case 1:
      return 7; // R1 done -> R2 in 7 days
    case 2:
      return 15; // R2 done -> R3 in 15 days
    case 3:
      return 30; // R3 done -> R4 in 30 days
    default:
      return 30; // R4+ -> R5+ in 30 days
  }
}

/**
 * Calculates due status (Due Today, Overdue, In X days, or Not Scheduled)
 */
export function getChapterDueStatus(chapter: ChapterProgress): ChapterDueInfo {
  if (chapter.status !== 'Completed' || !chapter.nextRevisionDue) {
    return {
      status: 'not-scheduled',
      label: '—',
      diffDays: 0,
    };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const dueDate = parseDateString(chapter.nextRevisionDue);
  const diffTime = dueDate.getTime() - today.getTime();
  const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    const overdueDays = Math.abs(diffDays);
    return {
      status: 'overdue',
      label: overdueDays === 1 ? 'Overdue (1 day)' : `Overdue (${overdueDays}d)`,
      diffDays,
    };
  }

  if (diffDays === 0) {
    return {
      status: 'due-today',
      label: 'Due Today',
      diffDays: 0,
    };
  }

  const formattedDate = dueDate.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });

  return {
    status: 'in-future',
    label: diffDays === 1 ? `In 1 day • ${formattedDate}` : `In ${diffDays} days • ${formattedDate}`,
    diffDays,
  };
}

/**
 * Applies a revision log to a chapter:
 * Updates revisionCount, lastRevisionDate, sets status to Completed,
 * and schedules the next revision due date based on the new milestone.
 */
export function logRevisionForChapter(chapter: ChapterProgress): ChapterProgress {
  const todayStr = getTodayDateString();
  const currentRevisionCount = chapter.revisionCount || 0;
  const nextRevisionCount = chapter.status === 'Completed' ? currentRevisionCount + 1 : 1;
  const interval = getRevisionIntervalDays(nextRevisionCount);
  const nextDue = addDays(todayStr, interval);

  const snapshot = {
    status: chapter.status,
    revisionCount: currentRevisionCount,
    completedAt: chapter.completedAt,
    lastRevisionDate: chapter.lastRevisionDate,
    nextRevisionDue: chapter.nextRevisionDue ?? null,
  };
  const updatedHistory = [...(chapter.revisionHistory || []), snapshot].slice(-20);

  return {
    ...chapter,
    status: 'Completed',
    revisionCount: nextRevisionCount,
    lastRevisionDate: todayStr,
    completedAt: chapter.completedAt || todayStr,
    nextRevisionDue: nextDue,
    revisionHistory: updatedHistory,
  };
}

/**
 * Undoes the most recent revision on a chapter:
 * Decrements revisionCount by 1, restores or recalculates the previous Next Active Recall Due date,
 * or clears it if returning to R0.
 */
export function undoRevisionForChapter(chapter: ChapterProgress): ChapterProgress {
  const currentCount = chapter.revisionCount || 0;
  if (currentCount <= 0) {
    return chapter;
  }

  const prevCount = currentCount - 1;
  const history = chapter.revisionHistory ? [...chapter.revisionHistory] : [];
  const lastSnapshot = history.length > 0 ? history.pop() : undefined;

  if (prevCount === 0) {
    const restoredStatus =
      lastSnapshot && lastSnapshot.status !== 'Completed'
        ? lastSnapshot.status
        : chapter.status;
    return {
      ...chapter,
      status: restoredStatus,
      revisionCount: 0,
      completedAt:
        restoredStatus === 'Completed' ? lastSnapshot?.completedAt ?? chapter.completedAt : undefined,
      lastRevisionDate: undefined,
      nextRevisionDue: null,
      revisionHistory: undefined,
    };
  }

  if (lastSnapshot && lastSnapshot.revisionCount === prevCount) {
    return {
      ...chapter,
      status: lastSnapshot.status,
      revisionCount: prevCount,
      completedAt: lastSnapshot.completedAt ?? chapter.completedAt,
      lastRevisionDate: lastSnapshot.lastRevisionDate,
      nextRevisionDue: lastSnapshot.nextRevisionDue ?? null,
      revisionHistory: history.length > 0 ? history : undefined,
    };
  }

  // Deterministic fallback when no revision history snapshot is present (e.g. imported backup)
  const baseDate = chapter.lastRevisionDate || chapter.completedAt || getTodayDateString();
  const prevInterval = getRevisionIntervalDays(prevCount);
  const recalculatedDue = addDays(baseDate, prevInterval);

  return {
    ...chapter,
    status: 'Completed',
    revisionCount: prevCount,
    nextRevisionDue: recalculatedDue,
    revisionHistory: history.length > 0 ? history : undefined,
  };
}

/**
 * Resets a single chapter's status, revisions, questions solved, and recall schedule back to zero.
 */
export function resetChapterProgress(chapter: ChapterProgress): ChapterProgress {
  return {
    ...chapter,
    status: 'Not Started',
    questionsSolved: 0,
    revisionCount: 0,
    completedAt: undefined,
    lastRevisionDate: undefined,
    nextRevisionDue: null,
    revisionHistory: undefined,
  };
}

/**
 * Helper to build subject summary
 */
function buildSubjectSummary(chapters: ChapterProgress[], subject: SubjectType): SyllabusSubjectSummary {
  const subjectChapters = chapters.filter((c) => c.subject === subject);
  const completed = subjectChapters.filter((c) => c.status === 'Completed').length;
  const inProgress = subjectChapters.filter((c) => c.status === 'In Progress').length;
  const notStarted = subjectChapters.filter((c) => c.status === 'Not Started').length;
  const questions = subjectChapters.reduce((acc, c) => acc + (c.questionsSolved || 0), 0);

  return {
    total: subjectChapters.length,
    completed,
    inProgress,
    notStarted,
    questions,
  };
}

/**
 * Computes full syllabus KPIs and pace indicator for a configurable target completion date
 */
export function computeSyllabusSummary(
  chapters: ChapterProgress[],
  targetDateStr?: string
): SyllabusSummary {
  const totalChapters = chapters.length;
  const completedChapters = chapters.filter((c) => c.status === 'Completed').length;
  const completionPercent = totalChapters > 0 ? (completedChapters / totalChapters) * 100 : 0;
  const totalQuestionsSolved = chapters.reduce((acc, c) => acc + (c.questionsSolved || 0), 0);

  let dueTodayCount = 0;
  let overdueCount = 0;

  for (const c of chapters) {
    const dueInfo = getChapterDueStatus(c);
    if (dueInfo.status === 'due-today') {
      dueTodayCount++;
    } else if (dueInfo.status === 'overdue') {
      overdueCount++;
    }
  }

  // Calculate Days Remaining to the configured target completion date
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const effectiveTargetDateStr =
    targetDateStr && /^\d{4}-\d{2}-\d{2}$/.test(targetDateStr)
      ? targetDateStr
      : getDefaultSyllabusTargetDate();

  const targetDeadline = parseDateString(effectiveTargetDateStr);
  const daysRemaining = !isNaN(targetDeadline.getTime())
    ? Math.max(0, Math.round((targetDeadline.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)))
    : 0;

  const chaptersRemaining = Math.max(0, totalChapters - completedChapters);
  const weeksRemaining = daysRemaining > 0 ? Math.max(1 / 7, daysRemaining / 7) : 1;

  const requiredPaceWeekly =
    chaptersRemaining === 0
      ? 0
      : daysRemaining === 0
      ? chaptersRemaining
      : Number((chaptersRemaining / weeksRemaining).toFixed(1));

  return {
    totalChapters,
    completedChapters,
    completionPercent,
    physics: buildSubjectSummary(chapters, 'physics'),
    chemistry: buildSubjectSummary(chapters, 'chemistry'),
    biology: buildSubjectSummary(chapters, 'biology'),
    totalQuestionsSolved,
    dueTodayCount,
    overdueCount,
    daysRemaining,
    requiredPaceWeekly,
  };
}
