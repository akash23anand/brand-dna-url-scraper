import type { AnalysisResult, BrandDNA, ScrapingProgress } from './types.js';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000').replace(/\/$/, '');

async function request<T = unknown>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {})
    }
  });

  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.success === false) {
    const message = body.error || `Request failed with status ${response.status}`;
    throw new Error(message);
  }
  return body as T;
}

export async function startBrandAnalysis(websiteUrl: string): Promise<string> {
  const data = await request<{ success: boolean; analysisId: string }>('/brand-dna/start', {
    method: 'POST',
    body: JSON.stringify({ websiteUrl })
  });
  return data.analysisId;
}

export async function fetchProgress(analysisId: string): Promise<ScrapingProgress> {
  const data = await request<{ success: boolean; progress: ScrapingProgress }>(`/brand-dna/${analysisId}/progress`);
  return data.progress;
}

export async function fetchResults(analysisId: string): Promise<AnalysisResult> {
  const data = await request<{ success: boolean; result: AnalysisResult }>(`/brand-dna/${analysisId}/results`);
  return data.result;
}

export async function listAnalyses(): Promise<Array<{ id: string; companyName?: string; homepage?: string }>> {
  const data = await request<{ success: boolean; analyses: Array<{ id: string; companyName?: string; homepage?: string }> }>('/brand-dna');
  return data.analyses;
}

export async function updateBrandDNA(analysisId: string, updates: Partial<BrandDNA>): Promise<void> {
  await request(`/brand-dna/${analysisId}`, {
    method: 'PUT',
    body: JSON.stringify(updates)
  });
}

export async function deleteAnalysis(analysisId: string): Promise<void> {
  await request(`/brand-dna/${analysisId}`, { method: 'DELETE' });
}
