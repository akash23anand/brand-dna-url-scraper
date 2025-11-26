import { env } from '../env.js';
import { sanitizeRealPersonReferences } from '../utils/person-sanitizer.js';
import type { BrandDNA } from '../types.js';

export interface BrandAnalysisInput {
  companyUrl: string;
  discoveredPages: Array<{
    url: string;
    title: string;
    content: string;
    pageType: string;
    priority?: number;
  }>;
}

export class OpenAIBrandAnalysisService {
  private readonly analysisPrompt = `
You are an expert brand strategist and marketer. Analyze the provided website content and craft a comprehensive brand DNA profile that balances concrete evidence with reasonable inference.

Analyze the following website content:

{websiteContent}

Return your response strictly as JSON matching the following shape (no extra commentary):
{
  "companyName": "string",
  "homepage": "string",
  "mission": "string",
  "vision": "string",
  "values": ["string"],
  "brandPersonality": ["string"],
  "toneOfVoice": "string",
  "targetAudience": "string",
  "uniqueValueProposition": "string",
  "keyMessaging": ["string"],
  "visualStyle": {
    "primaryColors": ["string"],
    "typography": ["string"],
    "imageryStyle": "string",
    "designPrinciples": ["string"]
  },
  "competitivePositioning": "string",
  "brandStory": "string",
  "keyDifferentiators": ["string"],
  "contentThemes": ["string"],
  "socialPresence": {
    "platforms": ["string"],
    "contentStrategy": "string"
  },
  "brandPromise": "string"
}

Guidelines:
- Use complete sentences for mission, vision, tone of voice, target audience, UVP, brand story, competitive positioning, and brand promise.
- Provide at least three thoughtful bullet points for arrays whenever possible by synthesizing clues from the content.
- If the website is silent on a category, infer from the broader positioning and state assumptions transparently (e.g., "Likely appeals to... based on emphasis on..."). Resort to "Not specified" only when there is truly no signal.
- Do not mention real people's names or likenesses; instead refer to them generically (e.g., "founding team", "family-owned heritage").
- Keep the JSON valid (double quotes, no trailing commas) and avoid markdown fences.`;
  private readonly maxPagesToAnalyze = 10;
  private readonly maxCharsPerPage = 1500;
  private readonly maxTotalContentChars = 15000;
  private readonly openAIModel = this.determineModel();
  private readonly brandDNAJsonSchema = {
    name: 'brand_dna',
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        companyName: { type: 'string', description: 'Company name inferred from content or URL.' },
        homepage: { type: 'string', description: 'Canonical homepage URL.' },
        mission: { type: 'string' },
        vision: { type: 'string' },
        values: {
          type: 'array',
          items: { type: 'string' },
          description: 'List of core values or principles.'
        },
        brandPersonality: {
          type: 'array',
          items: { type: 'string' },
          description: 'Traits that describe the brand personality.'
        },
        toneOfVoice: { type: 'string' },
        targetAudience: { type: 'string' },
        uniqueValueProposition: { type: 'string' },
        keyMessaging: {
          type: 'array',
          items: { type: 'string' }
        },
        visualStyle: {
          type: 'object',
          additionalProperties: false,
          properties: {
            primaryColors: {
              type: 'array',
              items: { type: 'string' }
            },
            typography: {
              type: 'array',
              items: { type: 'string' }
            },
            imageryStyle: { type: 'string' },
            designPrinciples: {
              type: 'array',
              items: { type: 'string' }
            }
          },
          required: ['primaryColors', 'typography', 'imageryStyle', 'designPrinciples']
        },
        competitivePositioning: { type: 'string' },
        brandStory: { type: 'string' },
        keyDifferentiators: {
          type: 'array',
          items: { type: 'string' }
        },
        contentThemes: {
          type: 'array',
          items: { type: 'string' }
        },
        socialPresence: {
          type: 'object',
          additionalProperties: false,
          properties: {
            platforms: {
              type: 'array',
              items: { type: 'string' }
            },
            contentStrategy: { type: 'string' }
          },
          required: ['platforms', 'contentStrategy']
        },
        brandPromise: { type: 'string' }
      },
      required: [
        'companyName',
        'homepage',
        'mission',
        'vision',
        'values',
        'brandPersonality',
        'toneOfVoice',
        'targetAudience',
        'uniqueValueProposition',
        'keyMessaging',
        'visualStyle',
        'competitivePositioning',
        'brandStory',
        'keyDifferentiators',
        'contentThemes',
        'socialPresence',
        'brandPromise'
      ]
    }
  };

  async analyzeBrand(input: BrandAnalysisInput): Promise<BrandDNA> {
    if (!env.OPENAI_API_KEY) {
      throw new Error('OpenAI API key not configured');
    }

    try {
      const websiteContent = this.prepareWebsiteContent(input.discoveredPages);
      const prompt = this.analysisPrompt.replace('{websiteContent}', websiteContent);

      const requestBody: Record<string, unknown> = {
        model: this.openAIModel,
        messages: [
          {
            role: 'system',
            content: 'You are an expert brand strategist. Provide comprehensive, actionable brand analysis based on website content.'
          },
          {
            role: 'user',
            content: prompt
          }
        ],
        max_tokens: 4000,
        temperature: 0.4
      };

      if (this.supportsJsonSchema(this.openAIModel)) {
        requestBody.response_format = {
          type: 'json_schema',
          json_schema: this.brandDNAJsonSchema
        };
      }

      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.OPENAI_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(requestBody)
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(`OpenAI API error: ${errorData.error?.message || 'Unknown error'}`);
      }

      const data = await response.json();
      const analysis = data.choices?.[0]?.message?.content;
      if (!analysis) {
        throw new Error('No analysis generated from OpenAI');
      }

      const structured = this.tryParseStructuredBrandDNA(analysis, input.companyUrl);
      if (structured) {
        return this.sanitizeBrandDNA(structured);
      }
      return this.sanitizeBrandDNA(this.parseBrandDNA(analysis, input.companyUrl));
    } catch (error) {
      throw new Error(`Brand analysis failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private tryParseStructuredBrandDNA(content: string, companyUrl: string): BrandDNA | null {
    const normalized = this.stripCodeFences(content);
    try {
      const parsed = JSON.parse(normalized);
      return this.parseStructuredBrandDNA(parsed, companyUrl);
    } catch {
      return null;
    }
  }

  private parseStructuredBrandDNA(data: unknown, companyUrl: string): BrandDNA | null {
    if (!data || typeof data !== 'object') {
      return null;
    }

    const ensureString = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
    const ensureArray = (value: unknown) => (Array.isArray(value) ? value.map((item) => ensureString(item)).filter(Boolean) : []);

    const obj = data as Record<string, unknown>;
    const fallbackName = new URL(companyUrl).hostname.replace('www.', '');

    const visualStyle = obj.visualStyle && typeof obj.visualStyle === 'object' ? (obj.visualStyle as Record<string, unknown>) : {};
    const social = obj.socialPresence && typeof obj.socialPresence === 'object' ? (obj.socialPresence as Record<string, unknown>) : undefined;

    const socialPlatforms = social ? ensureArray(social.platforms) : [];
    const socialStrategy = social ? ensureString(social.contentStrategy) : '';

    const socialPresence = socialPlatforms.length || socialStrategy ? { platforms: socialPlatforms, contentStrategy: socialStrategy } : undefined;

    return {
      companyName: ensureString(obj.companyName) || fallbackName,
      homepage: ensureString(obj.homepage) || companyUrl,
      mission: ensureString(obj.mission),
      vision: ensureString(obj.vision),
      values: ensureArray(obj.values),
      brandPersonality: ensureArray(obj.brandPersonality),
      toneOfVoice: ensureString(obj.toneOfVoice),
      targetAudience: ensureString(obj.targetAudience),
      uniqueValueProposition: ensureString(obj.uniqueValueProposition),
      keyMessaging: ensureArray(obj.keyMessaging),
      visualStyle: {
        primaryColors: ensureArray(visualStyle.primaryColors),
        typography: ensureArray(visualStyle.typography),
        imageryStyle: ensureString(visualStyle.imageryStyle),
        designPrinciples: ensureArray(visualStyle.designPrinciples)
      },
      detectedColorPalette: ensureArray(obj.detectedColorPalette),
      detectedFonts: ensureArray(obj.detectedFonts),
      detectedFontSizes: ensureArray(obj.detectedFontSizes),
      competitivePositioning: ensureString(obj.competitivePositioning),
      brandStory: ensureString(obj.brandStory),
      keyDifferentiators: ensureArray(obj.keyDifferentiators),
      contentThemes: ensureArray(obj.contentThemes),
      socialPresence,
      brandPromise: ensureString(obj.brandPromise),
      lastUpdated: new Date().toISOString()
    };
  }

  private stripCodeFences(text: string): string {
    let normalized = text.trim();
    if (normalized.startsWith('```')) {
      normalized = normalized.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    }
    return normalized;
  }

  private sanitizeBrandDNA(brandDNA: BrandDNA): BrandDNA {
    const sanitizeText = (value?: string) => (value ? sanitizeRealPersonReferences(value).trim() : '');
    const sanitizeList = (values?: string[]) => (Array.isArray(values) ? values.map((entry) => sanitizeText(entry)).filter(Boolean) : []);

    const baseVisual = brandDNA.visualStyle || {};
    const sanitizedVisual = {
      primaryColors: baseVisual.primaryColors || [],
      typography: baseVisual.typography || [],
      imageryStyle: sanitizeText(baseVisual.imageryStyle),
      designPrinciples: sanitizeList(baseVisual.designPrinciples)
    };

    const sanitizedSocial = brandDNA.socialPresence
      ? {
          platforms: (brandDNA.socialPresence.platforms || []).map((platform) => platform.trim()).filter(Boolean),
          contentStrategy: sanitizeText(brandDNA.socialPresence.contentStrategy)
        }
      : undefined;

    return {
      ...brandDNA,
      mission: sanitizeText(brandDNA.mission),
      vision: sanitizeText(brandDNA.vision),
      values: sanitizeList(brandDNA.values),
      brandPersonality: sanitizeList(brandDNA.brandPersonality),
      toneOfVoice: sanitizeText(brandDNA.toneOfVoice),
      targetAudience: sanitizeText(brandDNA.targetAudience),
      uniqueValueProposition: sanitizeText(brandDNA.uniqueValueProposition),
      keyMessaging: sanitizeList(brandDNA.keyMessaging),
      visualStyle: sanitizedVisual,
      detectedColorPalette: sanitizeList(brandDNA.detectedColorPalette),
      detectedFonts: sanitizeList(brandDNA.detectedFonts),
      detectedFontSizes: sanitizeList(brandDNA.detectedFontSizes),
      competitivePositioning: sanitizeText(brandDNA.competitivePositioning),
      brandStory: sanitizeText(brandDNA.brandStory),
      keyDifferentiators: sanitizeList(brandDNA.keyDifferentiators),
      contentThemes: sanitizeList(brandDNA.contentThemes),
      socialPresence: sanitizedSocial,
      brandPromise: sanitizeText(brandDNA.brandPromise)
    };
  }

  private prepareWebsiteContent(pages: Array<{ url: string; title: string; content: string; pageType: string; priority?: number }>): string {
    const prioritizedPages = this.selectRelevantPages(pages);
    const groupedPages = prioritizedPages.reduce((acc, page) => {
      const type = page.pageType || 'other';
      if (!acc[type]) {
        acc[type] = [];
      }
      acc[type].push(page);
      return acc;
    }, {} as Record<string, typeof pages>);

    let content = 'WEBSITE CONTENT ANALYSIS\n\n';
    const append = (text: string) => {
      if (!text || content.length >= this.maxTotalContentChars) {
        return;
      }
      const remaining = this.maxTotalContentChars - content.length;
      content += text.length > remaining ? text.slice(0, remaining) : text;
    };

    const addSection = (label: string, pageType: string) => {
      const entries = groupedPages[pageType];
      if (!entries || content.length >= this.maxTotalContentChars) {
        return;
      }

      append(`=== ${label} ===\n`);
      for (const page of entries) {
        if (content.length >= this.maxTotalContentChars) {
          break;
        }
        const truncatedContent = this.truncateContent(page.content || '');
        append(`Title: ${page.title || 'Untitled Page'}\n`);
        append(`URL: ${page.url}\n`);
        append(`Content: ${truncatedContent}\n\n`);
      }
    };

    if (groupedPages.homepage) {
      addSection('HOMEPAGE', 'homepage');
    }

    const priorityOrder = ['about', 'mission', 'values', 'contact', 'company', 'story', 'team', 'services', 'products', 'news', 'blog', 'careers', 'press', 'other'];
    for (const pageType of priorityOrder) {
      if (pageType === 'homepage') continue;
      addSection(`${pageType.toUpperCase()} PAGE(S)`, pageType);
    }

    return content;
  }

  private selectRelevantPages(pages: Array<{ url: string; title: string; content: string; pageType: string; priority?: number }>) {
    const sortedPages = [...pages]
      .filter((page) => (page.content?.trim()?.length ?? 0) > 0)
      .sort((a, b) => (a.priority ?? 5) - (b.priority ?? 5));

    const seenUrls = new Set<string>();
    const selected: typeof sortedPages = [];

    for (const page of sortedPages) {
      if (seenUrls.has(page.url)) {
        continue;
      }
      selected.push(page);
      seenUrls.add(page.url);
      if (selected.length >= this.maxPagesToAnalyze) {
        break;
      }
    }

    return selected;
  }

  private truncateContent(content: string): string {
    if (!content) {
      return '';
    }
    if (content.length <= this.maxCharsPerPage) {
      return content;
    }
    return `${content.slice(0, this.maxCharsPerPage)}…`;
  }

  private parseBrandDNA(analysis: string, companyUrl: string): BrandDNA {
    const urlDomain = new URL(companyUrl).hostname.replace('www.', '');
    const companyName = this.extractCompanyName(analysis) || urlDomain;

    return {
      companyName,
      homepage: companyUrl,
      mission: this.extractSection(analysis, ['mission', 'purpose', 'core purpose']) || '',
      vision: this.extractSection(analysis, ['vision', 'future', 'aspirations']) || '',
      values: this.extractListSection(analysis, ['values', 'principles', 'beliefs']) || [],
      brandPersonality: this.extractListSection(analysis, ['personality', 'traits', 'characteristics']) || [],
      toneOfVoice: this.extractSection(analysis, ['tone', 'voice', 'communication', 'style']) || '',
      targetAudience: this.extractSection(analysis, ['audience', 'customers', 'users', 'who']) || '',
      uniqueValueProposition: this.extractSection(analysis, ['value proposition', 'unique', 'special', 'benefit']) || '',
      keyMessaging: this.extractListSection(analysis, ['messaging', 'messages', 'key messages']) || [],
      visualStyle: {
        primaryColors: this.extractListSection(analysis, ['colors', 'color scheme', 'primary colors']),
        typography: this.extractListSection(analysis, ['typography', 'fonts', 'type']),
        imageryStyle: this.extractSection(analysis, ['imagery', 'visuals', 'images', 'photos']),
        designPrinciples: this.extractListSection(analysis, ['design', 'aesthetic', 'principles'])
      },
      detectedColorPalette: [],
      detectedFonts: [],
      detectedFontSizes: [],
      competitivePositioning: this.extractSection(analysis, ['competitive', 'positioning', 'vs', 'differentiation']) || '',
      brandStory: this.extractSection(analysis, ['story', 'history', 'background', 'narrative']) || '',
      keyDifferentiators: this.extractListSection(analysis, ['differentiators', 'competitive advantage', 'what sets apart']) || [],
      contentThemes: this.extractListSection(analysis, ['content', 'themes', 'topics', 'subjects']) || [],
      socialPresence: {
        platforms: this.extractListSection(analysis, ['social media', 'platforms', 'social']),
        contentStrategy: this.extractSection(analysis, ['social strategy', 'social media strategy']) || ''
      },
      brandPromise: this.extractSection(analysis, ['promise', 'guarantee', 'commitment']) || '',
      lastUpdated: new Date().toISOString()
    };
  }

  private extractSection(text: string, keywords: string[]): string {
    for (const keyword of keywords) {
      const regex = new RegExp(`(?:^|\\n)\\s*(?:${keyword}|${keyword.replace(/\s+/g, '.*')})\\s*:?\\s*([^\\n]+(?:\\n(?!\\s*(?:\\d+\\.\\s*|[-*]\\s*))[^\\n]+)*)`, 'i');
      const match = text.match(regex);
      if (match) {
        const content = match[1].trim();
        if (content && content.length > 10) {
          return content;
        }
      }
    }
    return '';
  }

  private extractListSection(text: string, keywords: string[]): string[] {
    for (const keyword of keywords) {
      const regex = new RegExp(`(?:^|\\n)\\s*(?:${keyword}|${keyword.replace(/\s+/g, '.*')})\\s*:?\\s*([^\\n]+(?:\\n(?!\\s*(?:\\d+\\.\\s*|[-*]\\s*))[^\\n]+)*)`, 'i');
      const match = text.match(regex);
      if (match) {
        const content = match[1].trim();
        const items = content
          .split(/\n\s*[-*]\s*|\n\s*\d+\.\s*|,|\band\b/gi)
          .map((item) => item.trim())
          .filter((item) => item.length > 2);

        if (items.length > 0) {
          return items;
        }
      }
    }
    return [];
  }

  private extractCompanyName(text: string): string {
    const patterns = [
      /(?:^|\n)\s*(?:Company|Organization|Business)\s*(?:Name)?\s*:\s*([^\n]+)/i,
      /(?:^|\n)\s*([A-Z][A-Za-z0-9\s&.-]+?)\s*is\s*(?:a|an|the)/i,
      /(?:^|\n)\s*([A-Z][A-Za-z0-9\s&.-]+?)\s*was\s*(?:founded|established)/i
    ];

    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match) {
        const name = match[1].trim();
        if (name && name.length < 50) {
          return name;
        }
      }
    }

    return '';
  }

  private supportsJsonSchema(model: string): boolean {
    return /(4o|4\.1|o1|o3|o4|o-mini|4o-mini)/i.test(model);
  }

  private determineModel(): string {
    const configured = env.OPENAI_BRAND_DNA_MODEL?.trim();
    if (!configured) {
      return 'gpt-4o-mini';
    }
    const lower = configured.toLowerCase();
    if (lower === 'gpt4' || (lower.startsWith('gpt-4') && !lower.startsWith('gpt-4o'))) {
      return 'gpt-4o-mini';
    }
    return configured;
  }
}

export const openAIBrandAnalysis = new OpenAIBrandAnalysisService();
