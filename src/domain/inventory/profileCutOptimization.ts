import { CalculatedCutResult, FrameCutPiece, KerfStrategy } from '../production-calculation/types';

export type ProfileCutForOptimization = {
  cutId: string;
  profileId: string;
  profileType?: string | undefined;
  color?: string | null | undefined;
  variant?: string | null | undefined;
  lengthMm: number;
  angleStartDeg?: number | null | undefined;
  angleEndDeg?: number | null | undefined;
  partLabel?: string | undefined;
};

export type OptimizedStockCut = {
  cutId: string;
  lengthMm: number;
  angleStartDeg?: number | null | undefined;
  angleEndDeg?: number | null | undefined;
  partLabel?: string | undefined;
};

export type StockOptimizationBar = {
  barIndex: number;
  cuts: OptimizedStockCut[];
  usedMaterialMm: number;
  kerfLossMm: number;
  remainingMm: number;
};

export type StockOptimizationIssueCode =
  | 'MISSING_STOCK_LENGTH'
  | 'MISSING_SAW_KERF'
  | 'KERF_STRATEGY_UNKNOWN'
  | 'CUT_LONGER_THAN_STOCK'
  | 'INVALID_CUT_LENGTH';

export type StockOptimizationIssue = {
  code: StockOptimizationIssueCode;
  message: string;
  cutId?: string | undefined;
};

export type StockOptimizationResult =
  | {
      status: 'COMPLETE';
      profileId: string;
      color?: string | null | undefined;
      variant?: string | null | undefined;
      stockLengthMm: number;
      sawKerfMm: number;
      kerfStrategy: KerfStrategy;
      bars: StockOptimizationBar[];
      totalBars: number;
      totalCutLengthMm: number;
      totalKerfLossMm: number;
      totalWasteMm: number;
      requiredBars: number;
    }
  | {
      status: 'BLOCKED';
      profileId: string;
      color?: string | null | undefined;
      variant?: string | null | undefined;
      issues: StockOptimizationIssue[];
    };

export type GroupedStockOptimizationResult = {
  status: 'COMPLETE' | 'PARTIAL' | 'BLOCKED';
  groups: StockOptimizationResult[];
};

export type OptimizeProfileCutsInput = {
  profileId: string;
  color?: string | null | undefined;
  variant?: string | null | undefined;
  stockLengthMm?: number | null | undefined;
  cuts: ProfileCutForOptimization[];
  sawKerfMm?: number | null | undefined;
  kerfStrategy?: KerfStrategy | null | undefined;
};

export function optimizeProfileCuts(input: OptimizeProfileCutsInput): StockOptimizationResult {
  const issues = validateOptimizationInput(input);
  if (issues.length > 0) {
    return {
      status: 'BLOCKED',
      profileId: input.profileId,
      color: input.color,
      variant: input.variant,
      issues,
    };
  }

  const stockLengthMm = input.stockLengthMm!;
  const sawKerfMm = input.sawKerfMm!;
  const kerfStrategy = input.kerfStrategy!;
  const cuts = [...input.cuts]
    .map((cut, originalIndex) => ({ cut, originalIndex }))
    .sort((first, second) => second.cut.lengthMm - first.cut.lengthMm || first.originalIndex - second.originalIndex);
  const bars: StockOptimizationBar[] = [];

  for (const { cut } of cuts) {
    let targetBar: StockOptimizationBar | null = null;
    let targetConsumption = 0;

    for (const bar of bars) {
      const consumption = getCutConsumptionForBar(bar.cuts.length, cut.lengthMm, sawKerfMm, kerfStrategy);
      if (bar.usedMaterialMm + consumption <= stockLengthMm) {
        targetBar = bar;
        targetConsumption = consumption;
        break;
      }
    }

    if (!targetBar) {
      targetBar = {
        barIndex: bars.length + 1,
        cuts: [],
        usedMaterialMm: 0,
        kerfLossMm: 0,
        remainingMm: stockLengthMm,
      };
      bars.push(targetBar);
      targetConsumption = getCutConsumptionForBar(0, cut.lengthMm, sawKerfMm, kerfStrategy);
    }

    const kerfForCut = targetConsumption - cut.lengthMm;
    targetBar.cuts.push({
      cutId: cut.cutId,
      lengthMm: cut.lengthMm,
      angleStartDeg: cut.angleStartDeg,
      angleEndDeg: cut.angleEndDeg,
      partLabel: cut.partLabel,
    });
    targetBar.usedMaterialMm += targetConsumption;
    targetBar.kerfLossMm += kerfForCut;
    targetBar.remainingMm = stockLengthMm - targetBar.usedMaterialMm;
  }

  const totalCutLengthMm = input.cuts.reduce((sum, cut) => sum + cut.lengthMm, 0);
  const totalKerfLossMm = bars.reduce((sum, bar) => sum + bar.kerfLossMm, 0);
  const totalWasteMm = bars.reduce((sum, bar) => sum + bar.remainingMm, 0);

  return {
    status: 'COMPLETE',
    profileId: input.profileId,
    color: input.color,
    variant: input.variant,
    stockLengthMm,
    sawKerfMm,
    kerfStrategy,
    bars,
    totalBars: bars.length,
    totalCutLengthMm,
    totalKerfLossMm,
    totalWasteMm,
    requiredBars: bars.length,
  };
}

export function optimizeGroupedProfileCuts(inputs: OptimizeProfileCutsInput[]): GroupedStockOptimizationResult {
  const groups = inputs.map(optimizeProfileCuts);
  const completeCount = groups.filter((group) => group.status === 'COMPLETE').length;

  return {
    status: completeCount === groups.length ? 'COMPLETE' : completeCount > 0 ? 'PARTIAL' : 'BLOCKED',
    groups,
  };
}

export function groupCutsByProfile(cuts: ProfileCutForOptimization[]): ProfileCutForOptimization[][] {
  const map = new Map<string, ProfileCutForOptimization[]>();

  cuts.forEach((cut) => {
    const key = [cut.profileId, cut.color ?? '', cut.variant ?? ''].join('|');
    const group = map.get(key) ?? [];
    group.push(cut);
    map.set(key, group);
  });

  return [...map.values()];
}

export function cutsFromCalculationResults(results: CalculatedCutResult[]): ProfileCutForOptimization[] {
  return results
    .filter((result): result is Extract<CalculatedCutResult, { status: 'SUCCESS' }> => result.status === 'SUCCESS')
    .map((result, index) => ({
      cutId: `${result.profileId ?? result.profileType}-${index}`,
      profileId: result.profileId ?? result.profileType,
      profileType: result.profileType,
      lengthMm: result.finalCutLengthMm,
      angleStartDeg: result.horizontalCutAngleDeg,
      angleEndDeg: result.verticalCutAngleDeg,
      partLabel: result.referenceContext,
    }));
}

export function cutsFromFramePieces(frameCuts: FrameCutPiece[]): ProfileCutForOptimization[] {
  return frameCuts.flatMap((piece, pieceIndex) => {
    const cutResult = piece.cutResult;
    if (cutResult?.status !== 'SUCCESS') {
      return [];
    }

    return Array.from({ length: piece.quantity }, (_, quantityIndex) => ({
      cutId: `${cutResult.profileId ?? cutResult.profileType}-${pieceIndex}-${quantityIndex}`,
      profileId: cutResult.profileId ?? cutResult.profileType,
      profileType: cutResult.profileType,
      lengthMm: cutResult.finalCutLengthMm,
      angleStartDeg: piece.angleStartDeg,
      angleEndDeg: piece.angleEndDeg,
      partLabel: getFramePiecePartLabel(piece, quantityIndex),
    }));
  });
}

function getFramePiecePartLabel(piece: FrameCutPiece, quantityIndex: number): string | undefined {
  const label = piece.calculationTrace.find((item) => item.label === 'Parca')?.value;
  if (typeof label === 'string') {
    if (piece.quantity === 2 && label.includes('Yan dik')) {
      return quantityIndex === 0 ? 'Sol yan dik kasa profili' : 'Sag yan dik kasa profili';
    }

    return piece.quantity > 1 ? `${label} ${quantityIndex + 1}` : label;
  }

  if (piece.orientation === 'HORIZONTAL') {
    return quantityIndex === 0 ? 'Ust yatay' : 'Alt yatay';
  }

  return quantityIndex === 0 ? 'Sol dikey' : 'Sag dikey';
}

function validateOptimizationInput(input: OptimizeProfileCutsInput): StockOptimizationIssue[] {
  const issues: StockOptimizationIssue[] = [];

  if (input.stockLengthMm === null || input.stockLengthMm === undefined || !Number.isFinite(input.stockLengthMm)) {
    issues.push({
      code: 'MISSING_STOCK_LENGTH',
      message: 'Bu profil icin cubuk boyu tanimlanmamis.',
    });
  } else if (input.stockLengthMm <= 0) {
    issues.push({
      code: 'MISSING_STOCK_LENGTH',
      message: 'Profil cubuk boyu 0 dan buyuk olmali.',
    });
  }

  if (input.sawKerfMm === null || input.sawKerfMm === undefined || !Number.isFinite(input.sawKerfMm)) {
    issues.push({
      code: 'MISSING_SAW_KERF',
      message: 'Testere bicak payi tanimlanmamis.',
    });
  } else if (input.sawKerfMm < 0) {
    issues.push({
      code: 'MISSING_SAW_KERF',
      message: 'Testere bicak payi negatif olamaz.',
    });
  }

  if (!input.kerfStrategy) {
    issues.push({
      code: 'KERF_STRATEGY_UNKNOWN',
      message: 'Testere payinin nasil uygulanacagi tanimlanmamis.',
    });
  }

  if (issues.length > 0 || !input.stockLengthMm) {
    return issues;
  }

  input.cuts.forEach((cut) => {
    if (!Number.isFinite(cut.lengthMm) || cut.lengthMm <= 0) {
      issues.push({
        code: 'INVALID_CUT_LENGTH',
        message: 'Kesim boyu gecersiz.',
        cutId: cut.cutId,
      });
      return;
    }

    if (cut.lengthMm > input.stockLengthMm!) {
      issues.push({
        code: 'CUT_LONGER_THAN_STOCK',
        message: 'Kesim parcasi profil cubuk boyundan uzun.',
        cutId: cut.cutId,
      });
    }
  });

  return issues;
}

function getCutConsumptionForBar(
  existingCutCount: number,
  cutLengthMm: number,
  sawKerfMm: number,
  strategy: KerfStrategy,
): number {
  if (strategy === 'PER_PIECE_CUT') {
    return cutLengthMm + sawKerfMm;
  }

  return cutLengthMm + (existingCutCount > 0 ? sawKerfMm : 0);
}
