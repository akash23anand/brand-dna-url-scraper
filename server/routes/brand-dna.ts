import express from 'express';
import { z } from 'zod';
import { brandDNARepository } from '../services/brand-dna-repository.js';
import { openAIBrandAnalysis } from '../services/openai-brand-analysis.js';
import { WebsiteDiscoveryService } from '../services/website-discovery.js';
import type { AnalysisResult, BrandDNA, ScrapingProgress } from '../types.js';

const router = express.Router();
const websiteDiscovery = new WebsiteDiscoveryService();

const StartAnalysisSchema = z.object({
  websiteUrl: z.string().url()
});

const AnalysisIdSchema = z.object({
  analysisId: z.string()
});

const analysisProgress = new Map<string, ScrapingProgress>();
const analysisResults = new Map<string, AnalysisResult>();

router.post('/start', async (req, res) => {
  try {
    const { websiteUrl } = StartAnalysisSchema.parse(req.body);
    const analysisId = `brand_analysis_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

    analysisProgress.set(analysisId, {
      phase: 'discovering',
      totalPages: 0,
      scrapedPages: 0,
      currentUrl: '',
      message: 'Starting analysis...',
      errors: []
    });

    void (async () => {
      try {
        const discoveryResult = await websiteDiscovery.discoverWebsite(websiteUrl, (progress) => {
          analysisProgress.set(analysisId, progress);
        });

        analysisProgress.set(analysisId, {
          phase: 'analyzing',
          totalPages: discoveryResult.discoveredPages.length,
          scrapedPages: discoveryResult.discoveredPages.length,
          currentUrl: '',
          message: 'Analyzing brand DNA with AI...',
          errors: discoveryResult.errors
        });

        const brandDNA = await openAIBrandAnalysis.analyzeBrand({
          companyUrl: websiteUrl,
          discoveredPages: discoveryResult.discoveredPages
        });

        const enhancedBrandDNA: BrandDNA = {
          ...brandDNA,
          visualStyle: {
            ...brandDNA.visualStyle,
            primaryColors: discoveryResult.colorPalette.length
              ? discoveryResult.colorPalette
              : brandDNA.visualStyle?.primaryColors ?? [],
            typography: discoveryResult.fontFamilies.length
              ? discoveryResult.fontFamilies
              : brandDNA.visualStyle?.typography ?? []
          },
          detectedColorPalette: discoveryResult.colorPalette,
          detectedFonts: discoveryResult.fontFamilies,
          detectedFontSizes: discoveryResult.fontSizePreferences
        };

        const result: AnalysisResult = {
          analysisId,
          brandDNA: enhancedBrandDNA,
          discoveredPages: discoveryResult.discoveredPages,
          errors: discoveryResult.errors,
          completedAt: new Date().toISOString()
        };

        analysisResults.set(analysisId, result);
        brandDNARepository.save({ id: analysisId, ...enhancedBrandDNA });

        analysisProgress.set(analysisId, {
          phase: 'completed',
          totalPages: discoveryResult.discoveredPages.length,
          scrapedPages: discoveryResult.discoveredPages.length,
          currentUrl: '',
          message: 'Brand DNA analysis completed successfully!',
          errors: discoveryResult.errors
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        analysisProgress.set(analysisId, {
          phase: 'error',
          totalPages: 0,
          scrapedPages: 0,
          currentUrl: '',
          message,
          errors: [message]
        });
      }
    })();

    res.json({
      success: true,
      analysisId,
      message: 'Brand analysis started successfully'
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : 'Invalid request'
    });
  }
});

router.get('/:analysisId/progress', (req, res) => {
  try {
    const { analysisId } = AnalysisIdSchema.parse(req.params);
    const progress = analysisProgress.get(analysisId);
    if (!progress) {
      return res.status(404).json({ success: false, error: 'Analysis not found' });
    }
    res.json({ success: true, progress });
  } catch (error) {
    res.status(400).json({ success: false, error: error instanceof Error ? error.message : 'Invalid request' });
  }
});

router.get('/:analysisId/results', (req, res) => {
  try {
    const { analysisId } = AnalysisIdSchema.parse(req.params);
    let result = analysisResults.get(analysisId);

    if (!result) {
      const stored = brandDNARepository.get(analysisId);
      if (stored) {
        result = {
          analysisId,
          brandDNA: stored,
          discoveredPages: [],
          errors: [],
          completedAt: stored.lastUpdated
        };
      }
    }

    if (!result) {
      return res.status(404).json({ success: false, error: 'Analysis results not found' });
    }

    res.json({ success: true, result });
  } catch (error) {
    res.status(500).json({ success: false, error: error instanceof Error ? error.message : 'Internal server error' });
  }
});

router.get('/', (_req, res) => {
  const analyses = brandDNARepository.getAll();
  res.json({
    success: true,
    analyses: analyses.map((analysis) => ({
      id: analysis.id,
      companyName: analysis.companyName,
      homepage: analysis.homepage,
      lastUpdated: analysis.lastUpdated,
      mission: analysis.mission,
      uniqueValueProposition: analysis.uniqueValueProposition
    }))
  });
});

router.put('/:analysisId', (req, res) => {
  try {
    const { analysisId } = AnalysisIdSchema.parse(req.params);
    const updateSchema = z.object({
      companyName: z.string().optional(),
      homepage: z.string().url().or(z.literal('')).optional(),
      mission: z.string().optional(),
      vision: z.string().optional(),
      values: z.array(z.string()).optional(),
      brandPersonality: z.array(z.string()).optional(),
      toneOfVoice: z.string().optional(),
      targetAudience: z.string().optional(),
      uniqueValueProposition: z.string().optional(),
      keyMessaging: z.array(z.string()).optional(),
      visualStyle: z.object({
        primaryColors: z.array(z.string()).optional(),
        typography: z.array(z.string()).optional(),
        imageryStyle: z.string().optional(),
        designPrinciples: z.array(z.string()).optional()
      }).optional(),
      detectedColorPalette: z.array(z.string()).optional(),
      detectedFonts: z.array(z.string()).optional(),
      detectedFontSizes: z.array(z.string()).optional(),
      competitivePositioning: z.string().optional(),
      brandStory: z.string().optional(),
      keyDifferentiators: z.array(z.string()).optional(),
      contentThemes: z.array(z.string()).optional(),
      socialPresence: z.object({
        platforms: z.array(z.string()).optional(),
        contentStrategy: z.string().optional()
      }).optional(),
      brandPromise: z.string().optional()
    });

    const updateData = updateSchema.parse(req.body);
    const { socialPresence, ...rest } = updateData;

    const updatedData: Partial<BrandDNA> = {
      ...rest,
      lastUpdated: new Date().toISOString()
    };

    if (socialPresence) {
      updatedData.socialPresence = {
        platforms: socialPresence.platforms ?? [],
        contentStrategy: socialPresence.contentStrategy ?? ''
      };
    }

    brandDNARepository.update(analysisId, updatedData);

    const cached = analysisResults.get(analysisId);
    if (cached) {
      cached.brandDNA = { ...cached.brandDNA, ...updatedData } as BrandDNA;
      analysisResults.set(analysisId, cached);
    }

    res.json({ success: true, message: 'Brand DNA updated successfully' });
  } catch (error) {
    res.status(400).json({ success: false, error: error instanceof Error ? error.message : 'Invalid request' });
  }
});

router.delete('/:analysisId', (req, res) => {
  try {
    const { analysisId } = AnalysisIdSchema.parse(req.params);
    brandDNARepository.delete(analysisId);
    analysisResults.delete(analysisId);
    analysisProgress.delete(analysisId);
    res.json({ success: true, message: 'Brand DNA analysis deleted successfully' });
  } catch (error) {
    res.status(500).json({ success: false, error: error instanceof Error ? error.message : 'Internal server error' });
  }
});

export function brandDNARouter() {
  return router;
}
