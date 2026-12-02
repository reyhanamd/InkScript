import {
  AssignmentRecord,
  AssignmentSettings,
  UserPreferences,
} from './types';
import {
  DEFAULT_ASSIGNMENT_SETTINGS,
  DEFAULT_USER_PREFERENCES,
} from './templates';

const ASSIGNMENTS_KEY = 'inkscript_assignments_v1';
const FAVORITES_KEY = 'inkscript_favorite_styles_v1';
const PREFERENCES_KEY = 'inkscript_preferences_v1';
const ACTIVE_ID_KEY = 'inkscript_active_assignment_id_v1';

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof localStorage !== 'undefined';
}

export function loadUserPreferences(): UserPreferences {
  if (!isBrowser()) return DEFAULT_USER_PREFERENCES;
  try {
    const raw = localStorage.getItem(PREFERENCES_KEY);
    if (!raw) return DEFAULT_USER_PREFERENCES;
    return { ...DEFAULT_USER_PREFERENCES, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_USER_PREFERENCES;
  }
}

export function saveUserPreferences(prefs: UserPreferences): void {
  if (!isBrowser()) return;
  localStorage.setItem(PREFERENCES_KEY, JSON.stringify(prefs));
}

export function resetUserPreferences(): void {
  if (!isBrowser()) return;
  localStorage.removeItem(PREFERENCES_KEY);
}

export function loadFavoriteTemplateIds(): string[] {
  if (!isBrowser()) return [];
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function toggleFavoriteTemplateId(templateId: string): string[] {
  const current = loadFavoriteTemplateIds();
  const next = current.includes(templateId)
    ? current.filter((id) => id !== templateId)
    : [...current, templateId];
  if (isBrowser()) {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
  }
  return next;
}

function normalizeAssignment(record: AssignmentRecord): AssignmentRecord {
  const rawSettings = record.settings || ({} as AssignmentSettings);
  const rawMargins = rawSettings.margins || DEFAULT_ASSIGNMENT_SETTINGS.margins;
  const hasLegacyOversizedMargins =
    rawMargins.top === 20 &&
    rawMargins.bottom === 18 &&
    rawSettings.headerSpaceMm === 18 &&
    rawSettings.footerSpaceMm === 12;

  return {
    ...record,
    settings: {
      ...DEFAULT_ASSIGNMENT_SETTINGS,
      ...rawSettings,
      headerSpaceMm: hasLegacyOversizedMargins
        ? DEFAULT_ASSIGNMENT_SETTINGS.headerSpaceMm
        : rawSettings.headerSpaceMm ?? DEFAULT_ASSIGNMENT_SETTINGS.headerSpaceMm,
      footerSpaceMm: hasLegacyOversizedMargins
        ? DEFAULT_ASSIGNMENT_SETTINGS.footerSpaceMm
        : rawSettings.footerSpaceMm ?? DEFAULT_ASSIGNMENT_SETTINGS.footerSpaceMm,
      margins: {
        ...DEFAULT_ASSIGNMENT_SETTINGS.margins,
        ...rawMargins,
        ...(hasLegacyOversizedMargins
          ? {
              top: DEFAULT_ASSIGNMENT_SETTINGS.margins.top,
              bottom: DEFAULT_ASSIGNMENT_SETTINGS.margins.bottom,
            }
          : {}),
      },
    },
  };
}

export function loadAssignments(): AssignmentRecord[] {
  if (!isBrowser()) return [];
  try {
    const raw = localStorage.getItem(ASSIGNMENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(normalizeAssignment) : [];
  } catch {
    return [];
  }
}

export function saveAssignmentRecord(record: AssignmentRecord): void {
  if (!isBrowser()) return;
  const list = loadAssignments();
  const idx = list.findIndex((a) => a.id === record.id);
  const updated = { ...record, updatedAt: new Date().toISOString() };
  if (idx >= 0) {
    list[idx] = updated;
  } else {
    list.unshift(updated);
  }
  try {
    localStorage.setItem(ASSIGNMENTS_KEY, JSON.stringify(list));
  } catch {
    // Strip heavy preview data URLs from older non-active assignments first if quota is tight
    const trimmedList = list.map((item) => {
      if (item.id === record.id) return item;
      const clone = item.settings?.clonedHandwriting;
      if (!clone) return item;
      return {
        ...item,
        settings: {
          ...item.settings,
          clonedHandwriting: {
            ...clone,
            sourcePreviewDataUrl: undefined,
            cleanedPageDataUrl: '',
          },
        },
      };
    });
    try {
      localStorage.setItem(ASSIGNMENTS_KEY, JSON.stringify(trimmedList));
    } catch {
      // Fallback: strip source preview from active item while preserving cleaned page or metadata
      const compactActive = trimmedList.map((item) =>
        item.id === record.id && item.settings?.clonedHandwriting
          ? {
              ...item,
              settings: {
                ...item.settings,
                clonedHandwriting: {
                  ...item.settings.clonedHandwriting,
                  sourcePreviewDataUrl: undefined,
                },
              },
            }
          : item
      );
      try {
        localStorage.setItem(ASSIGNMENTS_KEY, JSON.stringify(compactActive));
      } catch {
        // Ignore storage overflow so UI never crashes
      }
    }
  }
  try {
    localStorage.setItem(ACTIVE_ID_KEY, record.id);
  } catch {
    // Ignore storage overflow
  }
}

export function getAssignmentById(id: string): AssignmentRecord | null {
  const list = loadAssignments();
  return list.find((a) => a.id === id) || null;
}

export function getActiveAssignmentId(): string | null {
  if (!isBrowser()) return null;
  return localStorage.getItem(ACTIVE_ID_KEY);
}

export function setActiveAssignmentId(id: string): void {
  if (!isBrowser()) return;
  localStorage.setItem(ACTIVE_ID_KEY, id);
}

export function deleteAssignmentRecord(id: string): AssignmentRecord[] {
  const list = loadAssignments().filter((a) => a.id !== id);
  if (isBrowser()) {
    localStorage.setItem(ASSIGNMENTS_KEY, JSON.stringify(list));
    if (localStorage.getItem(ACTIVE_ID_KEY) === id) {
      localStorage.removeItem(ACTIVE_ID_KEY);
    }
  }
  return list;
}

export function renameAssignmentRecord(
  id: string,
  newTitle: string
): AssignmentRecord[] {
  const list = loadAssignments().map((a) =>
    a.id === id
      ? { ...a, title: newTitle.trim() || a.title, updatedAt: new Date().toISOString() }
      : a
  );
  if (isBrowser()) {
    localStorage.setItem(ASSIGNMENTS_KEY, JSON.stringify(list));
  }
  return list;
}

export function duplicateAssignmentRecord(id: string): AssignmentRecord | null {
  const list = loadAssignments();
  const found = list.find((a) => a.id === id);
  if (!found) return null;
  const now = new Date().toISOString();
  const copy: AssignmentRecord = {
    ...found,
    id: `asgn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: `${found.title} (Copy)`,
    createdAt: now,
    updatedAt: now,
  };
  saveAssignmentRecord(copy);
  return copy;
}

export function clearAllAssignments(): void {
  if (!isBrowser()) return;
  localStorage.removeItem(ASSIGNMENTS_KEY);
  localStorage.removeItem(ACTIVE_ID_KEY);
}

export function createBlankAssignment(
  prefs?: UserPreferences,
  styleOverride?: string
): AssignmentRecord {
  const p = prefs || loadUserPreferences();
  const now = new Date().toISOString();
  const settings: AssignmentSettings = {
    ...DEFAULT_ASSIGNMENT_SETTINGS,
    language: p.defaultLanguage,
    lengthPreset: p.defaultLengthPreset,
    pageSize: p.defaultPageSize,
    handwritingTemplateId: styleOverride || p.defaultHandwritingTemplateId,
    paperTemplateId: p.defaultPaperTemplateId,
    selectedModel: p.defaultModel,
  };

  return {
    id: `asgn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: 'Untitled Assignment',
    subject: settings.subject,
    sourcePageFilter: 'all',
    questions: [],
    answers: {},
    settings,
    status: 'draft',
    createdAt: now,
    updatedAt: now,
    estimatedPages: 1,
  };
}
