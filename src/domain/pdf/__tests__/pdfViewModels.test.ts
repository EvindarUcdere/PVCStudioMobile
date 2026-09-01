import { describe, expect, it } from 'vitest';

import { buildQuotePdfData, buildWorkshopPdfData } from '../pdfViewModels';
import { calculateDesignPriceEstimate } from '../../designs/pricing/calculateDesignPriceEstimate';
import { createEmptyDesignProject } from '../../designs/factories/createEmptyDesignProject';
import { DesignProductionPricingResult } from '../../designs/pricing/productionProfilePricing';
import { StockOptimizationResult } from '../../inventory/profileCutOptimization';
import { FrameCutPiece, ProductionCalculationResult } from '../../production-calculation/types';

describe('pdfViewModels', () => {
  it('uses finalCutLengthMm as the workshop cut row length', () => {
    const data = buildWorkshopPdfData({
      productionResult: productionResult({ finalCutLengthMm: 1442 }),
    });

    expect(data.cutRows[0]).toMatchObject({
      cutLengthMm: 1442,
      quantity: 2,
    });
    expect(data.cutRows[0]?.ruleTrace).toContain('64');
  });

  it('keeps kerf out of cut row and shows it in stock plan', () => {
    const data = buildWorkshopPdfData({
      productionResult: productionResult({ finalCutLengthMm: 1436 }),
      stockOptimizationResults: [optimizationResult({ totalCutLengthMm: 1436, totalKerfLossMm: 5 })],
    });

    expect(data.cutRows[0]?.cutLengthMm).toBe(1436);
    expect(data.stockPlans[0]).toMatchObject({
      requiredBars: 1,
      totalKerfLossMm: 5,
    });
  });

  it('shows required bars from optimizer result', () => {
    const data = buildWorkshopPdfData({
      productionResult: productionResult(),
      stockOptimizationResults: [optimizationResult({ requiredBars: 3 })],
    });

    expect(data.stockPlans[0]?.requiredBars).toBe(3);
  });

  it('builds workshop profile cut list rows with direction symbols and horizontal/vertical columns', () => {
    const data = buildWorkshopPdfData({
      productionResult: productionResult({ finalCutLengthMm: 1442 }),
    });

    expect(data.profileCutListRows).toEqual([
      expect.objectContaining({
        directionLabel: 'Ust yatay',
        directionSymbol: '-',
        horizontalLengthMm: 1442,
        positionNo: 1,
      }),
      expect.objectContaining({
        directionLabel: 'Alt yatay',
        directionSymbol: '-',
        horizontalLengthMm: 1442,
      }),
    ]);
  });

  it('keeps labeled sloped frame cuts as separate workshop rows', () => {
    const topCut = frameCut({
      orientation: 'HORIZONTAL',
      cutLengthMm: 1282,
      angleStartDeg: 66,
      angleEndDeg: 24,
      calculationTrace: [{ label: 'Parca', operation: 'INPUT', value: 'Ust egimli kasa profili (21 derece egim)', unit: 'TEXT' }],
    });
    const shortSideCut = frameCut({
      orientation: 'VERTICAL',
      cutLengthMm: 1350,
      calculationTrace: [{ label: 'Parca', operation: 'INPUT', value: 'Sag kisa dik kasa profili', unit: 'TEXT' }],
    });
    const data = buildWorkshopPdfData({
      productionResult: productionResult({ frameCuts: [topCut, shortSideCut] }),
    });

    expect(data.profileCutListRows).toEqual([
      expect.objectContaining({
        directionLabel: 'Ust egimli kasa profili (21 derece egim)',
        horizontalLengthMm: 1282,
        angleLabel: 'Sol 66 / Sag 24',
      }),
      expect.objectContaining({
        directionLabel: 'Sag kisa dik kasa profili',
        verticalLengthMm: 1350,
      }),
    ]);
  });

  it('keeps part and angle labels in stock bar plans', () => {
    const topCut = frameCut({
      orientation: 'HORIZONTAL',
      cutLengthMm: 1282,
      angleStartDeg: 66,
      angleEndDeg: 24,
      calculationTrace: [{ label: 'Parca', operation: 'INPUT', value: 'Ust egimli kasa profili (21 derece egim)', unit: 'TEXT' }],
    });
    const data = buildWorkshopPdfData({
      productionResult: productionResult({ frameCuts: [topCut] }),
      stockOptimizationResults: [
        {
          status: 'COMPLETE',
          profileId: 'FRAME-001',
          stockLengthMm: 6000,
          sawKerfMm: 3,
          kerfStrategy: 'PER_PIECE_CUT',
          bars: [
            {
              barIndex: 1,
              cuts: [{ cutId: 'top-1', lengthMm: 1282, angleStartDeg: 66, angleEndDeg: 24, partLabel: 'Ust egimli kasa profili (21 derece egim)' }],
              usedMaterialMm: 1285,
              kerfLossMm: 3,
              remainingMm: 4715,
            },
          ],
          totalBars: 1,
          totalCutLengthMm: 1282,
          totalKerfLossMm: 3,
          totalWasteMm: 4715,
          requiredBars: 1,
        },
      ],
    });

    expect(data.stockPlans[0]?.bars[0]?.cuts[0]).toEqual(expect.objectContaining({
      lengthMm: 1282,
      angleLabel: '66 / 24',
      partLabel: 'Ust egimli kasa profili (21 derece egim)',
    }));
  });

  it('shows arched frame cuts as curved profile rows instead of 45 degree straight cuts', () => {
    const archCut = frameCut({
      orientation: 'HORIZONTAL',
      cutLengthMm: 1710,
      shapeLabel: 'Kavisli bukum',
      calculationTrace: [{ label: 'Parca', operation: 'INPUT', value: 'Ust kemer kasa profili (kavisli 620 mm)', unit: 'TEXT' }],
    });
    const sideCut = frameCut({
      orientation: 'VERTICAL',
      cutLengthMm: 1280,
      quantity: 2,
      calculationTrace: [{ label: 'Parca', operation: 'INPUT', value: 'Yan dik kasa profili', unit: 'TEXT' }],
    });
    const data = buildWorkshopPdfData({
      productionResult: productionResult({ frameCuts: [archCut, sideCut] }),
    });

    expect(data.profileCutListRows).toEqual([
      expect.objectContaining({
        directionLabel: 'Ust kemer kasa profili (kavisli 620 mm)',
        directionSymbol: '~',
        horizontalLengthMm: 1710,
        angleLabel: 'Kavisli bukum',
      }),
      expect.objectContaining({
        directionLabel: 'Sol yan dik kasa profili',
        verticalLengthMm: 1280,
      }),
      expect.objectContaining({
        directionLabel: 'Sag yan dik kasa profili',
        verticalLengthMm: 1280,
      }),
    ]);
  });

  it('marks blocked production result with do not use warning', () => {
    const data = buildWorkshopPdfData({
      productionResult: {
        ok: false,
        calculationMode: 'PRODUCTION',
        designId: 'design-1',
        engineVersion: 'test',
        calculatedAt: '2026-08-14T00:00:00.000Z',
        issues: [{ code: 'MISSING_CUT_RULE', message: 'Kesim kurali eksik.' }],
      },
    });

    expect(data.calculationStatus).toBe('BLOCKED');
    expect(data.warnings[0]).toBe('URETIM ICIN KULLANMAYIN.');
  });

  it('includes production material summary for workshop pdf data', () => {
    const data = buildWorkshopPdfData({
      productionResult: productionResult({ finalCutLengthMm: 1442 }),
    });

    expect(data.productionMaterialSummary?.profileRows[0]).toMatchObject({
      stockCode: 'FRAME-001',
      cutLengthMm: 1442,
      quantity: 2,
    });
  });

  it('uses ready profile pricing total in quote view model', () => {
    const estimate = calculateDesignPriceEstimate(createEmptyDesignProject({ name: 'PDF', width: 1200, height: 1400 }));
    const data = buildQuotePdfData({
      estimate,
      productionPricingResult: pricingResult({ profileSaleTotal: 2400, status: 'EXACT' }),
    });

    expect(data.pricingStatus).toBe('EXACT');
    expect(data.lines[0]).toMatchObject({
      amount: 2400,
      currency: 'TRY',
      status: 'EXACT',
    });
  });

  it('builds quote grand total from prepared profile pricing plus existing non-profile estimate parts', () => {
    const estimate = calculateDesignPriceEstimate(createEmptyDesignProject({
      name: 'PDF',
      width: 1200,
      height: 1400,
      quantity: 2,
    }));
    const data = buildQuotePdfData({
      estimate,
      productionPricingResult: pricingResult({ profileSaleTotal: 2400, status: 'EXACT' }),
    });
    const expectedUnitTotal =
      2400 +
      estimate.glassSubtotal +
      estimate.hardwareSubtotal +
      estimate.archSubtotal +
      estimate.serviceLaborSubtotal;

    expect(data.grandTotal).toBe(Math.round(expectedUnitTotal * estimate.summary.quantity * 100) / 100);
  });

  it('does not invent quote grand total when profile pricing is partial', () => {
    const estimate = calculateDesignPriceEstimate(createEmptyDesignProject({ name: 'PDF', width: 1200, height: 1400 }));
    const data = buildQuotePdfData({
      estimate,
      productionPricingResult: pricingResult({
        status: 'PARTIAL',
        profileSaleTotal: 0,
        errors: [{ code: 'MISSING_PROFILE_PRICE', message: 'Profil fiyati eksik.' }],
      }),
    });

    expect(data.grandTotal).toBeUndefined();
  });

  it('does not invent a grand total when profile price is missing', () => {
    const estimate = calculateDesignPriceEstimate(createEmptyDesignProject({ name: 'PDF', width: 1200, height: 1400 }));
    const data = buildQuotePdfData({
      estimate,
      productionPricingResult: pricingResult({
        status: 'PARTIAL',
        profileSaleTotal: 0,
        errors: [{ code: 'MISSING_PROFILE_PRICE', message: 'Profil fiyati eksik.' }],
      }),
    });

    expect(data.grandTotal).toBeUndefined();
    expect(data.warnings).toContain('Profil fiyati eksik.');
  });
});

function productionResult(overrides: { finalCutLengthMm?: number; frameCuts?: FrameCutPiece[] } = {}): ProductionCalculationResult {
  const finalCutLengthMm = overrides.finalCutLengthMm ?? 1442;

  return {
    ok: true,
    calculationMode: 'PRODUCTION',
    designId: 'design-1',
    engineVersion: 'test',
    calculatedAt: '2026-08-14T00:00:00.000Z',
    profileSystemSnapshot: {} as never,
    overallStatus: 'COMPLETE',
    fixedGlass: undefined,
    cutResults: [],
    frameCuts: overrides.frameCuts ?? [
      {
        component: 'OUTER_FRAME',
        profileCode: 'FRAME-001',
        reference: 'PRE_WELD_CUT_LENGTH',
        orientation: 'HORIZONTAL',
        cutLengthMm: finalCutLengthMm,
        quantity: 2,
        angleStartDeg: 45,
        angleEndDeg: 45,
        calculationTrace: [],
        cutResult: {
          status: 'SUCCESS',
          profileId: 'profile-a',
          profileType: 'CASE',
          referenceContext: 'OUTER_DIMENSION',
          referenceMeasurementMm: 1500,
          baseCutLengthMm: 1436,
          weldingAllowanceAppliedMm: 6,
          finalCutLengthMm,
          ruleTrace: {
            ruleId: 'rule-1',
            ruleSource: 'COMPANY',
            referenceContext: 'OUTER_DIMENSION',
            operation: 'SUBTRACT',
            valueMm: 64,
          },
          weldingAllowance: {
            method: 'ADD_TO_CUT',
            scope: 'PER_PIECE_TOTAL',
            valueMm: 6,
            appliedTotalMm: 6,
          },
          snapshot: {
            profileId: 'profile-a',
            ruleId: 'rule-1',
            operation: 'SUBTRACT',
            ruleValueMm: 64,
            referenceMeasurementMm: 1500,
            baseCutLengthMm: 1436,
            weldingMethod: 'ADD_TO_CUT',
            weldingScope: 'PER_PIECE_TOTAL',
            weldingValueMm: 6,
            finalCutLengthMm,
          },
        },
      },
    ],
  };
}

function frameCut(overrides: Partial<FrameCutPiece> = {}): FrameCutPiece {
  return {
    component: 'OUTER_FRAME',
    profileCode: 'FRAME-001',
    reference: 'PRE_WELD_CUT_LENGTH',
    orientation: 'HORIZONTAL',
    cutLengthMm: 1200,
    quantity: 1,
    angleStartDeg: 45,
    angleEndDeg: 45,
    calculationTrace: [],
    ...overrides,
  };
}

function optimizationResult(
  overrides: Partial<Extract<StockOptimizationResult, { status: 'COMPLETE' }>> = {},
): StockOptimizationResult {
  return {
    status: 'COMPLETE',
    profileId: 'profile-a',
    color: null,
    variant: null,
    stockLengthMm: 6000,
    sawKerfMm: 5,
    kerfStrategy: 'PER_PIECE_CUT',
    bars: [
      {
        barIndex: 1,
        cuts: [{ cutId: 'cut-1', lengthMm: 1436 }],
        usedMaterialMm: 1441,
        kerfLossMm: 5,
        remainingMm: 4559,
      },
    ],
    totalBars: 1,
    totalCutLengthMm: 1436,
    totalKerfLossMm: 5,
    totalWasteMm: 4559,
    requiredBars: 1,
    ...overrides,
  };
}

function pricingResult(overrides: Partial<DesignProductionPricingResult> = {}): DesignProductionPricingResult {
  return {
    status: 'EXACT',
    currency: 'TRY',
    profileResults: [],
    profileMaterialCost: 2000,
    profileSaleTotal: 2400,
    grossDifference: 400,
    errors: [],
    ...overrides,
  };
}
