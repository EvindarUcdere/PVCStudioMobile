import { describe, expect, it } from 'vitest';

import { getProductionReadiness } from '../productionReadiness';
import { getTechnicalCompleteness } from '../technicalCompleteness';
import { ProductionProfileSystem, TechnicalValueUnit } from '../types';

describe('technicalCompleteness', () => {
  it('reports partial physical technical information separately from production readiness', () => {
    const profile = createProfile({
      technicalValues: {
        ...createProfile().technicalValues,
        sectionWidthMm: tv(70, 'MM'),
        sectionHeightMm: tv(73, 'MM'),
      },
    });

    expect(getTechnicalCompleteness(profile)).toMatchObject({
      status: 'PARTIAL',
      available: expect.arrayContaining(['SECTION_WIDTH', 'SECTION_HEIGHT']),
      missing: expect.arrayContaining(['WALL_THICKNESS', 'WEIGHT_KG_PER_METER']),
    });
    expect(getProductionReadiness(profile).status).toBe('READY');
  });

  it('does not require catalog id for technical completeness checks', () => {
    const profile = createProfile({
      catalogProfileId: null,
    });

    expect(getTechnicalCompleteness(profile).status).toBe('EMPTY');
    expect(getProductionReadiness(profile).status).toBe('READY');
  });
});

function createProfile(overrides: Partial<ProductionProfileSystem> = {}): ProductionProfileSystem {
  return {
    id: 'profile-1',
    companyId: 'company-1',
    catalogProfileId: null,
    stockCode: 'KASA-01',
    displayName: 'Standart Kasa',
    brand: '',
    seriesName: '',
    version: '1.0.0',
    profileType: 'CASE',
    status: 'DRAFT',
    verificationStatus: 'draft',
    sourceReferences: [],
    profileCatalog: [],
    frameProfileCode: 'KASA-01',
    productionOverrides: {
      weldingAllowanceMethod: 'MACHINE_HANDLES',
    },
    weldingAllowanceMode: 'INCLUDED_BY_MACHINE',
    technicalValues: {
      stockLengthMm: tv(0, 'MM'),
      horizontalFrameAdjustmentMm: tv(0, 'MM'),
      verticalFrameAdjustmentMm: tv(0, 'MM'),
      horizontalCutAngleDeg: tv(0, 'DEGREE'),
      verticalCutAngleDeg: tv(0, 'DEGREE'),
      sawKerfMm: tv(0, 'MM'),
      startTrimMm: tv(0, 'MM'),
      endTrimMm: tv(0, 'MM'),
      weldingAllowanceMmPerEnd: tv(0, 'MM'),
    },
    cuttingRules: [],
    createdAt: '2026-08-03T00:00:00.000Z',
    updatedAt: '2026-08-03T00:00:00.000Z',
    ...overrides,
  };
}

function tv(value: number, unit: TechnicalValueUnit) {
  return {
    value,
    unit,
    status: 'DRAFT' as const,
  };
}
