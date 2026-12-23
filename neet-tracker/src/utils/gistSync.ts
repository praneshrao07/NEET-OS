import { Preferences } from '@capacitor/preferences';
import type {
  AppSettings,
  ChapterProgress,
  MockTest,
  SyncConfig,
  SyncPayload,
  SyncState,
} from '../types';
import type { ThemeId } from '../types/theme';
import { THEMES } from '../types/theme';
import { DEFAULT_SETTINGS } from '../data/seedData';
import { getCleanInitialSyllabus } from '../data/syllabusData';
import { getDefaultSyllabusTargetDate } from './spacedRepetition';
import { isNativeCapacitor } from './platform';

const SYNC_CONFIG_KEY = 'neet_os_gist_sync_config_v1';
const GITHUB_API_BASE = 'https://api.github.com';
export const SYNC_FILENAME = 'neet-os-sync.json';
const SYNC_GIST_DESCRIPTION = 'NEET OS Private Cloud Sync (auto-managed)';
const SCHEMA_VERSION = 1 as const;
const MAX_GIST_LIST_PAGES = 5;

const DEFAULT_CONFIG: SyncConfig = {
  githubToken: '',
  gistId: null,
  lastSyncedAt: null,
  pendingSync: false,
  settingsUpdatedAt: null,
};

interface GitHubGistFile {
  filename?: string;
  content?: string;
  raw_url?: string;
  truncated?: boolean;
}

interface GitHubGistResponse {
  id: string;
  public: boolean;
  updated_at?: string;
  files?: Record<string, GitHubGistFile>;
}

export interface LocalSyncSnapshot {
  activeMocks: MockTest[];
  tombstones: MockTest[];
  syllabus: ChapterProgress[];
  settings: AppSettings;
  settingsUpdatedAt: string | null;
}

export interface MergedSyncResult {
  activeMocks: MockTest[];
  tombstones: MockTest[];
  syllabus: ChapterProgress[];
  settings: AppSettings;
  settingsUpdatedAt: string;
  payload: SyncPayload;
  localChanged: boolean;
  remoteChanged: boolean;
}

export interface SyncOperationOutcome {
  ok: boolean;
  state: SyncState;
  merged?: MergedSyncResult;
  error?: string;
}

function getHeaders(token: string, includeJsonBody = false): HeadersInit {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (includeJsonBody) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

function parseTimestamp(iso?: string | null): number {
  if (!iso || typeof iso !== 'string') return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function isValidThemeId(val: unknown): val is ThemeId {
  return typeof val === 'string' && val in THEMES;
}

function formatHttpError(status: number, rateLimitRemaining?: string | null): string {
  if (status === 401) {
    return 'Invalid or expired GitHub token (401). Please update your token.';
  }
  if (status === 403) {
    if (rateLimitRemaining === '0') {
      return 'GitHub API rate limit reached (403). Local edits are saved and will retry later.';
    }
    return 'Access denied (403). Ensure your token has the "gist" scope.';
  }
  if (status === 404) {
    return 'Linked secret Gist was not found (404). Reconnect to recreate it.';
  }
  if (status === 429) {
    return 'GitHub rate limit hit (429). Changes stay saved offline and will retry later.';
  }
  return `GitHub sync failed (HTTP ${status}). Local data is safe.`;
}

function mapErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message) {
    if (/failed to fetch|networkerror|load failed|network request failed/i.test(err.message)) {
      return 'Network unavailable — working offline.';
    }
    return err.message;
  }
  return 'Unexpected sync error. Local data is safe.';
}

function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function getMockTimestamp(mock: MockTest): number {
  return Math.max(parseTimestamp(mock.updatedAt), parseTimestamp(mock.deletedAt));
}

function isChapterUntouched(chapter: ChapterProgress): boolean {
  return (
    chapter.status === 'Not Started' &&
    (chapter.questionsSolved || 0) === 0 &&
    (chapter.revisionCount || 0) === 0 &&
    !chapter.completedAt &&
    !chapter.lastRevisionDate &&
    !chapter.nextRevisionDue
  );
}

function normalizeSettingsForMerge(raw: Partial<AppSettings> | null | undefined, theme?: unknown): AppSettings {
  const merged: AppSettings = {
    ...DEFAULT_SETTINGS,
    syllabusTargetDate: getDefaultSyllabusTargetDate(),
    ...(raw || {}),
  };

  if (!merged.examYear || isNaN(Number(merged.examYear))) {
    merged.examYear = DEFAULT_SETTINGS.examYear;
  } else {
    merged.examYear = Number(merged.examYear);
  }

  if (!merged.syllabusTargetDate || !/^\d{4}-\d{2}-\d{2}$/.test(merged.syllabusTargetDate)) {
    merged.syllabusTargetDate = getDefaultSyllabusTargetDate();
  }

  const candidateTheme = isValidThemeId(theme) ? theme : merged.theme;
  merged.theme = isValidThemeId(candidateTheme) ? candidateTheme : DEFAULT_SETTINGS.theme;
  return merged;
}

function buildSyncPayload(
  activeMocks: MockTest[],
  tombstones: MockTest[],
  syllabus: ChapterProgress[],
  settings: AppSettings,
  settingsUpdatedAt: string,
  lastModified = new Date().toISOString()
): SyncPayload {
  const combinedMap = new Map<string, MockTest>();
  for (const m of activeMocks) {
    combinedMap.set(m.id, { ...m, deletedAt: undefined });
  }
  for (const t of tombstones) {
    if (t.deletedAt) {
      const existing = combinedMap.get(t.id);
      if (!existing || getMockTimestamp(t) >= getMockTimestamp(existing)) {
        combinedMap.set(t.id, t);
      }
    }
  }

  const allMocks = Array.from(combinedMap.values()).sort((a, b) => {
    if (a.mockNumber !== b.mockNumber) return a.mockNumber - b.mockNumber;
    return a.id.localeCompare(b.id);
  });

  const theme: ThemeId = isValidThemeId(settings.theme) ? settings.theme : 'electric-blue';

  return {
    schemaVersion: SCHEMA_VERSION,
    lastModified,
    settingsUpdatedAt,
    mocks: allMocks,
    syllabus,
    settings: {
      targetScore: Number(settings.targetScore) || DEFAULT_SETTINGS.targetScore,
      totalMocksGoal: Number(settings.totalMocksGoal) || DEFAULT_SETTINGS.totalMocksGoal,
      studentName: settings.studentName ?? '',
      targetCollege: settings.targetCollege ?? DEFAULT_SETTINGS.targetCollege,
      examYear: Number(settings.examYear) || DEFAULT_SETTINGS.examYear,
      syllabusTargetDate:
        settings.syllabusTargetDate && /^\d{4}-\d{2}-\d{2}$/.test(settings.syllabusTargetDate)
          ? settings.syllabusTargetDate
          : getDefaultSyllabusTargetDate(),
    },
    theme,
  };
}

function canonicalPayloadHash(payload: SyncPayload): string {
  // Exclude volatile lastModified so we only PATCH remote when actual data differs
  const normalizedMocks = [...payload.mocks]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((m) => ({
      id: m.id,
      mockNumber: m.mockNumber,
      name: m.name,
      date: m.date,
      physics: m.physics,
      chemistry: m.chemistry,
      biology: m.biology,
      total: m.total,
      attempted: m.attempted,
      mistakes: m.mistakes,
      correct: m.correct,
      unattempted: m.unattempted,
      accuracy: m.accuracy,
      errorAnalysisDone: m.errorAnalysisDone,
      notes: m.notes || '',
      updatedAt: m.updatedAt || '',
      deletedAt: m.deletedAt || '',
    }));

  const normalizedSyllabus = [...payload.syllabus]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((c) => ({
      id: c.id,
      status: c.status,
      questionsSolved: c.questionsSolved || 0,
      revisionCount: c.revisionCount || 0,
      completedAt: c.completedAt || '',
      lastRevisionDate: c.lastRevisionDate || '',
      nextRevisionDue: c.nextRevisionDue ?? null,
      revisionHistory: c.revisionHistory || [],
      updatedAt: c.updatedAt || '',
    }));

  return JSON.stringify({
    schemaVersion: payload.schemaVersion,
    settingsUpdatedAt: payload.settingsUpdatedAt,
    settings: payload.settings,
    theme: payload.theme,
    mocks: normalizedMocks,
    syllabus: normalizedSyllabus,
  });
}

function sanitizeRemotePayload(raw: unknown): SyncPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<SyncPayload>;
  if (!Array.isArray(obj.mocks) && !Array.isArray(obj.syllabus)) {
    return null;
  }

  const nowFallback = obj.lastModified && parseTimestamp(obj.lastModified) > 0
    ? obj.lastModified
    : new Date(0).toISOString();

  const normalizedSettings = normalizeSettingsForMerge(obj.settings, obj.theme);
  const theme: ThemeId = isValidThemeId(obj.theme)
    ? obj.theme
    : isValidThemeId(normalizedSettings.theme)
    ? normalizedSettings.theme
    : 'electric-blue';

  return {
    schemaVersion: SCHEMA_VERSION,
    lastModified: nowFallback,
    settingsUpdatedAt:
      typeof obj.settingsUpdatedAt === 'string' && parseTimestamp(obj.settingsUpdatedAt) > 0
        ? obj.settingsUpdatedAt
        : nowFallback,
    mocks: Array.isArray(obj.mocks) ? obj.mocks.filter((m) => m && typeof m.id === 'string') : [],
    syllabus: Array.isArray(obj.syllabus) ? obj.syllabus.filter((c) => c && typeof c.id === 'string') : [],
    settings: {
      targetScore: normalizedSettings.targetScore,
      totalMocksGoal: normalizedSettings.totalMocksGoal,
      studentName: normalizedSettings.studentName,
      targetCollege: normalizedSettings.targetCollege,
      examYear: normalizedSettings.examYear,
      syllabusTargetDate: normalizedSettings.syllabusTargetDate,
    },
    theme,
  };
}

/**
 * Smart two-way merge:
 * - Mocks: merged by id, newer updatedAt/deletedAt wins (tombstone wins exact ties)
 * - Syllabus: merged per chapter id, newer updatedAt wins
 * - Settings/Theme: newer settingsUpdatedAt wins
 */
export function smartMergeSnapshots(
  local: LocalSyncSnapshot,
  remote: SyncPayload
): MergedSyncResult {
  // 1. Merge Mocks (active + tombstones)
  const localMockMap = new Map<string, MockTest>();
  for (const m of local.activeMocks) {
    localMockMap.set(m.id, { ...m, deletedAt: undefined });
  }
  for (const t of local.tombstones) {
    if (!t.deletedAt) continue;
    const existing = localMockMap.get(t.id);
    if (!existing || getMockTimestamp(t) >= getMockTimestamp(existing)) {
      localMockMap.set(t.id, t);
    }
  }

  const mergedMockMap = new Map<string, MockTest>(localMockMap);
  for (const remoteMock of remote.mocks) {
    const localMock = localMockMap.get(remoteMock.id);
    if (!localMock) {
      mergedMockMap.set(remoteMock.id, remoteMock);
      continue;
    }
    const rTime = getMockTimestamp(remoteMock);
    const lTime = getMockTimestamp(localMock);
    if (rTime > lTime) {
      mergedMockMap.set(remoteMock.id, remoteMock);
    } else if (rTime === lTime) {
      // On identical timestamps, prefer tombstone so deletions remain idempotent
      if (remoteMock.deletedAt && !localMock.deletedAt) {
        mergedMockMap.set(remoteMock.id, remoteMock);
      }
    }
  }

  const activeMocks: MockTest[] = [];
  const tombstones: MockTest[] = [];
  for (const mock of mergedMockMap.values()) {
    if (mock.deletedAt) {
      tombstones.push(mock);
    } else {
      activeMocks.push(mock);
    }
  }
  activeMocks.sort((a, b) => {
    if (a.mockNumber !== b.mockNumber) return a.mockNumber - b.mockNumber;
    return a.id.localeCompare(b.id);
  });

  // 2. Merge Syllabus per chapter id
  const baseSyllabus = getCleanInitialSyllabus();
  const localChapterMap = new Map<string, ChapterProgress>();
  for (const ch of baseSyllabus) {
    localChapterMap.set(ch.id, ch);
  }
  for (const ch of local.syllabus) {
    localChapterMap.set(ch.id, ch);
  }

  const remoteChapterMap = new Map<string, ChapterProgress>();
  for (const ch of remote.syllabus) {
    remoteChapterMap.set(ch.id, ch);
  }

  const allChapterIds = new Set<string>([
    ...localChapterMap.keys(),
    ...remoteChapterMap.keys(),
  ]);

  const mergedSyllabus: ChapterProgress[] = [];
  for (const id of allChapterIds) {
    const localCh = localChapterMap.get(id);
    const remoteCh = remoteChapterMap.get(id);
    if (localCh && !remoteCh) {
      mergedSyllabus.push(localCh);
    } else if (!localCh && remoteCh) {
      mergedSyllabus.push(remoteCh);
    } else if (localCh && remoteCh) {
      const lTime = parseTimestamp(localCh.updatedAt);
      const rTime = parseTimestamp(remoteCh.updatedAt);
      if (rTime > lTime) {
        mergedSyllabus.push(remoteCh);
      } else if (rTime === lTime && isChapterUntouched(localCh) && !isChapterUntouched(remoteCh)) {
        // Fresh device with untouched chapter adopts existing remote progress
        mergedSyllabus.push(remoteCh);
      } else {
        mergedSyllabus.push(localCh);
      }
    }
  }

  const subjectOrder: Record<string, number> = { physics: 0, chemistry: 1, biology: 2 };
  mergedSyllabus.sort((a, b) => {
    const sDiff = (subjectOrder[a.subject] ?? 9) - (subjectOrder[b.subject] ?? 9);
    if (sDiff !== 0) return sDiff;
    return a.chapterNumber - b.chapterNumber;
  });

  // 3. Merge Settings & Theme using settingsUpdatedAt
  const localSettingsTime = parseTimestamp(local.settingsUpdatedAt || local.settings.updatedAt);
  const remoteSettingsTime = parseTimestamp(remote.settingsUpdatedAt);
  const useRemoteSettings = remoteSettingsTime > localSettingsTime;

  const mergedSettings = useRemoteSettings
    ? normalizeSettingsForMerge(remote.settings, remote.theme)
    : normalizeSettingsForMerge(local.settings, local.settings.theme);

  const mergedSettingsUpdatedAt = useRemoteSettings
    ? remote.settingsUpdatedAt
    : local.settingsUpdatedAt || local.settings.updatedAt || remote.settingsUpdatedAt || new Date().toISOString();

  mergedSettings.updatedAt = mergedSettingsUpdatedAt;

  const localPayload = buildSyncPayload(
    local.activeMocks,
    local.tombstones,
    local.syllabus,
    local.settings,
    local.settingsUpdatedAt || local.settings.updatedAt || new Date(0).toISOString()
  );
  const mergedPayload = buildSyncPayload(
    activeMocks,
    tombstones,
    mergedSyllabus,
    mergedSettings,
    mergedSettingsUpdatedAt
  );

  const localHash = canonicalPayloadHash(localPayload);
  const remoteHash = canonicalPayloadHash(remote);
  const mergedHash = canonicalPayloadHash(mergedPayload);

  return {
    activeMocks,
    tombstones,
    syllabus: mergedSyllabus,
    settings: mergedSettings,
    settingsUpdatedAt: mergedSettingsUpdatedAt,
    payload: mergedPayload,
    localChanged: mergedHash !== localHash,
    remoteChanged: mergedHash !== remoteHash,
  };
}

/**
 * Storage for GitHub token & Gist ID strictly on local device (NEVER in JSON backups).
 * On native Android (Capacitor), stored in native SharedPreferences only (not mirrored to localStorage).
 * On Electron / Web, stored in localStorage.
 */
export async function loadSyncConfig(): Promise<SyncConfig> {
  try {
    let raw: string | null = null;
    if (isNativeCapacitor()) {
      const res = await Preferences.get({ key: SYNC_CONFIG_KEY });
      raw = res.value;
    } else {
      raw = localStorage.getItem(SYNC_CONFIG_KEY);
    }

    if (!raw) return { ...DEFAULT_CONFIG };
    const parsed = JSON.parse(raw) as Partial<SyncConfig>;
    return {
      githubToken: typeof parsed.githubToken === 'string' ? parsed.githubToken : '',
      gistId: typeof parsed.gistId === 'string' && parsed.gistId.trim() ? parsed.gistId.trim() : null,
      lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : null,
      pendingSync: Boolean(parsed.pendingSync),
      settingsUpdatedAt: typeof parsed.settingsUpdatedAt === 'string' ? parsed.settingsUpdatedAt : null,
    };
  } catch (err) {
    console.error('Failed reading sync config:', err);
    return { ...DEFAULT_CONFIG };
  }
}

export async function saveSyncConfig(config: SyncConfig): Promise<void> {
  try {
    const serialized = JSON.stringify(config);
    if (isNativeCapacitor()) {
      await Preferences.set({ key: SYNC_CONFIG_KEY, value: serialized });
    } else {
      localStorage.setItem(SYNC_CONFIG_KEY, serialized);
    }
  } catch (err) {
    console.error('Failed saving sync config:', err);
  }
}

export async function clearSyncConfig(): Promise<SyncConfig> {
  const cleared: SyncConfig = { ...DEFAULT_CONFIG };
  try {
    if (isNativeCapacitor()) {
      await Preferences.remove({ key: SYNC_CONFIG_KEY });
    } else {
      localStorage.removeItem(SYNC_CONFIG_KEY);
    }
  } catch (err) {
    console.error('Failed clearing sync config:', err);
  }
  return cleared;
}

export function deriveSyncState(
  config: SyncConfig,
  statusOverride?: SyncState['status'],
  lastError: string | null = null
): SyncState {
  const isConnected = Boolean(config.githubToken && config.gistId);
  let status: SyncState['status'];

  if (statusOverride) {
    status = statusOverride;
  } else if (!isConnected) {
    status = 'disconnected';
  } else if (lastError) {
    status = 'error';
  } else if (config.pendingSync || isOffline()) {
    status = 'pending';
  } else {
    status = 'synced';
  }

  return {
    status,
    isConnected,
    gistId: config.gistId,
    lastSyncedAt: config.lastSyncedAt,
    pendingSync: config.pendingSync,
    lastError,
  };
}

/**
 * Paginates GET /gists to auto-discover an existing secret gist containing `neet-os-sync.json`.
 */
export async function findSyncGist(token: string): Promise<string | null> {
  for (let page = 1; page <= MAX_GIST_LIST_PAGES; page++) {
    const url = `${GITHUB_API_BASE}/gists?per_page=100&page=${page}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: getHeaders(token),
      cache: 'no-store',
    });

    if (!res.ok) {
      throw new Error(formatHttpError(res.status, res.headers.get('x-ratelimit-remaining')));
    }

    const gists = (await res.json()) as GitHubGistResponse[];
    if (!Array.isArray(gists) || gists.length === 0) {
      break;
    }

    const match = gists.find(
      (g) => g && g.public === false && g.files && Object.prototype.hasOwnProperty.call(g.files, SYNC_FILENAME)
    );
    if (match?.id) {
      return match.id;
    }

    if (gists.length < 100) {
      break;
    }
  }
  return null;
}

/**
 * Fetches and parses `neet-os-sync.json` from the linked secret gist.
 */
export async function fetchRemoteGist(token: string, gistId: string): Promise<SyncPayload | null> {
  const res = await fetch(`${GITHUB_API_BASE}/gists/${encodeURIComponent(gistId)}`, {
    method: 'GET',
    headers: getHeaders(token),
    cache: 'no-store',
  });

  if (!res.ok) {
    throw new Error(formatHttpError(res.status, res.headers.get('x-ratelimit-remaining')));
  }

  const gist = (await res.json()) as GitHubGistResponse;
  const file = gist.files?.[SYNC_FILENAME];
  if (!file) {
    throw new Error(`File "${SYNC_FILENAME}" was not found inside the linked gist.`);
  }

  let rawText = file.content ?? '';
  if ((file.truncated || !rawText) && file.raw_url) {
    const rawRes = await fetch(file.raw_url, {
      method: 'GET',
      cache: 'no-store',
    });
    if (!rawRes.ok) {
      throw new Error(formatHttpError(rawRes.status, rawRes.headers.get('x-ratelimit-remaining')));
    }
    rawText = await rawRes.text();
  }

  if (!rawText.trim()) {
    return null;
  }

  try {
    const parsed = JSON.parse(rawText);
    return sanitizeRemotePayload(parsed);
  } catch {
    throw new Error('Remote sync file contains invalid JSON. Use Force Push to repair it.');
  }
}

/**
 * Creates a brand-new secret (public: false) GitHub Gist named `neet-os-sync.json`.
 */
export async function createSyncGist(token: string, payload: SyncPayload): Promise<string> {
  const res = await fetch(`${GITHUB_API_BASE}/gists`, {
    method: 'POST',
    headers: getHeaders(token, true),
    body: JSON.stringify({
      description: SYNC_GIST_DESCRIPTION,
      public: false,
      files: {
        [SYNC_FILENAME]: {
          content: JSON.stringify(payload, null, 2),
        },
      },
    }),
  });

  if (!res.ok) {
    throw new Error(formatHttpError(res.status, res.headers.get('x-ratelimit-remaining')));
  }

  const created = (await res.json()) as GitHubGistResponse;
  if (!created?.id) {
    throw new Error('GitHub created a gist but did not return an ID.');
  }
  return created.id;
}

/**
 * Updates `neet-os-sync.json` inside an existing secret GitHub Gist via PATCH.
 */
export async function patchSyncGist(token: string, gistId: string, payload: SyncPayload): Promise<void> {
  const res = await fetch(`${GITHUB_API_BASE}/gists/${encodeURIComponent(gistId)}`, {
    method: 'PATCH',
    headers: getHeaders(token, true),
    body: JSON.stringify({
      files: {
        [SYNC_FILENAME]: {
          content: JSON.stringify(payload, null, 2),
        },
      },
    }),
  });

  if (!res.ok) {
    throw new Error(formatHttpError(res.status, res.headers.get('x-ratelimit-remaining')));
  }
}

/**
 * Connects with a GitHub PAT, auto-discovers or creates `neet-os-sync.json`, and performs initial Smart Merge.
 */
export async function connectAndSyncGist(
  rawToken: string,
  localSnapshot: LocalSyncSnapshot
): Promise<{ outcome: SyncOperationOutcome; config: SyncConfig }> {
  const token = rawToken.trim();
  if (!token) {
    const emptyConfig = await loadSyncConfig();
    const error = 'Please enter a GitHub Personal Access Token with the "gist" scope.';
    return {
      config: emptyConfig,
      outcome: { ok: false, error, state: deriveSyncState(emptyConfig, 'error', error) },
    };
  }

  if (isOffline()) {
    const existing = await loadSyncConfig();
    const error = 'Internet connection required to connect your GitHub Gist.';
    return {
      config: existing,
      outcome: { ok: false, error, state: deriveSyncState(existing, 'pending', error) },
    };
  }

  try {
    let gistId = await findSyncGist(token);
    const now = new Date().toISOString();

    if (!gistId) {
      const settingsUpdatedAt = localSnapshot.settingsUpdatedAt || localSnapshot.settings.updatedAt || now;
      const payload = buildSyncPayload(
        localSnapshot.activeMocks,
        localSnapshot.tombstones,
        localSnapshot.syllabus,
        { ...localSnapshot.settings, updatedAt: settingsUpdatedAt },
        settingsUpdatedAt,
        now
      );
      gistId = await createSyncGist(token, payload);
      const config: SyncConfig = {
        githubToken: token,
        gistId,
        lastSyncedAt: now,
        pendingSync: false,
        settingsUpdatedAt,
      };
      await saveSyncConfig(config);
      return {
        config,
        outcome: {
          ok: true,
          state: deriveSyncState(config, 'synced', null),
          merged: {
            activeMocks: localSnapshot.activeMocks,
            tombstones: localSnapshot.tombstones,
            syllabus: localSnapshot.syllabus,
            settings: { ...localSnapshot.settings, updatedAt: settingsUpdatedAt },
            settingsUpdatedAt,
            payload,
            localChanged: false,
            remoteChanged: false,
          },
        },
      };
    }

    const remotePayload = await fetchRemoteGist(token, gistId);
    if (!remotePayload) {
      const settingsUpdatedAt = localSnapshot.settingsUpdatedAt || localSnapshot.settings.updatedAt || now;
      const payload = buildSyncPayload(
        localSnapshot.activeMocks,
        localSnapshot.tombstones,
        localSnapshot.syllabus,
        { ...localSnapshot.settings, updatedAt: settingsUpdatedAt },
        settingsUpdatedAt,
        now
      );
      await patchSyncGist(token, gistId, payload);
      const config: SyncConfig = {
        githubToken: token,
        gistId,
        lastSyncedAt: now,
        pendingSync: false,
        settingsUpdatedAt,
      };
      await saveSyncConfig(config);
      return {
        config,
        outcome: {
          ok: true,
          state: deriveSyncState(config, 'synced', null),
          merged: {
            activeMocks: localSnapshot.activeMocks,
            tombstones: localSnapshot.tombstones,
            syllabus: localSnapshot.syllabus,
            settings: { ...localSnapshot.settings, updatedAt: settingsUpdatedAt },
            settingsUpdatedAt,
            payload,
            localChanged: false,
            remoteChanged: false,
          },
        },
      };
    }

    const merged = smartMergeSnapshots(localSnapshot, remotePayload);
    if (merged.remoteChanged) {
      await patchSyncGist(token, gistId, merged.payload);
    }

    const config: SyncConfig = {
      githubToken: token,
      gistId,
      lastSyncedAt: now,
      pendingSync: false,
      settingsUpdatedAt: merged.settingsUpdatedAt,
    };
    await saveSyncConfig(config);

    return {
      config,
      outcome: {
        ok: true,
        state: deriveSyncState(config, 'synced', null),
        merged,
      },
    };
  } catch (err) {
    const existing = await loadSyncConfig();
    const error = mapErrorMessage(err);
    return {
      config: existing,
      outcome: {
        ok: false,
        error,
        state: deriveSyncState(existing, isOffline() ? 'pending' : 'error', error),
      },
    };
  }
}

/**
 * Pulls latest remote gist, smart-merges with local data, and pushes merged result if needed.
 */
export async function syncWithSmartMerge(
  config: SyncConfig,
  localSnapshot: LocalSyncSnapshot
): Promise<{ outcome: SyncOperationOutcome; config: SyncConfig }> {
  if (!config.githubToken || !config.gistId) {
    return {
      config,
      outcome: { ok: false, state: deriveSyncState(config, 'disconnected', null) },
    };
  }

  if (isOffline()) {
    return {
      config,
      outcome: {
        ok: false,
        error: 'Offline — changes queued locally.',
        state: deriveSyncState(config, 'pending', null),
      },
    };
  }

  try {
    const now = new Date().toISOString();
    const remotePayload = await fetchRemoteGist(config.githubToken, config.gistId);

    if (!remotePayload) {
      const settingsUpdatedAt = localSnapshot.settingsUpdatedAt || localSnapshot.settings.updatedAt || now;
      const payload = buildSyncPayload(
        localSnapshot.activeMocks,
        localSnapshot.tombstones,
        localSnapshot.syllabus,
        { ...localSnapshot.settings, updatedAt: settingsUpdatedAt },
        settingsUpdatedAt,
        now
      );
      await patchSyncGist(config.githubToken, config.gistId, payload);
      const nextConfig: SyncConfig = {
        ...config,
        lastSyncedAt: now,
        pendingSync: false,
        settingsUpdatedAt,
      };
      await saveSyncConfig(nextConfig);
      return {
        config: nextConfig,
        outcome: {
          ok: true,
          state: deriveSyncState(nextConfig, 'synced', null),
        },
      };
    }

    const merged = smartMergeSnapshots(localSnapshot, remotePayload);
    if (merged.remoteChanged || config.pendingSync) {
      await patchSyncGist(config.githubToken, config.gistId, merged.payload);
    }

    const nextConfig: SyncConfig = {
      ...config,
      lastSyncedAt: now,
      pendingSync: false,
      settingsUpdatedAt: merged.settingsUpdatedAt,
    };
    await saveSyncConfig(nextConfig);

    return {
      config: nextConfig,
      outcome: {
        ok: true,
        state: deriveSyncState(nextConfig, 'synced', null),
        merged,
      },
    };
  } catch (err) {
    const error = mapErrorMessage(err);
    const nextStatus: SyncState['status'] = isOffline() ? 'pending' : 'error';
    return {
      config,
      outcome: {
        ok: false,
        error,
        state: deriveSyncState(config, nextStatus, nextStatus === 'error' ? error : null),
      },
    };
  }
}

/**
 * Overwrites the remote gist directly with the local snapshot (manual safety action).
 */
export async function forcePushLocalToGist(
  config: SyncConfig,
  localSnapshot: LocalSyncSnapshot
): Promise<{ outcome: SyncOperationOutcome; config: SyncConfig }> {
  if (!config.githubToken || !config.gistId) {
    const error = 'Connect a GitHub Gist before force pushing.';
    return {
      config,
      outcome: { ok: false, error, state: deriveSyncState(config, 'disconnected', error) },
    };
  }

  if (isOffline()) {
    const error = 'Internet connection required to Force Push.';
    return {
      config,
      outcome: { ok: false, error, state: deriveSyncState(config, 'pending', error) },
    };
  }

  try {
    const now = new Date().toISOString();
    const settingsUpdatedAt = localSnapshot.settingsUpdatedAt || localSnapshot.settings.updatedAt || now;
    const payload = buildSyncPayload(
      localSnapshot.activeMocks,
      localSnapshot.tombstones,
      localSnapshot.syllabus,
      { ...localSnapshot.settings, updatedAt: settingsUpdatedAt },
      settingsUpdatedAt,
      now
    );

    await patchSyncGist(config.githubToken, config.gistId, payload);

    const nextConfig: SyncConfig = {
      ...config,
      lastSyncedAt: now,
      pendingSync: false,
      settingsUpdatedAt,
    };
    await saveSyncConfig(nextConfig);

    return {
      config: nextConfig,
      outcome: {
        ok: true,
        state: deriveSyncState(nextConfig, 'synced', null),
        merged: {
          activeMocks: localSnapshot.activeMocks,
          tombstones: localSnapshot.tombstones,
          syllabus: localSnapshot.syllabus,
          settings: { ...localSnapshot.settings, updatedAt: settingsUpdatedAt },
          settingsUpdatedAt,
          payload,
          localChanged: false,
          remoteChanged: true,
        },
      },
    };
  } catch (err) {
    const error = mapErrorMessage(err);
    return {
      config,
      outcome: {
        ok: false,
        error,
        state: deriveSyncState(config, isOffline() ? 'pending' : 'error', error),
      },
    };
  }
}

/**
 * Overwrites local data directly from the remote gist (manual safety action).
 */
export async function forcePullGistToLocal(
  config: SyncConfig
): Promise<{ outcome: SyncOperationOutcome; config: SyncConfig }> {
  if (!config.githubToken || !config.gistId) {
    const error = 'Connect a GitHub Gist before force pulling.';
    return {
      config,
      outcome: { ok: false, error, state: deriveSyncState(config, 'disconnected', error) },
    };
  }

  if (isOffline()) {
    const error = 'Internet connection required to Force Pull.';
    return {
      config,
      outcome: { ok: false, error, state: deriveSyncState(config, 'pending', error) },
    };
  }

  try {
    const remotePayload = await fetchRemoteGist(config.githubToken, config.gistId);
    if (!remotePayload) {
      throw new Error('Remote gist is empty — nothing to pull.');
    }

    const activeMocks: MockTest[] = [];
    const tombstones: MockTest[] = [];
    for (const mock of remotePayload.mocks) {
      if (mock.deletedAt) {
        tombstones.push(mock);
      } else {
        activeMocks.push(mock);
      }
    }
    activeMocks.sort((a, b) => {
      if (a.mockNumber !== b.mockNumber) return a.mockNumber - b.mockNumber;
      return a.id.localeCompare(b.id);
    });

    const baseSyllabus = getCleanInitialSyllabus();
    const remoteChapterMap = new Map<string, ChapterProgress>(
      remotePayload.syllabus.map((c) => [c.id, c])
    );
    const syllabus = baseSyllabus.map((ch) => remoteChapterMap.get(ch.id) || ch);
    for (const remoteCh of remotePayload.syllabus) {
      if (!baseSyllabus.some((b) => b.id === remoteCh.id)) {
        syllabus.push(remoteCh);
      }
    }

    const settings = normalizeSettingsForMerge(remotePayload.settings, remotePayload.theme);
    const settingsUpdatedAt = remotePayload.settingsUpdatedAt || remotePayload.lastModified;
    settings.updatedAt = settingsUpdatedAt;

    const now = new Date().toISOString();
    const nextConfig: SyncConfig = {
      ...config,
      lastSyncedAt: now,
      pendingSync: false,
      settingsUpdatedAt,
    };
    await saveSyncConfig(nextConfig);

    return {
      config: nextConfig,
      outcome: {
        ok: true,
        state: deriveSyncState(nextConfig, 'synced', null),
        merged: {
          activeMocks,
          tombstones,
          syllabus,
          settings,
          settingsUpdatedAt,
          payload: remotePayload,
          localChanged: true,
          remoteChanged: false,
        },
      },
    };
  } catch (err) {
    const error = mapErrorMessage(err);
    return {
      config,
      outcome: {
        ok: false,
        error,
        state: deriveSyncState(config, isOffline() ? 'pending' : 'error', error),
      },
    };
  }
}

export function formatLastSynced(iso?: string | null): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return 'Unknown';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function truncateGistId(gistId?: string | null): string {
  if (!gistId) return '—';
  if (gistId.length <= 12) return gistId;
  return `${gistId.slice(0, 8)}…${gistId.slice(-4)}`;
}
