import { describe, expect, it } from 'vitest';

import { createEmptyDesignProject } from '../../designs/factories/createEmptyDesignProject';
import { calculateDesignPriceEstimate } from '../../designs/pricing/calculateDesignPriceEstimate';
import {
  calculateProductionProfilePricing,
  ProductionProfilePrice,
} from '../../designs/pricing/productionProfilePricing';
import {
  cutsFromFramePieces,
  groupCutsByProfile,
  optimizeGroupedProfileCuts,
  OptimizeProfileCutsInput,
} from '../../inventory/profileCutOptimization';
import { buildQuotePdfData, buildWorkshopPdfData } from '../../pdf/pdfViewModels';
import { calculateFixedGlassProduction } from '../productionFrameCalculator';
import { evaluateProductionSafety } from '../productionSafety';
import {
  CalculatedCutResult,
  FrameCutPiece,
  ProductionCalculationInput,
  ProductionProfileSystem,
  ProfileSystemTechnicalValues,
  TechnicalValue,
} from '../types';

type ValidationStatus = 'PASS' | 'PASS_WITH_WARNINGS' | 'FAIL' | 'NOT_ENOUGH_DATA';

type CutValidationRow = {
  piece: string;
  expectedMm: number;
  actualMm: number;
  differenceMm: number;
  status: 'PASS' | 'INVESTIGATE';
  trace: string;
};

type ValidationScenarioResult = {
  scenarioId: string;
  validationDesignId: string;
  cutValidation: CutValidationRow[];
  glassValidation: {
    expected: { widthMm: number; heightMm: number } | 'NOT_PROVIDED';
    actual: { widthMm: number; heightMm: number } | 'NOT_COMPARABLE';
    status: 'VALIDATED' | 'MISMATCH' | 'NOT_COMPARABLE';
  };
  reinforcementValidation: 'NOT_IMPLEMENTED';
  stockValidation: {
    expectedRequiredBars: number | 'NOT_PROVIDED';
    actualRequiredBars: number | 'NOT_COMPARABLE';
    status: 'PASS' | 'INVESTIGATE' | 'NOT_COMPARABLE';
  };
  pricingValidation: {
    expectedProfileSaleTotal: number | 'NOT_PROVIDED';
    actualProfileSaleTotal: number | 'NOT_COMPARABLE';
    status: 'PASS' | 'INVESTIGATE' | 'NOT_COMPARABLE';
  };
  pdfValidation: {
    workshopPdfStatus: string;
    quotePricingStatus: string;
  };
  angleValidation: CutValidationRow[];
  safetyGate: {
    status: string;
    canCreateProductionPdf: boolean;
  };
  overallStatus: ValidationStatus;
  blockers: string[];
  warnings: string[];
};

describe('production end-to-end validation fixture', () => {
  it('validates the fixed single glass production chain with exact expected values', () => {
    const input: ProductionCalculationInput = {
      calculationMode: 'PRODUCTION',
      designId: 'validation-design-fixed-001',
      widthMm: 1200,
      heightMm: 1500,
      profileSystemId: 'validation-system-001',
      profileSystemVersion: '1.0.0',
    };
    const profileSystem = createValidationProfileSystem();
    const productionResult = calculateFixedGlassProduction(input, profileSystem, new Date('2026-08-14T00:00:00.000Z'));

    expect(productionResult.ok).toBe(true);
    if (!productionResult.ok) {
      throw new Error('Expected validation production result to be successful.');
    }

    const optimizationResults = optimizeGroupedProfileCuts(createOptimizationInputs(profileSystem, productionResult.frameCuts)).groups;
    const pricing = calculateProductionProfilePricing({
      optimizationResults,
      profilePrices: [profilePrice()],
      pricingPolicy: {
        pricingMethod: 'USED_LENGTH',
        billKerfLossToCustomer: false,
        markupPercent: null,
      },
      pricingDate: '2026-08-14T00:00:00.000Z',
    });
    const safety = evaluateProductionSafety({ productionResult, stockOptimizationResults: optimizationResults });
    const design = {
      ...createEmptyDesignProject({ name: 'Validation Fixed', width: 1200, height: 1500 }),
      id: input.designId,
    };
    const estimate = calculateDesignPriceEstimate(design);
    const workshopPdfData = buildWorkshopPdfData({
      productionResult,
      materialSummary: estimate.summary,
      stockOptimizationResults: optimizationResults,
      productionSafety: safety,
      generatedAt: '2026-08-14T00:00:00.000Z',
    });
    const quotePdfData = buildQuotePdfData({ estimate, productionPricingResult: pricing });
    const validation = buildValidationScenarioResult({
      productionResult,
      expectedCuts: [
        { piece: 'Kasa yatay', expectedMm: 1140 },
        { piece: 'Kasa dikey', expectedMm: 1440 },
      ],
      expectedGlass: { widthMm: 1036, heightMm: 1336 },
      expectedRequiredBars: 2,
      expectedProfileSaleTotal: 516,
      actualRequiredBars: optimizationResults[0]?.status === 'COMPLETE' ? optimizationResults[0].requiredBars : 'NOT_COMPARABLE',
      actualProfileSaleTotal: pricing.profileSaleTotal ?? 'NOT_COMPARABLE',
      workshopPdfStatus: workshopPdfData.calculationStatus,
      quotePricingStatus: quotePdfData.pricingStatus,
      safetyStatus: safety.status,
      canCreateProductionPdf: safety.canCreateProductionPdf,
    });

    expect(validation.overallStatus).toBe('PASS_WITH_WARNINGS');
    expect(validation.cutValidation).toEqual([
      expect.objectContaining({ piece: 'Kasa yatay', expectedMm: 1140, actualMm: 1140, differenceMm: 0, status: 'PASS' }),
      expect.objectContaining({ piece: 'Kasa dikey', expectedMm: 1440, actualMm: 1440, differenceMm: 0, status: 'PASS' }),
    ]);
    expect(validation.glassValidation).toMatchObject({
      expected: { widthMm: 1036, heightMm: 1336 },
      actual: { widthMm: 1036, heightMm: 1336 },
      status: 'VALIDATED',
    });
    expect(validation.stockValidation).toMatchObject({
      expectedRequiredBars: 2,
      actualRequiredBars: 2,
      status: 'PASS',
    });
    expect(validation.pricingValidation).toMatchObject({
      expectedProfileSaleTotal: 516,
      actualProfileSaleTotal: 516,
      status: 'PASS',
    });
    expect(validation.safetyGate).toEqual({
      status: 'SAFE',
      canCreateProductionPdf: true,
    });
    expect(validation.warnings).toContain('FIELD_DATA_NOT_PROVIDED');
    expect(validation.warnings).toContain('REINFORCEMENT_NOT_IMPLEMENTED');
    expect(validation.blockers).toHaveLength(0);
  });

  it('reports not enough data when real workshop expected cuts are not provided', () => {
    const result = buildValidationScenarioResult({
      productionResult: null,
      expectedCuts: 'NOT_PROVIDED',
      expectedGlass: 'NOT_PROVIDED',
      expectedRequiredBars: 'NOT_PROVIDED',
      expectedProfileSaleTotal: 'NOT_PROVIDED',
      actualRequiredBars: 'NOT_COMPARABLE',
      actualProfileSaleTotal: 'NOT_COMPARABLE',
      workshopPdfStatus: 'LEGACY',
      quotePricingStatus: 'ESTIMATE',
      safetyStatus: 'BLOCKED',
      canCreateProductionPdf: false,
    });

    expect(result.overallStatus).toBe('NOT_ENOUGH_DATA');
    expect(result.blockers).toContain('REAL_CUT_LIST_NOT_PROVIDED');
  });
});

function buildValidationScenarioResult({
  productionResult,
  expectedCuts,
  expectedGlass,
  expectedRequiredBars,
  expectedProfileSaleTotal,
  actualRequiredBars,
  actualProfileSaleTotal,
  workshopPdfStatus,
  quotePricingStatus,
  safetyStatus,
  canCreateProductionPdf,
}: {
  productionResult: Extract<ReturnType<typeof calculateFixedGlassProduction>, { ok: true }> | null;
  expectedCuts: { piece: string; expectedMm: number }[] | 'NOT_PROVIDED';
  expectedGlass: { widthMm: number; heightMm: number } | 'NOT_PROVIDED';
  expectedRequiredBars: number | 'NOT_PROVIDED';
  expectedProfileSaleTotal: number | 'NOT_PROVIDED';
  actualRequiredBars: number | 'NOT_COMPARABLE';
  actualProfileSaleTotal: number | 'NOT_COMPARABLE';
  workshopPdfStatus: string;
  quotePricingStatus: string;
  safetyStatus: string;
  canCreateProductionPdf: boolean;
}): ValidationScenarioResult {
  const blockers: string[] = [];
  const warnings = ['FIELD_DATA_NOT_PROVIDED', 'REINFORCEMENT_NOT_IMPLEMENTED'];

  if (expectedCuts === 'NOT_PROVIDED') {
    blockers.push('REAL_CUT_LIST_NOT_PROVIDED');
  }

  const cutValidation =
    productionResult && expectedCuts !== 'NOT_PROVIDED'
      ? compareCuts(productionResult.cutResults ?? [], expectedCuts)
      : [];

  cutValidation
    .filter((row) => row.status === 'INVESTIGATE')
    .forEach((row) => blockers.push(`CUT_MISMATCH:${row.piece}`));

  const glassValidation = compareGlass(productionResult, expectedGlass);
  if (glassValidation.status === 'MISMATCH') {
    blockers.push('GLASS_MISMATCH');
  }

  const stockValidation =
    expectedRequiredBars === 'NOT_PROVIDED' || actualRequiredBars === 'NOT_COMPARABLE'
      ? { expectedRequiredBars, actualRequiredBars, status: 'NOT_COMPARABLE' as const }
      : {
          expectedRequiredBars,
          actualRequiredBars,
          status: expectedRequiredBars === actualRequiredBars ? 'PASS' as const : 'INVESTIGATE' as const,
        };
  if (stockValidation.status === 'INVESTIGATE') {
    blockers.push('STOCK_REQUIRED_BARS_MISMATCH');
  }

  const pricingValidation =
    expectedProfileSaleTotal === 'NOT_PROVIDED' || actualProfileSaleTotal === 'NOT_COMPARABLE'
      ? { expectedProfileSaleTotal, actualProfileSaleTotal, status: 'NOT_COMPARABLE' as const }
      : {
          expectedProfileSaleTotal,
          actualProfileSaleTotal,
          status: expectedProfileSaleTotal === actualProfileSaleTotal ? 'PASS' as const : 'INVESTIGATE' as const,
        };
  if (pricingValidation.status === 'INVESTIGATE') {
    blockers.push('PROFILE_PRICE_MISMATCH');
  }

  if (!canCreateProductionPdf) {
    blockers.push('UNSAFE_PDF_GENERATION');
  }

  const overallStatus =
    blockers.includes('REAL_CUT_LIST_NOT_PROVIDED')
      ? 'NOT_ENOUGH_DATA'
      : blockers.length > 0
        ? 'FAIL'
        : warnings.length > 0
          ? 'PASS_WITH_WARNINGS'
          : 'PASS';

  return {
    scenarioId: 'validation-scenario-fixed-001',
    validationDesignId: 'validation-design-fixed-001',
    cutValidation,
    angleValidation: cutValidation,
    glassValidation,
    reinforcementValidation: 'NOT_IMPLEMENTED',
    stockValidation,
    pricingValidation,
    pdfValidation: {
      workshopPdfStatus,
      quotePricingStatus,
    },
    safetyGate: {
      status: safetyStatus,
      canCreateProductionPdf,
    },
    overallStatus,
    blockers,
    warnings,
  };
}

function compareCuts(
  cutResults: CalculatedCutResult[],
  expectedCuts: { piece: string; expectedMm: number }[],
): CutValidationRow[] {
  const successfulCuts = cutResults.filter(
    (result): result is Extract<CalculatedCutResult, { status: 'SUCCESS' }> => result.status === 'SUCCESS',
  );

  return expectedCuts.map((expected, index) => {
    const actual = successfulCuts[index];
    const actualMm = actual?.finalCutLengthMm ?? Number.NaN;
    const differenceMm = actualMm - expected.expectedMm;

    return {
      piece: expected.piece,
      expectedMm: expected.expectedMm,
      actualMm,
      differenceMm,
      status: differenceMm === 0 ? 'PASS' : 'INVESTIGATE',
      trace: actual ? formatCutTrace(actual) : 'NO_ACTUAL_CUT',
    };
  });
}

function compareGlass(
  productionResult: Extract<ReturnType<typeof calculateFixedGlassProduction>, { ok: true }> | null,
  expectedGlass: { widthMm: number; heightMm: number } | 'NOT_PROVIDED',
): ValidationScenarioResult['glassValidation'] {
  if (expectedGlass === 'NOT_PROVIDED' || !productionResult?.fixedGlass) {
    return {
      expected: expectedGlass,
      actual: productionResult?.fixedGlass
        ? { widthMm: productionResult.fixedGlass.widthMm, heightMm: productionResult.fixedGlass.heightMm }
        : 'NOT_COMPARABLE',
      status: 'NOT_COMPARABLE',
    };
  }

  const actual = {
    widthMm: productionResult.fixedGlass.widthMm,
    heightMm: productionResult.fixedGlass.heightMm,
  };

  return {
    expected: expectedGlass,
    actual,
    status: expectedGlass.widthMm === actual.widthMm && expectedGlass.heightMm === actual.heightMm
      ? 'VALIDATED'
      : 'MISMATCH',
  };
}

function formatCutTrace(cut: Extract<CalculatedCutResult, { status: 'SUCCESS' }>): string {
  return [
    `Reference:${cut.referenceMeasurementMm}`,
    `Rule:${cut.ruleTrace.operation} ${cut.ruleTrace.valueMm}`,
    `Base:${cut.baseCutLengthMm}`,
    `Welding:+${cut.weldingAllowanceAppliedMm}`,
    `Final:${cut.finalCutLengthMm}`,
  ].join(' | ');
}

function createOptimizationInputs(
  profileSystem: ProductionProfileSystem,
  frameCuts: FrameCutPiece[],
): OptimizeProfileCutsInput[] {
  return groupCutsByProfile(cutsFromFramePieces(frameCuts)).map((group) => ({
    profileId: group[0]?.profileId ?? profileSystem.id,
    color: group[0]?.color ?? profileSystem.color ?? null,
    variant: group[0]?.variant ?? null,
    stockLengthMm: profileSystem.productionOverrides?.stockLengthMm ?? profileSystem.technicalValues.stockLengthMm.value,
    sawKerfMm: profileSystem.productionOverrides?.sawKerfMm ?? profileSystem.technicalValues.sawKerfMm.value,
    kerfStrategy: profileSystem.productionOverrides?.kerfStrategy ?? null,
    cuts: group,
  }));
}

function createValidationProfileSystem(): ProductionProfileSystem {
  return {
    id: 'validation-system-001',
    companyId: 'VALIDATION-COMPANY',
    catalogProfileId: null,
    displayName: 'Validation Fixed Frame 70',
    brand: 'ANON-WORKSHOP',
    seriesName: 'FIXED-VALIDATION',
    version: '1.0.0',
    status: 'VERIFIED',
    verificationStatus: 'measured',
    sourceReferences: [
      {
        manufacturer: 'ANON-WORKSHOP',
        catalogName: 'ANON-VALIDATION-FIXTURE',
        note: 'Synthetic regression fixture; real workshop cut list not provided.',
      },
    ],
    profileCatalog: [],
    frameProfileCode: 'FRAME-VALIDATION-70',
    weldingAllowanceMode: 'ADD_TO_CUT_LENGTH',
    productionOverrides: {
      weldingAllowanceMethod: 'ADD_TO_CUT',
      weldingAllowanceMm: 4,
      weldingAllowanceScope: 'PER_PIECE_TOTAL',
      sawKerfMm: 3,
      kerfStrategy: 'PER_PIECE_CUT',
      stockLengthMm: 3000,
      horizontalCutAngleDeg: 45,
      verticalCutAngleDeg: 45,
    },
    companyProductionRules: [
      {
        id: 'validation-rule-case',
        companyId: 'VALIDATION-COMPANY',
        productionProfileSystemId: 'validation-system-001',
        ruleType: 'CUT',
        resultProfileType: 'CASE',
        resultProfileId: null,
        referenceContext: 'OUTER_DIMENSION',
        operation: 'SUBTRACT',
        valueMm: 64,
        sourceType: 'WORKSHOP_VERIFIED',
        verificationStatus: 'VERIFIED',
        verifiedAt: '2026-08-14T00:00:00.000Z',
        verifiedByUserId: 'validation',
        status: 'ACTIVE',
        createdAt: '2026-08-14T00:00:00.000Z',
        updatedAt: '2026-08-14T00:00:00.000Z',
      },
    ],
    technicalValues: technicalValues(),
    cuttingRules: [],
    createdAt: '2026-08-14T00:00:00.000Z',
    updatedAt: '2026-08-14T00:00:00.000Z',
  };
}

function technicalValues(): ProfileSystemTechnicalValues {
  return {
    stockLengthMm: tv(3000, 'MM'),
    horizontalFrameAdjustmentMm: tv(0, 'MM'),
    verticalFrameAdjustmentMm: tv(0, 'MM'),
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
  };
}

function tv(value: number, unit: TechnicalValue['unit']): TechnicalValue {
  return {
    value,
    unit,
    status: 'VERIFIED',
    source: 'ANON-VALIDATION-FIXTURE',
    verifiedAt: '2026-08-14T00:00:00.000Z',
  };
}

function profilePrice(): ProductionProfilePrice {
  return {
    id: 'validation-price-1',
    companyId: 'VALIDATION-COMPANY',
    productionProfileSystemId: 'validation-system-001',
    profileId: 'validation-system-001',
    color: null,
    variant: null,
    pricingUnit: 'PER_METER',
    purchasePrice: null,
    salePrice: 100,
    currency: 'TRY',
    validFrom: '2026-08-01T00:00:00.000Z',
    validTo: null,
    status: 'ACTIVE',
    createdAt: '2026-08-14T00:00:00.000Z',
    updatedAt: '2026-08-14T00:00:00.000Z',
  };
}
