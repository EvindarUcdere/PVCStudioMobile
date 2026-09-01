import { DesignPriceEstimate } from '../designs/pricing/calculateDesignPriceEstimate';
import { DesignMaterialSummary } from '../designs/measurement/calculateDesignMaterialSummary';
import {
  DesignProductionPricingResult,
  ProfilePricingResult,
} from '../designs/pricing/productionProfilePricing';
import { StockOptimizationResult } from '../inventory/profileCutOptimization';
import {
  CalculatedCutResult,
  FrameCutPiece,
  ProductionCalculationResult,
} from '../production-calculation/types';
import { ProductionSafetyResult } from '../production-calculation/productionSafety';
import {
  buildProductionMaterialSummary,
  ProductionMaterialSummary,
} from '../production-calculation/productionMaterialSummary';
import { StockAvailabilityResult } from '../inventory/realInventory';

export type PdfCalculationStatus = 'COMPLETE' | 'PARTIAL' | 'BLOCKED' | 'LEGACY';

export type WorkshopCutRow = {
  profileId?: string | null | undefined;
  stockCode?: string | undefined;
  manufacturerCode?: string | null | undefined;
  profileName: string;
  profileType: string;
  color?: string | null | undefined;
  variant?: string | null | undefined;
  cutLengthMm: number;
  quantity: number;
  horizontalAngle?: number | null | undefined;
  verticalAngle?: number | null | undefined;
  shapeLabel?: string | undefined;
  sourceModuleId?: string | undefined;
  sourceModuleLabel?: string | undefined;
  status: 'READY' | 'MISSING';
  ruleTrace?: string | undefined;
  weldingTrace?: string | undefined;
};

export type WorkshopProfileCutListRow = {
  stockCode: string;
  description: string;
  quantity: number;
  horizontalLengthMm?: number | undefined;
  verticalLengthMm?: number | undefined;
  angleLabel: string;
  positionNo: number;
  directionSymbol: string;
  directionLabel: string;
  profileType: string;
};

export type WorkshopStockPlanCut = number | {
  cutId?: string | undefined;
  lengthMm: number;
  angleStartDeg?: number | null | undefined;
  angleEndDeg?: number | null | undefined;
  angleLabel?: string | undefined;
  partLabel?: string | undefined;
};

export type WorkshopStockPlanBar = {
  barIndex: number;
  cuts: WorkshopStockPlanCut[];
  usedMaterialMm: number;
  kerfLossMm: number;
  remainingMm: number;
};

export type WorkshopStockPlan = {
  status: 'COMPLETE' | 'BLOCKED';
  profileId: string;
  color?: string | null | undefined;
  variant?: string | null | undefined;
  stockLengthMm?: number | undefined;
  sawKerfMm?: number | undefined;
  requiredBars?: number | undefined;
  totalCutLengthMm?: number | undefined;
  totalKerfLossMm?: number | undefined;
  totalRemainingMm?: number | undefined;
  bars: WorkshopStockPlanBar[];
  warnings: string[];
};

export type WorkshopPdfData = {
  calculationStatus: PdfCalculationStatus;
  statusLabel: string;
  generatedAt: string;
  materialSummary?: DesignMaterialSummary | undefined;
  cutRows: WorkshopCutRow[];
  profileCutListRows: WorkshopProfileCutListRow[];
  stockPlans: WorkshopStockPlan[];
  productionMaterialSummary?: ProductionMaterialSummary | undefined;
  stockAvailability?: StockAvailabilityResult[] | undefined;
  warnings: string[];
  productionSafety?: ProductionSafetyResult | undefined;
};

export type QuotePdfPricingLine = {
  label: string;
  amount?: number | undefined;
  currency?: string | undefined;
  status: 'EXACT' | 'ESTIMATE' | 'PARTIAL' | 'MISSING';
};

export type QuotePdfData = {
  pricingStatus: 'EXACT' | 'ESTIMATE' | 'PARTIAL' | 'BLOCKED';
  pricingSource: 'PROFILE_PRICE' | 'LEGACY_ESTIMATE' | 'MIXED';
  currency?: string | undefined;
  lines: QuotePdfPricingLine[];
  grandTotal?: number | undefined;
  warnings: string[];
};

export function buildWorkshopPdfData({
  productionResult,
  materialSummary,
  stockOptimizationResults = [],
  productionMaterialSummary,
  stockAvailability,
  productionSafety,
  generatedAt = new Date().toISOString(),
}: {
  productionResult?: ProductionCalculationResult | null | undefined;
  materialSummary?: DesignMaterialSummary | undefined;
  stockOptimizationResults?: StockOptimizationResult[] | undefined;
  productionMaterialSummary?: ProductionMaterialSummary | undefined;
  stockAvailability?: StockAvailabilityResult[] | undefined;
  productionSafety?: ProductionSafetyResult | undefined;
  generatedAt?: string | undefined;
}): WorkshopPdfData {
  if (!productionResult) {
    return {
      calculationStatus: 'LEGACY',
      statusLabel: 'Yaklasik uretim bilgisi',
      generatedAt,
      materialSummary,
      cutRows: [],
      profileCutListRows: [],
      stockPlans: [],
      productionMaterialSummary,
      stockAvailability,
      warnings: ['Bu PDF eski/legacy akisla olusturuldu; gercek kesim snapshot bulunmuyor.'],
      productionSafety,
    };
  }

  if (!productionResult.ok) {
    return {
      calculationStatus: 'BLOCKED',
      statusLabel: 'Uretim hesabi tamamlanamadi',
      generatedAt,
      materialSummary,
      cutRows: [],
      profileCutListRows: [],
      stockPlans: [],
      productionMaterialSummary,
      stockAvailability,
      warnings: [
        'URETIM ICIN KULLANMAYIN.',
        ...productionResult.issues.map((issue) => issue.message),
      ],
      productionSafety,
    };
  }

  const cutRows = mergeCutRows(productionResult.frameCuts.flatMap((piece) => cutRowsFromFramePiece(piece)));
  const profileCutListRows = productionResult.frameCuts.flatMap((piece) => cutListRowsFromFramePiece(piece));
  const stockPlans = stockOptimizationResults.map(stockPlanFromOptimization);
  const stockWarnings = stockPlans.flatMap((plan) => plan.warnings);
  const safetyWarnings = productionSafety?.issues.map((issue) => issue.message) ?? [];
  const calculationStatus =
    productionSafety?.status === 'BLOCKED'
      ? 'BLOCKED'
      : productionSafety?.status === 'WARNING'
        ? 'PARTIAL'
        : productionResult.overallStatus ?? 'COMPLETE';

  return {
    calculationStatus,
    statusLabel:
      productionSafety?.status === 'BLOCKED'
        ? 'Taslak - uretim icin kullanmayin'
        : productionSafety?.status === 'WARNING'
          ? 'Uretim oncesi kontrol gerekli'
          : calculationStatus === 'COMPLETE'
        ? 'Uretime hazir'
        : calculationStatus === 'PARTIAL'
          ? 'Eksik uretim bilgisi'
          : 'Uretim hesabi tamamlanamadi',
    generatedAt,
    materialSummary,
    cutRows,
    profileCutListRows,
    stockPlans,
    productionMaterialSummary:
      productionMaterialSummary ??
      buildProductionMaterialSummary({
        frameCuts: productionResult.frameCuts,
        cutResults: productionResult.cutResults,
      }),
    stockAvailability,
    warnings: [
      ...(productionSafety?.status === 'BLOCKED' ? ['TASLAKTIR - URETIM ICIN KULLANMAYIN.'] : []),
      ...safetyWarnings,
      ...stockWarnings,
    ],
    productionSafety,
  };
}

export function buildQuotePdfData({
  estimate,
  productionPricingResult,
}: {
  estimate: DesignPriceEstimate;
  productionPricingResult?: DesignProductionPricingResult | null | undefined;
}): QuotePdfData {
  if (!productionPricingResult) {
    return {
      pricingStatus: 'ESTIMATE',
      pricingSource: 'LEGACY_ESTIMATE',
      currency: 'TRY',
      grandTotal: estimate.total,
      warnings: ['Bu teklif yaklasik fiyat sistemiyle olusturuldu.'],
      lines: [
        { label: 'Profil tutari', amount: estimate.profileSubtotal, currency: 'TRY', status: 'ESTIMATE' },
        ...(estimate.glassSubtotal > 0
          ? ([{ label: 'Cam tutari', amount: estimate.glassSubtotal, currency: 'TRY', status: 'ESTIMATE' }] as const)
          : []),
        { label: 'Aksam/kayit', amount: estimate.hardwareSubtotal, currency: 'TRY', status: 'ESTIMATE' },
        { label: 'Hizmet payi', amount: estimate.serviceLaborSubtotal, currency: 'TRY', status: 'ESTIMATE' },
      ],
    };
  }

  const pricedProfileResults = productionPricingResult.profileResults.filter(
    (result): result is Extract<ProfilePricingResult, { status: 'EXACT' | 'ESTIMATE' }> =>
      result.status === 'EXACT' || result.status === 'ESTIMATE',
  );
  const hasExact = pricedProfileResults.some((result) => result.status === 'EXACT');
  const hasEstimate = pricedProfileResults.some((result) => result.status === 'ESTIMATE');
  const pricingSource = hasExact && hasEstimate ? 'MIXED' : hasExact ? 'PROFILE_PRICE' : 'LEGACY_ESTIMATE';
  const profileLineStatus =
    productionPricingResult.status === 'EXACT'
      ? 'EXACT'
      : productionPricingResult.status === 'ESTIMATE'
        ? 'ESTIMATE'
        : productionPricingResult.status === 'PARTIAL'
          ? 'PARTIAL'
          : 'MISSING';
  const warnings = productionPricingResult.errors.map((error) => error.message);
  const canUseProfileTotal =
    productionPricingResult.status === 'EXACT' || productionPricingResult.status === 'ESTIMATE';
  const legacyOtherUnitTotal =
    estimate.glassSubtotal + estimate.hardwareSubtotal + estimate.archSubtotal + estimate.serviceLaborSubtotal;
  const grandTotal =
    canUseProfileTotal && productionPricingResult.profileSaleTotal !== undefined
      ? roundMoney((productionPricingResult.profileSaleTotal + legacyOtherUnitTotal) * estimate.summary.quantity)
      : undefined;

  return {
    pricingStatus: productionPricingResult.status,
    pricingSource,
    currency: productionPricingResult.currency,
    grandTotal,
    warnings,
    lines: [
      {
        label: 'Profil satis tutari',
        amount: productionPricingResult.profileSaleTotal,
        currency: productionPricingResult.currency,
        status: profileLineStatus,
      },
      ...(estimate.glassSubtotal > 0
        ? ([{ label: 'Cam tutari', amount: estimate.glassSubtotal, currency: 'TRY', status: 'ESTIMATE' }] as const)
        : []),
      { label: 'Aksam/kayit', amount: estimate.hardwareSubtotal, currency: 'TRY', status: 'ESTIMATE' },
      { label: 'Kemer farki', amount: estimate.archSubtotal, currency: 'TRY', status: 'ESTIMATE' },
      { label: 'Hizmet payi', amount: estimate.serviceLaborSubtotal, currency: 'TRY', status: 'ESTIMATE' },
    ],
  };
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function cutListRowsFromFramePiece(piece: FrameCutPiece): WorkshopProfileCutListRow[] {
  const readyCut = piece.cutResult?.status === 'SUCCESS' ? piece.cutResult : null;
  const cutLengthMm = readyCut?.finalCutLengthMm ?? piece.cutLengthMm;
  const positionNo = 1;
  const angleLabel = formatCutAngleLabel(piece);
  const pieceLabel = piece.calculationTrace.find((item) => item.label === 'Parca')?.value;
  const base = {
    stockCode: piece.profileCode || readyCut?.profileId || '-',
    description: piece.profileCode || readyCut?.profileId || 'Profil',
    quantity: 1,
    angleLabel,
    positionNo,
    profileType: readyCut?.profileType ?? piece.cutResult?.profileType ?? 'CASE',
  };

  if (typeof pieceLabel === 'string') {
    if (piece.quantity > 1) {
      const labels = pieceLabel.includes('Yan dik')
        ? ['Sol yan dik kasa profili', 'Sag yan dik kasa profili']
        : Array.from({ length: piece.quantity }, (_, index) => `${pieceLabel} ${index + 1}`);

      return labels.map((label, index) => ({
        ...base,
        ...(piece.orientation === 'HORIZONTAL'
          ? { horizontalLengthMm: cutLengthMm, directionSymbol: '-' }
          : { verticalLengthMm: cutLengthMm, directionSymbol: index === 0 ? '[' : ']' }),
        directionLabel: label,
      }));
    }

    return [
      {
        ...base,
        ...(piece.orientation === 'HORIZONTAL'
          ? { horizontalLengthMm: cutLengthMm, directionSymbol: piece.shapeLabel ? '~' : '-' }
          : { verticalLengthMm: cutLengthMm, directionSymbol: pieceLabel.includes('Sol') ? '[' : ']' }),
        directionLabel: pieceLabel,
      },
    ];
  }

  if (piece.orientation === 'HORIZONTAL') {
    return [
      {
        ...base,
        horizontalLengthMm: cutLengthMm,
        directionSymbol: '-',
        directionLabel: 'Ust yatay',
      },
      {
        ...base,
        horizontalLengthMm: cutLengthMm,
        directionSymbol: '-',
        directionLabel: 'Alt yatay',
      },
    ];
  }

  return [
    {
      ...base,
      verticalLengthMm: cutLengthMm,
      directionSymbol: '[',
      directionLabel: 'Sol dikey',
    },
    {
      ...base,
      verticalLengthMm: cutLengthMm,
      directionSymbol: ']',
      directionLabel: 'Sag dikey',
    },
  ];
}

function cutRowsFromFramePiece(piece: FrameCutPiece): WorkshopCutRow[] {
  const cutResult = piece.cutResult;
  const readyCut = cutResult?.status === 'SUCCESS' ? cutResult : null;

  return [
    {
      profileId: readyCut?.profileId ?? cutResult?.profileId,
      stockCode: piece.profileCode,
      profileName: piece.profileCode,
      profileType: readyCut?.profileType ?? cutResult?.profileType ?? 'CASE',
      cutLengthMm: readyCut?.finalCutLengthMm ?? piece.cutLengthMm,
      quantity: piece.quantity,
      horizontalAngle: piece.angleStartDeg,
      verticalAngle: piece.angleEndDeg,
      shapeLabel: piece.shapeLabel,
      sourceModuleLabel:
        typeof piece.calculationTrace.find((item) => item.label === 'Parca')?.value === 'string'
          ? String(piece.calculationTrace.find((item) => item.label === 'Parca')?.value)
          : piece.orientation === 'HORIZONTAL'
            ? 'Yatay kasa'
            : 'Dikey kasa',
      status: readyCut ? 'READY' : 'MISSING',
      ruleTrace: readyCut ? formatRuleTrace(readyCut) : undefined,
      weldingTrace: readyCut ? formatWeldingTrace(readyCut) : undefined,
    },
  ];
}

function formatAngleValue(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '*';
  }

  return value.toLocaleString('tr-TR', { maximumFractionDigits: 1 });
}

function formatAnglePair(first: number | null | undefined, second: number | null | undefined): string {
  return `${formatAngleValue(first)} / ${formatAngleValue(second)}`;
}

function formatCutAngleLabel(piece: FrameCutPiece): string {
  if (piece.shapeLabel) {
    return piece.shapeLabel;
  }

  const pair = formatAnglePair(piece.angleStartDeg, piece.angleEndDeg);
  return piece.orientation === 'HORIZONTAL'
    ? `Sol ${pair.split(' / ')[0]} / Sag ${pair.split(' / ')[1]}`
    : `Alt ${pair.split(' / ')[0]} / Ust ${pair.split(' / ')[1]}`;
}

function mergeCutRows(rows: WorkshopCutRow[]): WorkshopCutRow[] {
  const map = new Map<string, WorkshopCutRow>();

  rows.forEach((row) => {
    const key = [
      row.profileId ?? '',
      row.stockCode ?? '',
      row.color ?? '',
      row.variant ?? '',
      row.cutLengthMm,
      row.horizontalAngle ?? '',
      row.verticalAngle ?? '',
      row.status,
    ].join('|');
    const existing = map.get(key);
    if (existing) {
      existing.quantity += row.quantity;
      return;
    }

    map.set(key, { ...row });
  });

  return [...map.values()];
}

function stockPlanFromOptimization(result: StockOptimizationResult): WorkshopStockPlan {
  if (result.status === 'BLOCKED') {
    return {
      status: 'BLOCKED',
      profileId: result.profileId,
      color: result.color,
      variant: result.variant,
      bars: [],
      warnings: [
        'Bu profil icin cubuk kesim plani olusturulamadi.',
        ...result.issues.map((issue) => issue.message),
      ],
    };
  }

  return {
    status: 'COMPLETE',
    profileId: result.profileId,
    color: result.color,
    variant: result.variant,
    stockLengthMm: result.stockLengthMm,
    sawKerfMm: result.sawKerfMm,
    requiredBars: result.requiredBars,
    totalCutLengthMm: result.totalCutLengthMm,
    totalKerfLossMm: result.totalKerfLossMm,
    totalRemainingMm: result.totalWasteMm,
    bars: result.bars.map((bar) => ({
      barIndex: bar.barIndex,
      cuts: bar.cuts.map((cut) => ({
        cutId: cut.cutId,
        lengthMm: cut.lengthMm,
        angleStartDeg: cut.angleStartDeg,
        angleEndDeg: cut.angleEndDeg,
        angleLabel: formatAnglePair(cut.angleStartDeg, cut.angleEndDeg),
        partLabel: cut.partLabel,
      })),
      usedMaterialMm: bar.usedMaterialMm,
      kerfLossMm: bar.kerfLossMm,
      remainingMm: bar.remainingMm,
    })),
    warnings: [],
  };
}

function formatRuleTrace(cutResult: Extract<CalculatedCutResult, { status: 'SUCCESS' }>): string {
  return `${cutResult.ruleTrace.ruleSource}: ${cutResult.ruleTrace.operation} ${cutResult.ruleTrace.valueMm} mm`;
}

function formatWeldingTrace(cutResult: Extract<CalculatedCutResult, { status: 'SUCCESS' }>): string {
  return `${cutResult.weldingAllowance.method}: ${cutResult.weldingAllowance.appliedTotalMm} mm`;
}
