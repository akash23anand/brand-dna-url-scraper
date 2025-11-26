import type { BrandDNA } from '../types.js';

interface BrandDNAEntity extends BrandDNA {
  id: string;
}

export class BrandDNARepository {
  private storage = new Map<string, BrandDNAEntity>();

  save(brandDNA: BrandDNAEntity): void {
    this.storage.set(brandDNA.id, brandDNA);
  }

  get(id: string): BrandDNAEntity | null {
    return this.storage.get(id) ?? null;
  }

  getAll(): BrandDNAEntity[] {
    return Array.from(this.storage.values());
  }

  update(id: string, updates: Partial<BrandDNAEntity>): void {
    const existing = this.storage.get(id);
    if (existing) {
      this.storage.set(id, { ...existing, ...updates });
    }
  }

  delete(id: string): void {
    this.storage.delete(id);
  }
}

export const brandDNARepository = new BrandDNARepository();
