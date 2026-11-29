export const STORAGE_KEYS = {
  profile: "sla.profile.v1",
  notes: "sla.notes.v1",
  tasks: "sla.tasks.v1",
} as const;

export interface StudyNote {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeLocal<T>(key: string, value: T): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function exportLocalData() {
  return {
    profile: readLocal<unknown>(STORAGE_KEYS.profile, null),
    notes: readLocal<StudyNote[]>(STORAGE_KEYS.notes, []),
    tasks: readLocal<unknown[]>(STORAGE_KEYS.tasks, []),
    exportedAt: new Date().toISOString(),
  };
}

export function clearLocalData(): void {
  for (const key of Object.values(STORAGE_KEYS)) {
    try { window.localStorage.removeItem(key); } catch { /* Storage may be unavailable. */ }
  }
}

export function createId(): string {
  return crypto.randomUUID();
}
