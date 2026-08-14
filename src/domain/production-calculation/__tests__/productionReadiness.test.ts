import { describe, expect, it } from 'vitest';

import { getProductionReadiness } from '../productionReadiness';
import { ProductionProfileSystem } from '../types';

describe('productionReadiness', () => {
  it('does not mark manual profile as not ready only because catalogProfileId is null', () => {
    expect(getProductionReadiness(profileSystem({ catalogProfileId: null }))).toEqual({
      status: 'READY',
      missing: [],
    });
  });

  it('reports missing welding allowance only when method adds it to cut length', () => {
    expect(getProductionReadiness(profileSystem({
      productionOverrides: {
        weldingAllowanceMethod: 'ADD_TO_CUT',
        weldingAllowanceMm: null,
      },
    }))).toEqual({
      status: 'MISSING_DATA',
      missing: ['WELDING_ALLOWANCE_MISSING'],
    });
  });

  it('accepts ADD_TO_CUT when welding allowance is defined', () => {
    expect(getProductionReadiness(profileSystem({
      productionOverrides: {
        weldingAllowanceMethod: 'ADD_TO_CUT',
        weldingAllowanceMm: 3,
        weldingAllowanceScope: 'PER_CUT_END',
      },
    }))).toMatchObject({ status: 'READY' });
  });

  it('reports missing welding allowance scope when add-to-cut has a value without scope', () => {
    expect(getProductionReadiness(profileSystem({
      productionOverrides: {
        weldingAllowanceMethod: 'ADD_TO_CUT',
        weldingAllowanceMm: 3,
        weldingAllowanceScope: null,
      },
    }))).toEqual({
      status: 'MISSING_DATA',
      missing: ['WELDING_ALLOWANCE_SCOPE_MISSING'],
    });
  });

  it('does not require welding allowance when machine handles it or it is not applicable', () => {
    expect(getProductionReadiness(profileSystem({
      productionOverrides: {
        weldingAllowanceMethod: 'MACHINE_HANDLES',
        weldingAllowanceMm: null,
      },
    }))).toMatchObject({ status: 'READY' });

    expect(getProductionReadiness(profileSystem({
      productionOverrides: {
        weldingAllowanceMethod: 'NONE',
        weldingAllowanceMm: null,
      },
    }))).toMatchObject({ status: 'READY' });
  });

  it('keeps unknown stock length from becoming zero', () => {
    const result = getProductionReadiness(profileSystem({
      productionOverrides: {
        stockLengthMm: null,
      },
    }));

    expect(result).toMatchObject({ status: 'READY' });
  });
});

function profileSystem(overrides: Partial<ProductionProfileSystem> = {}): ProductionProfileSystem {
  return {
    id: 'profile-system-1',
    companyId: 'company-1',
    catalogProfileId: null,
    stockCode: '125673072',
    displayName: 'Manual profil',
    brand: '',
    seriesName: '',
    version: '1.0.0',
    profileType: 'CASE',
    status: 'DRAFT',
    verificationStatus: 'draft',
    sourceReferences: [],
    profileCatalog: [],
    frameProfileCode: '125673072',
    weldingAllowanceMode: 'INCLUDED_BY_MACHINE',
    productionOverrides: {},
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
    createdAt: '2026-08-11T00:00:00.000Z',
    updatedAt: '2026-08-11T00:00:00.000Z',
    ...overrides,
  };
}

function tv(value: number, unit: 'MM' | 'DEGREE') {
  return {
    value,
    unit,
    status: 'DRAFT' as const,
  };
}
