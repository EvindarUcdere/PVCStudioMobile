import { describe, expect, it } from 'vitest';

import { productionProfileSystemSchema } from '../../../domain/production-calculation/productionProfileSystemSchema';
import { normalizeLegacyProductionProfileSystem } from '../../../domain/production-calculation/legacyProfileNormalization';

describe('productionProfileSystemCloudService legacy normalization', () => {
  it('keeps a current profile parseable without changing canonical values', () => {
    const current = currentProfile();
    const normalized = normalizeLegacyProductionProfileSystem(current);

    expect(normalized).toMatchObject({
      id: 'system-1',
      companyId: 'company-1',
      displayName: 'Guncel Profil',
      status: 'DRAFT',
      materialType: 'PVC',
    });
    expect(productionProfileSystemSchema.safeParse(normalized).success).toBe(true);
  });

  it('parses old profiles that do not have Faz 5 fields', () => {
    const normalized = normalizeLegacyProductionProfileSystem({
      id: 'legacy-1',
      companyId: 'company-1',
      displayName: 'Legacy Kasa',
      brand: 'Legacy',
      seriesName: 'Seri',
      version: '1.0.0',
      status: 'DRAFT',
      frameProfileCode: 'KASA-01',
      weldingAllowanceMode: 'INCLUDED_BY_MACHINE',
      technicalValues: currentProfile().technicalValues,
      cuttingRules: [],
    });

    const parsed = productionProfileSystemSchema.safeParse(normalized);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.manufacturerCode).toBeNull();
      expect(parsed.data.materialType).toBeNull();
      expect(parsed.data.technicalValues.materialThicknessMm).toBeUndefined();
    }
  });

  it('adds safe draft fallbacks for missing version and status', () => {
    const normalized = normalizeLegacyProductionProfileSystem({
      id: 'legacy-2',
      companyId: 'company-1',
      name: 'Eski Profil',
      code: 'ESKI-01',
      technicalValues: currentProfile().technicalValues,
    });

    const parsed = productionProfileSystemSchema.parse(normalized);
    expect(parsed.version).toBe('1.0.0-legacy');
    expect(parsed.status).toBe('DRAFT');
    expect(parsed.verificationStatus).toBe('draft');
  });

  it('does not create fake physical technical values when optional technical fields are missing', () => {
    const normalized = normalizeLegacyProductionProfileSystem({
      id: 'legacy-3',
      companyId: 'company-1',
      displayName: 'Eksik Teknik Profil',
      frameProfileCode: 'KASA-03',
    });

    const parsed = productionProfileSystemSchema.parse(normalized);
    expect(parsed.technicalValues.sectionWidthMm).toBeUndefined();
    expect(parsed.technicalValues.wallThicknessMm).toBeUndefined();
    expect(parsed.technicalValues.weightKgPerMeter).toBeUndefined();
    expect(parsed.technicalValues.stockLengthMm).toMatchObject({
      value: 0,
      status: 'DRAFT',
      source: 'LEGACY_READ_COMPAT',
    });
  });

  it('keeps totally invalid non-object records rejected', () => {
    const normalized = normalizeLegacyProductionProfileSystem(null);
    expect(productionProfileSystemSchema.safeParse(normalized).success).toBe(false);
  });

  it('allows one valid record to parse even when another record remains invalid', () => {
    const records = [currentProfile(), null]
      .map((record) => productionProfileSystemSchema.safeParse(normalizeLegacyProductionProfileSystem(record)))
      .filter((result) => result.success);

    expect(records).toHaveLength(1);
  });
});

function currentProfile() {
  return {
    id: 'system-1',
    companyId: 'company-1',
    catalogProfileId: null,
    stockCode: 'KASA-01',
    manufacturerCode: null,
    displayName: 'Guncel Profil',
    brand: 'TEST',
    seriesName: 'TEST 70',
    version: '1.0.0',
    profileType: 'CASE',
    materialType: 'PVC',
    color: null,
    status: 'DRAFT',
    verificationStatus: 'draft',
    sourceReferences: [],
    profileCatalog: [],
    frameProfileCode: 'KASA-01',
    sectionImageUrl: null,
    technicalSourceType: null,
    technicalSourceUrl: null,
    technicalSourcePage: null,
    technicalSourceNote: null,
    weldingAllowanceMode: 'INCLUDED_BY_MACHINE',
    technicalValues: {
      stockLengthMm: tv(6000, 'MM'),
      horizontalFrameAdjustmentMm: tv(0, 'MM'),
      verticalFrameAdjustmentMm: tv(0, 'MM'),
      horizontalCutAngleDeg: tv(45, 'DEGREE'),
      verticalCutAngleDeg: tv(45, 'DEGREE'),
      sawKerfMm: tv(3, 'MM'),
      startTrimMm: tv(0, 'MM'),
      endTrimMm: tv(0, 'MM'),
      weldingAllowanceMmPerEnd: tv(0, 'MM'),
    },
    cuttingRules: [],
    companyProductionRules: [],
    companyCompatibilities: [],
    createdAt: '2026-08-12T00:00:00.000Z',
    updatedAt: '2026-08-12T00:00:00.000Z',
  };
}

function tv(value: number, unit: 'MM' | 'DEGREE') {
  return {
    value,
    unit,
    status: 'DRAFT',
  };
}
