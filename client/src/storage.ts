import type { AnalysisResult } from './types.js';

const STORAGE_KEY = 'brand-dna-scraper-history';
const STORAGE_VERSION = '1.0.0';
const TTL = 14 * 24 * 60 * 60 * 1000;

type Payload = {
  version: string;
  timestamp: number;
  analyses: AnalysisResult[];
  lastSelectedAnalysisId?: string;
};

export type StorageState = {
  analyses: AnalysisResult[];
  lastSelectedAnalysisId?: string;
};

export function loadHistory(): StorageState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const payload = JSON.parse(raw) as Payload;
    if (payload.version !== STORAGE_VERSION) return null;
    if (Date.now() - payload.timestamp > TTL) return null;
    return {
      analyses: payload.analyses ?? [],
      lastSelectedAnalysisId: payload.lastSelectedAnalysisId
    };
  } catch {
    return null;
  }
}

export function saveHistory(state: StorageState): void {
  try {
    if (!state.analyses.length) {
      clearHistory();
      return;
    }
    const payload: Payload = {
      version: STORAGE_VERSION,
      timestamp: Date.now(),
      analyses: state.analyses.slice(0, 25),
      lastSelectedAnalysisId: state.lastSelectedAnalysisId
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore
  }
}

export function clearHistory(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
