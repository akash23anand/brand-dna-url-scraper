export interface BrandDNA {
  id?: string;
  companyName: string;
  homepage: string;
  mission: string;
  vision: string;
  values: string[];
  brandPersonality: string[];
  toneOfVoice: string;
  targetAudience: string;
  uniqueValueProposition: string;
  keyMessaging: string[];
  visualStyle: {
    primaryColors?: string[];
    typography?: string[];
    imageryStyle?: string;
    designPrinciples?: string[];
  };
  detectedColorPalette?: string[];
  detectedFonts?: string[];
  detectedFontSizes?: string[];
  competitivePositioning: string;
  brandStory: string;
  keyDifferentiators: string[];
  contentThemes: string[];
  socialPresence?: {
    platforms: string[];
    contentStrategy: string;
  };
  brandPromise: string;
  lastUpdated: string;
}

export interface ScrapingProgress {
  phase: 'discovering' | 'scraping' | 'analyzing' | 'completed' | 'error';
  totalPages: number;
  scrapedPages: number;
  currentUrl: string;
  message: string;
  errors: string[];
}

export interface AnalysisResult {
  analysisId: string;
  brandDNA: BrandDNA;
  discoveredPages: Array<{
    url: string;
    title: string;
    content: string;
    pageType: string;
    colors?: string[];
    fonts?: string[];
    fontSizes?: string[];
  }>;
  errors: string[];
  completedAt: string;
}
