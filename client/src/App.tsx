import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  deleteAnalysis,
  fetchProgress,
  fetchResults,
  listAnalyses,
  startBrandAnalysis,
  updateBrandDNA
} from './api';
import { loadHistory, saveHistory } from './storage';
import type { AnalysisResult, BrandDNA, ScrapingProgress } from './types';

const parseListInput = (value: string): string[] =>
  value
    .split(/[\n,]/)
    .map((entry) => entry.trim())
    .filter(Boolean);

const formatListValue = (values?: string[]): string => values?.join('\n') ?? '';

const formatBrandDNAForPrompt = (dna: BrandDNA): string => {
  const parts: string[] = [];
  const list = (label: string, values?: string[]) => (values && values.length ? `${label}: ${values.join(', ')}.` : '');

  parts.push(`Brand: ${dna.companyName}. Homepage: ${dna.homepage}.`);
  if (dna.mission) parts.push(`Mission: ${dna.mission}`);
  if (dna.vision) parts.push(`Vision: ${dna.vision}`);
  if (dna.uniqueValueProposition) parts.push(`UVP: ${dna.uniqueValueProposition}`);
  if (dna.targetAudience) parts.push(`Target audience: ${dna.targetAudience}`);
  if (dna.toneOfVoice) parts.push(`Tone of voice: ${dna.toneOfVoice}`);
  if (dna.brandStory) parts.push(`Brand story: ${dna.brandStory}`);
  if (dna.competitivePositioning) parts.push(`Competitive positioning: ${dna.competitivePositioning}`);
  if (dna.brandPromise) parts.push(`Brand promise: ${dna.brandPromise}`);
  parts.push(list('Values', dna.values));
  parts.push(list('Brand personality', dna.brandPersonality));
  parts.push(list('Key messaging', dna.keyMessaging));
  parts.push(list('Key differentiators', dna.keyDifferentiators));
  parts.push(list('Content themes', dna.contentThemes));
  if (dna.visualStyle) {
    const styleParts: string[] = [];
    if (dna.visualStyle.primaryColors?.length) {
      styleParts.push(`colors ${dna.visualStyle.primaryColors.join(', ')}`);
    }
    if (dna.visualStyle.typography?.length) {
      styleParts.push(`typography ${dna.visualStyle.typography.join(', ')}`);
    }
    if (dna.visualStyle.imageryStyle) {
      styleParts.push(`imagery style ${dna.visualStyle.imageryStyle}`);
    }
    if (dna.visualStyle.designPrinciples?.length) {
      styleParts.push(`design principles ${dna.visualStyle.designPrinciples.join(', ')}`);
    }
    if (styleParts.length) {
      parts.push(`Visual style: ${styleParts.join('; ')}.`);
    }
  }
  if (dna.detectedColorPalette?.length) {
    parts.push(`Detected colors: ${dna.detectedColorPalette.join(', ')}.`);
  }
  if (dna.detectedFonts?.length) {
    parts.push(`Detected fonts: ${dna.detectedFonts.join(', ')}.`);
  }
  if (dna.detectedFontSizes?.length) {
    parts.push(`Font sizes: ${dna.detectedFontSizes.join(', ')}.`);
  }
  if (dna.socialPresence) {
    const socialParts: string[] = [];
    if (dna.socialPresence.platforms?.length) {
      socialParts.push(`Platforms ${dna.socialPresence.platforms.join(', ')}`);
    }
    if (dna.socialPresence.contentStrategy) {
      socialParts.push(`Strategy ${dna.socialPresence.contentStrategy}`);
    }
    if (socialParts.length) {
      parts.push(`Social presence: ${socialParts.join('; ')}.`);
    }
  }

  return parts.filter(Boolean).join(' ');
};

const prepareEditableBrandDNA = (dna: BrandDNA): BrandDNA => ({
  ...dna,
  visualStyle: {
    primaryColors: dna.visualStyle?.primaryColors ?? [],
    typography: dna.visualStyle?.typography ?? [],
    imageryStyle: dna.visualStyle?.imageryStyle ?? '',
    designPrinciples: dna.visualStyle?.designPrinciples ?? []
  },
  socialPresence: dna.socialPresence
    ? {
        platforms: dna.socialPresence.platforms ?? [],
        contentStrategy: dna.socialPresence.contentStrategy ?? ''
      }
    : {
        platforms: [],
        contentStrategy: ''
      },
  detectedColorPalette: dna.detectedColorPalette ?? [],
  detectedFonts: dna.detectedFonts ?? [],
  detectedFontSizes: dna.detectedFontSizes ?? []
});

function formatDate(dateString: string) {
  return new Date(dateString).toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function ChipList({ items }: { items?: string[] }) {
  if (!items?.length) {
    return <span className="muted">Not specified</span>;
  }
  return (
    <div className="pill-row">
      {items.map((item, idx) => (
        <span key={`${item}-${idx}`} className="chip">
          {item}
        </span>
      ))}
    </div>
  );
}

export default function App() {
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [analyses, setAnalyses] = useState<AnalysisResult[]>([]);
  const [currentAnalysis, setCurrentAnalysis] = useState<{ id: string; progress: ScrapingProgress } | null>(null);
  const [selectedAnalysis, setSelectedAnalysis] = useState<AnalysisResult | null>(null);
  const [editableBrandDNA, setEditableBrandDNA] = useState<BrandDNA | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isSavingEdits, setIsSavingEdits] = useState(false);
  const [isCopying, setIsCopying] = useState(false);
  const [storageHydrated, setStorageHydrated] = useState(false);
  const pollRef = useRef<number | null>(null);

  const upsertAnalysis = useCallback((result: AnalysisResult) => {
    setAnalyses((prev) => {
      const existingIndex = prev.findIndex((a) => a.analysisId === result.analysisId);
      if (existingIndex >= 0) {
        const updated = [...prev];
        updated[existingIndex] = result;
        return updated;
      }
      return [result, ...prev];
    });
  }, []);

  const loadAnalysisResults = useCallback(
    async (analysisId: string, options: { select?: boolean } = {}) => {
      const shouldSelect = options.select ?? true;
      try {
        const result = await fetchResults(analysisId);
        upsertAnalysis(result);
        if (shouldSelect) {
          setSelectedAnalysis(result);
        }
        return result;
      } catch (err) {
        console.error('Failed to load analysis results:', err);
        return null;
      }
    },
    [upsertAnalysis]
  );

  const loadAnalyses = useCallback(async () => {
    try {
      const summaries = await listAnalyses();
      if (!summaries.length) return;
      await Promise.all(summaries.map((summary) => loadAnalysisResults(summary.id, { select: false })));
    } catch (err) {
      console.warn('Failed to load analyses list', err);
    }
  }, [loadAnalysisResults]);

  useEffect(() => {
    const stored = loadHistory();
    if (stored) {
      setAnalyses(stored.analyses);
      if (stored.lastSelectedAnalysisId) {
        const match = stored.analyses.find((a) => a.analysisId === stored.lastSelectedAnalysisId);
        if (match) {
          setSelectedAnalysis(match);
        }
      }
    }
    setStorageHydrated(true);
    void loadAnalyses();
  }, [loadAnalyses]);

  useEffect(() => {
    setEditError(null);
    if (selectedAnalysis) {
      setEditableBrandDNA(prepareEditableBrandDNA(selectedAnalysis.brandDNA));
      setIsEditing(false);
    } else {
      setEditableBrandDNA(null);
      setIsEditing(false);
    }
  }, [selectedAnalysis]);

  useEffect(() => {
    if (!storageHydrated) return;
    saveHistory({
      analyses,
      lastSelectedAnalysisId: selectedAnalysis?.analysisId
    });
  }, [analyses, selectedAnalysis, storageHydrated]);

  useEffect(() => {
    return () => {
      if (pollRef.current) {
        clearInterval(pollRef.current);
      }
    };
  }, []);

  const startAnalysis = async () => {
    if (!websiteUrl.trim()) return;
    if (pollRef.current) {
      clearInterval(pollRef.current);
    }
    setIsAnalyzing(true);
    setError(null);
    setCurrentAnalysis(null);
    setSelectedAnalysis(null);

    try {
      const analysisId = await startBrandAnalysis(websiteUrl.trim());
      setCurrentAnalysis({
        id: analysisId,
        progress: {
          phase: 'discovering',
          totalPages: 0,
          scrapedPages: 0,
          currentUrl: '',
          message: 'Starting analysis...',
          errors: []
        }
      });
      startProgressPolling(analysisId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start analysis');
      setIsAnalyzing(false);
    }
  };

  const startProgressPolling = (analysisId: string) => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
    }
    pollRef.current = window.setInterval(async () => {
      try {
        const progress = await fetchProgress(analysisId);
        setCurrentAnalysis((prev) =>
          prev
            ? {
                ...prev,
                progress
              }
            : null
        );

        if (progress.phase === 'completed' || progress.phase === 'error') {
          if (pollRef.current) {
            clearInterval(pollRef.current);
          }
          setIsAnalyzing(false);
          if (progress.phase === 'completed') {
            await loadAnalysisResults(analysisId);
          } else {
            setError(progress.message);
          }
        }
      } catch (err) {
        console.error('Failed to poll progress', err);
      }
    }, 2000);
  };

  const handleWebsiteInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' && websiteUrl.trim() && !isAnalyzing) {
      startAnalysis();
    }
  };

  const handleDelete = async (analysisId: string) => {
    try {
      await deleteAnalysis(analysisId);
      setAnalyses((prev) => prev.filter((analysis) => analysis.analysisId !== analysisId));
      if (selectedAnalysis?.analysisId === analysisId) {
        setSelectedAnalysis(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete analysis');
    }
  };

  const handleSaveEdits = async () => {
    if (!selectedAnalysis || !editableBrandDNA) return;
    setIsSavingEdits(true);
    setEditError(null);
    const { id: _ignored, ...payload } = editableBrandDNA;
    try {
      await updateBrandDNA(selectedAnalysis.analysisId, payload);
      const updated = await loadAnalysisResults(selectedAnalysis.analysisId, { select: true });
      if (updated) {
        setEditableBrandDNA(prepareEditableBrandDNA(updated.brandDNA));
      }
      setIsEditing(false);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Failed to save changes.');
    } finally {
      setIsSavingEdits(false);
    }
  };

  const handleCopyPrompt = async () => {
    if (!selectedAnalysis) return;
    setIsCopying(true);
    try {
      await navigator.clipboard.writeText(formatBrandDNAForPrompt(selectedAnalysis.brandDNA));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not copy prompt');
    } finally {
      setIsCopying(false);
    }
  };

  const renderColorSwatches = (colors?: string[]) => {
    if (!colors?.length) {
      return <span className="muted">No colors detected</span>;
    }
    return (
      <div className="swatches">
        {colors.map((color, idx) => (
          <div key={`${color}-${idx}`} className="swatch">
            <span className="swatch-circle" style={{ background: color || '#ffffff' }} />
            <span>{color}</span>
          </div>
        ))}
      </div>
    );
  };

  const renderFontPreviews = (fonts?: string[], sizes?: string[]) => {
    if (!fonts?.length) {
      return <span className="muted">No fonts detected</span>;
    }
    return (
      <div className="grid">
        {fonts.map((font, idx) => {
          const previewSize = sizes?.[idx] || sizes?.[0] || '1.2rem';
          return (
            <div key={`${font}-${idx}`} className="font-preview">
              <div className="muted" style={{ fontSize: 12, letterSpacing: '0.05em' }}>
                FONT
              </div>
              <div style={{ fontWeight: 600 }}>{font}</div>
              <div style={{ marginTop: 6, fontFamily: font, fontSize: previewSize, lineHeight: 1.2 }}>
                {selectedAnalysis?.brandDNA.companyName || 'Brand Name'}
              </div>
              {previewSize && <div className="muted" style={{ marginTop: 4 }}>Size: {previewSize}</div>}
            </div>
          );
        })}
      </div>
    );
  };

  const currentPhase = currentAnalysis?.progress.phase ?? 'idle';
  const analyzeDisabled = !websiteUrl.trim() || isAnalyzing;

  return (
    <div className="app-shell">
      <div className="page-title">
        <span className="pill">Brand DNA crawler</span>
        <h1>Brand DNA URL Scraper</h1>
        <p>
          Drop a URL, watch the crawl progress, and capture brand voice, story, and visual identity in one place.
          This is a standalone view—no dashboard chrome or extra navigation.
        </p>
      </div>

      <div className="panel">
        <div className="panel-header">
          <h2 className="section-title">Start a crawl</h2>
          <span className="pill">Status: {currentPhase}</span>
        </div>
        <div className="input-row">
          <div className="input-stack">
            <label className="small">Website to crawl</label>
            <input
              type="url"
              className="text-input"
              placeholder="https://example.com"
              value={websiteUrl}
              onChange={(event) => setWebsiteUrl(event.target.value)}
              onKeyDown={handleWebsiteInputKeyDown}
              disabled={isAnalyzing}
            />
            <span className="muted">We&apos;ll map the site, extract content, and push it into the brand DNA schema.</span>
          </div>
          <button className="button" onClick={startAnalysis} disabled={analyzeDisabled}>
            {isAnalyzing ? 'Analyzing…' : 'Analyze URL'}
          </button>
        </div>
        {error && <div className="error-box">{error}</div>}
      </div>

      {currentAnalysis && (
        <div className="panel">
          <div className="panel-header">
            <h3 className="section-title">Crawler progress</h3>
            <span className={`badge ${currentAnalysis.progress.phase === 'error' ? 'danger' : 'info'}`}>
              {currentAnalysis.progress.phase.toUpperCase()}
            </span>
          </div>
          <div className="progress">
            <div>
              <div>{currentAnalysis.progress.message}</div>
              {currentAnalysis.progress.currentUrl && <div className="muted">Current: {currentAnalysis.progress.currentUrl}</div>}
            </div>
            {currentAnalysis.progress.totalPages > 0 && (
              <>
                <div className="progress-bar">
                  <div
                    className="progress-value"
                    style={{
                      width: `${(currentAnalysis.progress.scrapedPages / currentAnalysis.progress.totalPages) * 100}%`
                    }}
                  />
                </div>
                <div className="muted">
                  Pages processed: {currentAnalysis.progress.scrapedPages} / {currentAnalysis.progress.totalPages}
                </div>
              </>
            )}
            {currentAnalysis.progress.errors.length > 0 && (
              <div className="error-box">
                <strong>Warnings:</strong>
                <ul className="list">
                  {currentAnalysis.progress.errors.map((err, idx) => (
                    <li key={`${err}-${idx}`}>{err}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {selectedAnalysis && editableBrandDNA && (
        <div className="panel">
          <div className="panel-header">
            <div>
              <p className="muted" style={{ margin: 0 }}>
                Brand DNA
              </p>
              <h3 className="section-title" style={{ margin: 0 }}>
                {selectedAnalysis.brandDNA.companyName}
              </h3>
            </div>
            <div className="actions">
              {isEditing ? (
                <>
                  <button className="button" onClick={handleSaveEdits} disabled={isSavingEdits}>
                    {isSavingEdits ? 'Saving…' : 'Save changes'}
                  </button>
                  <button
                    className="ghost-button"
                    onClick={() => {
                      setIsEditing(false);
                      setEditableBrandDNA(prepareEditableBrandDNA(selectedAnalysis.brandDNA));
                      setEditError(null);
                    }}
                    disabled={isSavingEdits}
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  <button className="ghost-button" onClick={() => setIsEditing(true)}>
                    Edit
                  </button>
                  <button className="ghost-button" onClick={() => loadAnalysisResults(selectedAnalysis.analysisId)}>
                    Refresh
                  </button>
                </>
              )}
              <button className="ghost-button" onClick={handleCopyPrompt} disabled={isCopying}>
                {isCopying ? 'Copying…' : 'Copy prompt'}
              </button>
              <button className="ghost-button ghost-danger" onClick={() => handleDelete(selectedAnalysis.analysisId)}>
                Delete
              </button>
            </div>
          </div>

          {editError && <div className="error-box">{editError}</div>}

          <div className="grid">
            <div className="field-block">
              <label className="small">Company</label>
              {isEditing ? (
                <input
                  className="text-input"
                  value={editableBrandDNA.companyName}
                  onChange={(e) =>
                    setEditableBrandDNA((prev) => (prev ? { ...prev, companyName: e.target.value } : prev))
                  }
                />
              ) : (
                <div>{selectedAnalysis.brandDNA.companyName}</div>
              )}
            </div>
            <div className="field-block">
              <label className="small">Homepage</label>
              {isEditing ? (
                <input
                  className="text-input"
                  value={editableBrandDNA.homepage}
                  onChange={(e) =>
                    setEditableBrandDNA((prev) => (prev ? { ...prev, homepage: e.target.value } : prev))
                  }
                />
              ) : (
                <a href={selectedAnalysis.brandDNA.homepage} target="_blank" rel="noreferrer">
                  {selectedAnalysis.brandDNA.homepage}
                </a>
              )}
            </div>
            <div className="field-block">
              <label className="small">Mission</label>
              {isEditing ? (
                <textarea
                  className="textarea"
                  value={editableBrandDNA.mission}
                  onChange={(e) =>
                    setEditableBrandDNA((prev) => (prev ? { ...prev, mission: e.target.value } : prev))
                  }
                />
              ) : (
                <div>{selectedAnalysis.brandDNA.mission || <span className="muted">Not specified</span>}</div>
              )}
            </div>
            <div className="field-block">
              <label className="small">Vision</label>
              {isEditing ? (
                <textarea
                  className="textarea"
                  value={editableBrandDNA.vision}
                  onChange={(e) =>
                    setEditableBrandDNA((prev) => (prev ? { ...prev, vision: e.target.value } : prev))
                  }
                />
              ) : (
                <div>{selectedAnalysis.brandDNA.vision || <span className="muted">Not specified</span>}</div>
              )}
            </div>
            <div className="field-block">
              <label className="small">Values</label>
              {isEditing ? (
                <textarea
                  className="textarea"
                  value={formatListValue(editableBrandDNA.values)}
                  onChange={(e) =>
                    setEditableBrandDNA((prev) => (prev ? { ...prev, values: parseListInput(e.target.value) } : prev))
                  }
                  placeholder="One per line"
                />
              ) : (
                <ChipList items={selectedAnalysis.brandDNA.values} />
              )}
            </div>
            <div className="field-block">
              <label className="small">Brand personality</label>
              {isEditing ? (
                <textarea
                  className="textarea"
                  value={formatListValue(editableBrandDNA.brandPersonality)}
                  onChange={(e) =>
                    setEditableBrandDNA((prev) =>
                      prev ? { ...prev, brandPersonality: parseListInput(e.target.value) } : prev
                    )
                  }
                  placeholder="One per line"
                />
              ) : (
                <ChipList items={selectedAnalysis.brandDNA.brandPersonality} />
              )}
            </div>
          </div>

          <div className="card-grid" style={{ marginTop: 16 }}>
            <div className="grid">
              <div className="field-block">
                <label className="small">Tone of voice</label>
                {isEditing ? (
                  <textarea
                    className="textarea"
                    value={editableBrandDNA.toneOfVoice}
                    onChange={(e) =>
                      setEditableBrandDNA((prev) =>
                        prev ? { ...prev, toneOfVoice: e.target.value } : prev
                      )
                    }
                  />
                ) : (
                  <div>{selectedAnalysis.brandDNA.toneOfVoice || <span className="muted">Not specified</span>}</div>
                )}
              </div>
              <div className="field-block">
                <label className="small">Target audience</label>
                {isEditing ? (
                  <textarea
                    className="textarea"
                    value={editableBrandDNA.targetAudience}
                    onChange={(e) =>
                      setEditableBrandDNA((prev) =>
                        prev ? { ...prev, targetAudience: e.target.value } : prev
                      )
                    }
                  />
                ) : (
                  <div>{selectedAnalysis.brandDNA.targetAudience || <span className="muted">Not specified</span>}</div>
                )}
              </div>
              <div className="field-block">
                <label className="small">Unique value proposition</label>
                {isEditing ? (
                  <textarea
                    className="textarea"
                    value={editableBrandDNA.uniqueValueProposition}
                    onChange={(e) =>
                      setEditableBrandDNA((prev) =>
                        prev ? { ...prev, uniqueValueProposition: e.target.value } : prev
                      )
                    }
                  />
                ) : (
                  <div>
                    {selectedAnalysis.brandDNA.uniqueValueProposition || <span className="muted">Not specified</span>}
                  </div>
                )}
              </div>
              <div className="field-block">
                <label className="small">Competitive positioning</label>
                {isEditing ? (
                  <textarea
                    className="textarea"
                    value={editableBrandDNA.competitivePositioning}
                    onChange={(e) =>
                      setEditableBrandDNA((prev) =>
                        prev ? { ...prev, competitivePositioning: e.target.value } : prev
                      )
                    }
                  />
                ) : (
                  <div>
                    {selectedAnalysis.brandDNA.competitivePositioning || <span className="muted">Not specified</span>}
                  </div>
                )}
              </div>
            </div>

            <div className="grid">
              <div className="field-block">
                <label className="small">Key messaging</label>
                {isEditing ? (
                  <textarea
                    className="textarea"
                    value={formatListValue(editableBrandDNA.keyMessaging)}
                    onChange={(e) =>
                      setEditableBrandDNA((prev) =>
                        prev ? { ...prev, keyMessaging: parseListInput(e.target.value) } : prev
                      )
                    }
                  />
                ) : selectedAnalysis.brandDNA.keyMessaging?.length ? (
                  <ul className="list">
                    {selectedAnalysis.brandDNA.keyMessaging.map((entry, idx) => (
                      <li key={`${entry}-${idx}`}>{entry}</li>
                    ))}
                  </ul>
                ) : (
                  <span className="muted">Not specified</span>
                )}
              </div>
              <div className="field-block">
                <label className="small">Content themes</label>
                {isEditing ? (
                  <textarea
                    className="textarea"
                    value={formatListValue(editableBrandDNA.contentThemes)}
                    onChange={(e) =>
                      setEditableBrandDNA((prev) =>
                        prev ? { ...prev, contentThemes: parseListInput(e.target.value) } : prev
                      )
                    }
                  />
                ) : (
                  <ChipList items={selectedAnalysis.brandDNA.contentThemes} />
                )}
              </div>
            </div>

            <div className="grid">
              <div className="field-block">
                <label className="small">Key differentiators</label>
                {isEditing ? (
                  <textarea
                    className="textarea"
                    value={formatListValue(editableBrandDNA.keyDifferentiators)}
                    onChange={(e) =>
                      setEditableBrandDNA((prev) =>
                        prev ? { ...prev, keyDifferentiators: parseListInput(e.target.value) } : prev
                      )
                    }
                  />
                ) : (
                  <ChipList items={selectedAnalysis.brandDNA.keyDifferentiators} />
                )}
              </div>
              <div className="field-block">
                <label className="small">Brand story</label>
                {isEditing ? (
                  <textarea
                    className="textarea"
                    value={editableBrandDNA.brandStory}
                    onChange={(e) =>
                      setEditableBrandDNA((prev) => (prev ? { ...prev, brandStory: e.target.value } : prev))
                    }
                  />
                ) : (
                  <div>{selectedAnalysis.brandDNA.brandStory || <span className="muted">Not specified</span>}</div>
                )}
              </div>
            </div>

            <div className="grid">
              <div className="field-block">
                <label className="small">Brand promise</label>
                {isEditing ? (
                  <textarea
                    className="textarea"
                    value={editableBrandDNA.brandPromise}
                    onChange={(e) =>
                      setEditableBrandDNA((prev) => (prev ? { ...prev, brandPromise: e.target.value } : prev))
                    }
                  />
                ) : (
                  <div>{selectedAnalysis.brandDNA.brandPromise || <span className="muted">Not specified</span>}</div>
                )}
              </div>
              <div className="field-block">
                <label className="small">Social presence</label>
                {isEditing ? (
                  <textarea
                    className="textarea"
                    value={formatListValue(editableBrandDNA.socialPresence?.platforms)}
                    onChange={(e) =>
                      setEditableBrandDNA((prev) =>
                        prev
                          ? {
                              ...prev,
                              socialPresence: {
                                platforms: parseListInput(e.target.value),
                                contentStrategy: prev.socialPresence?.contentStrategy ?? ''
                              }
                            }
                          : prev
                      )
                    }
                    placeholder="Platforms"
                  />
                ) : (
                  <ChipList items={selectedAnalysis.brandDNA.socialPresence?.platforms} />
                )}
                {isEditing ? (
                  <textarea
                    className="textarea"
                    style={{ marginTop: 6 }}
                    value={editableBrandDNA.socialPresence?.contentStrategy ?? ''}
                    onChange={(e) =>
                      setEditableBrandDNA((prev) =>
                        prev
                          ? {
                              ...prev,
                              socialPresence: {
                                platforms: prev.socialPresence?.platforms ?? [],
                                contentStrategy: e.target.value
                              }
                            }
                          : prev
                      )
                    }
                    placeholder="Content strategy"
                  />
                ) : (
                  <div style={{ marginTop: 6 }}>
                    {selectedAnalysis.brandDNA.socialPresence?.contentStrategy || <span className="muted">No strategy noted</span>}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="panel" style={{ background: 'rgba(255,255,255,0.02)', marginTop: 18 }}>
            <div className="panel-header">
              <h4 className="section-title">Visual identity (detected)</h4>
              <span className="pill">From crawl</span>
            </div>
            <div className="grid">
              <div className="field-block">
                <label className="small">Color palette</label>
                {isEditing ? (
                  <>
                    <textarea
                      className="textarea"
                      value={formatListValue(editableBrandDNA.detectedColorPalette)}
                      onChange={(e) =>
                        setEditableBrandDNA((prev) =>
                          prev ? { ...prev, detectedColorPalette: parseListInput(e.target.value) } : prev
                        )
                      }
                      placeholder="#000000, #ffffff"
                    />
                    <div style={{ marginTop: 8 }}>{renderColorSwatches(editableBrandDNA.detectedColorPalette)}</div>
                  </>
                ) : (
                  renderColorSwatches(selectedAnalysis.brandDNA.detectedColorPalette)
                )}
              </div>
              <div className="field-block">
                <label className="small">Fonts</label>
                {isEditing ? (
                  <textarea
                    className="textarea"
                    value={formatListValue(editableBrandDNA.detectedFonts)}
                    onChange={(e) =>
                      setEditableBrandDNA((prev) =>
                        prev ? { ...prev, detectedFonts: parseListInput(e.target.value) } : prev
                      )
                    }
                    placeholder="Typefaces found on the site"
                  />
                ) : (
                  renderFontPreviews(selectedAnalysis.brandDNA.detectedFonts, selectedAnalysis.brandDNA.detectedFontSizes)
                )}
              </div>
              <div className="field-block">
                <label className="small">Font sizes</label>
                {isEditing ? (
                  <textarea
                    className="textarea"
                    value={formatListValue(editableBrandDNA.detectedFontSizes)}
                    onChange={(e) =>
                      setEditableBrandDNA((prev) =>
                        prev ? { ...prev, detectedFontSizes: parseListInput(e.target.value) } : prev
                      )
                    }
                    placeholder="16px, 18px, 24px"
                  />
                ) : (
                  <ChipList items={selectedAnalysis.brandDNA.detectedFontSizes} />
                )}
              </div>
            </div>
          </div>

          {selectedAnalysis.discoveredPages?.length ? (
            <div className="panel" style={{ marginTop: 18, padding: 16 }}>
              <div className="panel-header" style={{ marginBottom: 12 }}>
                <h4 className="section-title">Analyzed pages</h4>
                <span className="pill">{selectedAnalysis.discoveredPages.length} scraped</span>
              </div>
              <ul className="space-y-3">
                {selectedAnalysis.discoveredPages.map((page, idx) => {
                  const preview =
                    page.content && page.content.length > 160
                      ? `${page.content.slice(0, 160)}…`
                      : page.content || 'No content captured';
                  return (
                    <li
                      key={`${page.url}-${idx}`}
                      className="rounded-xl border border-white/10 bg-white/5 px-4 py-3 shadow-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm font-semibold text-white">
                          {page.title || page.url}
                        </div>
                        <span className="badge info" style={{ textTransform: 'uppercase' }}>
                          {page.pageType || 'page'}
                        </span>
                      </div>
                      <a
                        className="text-sky-300 hover:text-sky-100 break-all text-sm"
                        href={page.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {page.url}
                      </a>
                      <p className="muted text-sm" style={{ marginTop: 6 }}>
                        {preview}
                      </p>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}

          <div className="muted" style={{ marginTop: 12 }}>
            Last updated: {formatDate(selectedAnalysis.brandDNA.lastUpdated)}
          </div>
        </div>
      )}

      <div className="panel">
        <div className="panel-header">
          <h3 className="section-title">Analysis history</h3>
          <span className="pill">{analyses.length} saved</span>
        </div>
        {analyses.length === 0 ? (
          <div className="muted">No analyses yet. Start by crawling a URL above.</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Homepage</th>
                  <th>Mission</th>
                  <th>Last updated</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {analyses.map((analysis) => (
                  <tr key={analysis.analysisId}>
                    <td>{analysis.brandDNA?.companyName || 'Unknown'}</td>
                    <td>
                      {analysis.brandDNA?.homepage ? (
                        <a href={analysis.brandDNA.homepage} target="_blank" rel="noreferrer">
                          {analysis.brandDNA.homepage}
                        </a>
                      ) : (
                        <span className="muted">No homepage</span>
                      )}
                    </td>
                    <td className="muted">{analysis.brandDNA?.mission || '—'}</td>
                    <td className="muted">{formatDate(analysis.completedAt)}</td>
                    <td className="actions">
                      <button className="ghost-button" onClick={() => loadAnalysisResults(analysis.analysisId)}>
                        View
                      </button>
                      <button className="ghost-button ghost-danger" onClick={() => handleDelete(analysis.analysisId)}>
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
