import { describe, expect, it } from 'vitest';

import {
  calculateProductionProfilePricing,
  ProductionProfilePrice,
  ProductionProfilePricingPolicy,
} from '../productionProfilePricing';
import { StockOptimizationResult } from '../../../inventory/profileCutOptimization';

describe('productionProfilePricing', () => {
  it('prices per meter with used final cut lengths without kerf by default', () => {
    const result = calculateProductionProfilePricing({
      optimizationResults: [completeOptimization({ totalCutLengthMm: 10_000, totalKerfLossMm: 150 })],
      profilePrices: [price({ pricingUnit: 'PER_METER', salePrice: 100 })],
      pricingPolicy: policy({ pricingMethod: 'USED_LENGTH', billKerfLossToCustomer: false }),
    });

    expect(result.status).toBe('EXACT');
    expect(result.profileSaleTotal).toBe(1000);
    expect(result.profileResults[0]).toMatchObject({
      billableQuantity: 10,
      billableUnit: 'meter',
      materialSaleTotal: 1000,
    });
  });

  it('can explicitly bill physical kerf loss for used length pricing', () => {
    const result = calculateProductionProfilePricing({
      optimizationResults: [completeOptimization({ totalCutLengthMm: 10_000, totalKerfLossMm: 150 })],
      profilePrices: [price({ pricingUnit: 'PER_METER', salePrice: 100 })],
      pricingPolicy: policy({ pricingMethod: 'USED_LENGTH', billKerfLossToCustomer: true }),
    });

    expect(result.profileResults[0]).toMatchObject({
      billableQuantity: 10.15,
      materialSaleTotal: 1015,
    });
  });

  it('prices per bar with required bars', () => {
    const result = calculateProductionProfilePricing({
      optimizationResults: [completeOptimization({ requiredBars: 3 })],
      profilePrices: [price({ pricingUnit: 'PER_BAR', salePrice: 1200 })],
      pricingPolicy: policy({ pricingMethod: 'REQUIRED_BARS' }),
    });

    expect(result.profileSaleTotal).toBe(3600);
    expect(result.profileResults[0]).toMatchObject({
      billableQuantity: 3,
      billableUnit: 'bar',
    });
  });

  it('uses stock length when required bars are billed with a meter price', () => {
    const result = calculateProductionProfilePricing({
      optimizationResults: [completeOptimization({ requiredBars: 2, stockLengthMm: 6000 })],
      profilePrices: [price({ pricingUnit: 'PER_METER', salePrice: 100 })],
      pricingPolicy: policy({ pricingMethod: 'REQUIRED_BARS' }),
    });

    expect(result.profileSaleTotal).toBe(1200);
    expect(result.profileResults[0]).toMatchObject({
      billableQuantity: 12,
      billableUnit: 'meter',
    });
  });

  it('does not silently convert bar price to used length pricing', () => {
    const result = calculateProductionProfilePricing({
      optimizationResults: [completeOptimization()],
      profilePrices: [price({ pricingUnit: 'PER_BAR', salePrice: 1200 })],
      pricingPolicy: policy({ pricingMethod: 'USED_LENGTH' }),
    });

    expect(result.status).toBe('PARTIAL');
    expect(result.errors[0]).toMatchObject({ code: 'UNSUPPORTED_PRICE_CONVERSION' });
  });

  it('returns missing profile price instead of zero', () => {
    const result = calculateProductionProfilePricing({
      optimizationResults: [completeOptimization()],
      profilePrices: [],
      pricingPolicy: policy(),
    });

    expect(result.status).toBe('PARTIAL');
    expect(result.profileSaleTotal).toBe(0);
    expect(result.errors[0]).toMatchObject({ code: 'MISSING_PROFILE_PRICE' });
  });

  it('separates purchase cost from sale total', () => {
    const result = calculateProductionProfilePricing({
      optimizationResults: [completeOptimization({ totalCutLengthMm: 10_000 })],
      profilePrices: [price({ pricingUnit: 'PER_METER', purchasePrice: 80, salePrice: 100 })],
      pricingPolicy: policy(),
    });

    expect(result.profileMaterialCost).toBe(800);
    expect(result.profileSaleTotal).toBe(1000);
    expect(result.grossDifference).toBe(200);
  });

  it('uses markup only when sale price is missing and purchase price exists', () => {
    const result = calculateProductionProfilePricing({
      optimizationResults: [completeOptimization({ totalCutLengthMm: 10_000 })],
      profilePrices: [price({ pricingUnit: 'PER_METER', purchasePrice: 80, salePrice: null })],
      pricingPolicy: policy({ markupPercent: 25 }),
    });

    expect(result.profileSaleTotal).toBe(1000);
    expect(result.profileResults[0]).toMatchObject({ saleUnitPrice: 100 });
  });

  it('selects color specific price before profile default', () => {
    const result = calculateProductionProfilePricing({
      optimizationResults: [completeOptimization({ color: 'anthracite', totalCutLengthMm: 10_000 })],
      profilePrices: [
        price({ id: 'white', salePrice: 100 }),
        price({ id: 'anthracite', color: 'anthracite', salePrice: 140 }),
      ],
      pricingPolicy: policy(),
    });

    expect(result.profileSaleTotal).toBe(1400);
    expect(result.profileResults[0]).toMatchObject({ saleUnitPrice: 140 });
  });

  it('selects variant specific price before color price', () => {
    const result = calculateProductionProfilePricing({
      optimizationResults: [
        completeOptimization({ color: 'anthracite', variant: 'laminated', totalCutLengthMm: 10_000 }),
      ],
      profilePrices: [
        price({ id: 'anthracite', color: 'anthracite', salePrice: 140 }),
        price({ id: 'laminated', color: 'anthracite', variant: 'laminated', salePrice: 160 }),
      ],
      pricingPolicy: policy(),
    });

    expect(result.profileSaleTotal).toBe(1600);
    expect(result.profileResults[0]).toMatchObject({ saleUnitPrice: 160 });
  });

  it('falls back to legacy estimate as estimate status when requested', () => {
    const result = calculateProductionProfilePricing({
      optimizationResults: [completeOptimization({ totalCutLengthMm: 10_000 })],
      profilePrices: [],
      pricingPolicy: policy(),
      legacyRates: { profileMeterPrice: 90 },
    });

    expect(result.status).toBe('ESTIMATE');
    expect(result.profileSaleTotal).toBe(900);
    expect(result.profileResults[0]).toMatchObject({
      status: 'ESTIMATE',
      pricingSource: 'LEGACY_ESTIMATE',
    });
  });

  it('does not double charge physical waste for required bar pricing', () => {
    const result = calculateProductionProfilePricing({
      optimizationResults: [
        completeOptimization({
          requiredBars: 2,
          stockLengthMm: 6000,
          totalCutLengthMm: 8400,
          totalWasteMm: 3600,
        }),
      ],
      profilePrices: [price({ pricingUnit: 'PER_BAR', salePrice: 1200 })],
      pricingPolicy: policy({ pricingMethod: 'REQUIRED_BARS', billKerfLossToCustomer: true }),
    });

    expect(result.profileSaleTotal).toBe(2400);
    expect(result.profileResults[0]).toMatchObject({
      physicalWasteMm: 3600,
      materialSaleTotal: 2400,
    });
  });

  it('keeps price snapshot in the trace', () => {
    const todayPrice = price({ id: 'today', salePrice: 100 });
    const tomorrowPrice = price({ id: 'tomorrow', salePrice: 120, validFrom: '2026-08-15T00:00:00.000Z' });
    const result = calculateProductionProfilePricing({
      optimizationResults: [completeOptimization({ totalCutLengthMm: 10_000 })],
      profilePrices: [todayPrice, tomorrowPrice],
      pricingPolicy: policy(),
      pricingDate: '2026-08-14T10:00:00.000Z',
    });

    expect(result.profileSaleTotal).toBe(1000);
    const profileResult = result.profileResults[0];
    expect(profileResult?.status === 'EXACT' ? profileResult.trace.snapshot : null).toMatchObject({
      priceId: 'today',
      unitPrice: 100,
      pricingUnit: 'PER_METER',
      pricingMethod: 'USED_LENGTH',
      billableQuantity: 10,
    });
  });

  it('blocks automatic total when currencies differ', () => {
    const result = calculateProductionProfilePricing({
      optimizationResults: [completeOptimization({ profileId: 'a' }), completeOptimization({ profileId: 'b' })],
      profilePrices: [
        price({ profileId: 'a', currency: 'TRY', salePrice: 100 }),
        price({ profileId: 'b', currency: 'EUR', salePrice: 100 }),
      ],
      pricingPolicy: policy(),
    });

    expect(result.status).toBe('BLOCKED');
    expect(result.errors[0]).toMatchObject({ code: 'CURRENCY_MISMATCH' });
  });
});

function completeOptimization(
  overrides: Partial<Extract<StockOptimizationResult, { status: 'COMPLETE' }>> = {},
): Extract<StockOptimizationResult, { status: 'COMPLETE' }> {
  return {
    status: 'COMPLETE',
    profileId: 'profile-a',
    color: null,
    variant: null,
    stockLengthMm: 6000,
    sawKerfMm: 5,
    kerfStrategy: 'PER_PIECE_CUT',
    bars: [],
    totalBars: 2,
    totalCutLengthMm: 8400,
    totalKerfLossMm: 30,
    totalWasteMm: 3570,
    requiredBars: 2,
    ...overrides,
  };
}

function price(overrides: Partial<ProductionProfilePrice> = {}): ProductionProfilePrice {
  return {
    id: 'price-1',
    companyId: 'company-1',
    productionProfileSystemId: 'profile-a',
    profileId: 'profile-a',
    color: null,
    variant: null,
    pricingUnit: 'PER_METER',
    purchasePrice: null,
    salePrice: 100,
    currency: 'TRY',
    validFrom: '2026-08-01T00:00:00.000Z',
    validTo: null,
    status: 'ACTIVE',
    createdAt: '2026-08-01T00:00:00.000Z',
    updatedAt: '2026-08-01T00:00:00.000Z',
    ...overrides,
  };
}

function policy(overrides: Partial<ProductionProfilePricingPolicy> = {}): ProductionProfilePricingPolicy {
  return {
    pricingMethod: 'USED_LENGTH',
    billKerfLossToCustomer: false,
    markupPercent: null,
    ...overrides,
  };
}
