import axios from 'axios';
import * as cheerio from 'cheerio';
import type { DiscoveredPage, ScrapingProgress } from '../types.js';

export interface DiscoveryResult {
  homepage: string;
  discoveredPages: DiscoveredPage[];
  totalPages: number;
  errors: string[];
  colorPalette: string[];
  fontFamilies: string[];
  fontSizePreferences: string[];
}

export class WebsiteDiscoveryService {
  private readonly commonPagePatterns = [
    { pattern: /^(about|about-us|our-story|company|who-we-are)$/i, type: 'about' as const, priority: 1 },
    { pattern: /^(team|our-team|leadership|people)$/i, type: 'team' as const, priority: 2 },
    { pattern: /^(contact|contact-us|get-in-touch)$/i, type: 'contact' as const, priority: 1 },
    { pattern: /^(mission|vision|values|principles)$/i, type: 'mission' as const, priority: 1 },
    { pattern: /^(services|what-we-do|solutions)$/i, type: 'services' as const, priority: 2 },
    { pattern: /^(products|our-products|offerings)$/i, type: 'products' as const, priority: 2 },
    { pattern: /^(blog|news|articles|insights|thoughts)$/i, type: 'blog' as const, priority: 3 },
    { pattern: /^(careers|jobs|work-with-us|join-our-team)$/i, type: 'careers' as const, priority: 3 },
    { pattern: /^(press|newsroom|media|press-releases)$/i, type: 'press' as const, priority: 4 }
  ];
  private readonly maxNavigationFanOut = 20;

  async discoverWebsite(baseUrl: string, onProgress?: (progress: ScrapingProgress) => void): Promise<DiscoveryResult> {
    const errors: string[] = [];
    let discoveredPages: DiscoveredPage[] = [];

    try {
      onProgress?.({ phase: 'discovering', totalPages: 0, scrapedPages: 0, currentUrl: '', message: 'Discovering website structure...', errors });

      const sitemapPages = await this.discoverSitemapPages(baseUrl);
      const commonPages = await this.discoverCommonPages(baseUrl);
      const navigationPages = await this.discoverNavigationLinks(baseUrl);

      const allPages = [...sitemapPages, ...commonPages, ...navigationPages];
      const uniquePages = this.filterUniquePages(allPages, baseUrl);

      onProgress?.({ phase: 'scraping', totalPages: uniquePages.length, scrapedPages: 0, currentUrl: '', message: `Found ${uniquePages.length} pages to analyze...`, errors });

      const scrapedPages: DiscoveredPage[] = [];
      let scrapedCount = 0;

      for (const page of uniquePages) {
        try {
          onProgress?.({
            phase: 'scraping',
            totalPages: uniquePages.length,
            scrapedPages: scrapedCount,
            currentUrl: page.url,
            message: `Scraping ${page.url}...`,
            errors
          });

          const content = await this.scrapePageContent(page.url);

          if (content.title || content.content) {
            const pageType = this.determinePageType(page.url, content.title);
            scrapedPages.push({
              ...page,
              title: content.title,
              content: content.content,
              pageType,
              priority: this.getPagePriority(pageType),
              colors: content.colors,
              fonts: content.fonts,
              fontSizes: content.fontSizes
            });
          }

          scrapedCount++;
          await this.delay(500);
        } catch (error) {
          const errorMsg = `Failed to scrape ${page.url}: ${error instanceof Error ? error.message : String(error)}`;
          errors.push(errorMsg);
          scrapedCount++;
        }
      }

      discoveredPages = scrapedPages.sort((a, b) => a.priority - b.priority);
      const { colorPalette, fontFamilies, fontSizePreferences } = this.aggregateStyles(discoveredPages);

      return {
        homepage: this.normalizeUrl(baseUrl),
        discoveredPages,
        totalPages: discoveredPages.length,
        errors,
        colorPalette,
        fontFamilies,
        fontSizePreferences
      };
    } catch (error) {
      const errorMsg = `Website discovery failed: ${error instanceof Error ? error.message : String(error)}`;
      errors.push(errorMsg);
      onProgress?.({ phase: 'error', totalPages: 0, scrapedPages: 0, currentUrl: '', message: errorMsg, errors });
      throw new Error(errorMsg);
    }
  }

  private async discoverSitemapPages(baseUrl: string): Promise<Array<{ url: string; title: string }>> {
    const sitemapUrls = [
      `${this.normalizeUrl(baseUrl)}/sitemap.xml`,
      `${this.normalizeUrl(baseUrl)}/sitemap_index.xml`,
      `${this.normalizeUrl(baseUrl)}/robots.txt`
    ];

    const discoveredUrls: Array<{ url: string; title: string }> = [];

    for (const sitemapUrl of sitemapUrls) {
      try {
        const response = await axios.get(sitemapUrl, { timeout: 10000 });

        if (sitemapUrl.endsWith('.xml')) {
          const xmlContent = response.data as string;
          const urls = this.extractUrlsFromSitemapXml(xmlContent);
          discoveredUrls.push(...urls.map((url) => ({ url, title: '' })));
        } else if (sitemapUrl.endsWith('robots.txt')) {
          const robotsContent = response.data as string;
          const sitemapMatches = robotsContent.match(/Sitemap:\s*(.+)/gi);
          if (sitemapMatches) {
            for (const match of sitemapMatches) {
              const url = match.replace(/Sitemap:\s*/i, '').trim();
              try {
                const sitemapResponse = await axios.get(url);
                const xmlContent = sitemapResponse.data as string;
                const urls = this.extractUrlsFromSitemapXml(xmlContent);
                discoveredUrls.push(...urls.map((u) => ({ url: u, title: '' })));
              } catch {
                // ignore individual sitemap failures
              }
            }
          }
        }
      } catch {
        // ok to skip if sitemap lookup fails
      }
    }

    return discoveredUrls;
  }

  private extractUrlsFromSitemapXml(xmlContent: string): string[] {
    const urls: string[] = [];
    const urlMatches = xmlContent.match(/<loc>([^<]+)<\/loc>/gi);
    if (urlMatches) {
      for (const match of urlMatches) {
        const url = match.replace(/<loc>([^<]+)<\/loc>/i, '$1');
        if (url) urls.push(url);
      }
    }
    return urls;
  }

  private async discoverCommonPages(baseUrl: string): Promise<Array<{ url: string; title: string }>> {
    const commonPaths = [
      '',
      '/about',
      '/about-us',
      '/our-story',
      '/company',
      '/who-we-are',
      '/team',
      '/our-team',
      '/leadership',
      '/contact',
      '/contact-us',
      '/get-in-touch',
      '/mission',
      '/vision',
      '/values',
      '/principles',
      '/services',
      '/what-we-do',
      '/solutions',
      '/products',
      '/our-products',
      '/offerings',
      '/blog',
      '/news',
      '/articles',
      '/insights',
      '/careers',
      '/jobs',
      '/work-with-us',
      '/join-our-team',
      '/press',
      '/newsroom',
      '/media'
    ];

    const discoveredUrls: Array<{ url: string; title: string }> = [];

    for (const path of commonPaths) {
      try {
        const url = this.normalizeUrl(baseUrl) + path;
        const response = await axios.head(url, { timeout: 5000 });
        if (response.status === 200) {
          discoveredUrls.push({ url, title: '' });
        }
      } catch {
        // skip missing pages
      }
    }

    return discoveredUrls;
  }

  private async discoverNavigationLinks(baseUrl: string): Promise<Array<{ url: string; title: string }>> {
    try {
      const homepageUrl = `${this.normalizeUrl(baseUrl)}/`;
      const response = await axios.get(homepageUrl, { timeout: 10000 });
      const htmlContent = String(response.data);
      const $ = cheerio.load(htmlContent);
      const baseDomain = new URL(homepageUrl).hostname;

      const candidates = new Map<string, { url: string; title: string; priority: number }>();

      $('a[href]').each((_, element) => {
        const href = $(element).attr('href')?.trim();
        if (!href) return;
        const resolvedUrl = this.resolveInternalUrl(href, homepageUrl);
        if (!resolvedUrl) return;

        try {
          const urlObj = new URL(resolvedUrl);
          if (urlObj.hostname !== baseDomain) return;

          const linkText = $(element).text().trim();
          const pageType = this.determinePageType(resolvedUrl, linkText);
          const priority = this.getPagePriority(pageType);

          const existing = candidates.get(resolvedUrl);
          if (!existing || priority < existing.priority) {
            candidates.set(resolvedUrl, {
              url: resolvedUrl,
              title: linkText,
              priority
            });
          }
        } catch {
          // ignore malformed URLs
        }
      });

      return Array.from(candidates.values())
        .sort((a, b) => a.priority - b.priority)
        .slice(0, this.maxNavigationFanOut)
        .map(({ url, title }) => ({ url, title }));
    } catch {
      return [];
    }
  }

  private filterUniquePages(pages: Array<{ url: string; title: string }>, baseUrl: string): Array<{ url: string; title: string }> {
    const baseDomain = new URL(this.normalizeUrl(baseUrl)).hostname;
    const seen = new Set<string>();

    return pages.filter((page) => {
      try {
        const url = new URL(page.url);
        if (url.hostname !== baseDomain) return false;

        if (seen.has(page.url)) return false;
        seen.add(page.url);
        return true;
      } catch {
        return false;
      }
    });
  }

  private async scrapePageContent(url: string): Promise<{ title: string; content: string; colors: string[]; fonts: string[]; fontSizes: string[] }> {
    const response = await axios.get(url, { timeout: 15000 });
    const htmlContent = String(response.data);
    const $ = cheerio.load(htmlContent);
    const { colors, fonts, fontSizes } = this.extractStyleData($);

    const title =
      $('title').text().trim() ||
      $('meta[property="og:title"]').attr('content')?.trim() ||
      '';

    const contentAreas = ['main', 'article', '.content', '.main-content', '.page-content', '#content', '.hero', '.about', '.description'];
    let content = '';

    for (const selector of contentAreas) {
      const element = $(selector);
      if (element.length > 0) {
        element.find('script, style, nav, footer, .nav, .navigation, .header, .footer').remove();
        content += element.text().trim() + ' ';
      }
    }

    if (!content.trim()) {
      $('script, style, nav, footer, .nav, .navigation, .header, .footer').remove();
      content = $('body').text().trim();
    }

    content = content.replace(/\s+/g, ' ').trim();

    return { title, content, colors, fonts, fontSizes };
  }

  private determinePageType(url: string, title: string): DiscoveredPage['pageType'] {
    const path = new URL(url).pathname.toLowerCase();
    const titleLower = title.toLowerCase();

    for (const { pattern, type } of this.commonPagePatterns) {
      if (pattern.test(path) || pattern.test(titleLower)) {
        return type;
      }
    }

    if (path === '/' || path === '') return 'homepage';
    return 'other';
  }

  private getPagePriority(pageType: DiscoveredPage['pageType']): number {
    const priorities: Record<DiscoveredPage['pageType'], number> = {
      homepage: 1,
      about: 1,
      mission: 1,
      contact: 1,
      team: 2,
      services: 2,
      products: 2,
      story: 2,
      company: 2,
      values: 2,
      blog: 3,
      careers: 3,
      news: 3,
      press: 4,
      other: 5
    };

    return priorities[pageType] || 5;
  }

  private resolveInternalUrl(href: string, baseUrl: string): string | null {
    if (!href || href.startsWith('#') || href.startsWith('javascript:') || href.startsWith('mailto:') || href.startsWith('tel:')) {
      return null;
    }

    try {
      const resolved = new URL(href, baseUrl);
      if (!['http:', 'https:'].includes(resolved.protocol)) {
        return null;
      }
      resolved.hash = '';
      resolved.search = '';
      let normalized = resolved.toString();

      if (resolved.pathname !== '/' && normalized.endsWith('/')) {
        normalized = normalized.slice(0, -1);
      }

      return normalized;
    } catch {
      return null;
    }
  }

  private normalizeUrl(url: string): string {
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      url = 'https://' + url;
    }
    const urlObj = new URL(url);
    return `${urlObj.protocol}//${urlObj.hostname}`;
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private extractStyleData($: cheerio.CheerioAPI): { colors: string[]; fonts: string[]; fontSizes: string[] } {
    const colorCounts = new Map<string, number>();
    const fontCounts = new Map<string, number>();
    const fontSizeCounts = new Map<string, number>();
    const collect = (css?: string) => {
      if (!css) return;
      this.extractColors(css).forEach((color) => {
        const normalized = color.toUpperCase();
        colorCounts.set(normalized, (colorCounts.get(normalized) ?? 0) + 1);
      });
      this.extractFonts(css).forEach((font) => {
        fontCounts.set(font, (fontCounts.get(font) ?? 0) + 1);
      });
      this.extractFontSizes(css).forEach((size) => {
        const normalized = this.normalizeFontSize(size);
        if (!normalized) return;
        fontSizeCounts.set(normalized, (fontSizeCounts.get(normalized) ?? 0) + 1);
      });
    };

    $('style').each((_, element) => {
      collect($(element).html() || '');
    });

    $('[style]').each((_, element) => {
      collect($(element).attr('style') || '');
    });

    const themeColor = $('meta[name="theme-color"]').attr('content');
    if (themeColor) {
      collect(themeColor);
    }

    return {
      colors: this.rankTokens(colorCounts, 8),
      fonts: this.rankTokens(fontCounts, 6),
      fontSizes: this.rankTokens(fontSizeCounts, 6)
    };
  }

  private extractColors(input: string): string[] {
    const results = new Set<string>();
    const hexPattern = /#([0-9a-f]{3,8})\b/gi;
    const rgbPattern = /rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(0|0?\.\d+|1))?\s*\)/gi;

    let match: RegExpExecArray | null;
    while ((match = hexPattern.exec(input)) !== null) {
      const normalized = this.normalizeHexColor(match[0]);
      if (normalized) {
        results.add(normalized);
      }
    }

    while ((match = rgbPattern.exec(input)) !== null) {
      const [, r, g, b] = match;
      const normalized = this.rgbToHex(Number(r), Number(g), Number(b));
      results.add(normalized);
    }

    return Array.from(results);
  }

  private normalizeHexColor(color: string): string | null {
    const hex = color.replace('#', '');
    if (![3, 4, 6, 8].includes(hex.length)) {
      return null;
    }

    if (hex.length === 3 || hex.length === 4) {
      const expanded = hex
        .slice(0, 3)
        .split('')
        .map((char) => char + char)
        .join('');
      return `#${expanded.toUpperCase()}`;
    }

    return `#${hex.slice(0, 6).toUpperCase()}`;
  }

  private rgbToHex(r: number, g: number, b: number): string {
    const clamp = (value: number) => Math.max(0, Math.min(255, value));
    const componentToHex = (value: number) => clamp(value).toString(16).padStart(2, '0');
    return `#${componentToHex(r)}${componentToHex(g)}${componentToHex(b)}`.toUpperCase();
  }

  private extractFonts(input: string): string[] {
    const results = new Set<string>();
    const fontPattern = /font-family\s*:\s*([^;}{]+)/gi;
    const genericFamilies = new Set([
      'sans-serif',
      'serif',
      'monospace',
      'cursive',
      'fantasy',
      'system-ui',
      'ui-sans-serif',
      'ui-serif',
      'ui-monospace',
      'ui-rounded',
      'emoji',
      'math',
      'fangsong',
      'inherit',
      'initial',
      'unset'
    ]);

    let match: RegExpExecArray | null;
    while ((match = fontPattern.exec(input)) !== null) {
      const families = match[1]
        .split(',')
        .map((font) => font.replace(/['"]/g, '').trim())
        .filter(Boolean);

      for (const font of families) {
        const lower = font.toLowerCase();
        if (genericFamilies.has(lower)) {
          continue;
        }
        results.add(font);
      }
    }

    return Array.from(results);
  }

  private extractFontSizes(input: string): string[] {
    const results = new Set<string>();
    const sizePattern = /font-size\s*:\s*([^;}{]+)/gi;
    let match: RegExpExecArray | null;

    while ((match = sizePattern.exec(input)) !== null) {
      const value = match[1].replace(/!important/gi, '').replace(/['"]/g, '').trim();
      if (value) {
        results.add(value);
      }
    }

    return Array.from(results);
  }

  private normalizeFontSize(size: string): string | null {
    const cleaned = size.replace(/\s+/g, '').trim();
    if (!cleaned) {
      return null;
    }
    if (cleaned.length > 40) {
      return null;
    }
    return cleaned.toLowerCase();
  }

  private rankTokens(map: Map<string, number>, limit: number): string[] {
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([token]) => token);
  }

  private aggregateStyles(pages: DiscoveredPage[]): { colorPalette: string[]; fontFamilies: string[]; fontSizePreferences: string[] } {
    const colorCounts = new Map<string, number>();
    const fontCounts = new Map<string, number>();
    const fontSizeCounts = new Map<string, number>();

    for (const page of pages) {
      (page.colors || []).forEach((color) => {
        const normalized = color.toUpperCase();
        colorCounts.set(normalized, (colorCounts.get(normalized) ?? 0) + 1);
      });
      (page.fonts || []).forEach((font) => {
        fontCounts.set(font, (fontCounts.get(font) ?? 0) + 1);
      });
      (page.fontSizes || []).forEach((size) => {
        const normalized = size.toLowerCase();
        fontSizeCounts.set(normalized, (fontSizeCounts.get(normalized) ?? 0) + 1);
      });
    }

    return {
      colorPalette: this.rankTokens(colorCounts, 8),
      fontFamilies: this.rankTokens(fontCounts, 6),
      fontSizePreferences: this.rankTokens(fontSizeCounts, 6)
    };
  }
}
