import { PriceEstimateRates } from './calculateDesignPriceEstimate';
import { StockOptimizationResult } from '../../inventory/profileCutOptimization';

export type CurrencyCode = 'TRY' | 'EUR' | 'USD';

export type ProductionProfilePricingUnit = 'PER_METER' | 'PER_BAR';

export type ProductionProfilePricingMethod = 'USED_LENGTH' | 'REQUIRED_BARS';

export type ProductionProfilePriceStatus = 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';

export type ProductionProfilePricingSource = 'PROFILE_PRICE' | 'LEGACY_ESTIMATE';

export type ProductionProfilePricingStatus = 'EXACT' | 'PARTIAL' | 'ESTIMATE' | 'BLOCKED';

export type ProductionProfilePricingErrorCode =
  | 'OPTIMIZATION_BLOCKED'
  | 'MISSING_PROFILE_PRICE'
  | 'MISSING_SALE_PRICE'
  | 'MISSING_PURCHASE_PRICE'
  | 'MISSING_STOCK_LENGTH'
  | 'CURRENCY_MISMATCH'
  | 'UNSUPPORTED_PRICE_CONVERSION';

export type ProductionProfilePrice = {
  id: string;
  companyId: string;
  productionProfileSystemId: string;
  profileId?: string | null | undefined;
  color?: string | null | undefined;
  variant?: string | null | undefined;
  pricingUnit: ProductionProfilePricingUnit;
  purchasePrice?: number | null | undefined;
  salePrice?: number | null | undefined;
  currency: CurrencyCode;
  validFrom: string;
  validTo?: string | null | undefined;
  status: ProductionProfilePriceStatus;
  createdAt: string;
  updatedAt: string;
};

export type ProductionProfilePricingPolicy = {
  pricingMethod: ProductionProfilePricingMethod;
  billKerfLossToCustomer: boolean;
  markupPercent?: number | null | undefined;
};

export type ProductionProfilePriceTrace = {
  pricingSource: ProductionProfilePricingSource;
  pricingMethod: ProductionProfilePricingMethod;
  pricingUnit: ProductionProfilePricingUnit;
  unitPrice: number;
  purchaseUnitPrice?: number | undefined;
  saleUnitPrice?: number | undefined;
  billableQuantity: number;
  billableUnit: 'meter' | 'bar';
  subtotal: number;
  profileId: string;
  color?: string | null | undefined;
  variant?: string | null | undefined;
  priceId?: string | undefined;
  priceValidFrom?: string | undefined;
  priceValidTo?: string | null | undefined;
  currency: CurrencyCode;
  physicalCutLengthMm: number;
  physicalKerfLossMm: number;
  physicalWasteMm: number;
  requiredBars: number;
  snapshot: {
    priceId?: string | undefined;
    unitPrice: number;
    purchaseUnitPrice?: number | undefined;
    saleUnitPrice?: number | undefined;
    currency: CurrencyCode;
    pricingUnit: ProductionProfilePricingUnit;
    pricingMethod: ProductionProfilePricingMethod;
    billableQuantity: number;
    billableUnit: 'meter' | 'bar';
  };
};

export type ProductionProfilePricingIssue = {
  code: ProductionProfilePricingErrorCode;
  message: string;
  profileId?: string | undefined;
  color?: string | null | undefined;
  variant?: string | null | undefined;
};

export type ProfilePricingResult =
  | {
      status: 'EXACT' | 'ESTIMATE';
      profileId: string;
      color?: string | null | undefined;
      variant?: string | null | undefined;
      pricingSource: ProductionProfilePricingSource;
      pricingMethod: ProductionProfilePricingMethod;
      pricingUnit: ProductionProfilePricingUnit;
      purchaseUnitPrice?: number | undefined;
      saleUnitPrice: number;
      currency: CurrencyCode;
      billableQuantity: number;
      billableUnit: 'meter' | 'bar';
      materialCost?: number | undefined;
      materialSaleTotal: number;
      grossDifference?: number | undefined;
      physicalCutLengthMm: number;
      physicalKerfLossMm: number;
      physicalWasteMm: number;
      requiredBars: number;
      trace: ProductionProfilePriceTrace;
    }
  | {
      status: 'BLOCKED';
      profileId: string;
      color?: string | null | undefined;
      variant?: string | null | undefined;
      physicalCutLengthMm: number;
      physicalKerfLossMm: number;
      physicalWasteMm: number;
      requiredBars?: number | undefined;
      errors: ProductionProfilePricingIssue[];
    };

export type DesignProductionPricingResult = {
  status: ProductionProfilePricingStatus;
  currency?: CurrencyCode | undefined;
  profileResults: ProfilePricingResult[];
  profileMaterialCost?: number | undefined;
  profileSaleTotal?: number | undefined;
  grossDifference?: number | undefined;
  errors: ProductionProfilePricingIssue[];
};

export type CalculateProductionProfilePricingInput = {
  optimizationResults: StockOptimizationResult[];
  profilePrices: ProductionProfilePrice[];
  pricingPolicy: ProductionProfilePricingPolicy;
  pricingDate?: string | undefined;
  legacyRates?: Partial<PriceEstimateRates> | undefined;
};

export function calculateProductionProfilePricing(
  input: CalculateProductionProfilePricingInput,
): DesignProductionPricingResult {
  const results = input.optimizationResults.map((optimizationResult) =>
    calculateProfilePricing({
      optimizationResult,
      profilePrices: input.profilePrices,
      pricingPolicy: input.pricingPolicy,
      pricingDate: input.pricingDate ?? new Date().toISOString(),
      legacyRates: input.legacyRates,
    }),
  );
  const errors = results.flatMap((result) => (result.status === 'BLOCKED' ? result.errors : []));
  const pricedResults = results.filter(
    (result): result is Extract<ProfilePricingResult, { status: 'EXACT' | 'ESTIMATE' }> =>
      result.status === 'EXACT' || result.status === 'ESTIMATE',
  );
  const currencies = new Set(pricedResults.map((result) => result.currency));

  if (currencies.size > 1) {
    return {
      status: 'BLOCKED',
      profileResults: results,
      errors: [
        ...errors,
        {
          code: 'CURRENCY_MISMATCH',
          message: 'Farkli para birimlerindeki profil fiyatlari otomatik toplanamaz.',
        },
      ],
    };
  }

  const profileMaterialCost = optionalSum(pricedResults.map((result) => result.materialCost));
  const profileSaleTotal = pricedResults.reduce((sum, result) => sum + result.materialSaleTotal, 0);
  const grossDifference =
    profileMaterialCost === undefined ? undefined : roundMoney(profileSaleTotal - profileMaterialCost);
  const hasBlocked = results.some((result) => result.status === 'BLOCKED');
  const hasEstimate = results.some((result) => result.status === 'ESTIMATE');

  return {
    status: hasBlocked ? 'PARTIAL' : hasEstimate ? 'ESTIMATE' : 'EXACT',
    currency: pricedResults[0]?.currency,
    profileResults: results,
    profileMaterialCost,
    profileSaleTotal: roundMoney(profileSaleTotal),
    grossDifference,
    errors,
  };
}

export function calculateProfilePricing({
  optimizationResult,
  profilePrices,
  pricingPolicy,
  pricingDate = new Date().toISOString(),
  legacyRates,
}: {
  optimizationResult: StockOptimizationResult;
  profilePrices: ProductionProfilePrice[];
  pricingPolicy: ProductionProfilePricingPolicy;
  pricingDate?: string | undefined;
  legacyRates?: Partial<PriceEstimateRates> | undefined;
}): ProfilePricingResult {
  if (optimizationResult.status === 'BLOCKED') {
    return {
      status: 'BLOCKED',
      profileId: optimizationResult.profileId,
      color: optimizationResult.color,
      variant: optimizationResult.variant,
      physicalCutLengthMm: 0,
      physicalKerfLossMm: 0,
      physicalWasteMm: 0,
      errors: optimizationResult.issues.map((issue) => ({
        code: 'OPTIMIZATION_BLOCKED',
        message: issue.message,
        profileId: optimizationResult.profileId,
        color: optimizationResult.color,
        variant: optimizationResult.variant,
      })),
    };
  }

  const price = resolveProductionProfilePrice({
    profilePrices,
    profileId: optimizationResult.profileId,
    color: optimizationResult.color,
    variant: optimizationResult.variant,
    pricingDate,
  });

  if (!price) {
    return calculateLegacyProfilePricing(optimizationResult, pricingPolicy, legacyRates);
  }

  const saleUnitPrice = resolveSaleUnitPrice(price, pricingPolicy);
  if (saleUnitPrice === null) {
    return blockedPriceResult(optimizationResult, {
      code: 'MISSING_SALE_PRICE',
      message: 'Bu profil icin satis fiyati tanimlanmamis.',
    });
  }

  const billable = resolveBillableQuantity(optimizationResult, price.pricingUnit, pricingPolicy);
  if (!billable.ok) {
    return blockedPriceResult(optimizationResult, billable.issue);
  }

  const purchaseUnitPrice = price.purchasePrice ?? undefined;
  const materialCost =
    purchaseUnitPrice === undefined ? undefined : roundMoney(purchaseUnitPrice * billable.quantity);
  const materialSaleTotal = roundMoney(saleUnitPrice * billable.quantity);

  return {
    status: 'EXACT',
    profileId: optimizationResult.profileId,
    color: optimizationResult.color,
    variant: optimizationResult.variant,
    pricingSource: 'PROFILE_PRICE',
    pricingMethod: pricingPolicy.pricingMethod,
    pricingUnit: price.pricingUnit,
    purchaseUnitPrice,
    saleUnitPrice,
    currency: price.currency,
    billableQuantity: billable.quantity,
    billableUnit: billable.unit,
    materialCost,
    materialSaleTotal,
    grossDifference: materialCost === undefined ? undefined : roundMoney(materialSaleTotal - materialCost),
    physicalCutLengthMm: optimizationResult.totalCutLengthMm,
    physicalKerfLossMm: optimizationResult.totalKerfLossMm,
    physicalWasteMm: optimizationResult.totalWasteMm,
    requiredBars: optimizationResult.requiredBars,
    trace: createTrace({
      optimizationResult,
      pricingSource: 'PROFILE_PRICE',
      pricingMethod: pricingPolicy.pricingMethod,
      pricingUnit: price.pricingUnit,
      billableQuantity: billable.quantity,
      billableUnit: billable.unit,
      unitPrice: saleUnitPrice,
      purchaseUnitPrice,
      saleUnitPrice,
      price,
      subtotal: materialSaleTotal,
    }),
  };
}

export function resolveProductionProfilePrice({
  profilePrices,
  profileId,
  color,
  variant,
  pricingDate,
}: {
  profilePrices: ProductionProfilePrice[];
  profileId: string;
  color?: string | null | undefined;
  variant?: string | null | undefined;
  pricingDate: string;
}): ProductionProfilePrice | null {
  const candidates = profilePrices
    .filter((price) => price.status === 'ACTIVE')
    .filter((price) => price.profileId === profileId || price.productionProfileSystemId === profileId)
    .filter((price) => isPriceValidForDate(price, pricingDate))
    .sort((first, second) => priceSpecificity(second, color, variant) - priceSpecificity(first, color, variant));

  return candidates.find((candidate) => priceSpecificity(candidate, color, variant) >= 1) ?? null;
}

function calculateLegacyProfilePricing(
  optimizationResult: Extract<StockOptimizationResult, { status: 'COMPLETE' }>,
  pricingPolicy: ProductionProfilePricingPolicy,
  legacyRates?: Partial<PriceEstimateRates> | undefined,
): ProfilePricingResult {
  const meterPrice = legacyRates?.profileMeterPrice;
  if (typeof meterPrice !== 'number' || !Number.isFinite(meterPrice) || meterPrice <= 0) {
    return blockedPriceResult(optimizationResult, {
      code: 'MISSING_PROFILE_PRICE',
      message: 'Bu profil icin gercek fiyat kaydi bulunamadi.',
    });
  }

  const billable = resolveBillableQuantity(optimizationResult, 'PER_METER', pricingPolicy);
  if (!billable.ok) {
    return blockedPriceResult(optimizationResult, billable.issue);
  }

  const materialSaleTotal = roundMoney(meterPrice * billable.quantity);

  return {
    status: 'ESTIMATE',
    profileId: optimizationResult.profileId,
    color: optimizationResult.color,
    variant: optimizationResult.variant,
    pricingSource: 'LEGACY_ESTIMATE',
    pricingMethod: pricingPolicy.pricingMethod,
    pricingUnit: 'PER_METER',
    saleUnitPrice: meterPrice,
    currency: 'TRY',
    billableQuantity: billable.quantity,
    billableUnit: billable.unit,
    materialSaleTotal,
    physicalCutLengthMm: optimizationResult.totalCutLengthMm,
    physicalKerfLossMm: optimizationResult.totalKerfLossMm,
    physicalWasteMm: optimizationResult.totalWasteMm,
    requiredBars: optimizationResult.requiredBars,
    trace: createTrace({
      optimizationResult,
      pricingSource: 'LEGACY_ESTIMATE',
      pricingMethod: pricingPolicy.pricingMethod,
      pricingUnit: 'PER_METER',
      billableQuantity: billable.quantity,
      billableUnit: billable.unit,
      unitPrice: meterPrice,
      saleUnitPrice: meterPrice,
      subtotal: materialSaleTotal,
    }),
  };
}

function resolveSaleUnitPrice(
  price: ProductionProfilePrice,
  pricingPolicy: ProductionProfilePricingPolicy,
): number | null {
  if (typeof price.salePrice === 'number' && Number.isFinite(price.salePrice) && price.salePrice >= 0) {
    return price.salePrice;
  }

  if (
    typeof price.purchasePrice === 'number' &&
    Number.isFinite(price.purchasePrice) &&
    price.purchasePrice >= 0 &&
    typeof pricingPolicy.markupPercent === 'number' &&
    Number.isFinite(pricingPolicy.markupPercent) &&
    pricingPolicy.markupPercent >= 0
  ) {
    return roundMoney(price.purchasePrice * (1 + pricingPolicy.markupPercent / 100));
  }

  return null;
}

function resolveBillableQuantity(
  optimizationResult: Extract<StockOptimizationResult, { status: 'COMPLETE' }>,
  pricingUnit: ProductionProfilePricingUnit,
  pricingPolicy: ProductionProfilePricingPolicy,
):
  | { ok: true; quantity: number; unit: 'meter' | 'bar' }
  | { ok: false; issue: Omit<ProductionProfilePricingIssue, 'profileId' | 'color' | 'variant'> } {
  if (pricingPolicy.pricingMethod === 'REQUIRED_BARS') {
    if (pricingUnit === 'PER_BAR') {
      return { ok: true, quantity: optimizationResult.requiredBars, unit: 'bar' };
    }

    if (!Number.isFinite(optimizationResult.stockLengthMm) || optimizationResult.stockLengthMm <= 0) {
      return {
        ok: false,
        issue: {
          code: 'MISSING_STOCK_LENGTH',
          message: 'Cubuk uzerinden metre fiyatlandirmasi icin stok boyu gerekli.',
        },
      };
    }

    return {
      ok: true,
      quantity: roundQuantity((optimizationResult.requiredBars * optimizationResult.stockLengthMm) / 1000),
      unit: 'meter',
    };
  }

  if (pricingUnit === 'PER_BAR') {
    return {
      ok: false,
      issue: {
        code: 'UNSUPPORTED_PRICE_CONVERSION',
        message: 'Kullanilan metre hesabinda cubuk fiyatini otomatik metreye cevirmiyoruz.',
      },
    };
  }

  const billableMm =
    optimizationResult.totalCutLengthMm + (pricingPolicy.billKerfLossToCustomer ? optimizationResult.totalKerfLossMm : 0);

  return { ok: true, quantity: roundQuantity(billableMm / 1000), unit: 'meter' };
}

function blockedPriceResult(
  optimizationResult: Extract<StockOptimizationResult, { status: 'COMPLETE' }>,
  issue: Omit<ProductionProfilePricingIssue, 'profileId' | 'color' | 'variant'>,
): ProfilePricingResult {
  return {
    status: 'BLOCKED',
    profileId: optimizationResult.profileId,
    color: optimizationResult.color,
    variant: optimizationResult.variant,
    physicalCutLengthMm: optimizationResult.totalCutLengthMm,
    physicalKerfLossMm: optimizationResult.totalKerfLossMm,
    physicalWasteMm: optimizationResult.totalWasteMm,
    requiredBars: optimizationResult.requiredBars,
    errors: [
      {
        ...issue,
        profileId: optimizationResult.profileId,
        color: optimizationResult.color,
        variant: optimizationResult.variant,
      },
    ],
  };
}

function createTrace({
  optimizationResult,
  pricingSource,
  pricingMethod,
  pricingUnit,
  billableQuantity,
  billableUnit,
  unitPrice,
  purchaseUnitPrice,
  saleUnitPrice,
  price,
  subtotal,
}: {
  optimizationResult: Extract<StockOptimizationResult, { status: 'COMPLETE' }>;
  pricingSource: ProductionProfilePricingSource;
  pricingMethod: ProductionProfilePricingMethod;
  pricingUnit: ProductionProfilePricingUnit;
  billableQuantity: number;
  billableUnit: 'meter' | 'bar';
  unitPrice: number;
  purchaseUnitPrice?: number | undefined;
  saleUnitPrice?: number | undefined;
  price?: ProductionProfilePrice | undefined;
  subtotal: number;
}): ProductionProfilePriceTrace {
  return {
    pricingSource,
    pricingMethod,
    pricingUnit,
    unitPrice,
    purchaseUnitPrice,
    saleUnitPrice,
    billableQuantity,
    billableUnit,
    subtotal,
    profileId: optimizationResult.profileId,
    color: optimizationResult.color,
    variant: optimizationResult.variant,
    priceId: price?.id,
    priceValidFrom: price?.validFrom,
    priceValidTo: price?.validTo,
    currency: price?.currency ?? 'TRY',
    physicalCutLengthMm: optimizationResult.totalCutLengthMm,
    physicalKerfLossMm: optimizationResult.totalKerfLossMm,
    physicalWasteMm: optimizationResult.totalWasteMm,
    requiredBars: optimizationResult.requiredBars,
    snapshot: {
      priceId: price?.id,
      unitPrice,
      purchaseUnitPrice,
      saleUnitPrice,
      currency: price?.currency ?? 'TRY',
      pricingUnit,
      pricingMethod,
      billableQuantity,
      billableUnit,
    },
  };
}

function isPriceValidForDate(price: ProductionProfilePrice, pricingDate: string): boolean {
  const target = new Date(pricingDate).getTime();
  const validFrom = new Date(price.validFrom).getTime();
  const validTo = price.validTo ? new Date(price.validTo).getTime() : Number.POSITIVE_INFINITY;

  return Number.isFinite(target) && Number.isFinite(validFrom) && target >= validFrom && target <= validTo;
}

function priceSpecificity(
  price: ProductionProfilePrice,
  color?: string | null | undefined,
  variant?: string | null | undefined,
): number {
  if (price.variant && price.variant !== variant) {
    return -1;
  }

  if (price.color && price.color !== color) {
    return -1;
  }

  let score = 1;
  if (price.color && price.color === color) {
    score += 1;
  }

  if (price.variant && price.variant === variant) {
    score += 1;
  }

  return score;
}

function optionalSum(values: (number | undefined)[]): number | undefined {
  if (values.some((value) => value === undefined)) {
    return undefined;
  }

  return roundMoney(values.reduce<number>((sum, value) => sum + (value ?? 0), 0));
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function roundQuantity(value: number): number {
  return Math.round(value * 1000) / 1000;
}
