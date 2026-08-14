import { describe, expect, it } from 'vitest';

import { ProductionProfileSystem } from '../../../../domain/production-calculation/types';
import {
  canVerifyProfileSystem,
  emptyProductionProfileFormValues,
  fromSignedAdjustment,
  parseDecimal,
  shouldDowngradeVerifiedEdit,
  shouldShowWeldingAllowance,
  toProductionProfileFormValues,
  toProductionProfileSystem,
  toSignedAdjustment,
} from '../productionProfileForm';

describe('productionProfileForm', () => {
  it('shows welding allowance only when mode is add to cut length', () => {
    expect(shouldShowWeldingAllowance('ADD_TO_CUT_LENGTH')).toBe(true);
    expect(shouldShowWeldingAllowance('INCLUDED_BY_MACHINE')).toBe(false);
    expect(shouldShowWeldingAllowance('NOT_APPLICABLE')).toBe(false);
  });

  it('does not use welding allowance when mode is not applicable', () => {
    const profileSystem = toProductionProfileSystem(
      {
        ...completeValues(),
        weldingAllowanceMode: 'NOT_APPLICABLE',
        weldingAllowanceMmPerEnd: '99',
      },
      'company-1',
      'system-1',
      null,
      '2026-08-03T00:00:00.000Z',
    );

    expect(profileSystem?.technicalValues.weldingAllowanceMmPerEnd.value).toBe(0);
  });

  it('blocks verification when required fields are missing', () => {
    const verification = canVerifyProfileSystem({
      ...emptyProductionProfileFormValues,
      markVerified: true,
    });

    expect(verification.canVerify).toBe(false);
    expect(verification.missingLabels).toContain('Profil sistemi adı eksik');
  });

  it('allows verification when all required fields are complete', () => {
    expect(canVerifyProfileSystem(completeValues()).canVerify).toBe(true);
  });

  it('allows saving a minimal draft profile without technical cut values', () => {
    const profileSystem = toProductionProfileSystem(
      {
        ...emptyProductionProfileFormValues,
        displayName: 'Legend Art 73 Ant.Gri',
        brand: 'Legend Art',
        seriesName: 'Pervaz Kasa 73',
        frameProfileCode: '125673072',
      },
      'company-1',
      'system-1',
      null,
      '2026-08-03T00:00:00.000Z',
    );

    expect(profileSystem).toMatchObject({
      displayName: 'Legend Art 73 Ant.Gri',
      brand: 'Legend Art',
      seriesName: 'Pervaz Kasa 73',
      frameProfileCode: '125673072',
      status: 'DRAFT',
      verificationStatus: 'draft',
    });
    expect(profileSystem?.technicalValues.stockLengthMm).toMatchObject({
      value: 0,
      status: 'DRAFT',
    });
  });

  it('allows saving a Firestore-first draft with only stock code, name and profile group', () => {
    const profileSystem = toProductionProfileSystem(
      {
        ...emptyProductionProfileFormValues,
        stockCode: '125673072',
        displayName: 'Leg.Art Pervaz Kasa 73',
        profileType: 'CASE',
      },
      'company-1',
      'system-1',
      null,
      '2026-08-03T00:00:00.000Z',
    );

    expect(profileSystem).toMatchObject({
      companyId: 'company-1',
      stockCode: '125673072',
      frameProfileCode: '125673072',
      displayName: 'Leg.Art Pervaz Kasa 73',
      profileType: 'CASE',
      status: 'DRAFT',
    });
  });

  it('stores manual production settings without requiring a catalog profile', () => {
    const profileSystem = toProductionProfileSystem(
      {
        ...emptyProductionProfileFormValues,
        stockCode: '125673072',
        displayName: 'Manuel profil',
        profileType: 'CASE',
        catalogProfileId: '',
        weldingAllowanceMethod: 'ADD_TO_CUT',
        productionWeldingAllowanceMm: '3',
        weldingAllowanceScope: 'PER_CUT_END',
        productionSawKerfMm: '4',
        kerfStrategy: 'PER_PIECE_CUT',
        productionStockLengthMm: '6000',
        trimmingAllowanceMm: '',
      },
      'company-1',
      'system-1',
      null,
      '2026-08-03T00:00:00.000Z',
    );

    expect(profileSystem).toMatchObject({
      catalogProfileId: null,
      productionOverrides: {
        weldingAllowanceMethod: 'ADD_TO_CUT',
        weldingAllowanceMm: 3,
        weldingAllowanceScope: 'PER_CUT_END',
        sawKerfMm: 4,
        kerfStrategy: 'PER_PIECE_CUT',
        stockLengthMm: 6000,
        trimmingAllowanceMm: null,
      },
    });
  });

  it('keeps legacy welding allowance scope null instead of guessing it', () => {
    const profileSystem = toProductionProfileSystem(
      {
        ...emptyProductionProfileFormValues,
        stockCode: '125673072',
        displayName: 'Legacy manual profil',
        profileType: 'CASE',
        weldingAllowanceMethod: 'MACHINE_HANDLES',
        productionWeldingAllowanceMm: '',
      },
      'company-1',
      'system-1',
      null,
      '2026-08-03T00:00:00.000Z',
    );

    expect(profileSystem?.productionOverrides?.weldingAllowanceScope).toBeNull();
  });

  it('requires welding allowance scope only when add-to-cut has a value', () => {
    const missingScope = toProductionProfileSystem(
      {
        ...emptyProductionProfileFormValues,
        stockCode: '125673072',
        displayName: 'Kaynakli profil',
        profileType: 'CASE',
        weldingAllowanceMethod: 'ADD_TO_CUT',
        productionWeldingAllowanceMm: '3',
      },
      'company-1',
      'system-1',
      null,
      '2026-08-03T00:00:00.000Z',
    );

    const noValueYet = toProductionProfileSystem(
      {
        ...emptyProductionProfileFormValues,
        stockCode: '125673072',
        displayName: 'Kaynak bekleyen profil',
        profileType: 'CASE',
        weldingAllowanceMethod: 'ADD_TO_CUT',
        productionWeldingAllowanceMm: '',
      },
      'company-1',
      'system-2',
      null,
      '2026-08-03T00:00:00.000Z',
    );

    const machineHandles = toProductionProfileSystem(
      {
        ...emptyProductionProfileFormValues,
        stockCode: '125673072',
        displayName: 'Makine profil',
        profileType: 'CASE',
        weldingAllowanceMethod: 'MACHINE_HANDLES',
        productionWeldingAllowanceMm: '',
      },
      'company-1',
      'system-3',
      null,
      '2026-08-03T00:00:00.000Z',
    );

    expect(missingScope).toBeNull();
    expect(noValueYet?.productionOverrides?.weldingAllowanceScope).toBeNull();
    expect(machineHandles?.productionOverrides?.weldingAllowanceScope).toBeNull();
  });

  it('stores per-piece welding allowance scope when explicitly selected', () => {
    const profileSystem = toProductionProfileSystem(
      {
        ...emptyProductionProfileFormValues,
        stockCode: '125673072',
        displayName: 'Parca toplam kaynakli profil',
        profileType: 'CASE',
        weldingAllowanceMethod: 'ADD_TO_CUT',
        productionWeldingAllowanceMm: '6',
        weldingAllowanceScope: 'PER_PIECE_TOTAL',
      },
      'company-1',
      'system-1',
      null,
      '2026-08-03T00:00:00.000Z',
    );

    expect(profileSystem?.productionOverrides).toMatchObject({
      weldingAllowanceMethod: 'ADD_TO_CUT',
      weldingAllowanceMm: 6,
      weldingAllowanceScope: 'PER_PIECE_TOTAL',
    });
  });

  it('keeps unknown production stock length null instead of writing zero', () => {
    const profileSystem = toProductionProfileSystem(
      {
        ...emptyProductionProfileFormValues,
        stockCode: '125673072',
        displayName: 'Manuel profil',
        profileType: 'CASE',
      },
      'company-1',
      'system-1',
      null,
      '2026-08-03T00:00:00.000Z',
    );

    expect(profileSystem?.productionOverrides?.stockLengthMm).toBeNull();
    expect(profileSystem?.productionOverrides?.horizontalCutAngleDeg).toBeNull();
    expect(profileSystem?.productionOverrides?.verticalCutAngleDeg).toBeNull();
    expect(profileSystem?.productionOverrides?.sawKerfMm).toBeNull();
    expect(profileSystem?.productionOverrides?.trimmingAllowanceMm).toBeNull();
  });

  it('stores section dimensions and reads them back without changing values', () => {
    const profileSystem = toProductionProfileSystem(
      {
        ...emptyProductionProfileFormValues,
        stockCode: '125673072',
        displayName: 'Kesitli profil',
        profileType: 'CASE',
        sectionWidthMm: '70',
        sectionHeightMm: '80',
      },
      'company-1',
      'system-1',
      null,
      '2026-08-03T00:00:00.000Z',
    );

    expect(profileSystem?.technicalValues.sectionWidthMm?.value).toBe(70);
    expect(profileSystem?.technicalValues.sectionHeightMm?.value).toBe(80);

    const formValues = toProductionProfileFormValues(profileSystem!);
    expect(formValues.sectionWidthMm).toBe('70');
    expect(formValues.sectionHeightMm).toBe('80');
  });

  it('does not convert empty wall thickness or kg per meter to zero', () => {
    const profileSystem = toProductionProfileSystem(
      {
        ...emptyProductionProfileFormValues,
        stockCode: 'KASA-01',
        displayName: 'Standart Kasa',
        profileType: 'CASE',
        wallThicknessMm: '',
        weightKgPerMeter: '',
      },
      'company-1',
      'system-1',
      null,
      '2026-08-03T00:00:00.000Z',
    );

    expect(profileSystem?.technicalValues.wallThicknessMm).toBeUndefined();
    expect(profileSystem?.technicalValues.weightKgPerMeter).toBeUndefined();
  });

  it('rejects negative physical technical values', () => {
    const profileSystem = toProductionProfileSystem(
      {
        ...emptyProductionProfileFormValues,
        stockCode: 'KASA-01',
        displayName: 'Standart Kasa',
        profileType: 'CASE',
        weightKgPerMeter: '-1',
      },
      'company-1',
      'system-1',
      null,
      '2026-08-03T00:00:00.000Z',
    );

    expect(profileSystem).toBeNull();
  });

  it('rejects zero section dimensions while still allowing them to be empty', () => {
    const profileSystem = toProductionProfileSystem(
      {
        ...emptyProductionProfileFormValues,
        stockCode: 'KASA-01',
        displayName: 'Standart Kasa',
        profileType: 'CASE',
        sectionWidthMm: '0',
      },
      'company-1',
      'system-1',
      null,
      '2026-08-03T00:00:00.000Z',
    );

    expect(profileSystem).toBeNull();
  });

  it('rejects an invalid glass thickness range', () => {
    const profileSystem = toProductionProfileSystem(
      {
        ...emptyProductionProfileFormValues,
        stockCode: 'CITA-24',
        displayName: 'Cam citasi',
        profileType: 'GLAZING_BEAD',
        glassMinMm: '32',
        glassMaxMm: '24',
      },
      'company-1',
      'system-1',
      null,
      '2026-08-03T00:00:00.000Z',
    );

    expect(profileSystem).toBeNull();
  });

  it('does not infer glass thickness from profile name', () => {
    const profileSystem = toProductionProfileSystem(
      {
        ...emptyProductionProfileFormValues,
        stockCode: 'CITA-24',
        displayName: '24 mm Cam Citasi',
        profileType: 'GLAZING_BEAD',
      },
      'company-1',
      'system-1',
      null,
      '2026-08-03T00:00:00.000Z',
    );

    expect(profileSystem?.technicalValues.glassMinMm).toBeUndefined();
    expect(profileSystem?.technicalValues.glassMaxMm).toBeUndefined();
  });

  it('keeps reinforcement material thickness separate from pvc wall thickness', () => {
    const profileSystem = toProductionProfileSystem(
      {
        ...emptyProductionProfileFormValues,
        stockCode: 'SAC-01',
        displayName: 'Destek saci',
        profileType: 'REINFORCEMENT',
        materialType: 'STEEL',
        materialThicknessMm: '1.5',
      },
      'company-1',
      'system-1',
      null,
      '2026-08-03T00:00:00.000Z',
    );

    expect(profileSystem?.materialType).toBe('STEEL');
    expect(profileSystem?.technicalValues.materialThicknessMm?.value).toBe(1.5);
    expect(profileSystem?.technicalValues.wallThicknessMm).toBeUndefined();
  });

  it('persists company compatibility relations with the saved profile id', () => {
    const profileSystem = toProductionProfileSystem(
      {
        ...emptyProductionProfileFormValues,
        stockCode: 'KASA-01',
        displayName: 'Kasa profili',
        profileType: 'CASE',
        companyCompatibilities: [
          {
            id: 'draft__sash-1__SASH',
            companyId: 'company-1',
            productionProfileSystemId: 'draft',
            sourceProfileId: 'draft',
            targetProfileId: 'sash-1',
            compatibilityType: 'SASH',
            sourceType: 'MANUAL',
            verificationStatus: 'DRAFT',
            status: 'ACTIVE',
            createdAt: '2026-08-03T00:00:00.000Z',
            updatedAt: '2026-08-03T00:00:00.000Z',
          },
        ],
      },
      'company-1',
      'system-1',
      null,
      '2026-08-03T00:00:00.000Z',
    );

    expect(profileSystem?.companyCompatibilities?.[0]).toMatchObject({
      id: 'system-1__sash-1__SASH',
      productionProfileSystemId: 'system-1',
      sourceProfileId: 'system-1',
      targetProfileId: 'sash-1',
      status: 'ACTIVE',
    });
  });

  it('rejects negative production saw kerf without guessing a value', () => {
    const profileSystem = toProductionProfileSystem(
      {
        ...emptyProductionProfileFormValues,
        stockCode: '125673072',
        displayName: 'Manuel profil',
        profileType: 'CASE',
        productionSawKerfMm: '-4',
      },
      'company-1',
      'system-1',
      null,
      '2026-08-03T00:00:00.000Z',
    );

    expect(profileSystem).toBeNull();
  });

  it('keeps cut calculation rules separate from saw kerf', () => {
    const profileSystem = toProductionProfileSystem(
      {
        ...emptyProductionProfileFormValues,
        stockCode: '125673072',
        displayName: 'Kesim hesapli profil',
        profileType: 'CASE',
        productionSawKerfMm: '5',
        companyProductionRules: [
          {
            id: 'rule-1',
            companyId: 'company-1',
            productionProfileSystemId: 'system-1',
            ruleType: 'CUT',
            resultProfileType: 'CASE',
            resultProfileId: null,
            sourceProfileId: null,
            targetProfileId: null,
            referenceContext: 'OUTER_DIMENSION',
            operation: 'SUBTRACT',
            valueMm: 64,
            sourceType: 'MANUAL',
            verificationStatus: 'DRAFT',
            status: 'ACTIVE',
            note: null,
            createdAt: '2026-08-03T00:00:00.000Z',
            updatedAt: '2026-08-03T00:00:00.000Z',
          },
        ],
      },
      'company-1',
      'system-1',
      null,
      '2026-08-03T00:00:00.000Z',
    );

    expect(profileSystem?.productionOverrides?.sawKerfMm).toBe(5);
    expect(profileSystem?.companyProductionRules?.[0]?.valueMm).toBe(64);
  });

  it('downgrades a verified profile edit to draft when verification is not re-confirmed', () => {
    expect(shouldDowngradeVerifiedEdit(verifiedSystem(), { ...completeValues(), markVerified: false })).toBe(true);
  });

  it('stores add, subtract and none adjustments as signed values without accepting negatives directly', () => {
    expect(toSignedAdjustment({ operation: 'ADD', valueMm: '12' })).toBe(12);
    expect(toSignedAdjustment({ operation: 'SUBTRACT', valueMm: '12' })).toBe(-12);
    expect(toSignedAdjustment({ operation: 'NONE', valueMm: '' })).toBe(0);
    expect(toSignedAdjustment({ operation: 'ADD', valueMm: '-12' })).toBe(null);
  });

  it('parses decimal comma values', () => {
    expect(parseDecimal('12,5')).toBe(12.5);
    expect(parseDecimal('12.5')).toBe(12.5);
  });

  it('converts existing signed adjustment values after migration without losing records', () => {
    expect(fromSignedAdjustment(10)).toEqual({ operation: 'ADD', valueMm: '10' });
    expect(fromSignedAdjustment(-10)).toEqual({ operation: 'SUBTRACT', valueMm: '10' });
    expect(fromSignedAdjustment(0)).toEqual({ operation: 'NONE', valueMm: '' });

    const formValues = toProductionProfileFormValues(verifiedSystem());
    expect(formValues.displayName).toBe('Test Profil Sistemi');
    expect(formValues.horizontalFrameAdjustment).toEqual({ operation: 'ADD', valueMm: '6' });
  });

  it('stores optional material recipe values without making guesses', () => {
    const profileSystem = toProductionProfileSystem(
      {
        ...completeValues(),
        glazingBeadHorizontalDeductionMm: '10',
        glazingBeadVerticalDeductionMm: '12',
        steelFrameDeductionMm: '30',
        steelSashDeductionMm: '25',
        mullionDeductionMm: '42',
        transomDeductionMm: '44',
        cuttingWastePercent: '7,5',
        screwCountPerWindow: '8',
      },
      'company-1',
      'system-1',
      null,
      '2026-08-03T00:00:00.000Z',
    );

    expect(profileSystem?.technicalValues.glazingBeadHorizontalDeductionMm?.value).toBe(10);
    expect(profileSystem?.technicalValues.cuttingWastePercent?.unit).toBe('PERCENT');
    expect(profileSystem?.technicalValues.cuttingWastePercent?.value).toBe(7.5);
    expect(profileSystem?.technicalValues.screwCountPerWindow?.unit).toBe('PIECE');

    const formValues = toProductionProfileFormValues(profileSystem!);
    expect(formValues.steelFrameDeductionMm).toBe('30');
    expect(formValues.screwCountPerWindow).toBe('8');
  });
});

function completeValues() {
  return {
    ...emptyProductionProfileFormValues,
    displayName: 'Test Profil Sistemi',
    brand: 'TEST-BRAND',
    seriesName: 'TEST-SERIES',
    version: '1.0.0',
    frameProfileCode: 'FRAME-001',
    stockLengthMm: '3000',
    horizontalFrameAdjustment: { operation: 'ADD' as const, valueMm: '6' },
    verticalFrameAdjustment: { operation: 'SUBTRACT' as const, valueMm: '4' },
    horizontalCutAngleDeg: '45',
    verticalCutAngleDeg: '45',
    sawKerfMm: '3',
    startTrimMm: '0',
    endTrimMm: '0',
    weldingAllowanceMode: 'ADD_TO_CUT_LENGTH' as const,
    weldingAllowanceMmPerEnd: '2',
    fixedGlassDeductionLeftMm: '82',
    fixedGlassDeductionRightMm: '82',
    fixedGlassDeductionTopMm: '82',
    fixedGlassDeductionBottomMm: '82',
    source: 'TEST-FICHE',
    verificationStatus: 'verified_catalog' as const,
    sourceManufacturer: 'TEST-BRAND',
    sourceCatalogName: 'TEST-FICHE',
    sourcePageNumber: '12',
    markVerified: true,
  };
}

function verifiedSystem(): ProductionProfileSystem {
  return {
    id: 'system-1',
    companyId: 'company-1',
    displayName: 'Test Profil Sistemi',
    brand: 'TEST-BRAND',
    seriesName: 'TEST-SERIES',
    version: '1.0.0',
    status: 'VERIFIED',
    verificationStatus: 'verified_catalog',
    sourceReferences: [
      {
        manufacturer: 'TEST-BRAND',
        catalogName: 'TEST-FICHE',
        pageNumber: '12',
      },
    ],
    profileCatalog: [],
    cuttingRules: [],
    frameProfileCode: 'FRAME-001',
    weldingAllowanceMode: 'ADD_TO_CUT_LENGTH',
    technicalValues: {
      stockLengthMm: tv(3000, 'MM'),
      horizontalFrameAdjustmentMm: tv(6, 'MM'),
      verticalFrameAdjustmentMm: tv(-4, 'MM'),
      horizontalCutAngleDeg: tv(45, 'DEGREE'),
      verticalCutAngleDeg: tv(45, 'DEGREE'),
      sawKerfMm: tv(3, 'MM'),
      startTrimMm: tv(0, 'MM'),
      endTrimMm: tv(0, 'MM'),
      weldingAllowanceMmPerEnd: tv(2, 'MM'),
      fixedGlassDeductionLeftMm: tv(82, 'MM'),
      fixedGlassDeductionRightMm: tv(82, 'MM'),
      fixedGlassDeductionTopMm: tv(82, 'MM'),
      fixedGlassDeductionBottomMm: tv(82, 'MM'),
    },
    createdAt: '2026-08-03T00:00:00.000Z',
    updatedAt: '2026-08-03T00:00:00.000Z',
  };
}

function tv(value: number, unit: ProductionProfileSystem['technicalValues']['stockLengthMm']['unit']) {
  return {
    value,
    unit,
    status: 'VERIFIED' as const,
    source: 'TEST-FICHE',
    verifiedAt: '2026-08-03T00:00:00.000Z',
  };
}
