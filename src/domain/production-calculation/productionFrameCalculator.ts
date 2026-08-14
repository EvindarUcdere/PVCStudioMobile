import {
  CalculatedCutResult,
  CalculationTraceItem,
  FixedGlassPiece,
  FrameCutPiece,
  ProductionCalculationInput,
  ProductionCalculationIssue,
  ProductionCalculationResult,
  ProductionRecipeReadiness,
  ProductionProfileSystem,
  ProfileSystemTechnicalValues,
  TechnicalValue,
} from './types';
import {
  calculateCutWithCompanyRule,
  createMissingCutRuleResult,
  getOverallCutStatus,
} from './cutCalculation';
import { resolveCompanyCutRule } from './ruleResolution';

export const productionCalculationEngineVersion = '0.1.0';

const requiredTechnicalValueKeys: (keyof ProfileSystemTechnicalValues)[] = [
  'stockLengthMm',
  'horizontalFrameAdjustmentMm',
  'verticalFrameAdjustmentMm',
  'horizontalCutAngleDeg',
  'verticalCutAngleDeg',
  'sawKerfMm',
  'startTrimMm',
  'endTrimMm',
];

export function calculateFixedOuterFrameProduction(
  input: ProductionCalculationInput,
  profileSystem: ProductionProfileSystem | null,
  now = new Date(),
): ProductionCalculationResult {
  const calculatedAt = now.toISOString();
  const baseFailure = {
    ok: false as const,
    calculationMode: input.calculationMode,
    designId: input.designId,
    engineVersion: productionCalculationEngineVersion,
    calculatedAt,
  };

  const inputIssues = validateInput(input);
  if (inputIssues.length > 0) {
    return { ...baseFailure, issues: inputIssues };
  }

  if (!profileSystem) {
    return {
      ...baseFailure,
      issues: [
        {
          code: 'PROFILE_SYSTEM_NOT_FOUND',
          message: 'Secilen profil sistemi bulunamadi.',
        },
      ],
    };
  }

  const profileIssues = validateProfileSystem(input, profileSystem);
  if (profileIssues.length > 0) {
    return { ...baseFailure, issues: profileIssues };
  }

  const horizontalCutResult = calculateFrameCutResult({
    profileSystem,
    referenceMeasurementMm: input.widthMm,
    orientation: 'HORIZONTAL',
  });
  const verticalCutResult = calculateFrameCutResult({
    profileSystem,
    referenceMeasurementMm: input.heightMm,
    orientation: 'VERTICAL',
  });
  const cutResults = [horizontalCutResult, verticalCutResult];
  const overallStatus = getOverallCutStatus(cutResults);

  if (overallStatus === 'BLOCKED') {
    return {
      ...baseFailure,
      issues: cutResults.flatMap((result) => (result.status === 'SUCCESS' ? [] : result.errors)),
    };
  }

  return {
    ok: true,
    calculationMode: input.calculationMode,
    designId: input.designId,
    engineVersion: productionCalculationEngineVersion,
    calculatedAt,
    profileSystemSnapshot: cloneProfileSystem(profileSystem),
    frameCuts: [
      createFrameCutPiece({
        orientation: 'HORIZONTAL',
        profileSystem,
        baseLengthMm: input.widthMm,
        adjustmentField: 'horizontalFrameAdjustmentMm',
        angleField: 'horizontalCutAngleDeg',
        cutResult: horizontalCutResult,
      }),
      createFrameCutPiece({
        orientation: 'VERTICAL',
        profileSystem,
        baseLengthMm: input.heightMm,
        adjustmentField: 'verticalFrameAdjustmentMm',
        angleField: 'verticalCutAngleDeg',
        cutResult: verticalCutResult,
      }),
    ],
    cutResults,
    overallStatus,
  };
}

export function calculateFixedGlassProduction(
  input: ProductionCalculationInput,
  profileSystem: ProductionProfileSystem | null,
  now = new Date(),
): ProductionCalculationResult {
  const frameResult = calculateFixedOuterFrameProduction(input, profileSystem, now);

  if (!frameResult.ok) {
    return frameResult;
  }

  const calculatedAt = now.toISOString();
  const baseFailure = {
    ok: false as const,
    calculationMode: input.calculationMode,
    designId: input.designId,
    engineVersion: productionCalculationEngineVersion,
    calculatedAt,
  };
  const glassIssues = validateFixedGlassRules(frameResult.profileSystemSnapshot);

  if (glassIssues.length > 0) {
    return { ...baseFailure, issues: glassIssues };
  }

  const fixedGlass = createFixedGlassPiece(input, frameResult.profileSystemSnapshot);
  if (fixedGlass.widthMm <= 0 || fixedGlass.heightMm <= 0) {
    return {
      ...baseFailure,
      issues: [
        {
          code: 'INVALID_GLASS_SIZE',
          message: 'Cam olcusu sifir veya negatif cikti. Cam kurallarini kontrol edin.',
        },
      ],
    };
  }

  return {
    ...frameResult,
    fixedGlass,
    materialRecipeReadiness: createMaterialRecipeReadiness(frameResult.profileSystemSnapshot),
  };
}

function validateInput(input: ProductionCalculationInput): ProductionCalculationIssue[] {
  const issues: ProductionCalculationIssue[] = [];

  if (!Number.isFinite(input.widthMm) || input.widthMm <= 0) {
    issues.push({
      code: 'INVALID_WIDTH',
      message: 'Genislik 0 dan buyuk bir mm degeri olmali.',
      field: 'widthMm',
    });
  }

  if (!Number.isFinite(input.heightMm) || input.heightMm <= 0) {
    issues.push({
      code: 'INVALID_HEIGHT',
      message: 'Yukseklik 0 dan buyuk bir mm degeri olmali.',
      field: 'heightMm',
    });
  }

  return issues;
}

function validateProfileSystem(
  input: ProductionCalculationInput,
  profileSystem: ProductionProfileSystem,
): ProductionCalculationIssue[] {
  const issues: ProductionCalculationIssue[] = [];

  if (profileSystem.status !== 'VERIFIED') {
    issues.push({
      code: 'PROFILE_SYSTEM_NOT_VERIFIED',
      message: 'Bu profil sistemi icin dogrulanmis uretim verileri eksik.',
    });
  }

  if (profileSystem.version !== input.profileSystemVersion) {
    issues.push({
      code: 'PROFILE_SYSTEM_VERSION_MISMATCH',
      message: 'Tasarimdaki profil sistemi surumu ile kayitli surum eslesmiyor.',
    });
  }

  if (!profileSystem.frameProfileCode.trim()) {
    issues.push({
      code: 'FRAME_PROFILE_NOT_FOUND',
      message: 'Kasa profil kodu girilmeden uretim kesim listesi olusturulamaz.',
      field: 'frameProfileCode',
    });
  }

  const requiredKeys =
    profileSystem.weldingAllowanceMode === 'ADD_TO_CUT_LENGTH'
      ? [...requiredTechnicalValueKeys, 'weldingAllowanceMmPerEnd' as const]
      : requiredTechnicalValueKeys;

  requiredKeys.forEach((key) => {
    const value = profileSystem.technicalValues[key];
    if (!isTechnicalValuePresent(value)) {
      issues.push({
        code: 'TECHNICAL_VALUE_MISSING',
        message: `${technicalValueLabels[key]} teknik degeri eksik.`,
        field: key,
      });
      return;
    }

    if (value.status !== 'VERIFIED') {
      issues.push({
        code: 'TECHNICAL_VALUE_NOT_VERIFIED',
        message: `${technicalValueLabels[key]} teknik degeri dogrulanmamis.`,
        field: key,
      });
    }
  });

  return issues;
}

function validateFixedGlassRules(profileSystem: ProductionProfileSystem): ProductionCalculationIssue[] {
  const issues: ProductionCalculationIssue[] = [];
  const requiredGlassKeys: (keyof ProfileSystemTechnicalValues)[] = [
    'fixedGlassDeductionLeftMm',
    'fixedGlassDeductionRightMm',
    'fixedGlassDeductionTopMm',
    'fixedGlassDeductionBottomMm',
  ];

  requiredGlassKeys.forEach((key) => {
    const value = profileSystem.technicalValues[key];

    if (!isTechnicalValuePresent(value)) {
      issues.push({
        code: 'TECHNICAL_VALUE_MISSING',
        message: `${technicalValueLabels[key]} teknik degeri eksik.`,
        field: key,
      });
      return;
    }

    if (value.status !== 'VERIFIED') {
      issues.push({
        code: 'TECHNICAL_VALUE_NOT_VERIFIED',
        message: `${technicalValueLabels[key]} teknik degeri dogrulanmamis.`,
        field: key,
      });
    }
  });

  return issues;
}

function isTechnicalValuePresent(value: TechnicalValue | undefined): value is TechnicalValue {
  return value !== undefined && Number.isFinite(value.value);
}

function calculateFrameCutResult({
  profileSystem,
  referenceMeasurementMm,
  orientation,
}: {
  profileSystem: ProductionProfileSystem;
  referenceMeasurementMm: number;
  orientation: FrameCutPiece['orientation'];
}): CalculatedCutResult {
  const referenceContext = 'OUTER_DIMENSION';
  const resolvedRule = resolveCompanyCutRule({
    companyId: profileSystem.companyId,
    productionProfileSystemId: profileSystem.id,
    resultProfileType: 'CASE',
    resultProfileId: profileSystem.catalogProfileId ?? profileSystem.id,
    referenceContext,
    companyRules: profileSystem.companyProductionRules,
  });

  if (resolvedRule.status === 'MISSING') {
    return createMissingCutRuleResult({
      profileType: 'CASE',
      profileId: profileSystem.catalogProfileId ?? profileSystem.id,
      referenceContext,
      referenceMeasurementMm,
      productionProfileSystemId: profileSystem.id,
    });
  }

  return calculateCutWithCompanyRule({
    productionProfileSystem: profileSystem,
    profileType: 'CASE',
    profileId: profileSystem.catalogProfileId ?? profileSystem.id,
    referenceContext,
    referenceMeasurementMm,
    rule: resolvedRule.rule,
    ruleSource: resolvedRule.source,
    weldedEndCount: getFrameWeldedEndCount(orientation),
    horizontalCutAngleDeg: profileSystem.productionOverrides?.horizontalCutAngleDeg ?? null,
    verticalCutAngleDeg: profileSystem.productionOverrides?.verticalCutAngleDeg ?? null,
  });
}

function createFrameCutPiece({
  orientation,
  profileSystem,
  baseLengthMm,
  adjustmentField,
  angleField,
  cutResult,
}: {
  orientation: FrameCutPiece['orientation'];
  profileSystem: ProductionProfileSystem;
  baseLengthMm: number;
  adjustmentField: 'horizontalFrameAdjustmentMm' | 'verticalFrameAdjustmentMm';
  angleField: 'horizontalCutAngleDeg' | 'verticalCutAngleDeg';
  cutResult: CalculatedCutResult;
}): FrameCutPiece {
  const angle = profileSystem.technicalValues[angleField];
  const trace: CalculationTraceItem[] = [
    {
      label: orientation === 'HORIZONTAL' ? 'Dis genislik' : 'Dis yukseklik',
      operation: 'INPUT',
      value: baseLengthMm,
      unit: 'MM',
    },
  ];

  if (cutResult.status === 'SUCCESS') {
    trace.push({
      label: 'Kesim hesabi',
      operation: cutResult.ruleTrace.operation,
      value: cutResult.ruleTrace.valueMm,
      unit: 'MM',
    });
    trace.push({
      label: 'Kaynak payi',
      operation: 'ADD',
      value: cutResult.weldingAllowanceAppliedMm,
      unit: 'MM',
    });
  } else {
    trace.push({
      label: 'Kesim hesabi',
      operation: 'CHECK',
      value: cutResult.status,
      unit: 'TEXT',
    });
  }

  trace.push({
    label: 'Kesim olcusu',
    operation: 'RESULT',
    value: cutResult.status === 'SUCCESS' ? cutResult.finalCutLengthMm : 'HESAPLANAMADI',
    unit: 'MM',
  });

  return {
    component: 'OUTER_FRAME',
    profileCode: profileSystem.frameProfileCode,
    reference: 'PRE_WELD_CUT_LENGTH',
    orientation,
    cutLengthMm: cutResult.status === 'SUCCESS' ? cutResult.finalCutLengthMm : 0,
    quantity: 2,
    angleStartDeg: angle.value,
    angleEndDeg: angle.value,
    calculationTrace: trace,
    cutResult,
  };
}

function getFrameWeldedEndCount(_orientation: FrameCutPiece['orientation']): number {
  return 2;
}

function createFixedGlassPiece(
  input: ProductionCalculationInput,
  profileSystem: ProductionProfileSystem,
): FixedGlassPiece {
  const left = profileSystem.technicalValues.fixedGlassDeductionLeftMm!;
  const right = profileSystem.technicalValues.fixedGlassDeductionRightMm!;
  const top = profileSystem.technicalValues.fixedGlassDeductionTopMm!;
  const bottom = profileSystem.technicalValues.fixedGlassDeductionBottomMm!;
  const widthMm = Math.round(input.widthMm - left.value - right.value);
  const heightMm = Math.round(input.heightMm - top.value - bottom.value);
  const calculationTrace: CalculationTraceItem[] = [
    {
      label: 'Dis genislik',
      operation: 'INPUT',
      value: input.widthMm,
      unit: 'MM',
      field: 'widthMm',
    },
    {
      label: technicalValueLabels.fixedGlassDeductionLeftMm,
      operation: 'SUBTRACT',
      value: left.value,
      unit: 'MM',
      field: 'fixedGlassDeductionLeftMm',
    },
    {
      label: technicalValueLabels.fixedGlassDeductionRightMm,
      operation: 'SUBTRACT',
      value: right.value,
      unit: 'MM',
      field: 'fixedGlassDeductionRightMm',
    },
    {
      label: 'Cam siparis eni',
      operation: 'RESULT',
      value: widthMm,
      unit: 'MM',
    },
    {
      label: 'Dis yukseklik',
      operation: 'INPUT',
      value: input.heightMm,
      unit: 'MM',
      field: 'heightMm',
    },
    {
      label: technicalValueLabels.fixedGlassDeductionTopMm,
      operation: 'SUBTRACT',
      value: top.value,
      unit: 'MM',
      field: 'fixedGlassDeductionTopMm',
    },
    {
      label: technicalValueLabels.fixedGlassDeductionBottomMm,
      operation: 'SUBTRACT',
      value: bottom.value,
      unit: 'MM',
      field: 'fixedGlassDeductionBottomMm',
    },
    {
      label: 'Cam siparis boyu',
      operation: 'RESULT',
      value: heightMm,
      unit: 'MM',
    },
  ];

  return {
    component: 'FIXED_GLASS',
    reference: 'GLASS_ORDER_SIZE',
    widthMm,
    heightMm,
    areaSquareMeters: Math.round(((widthMm * heightMm) / 1_000_000) * 1000) / 1000,
    quantity: 1,
    calculationTrace,
  };
}

function createMaterialRecipeReadiness(profileSystem: ProductionProfileSystem): ProductionRecipeReadiness {
  const recipeFields: (keyof ProfileSystemTechnicalValues)[] = [
    'glazingBeadHorizontalDeductionMm',
    'glazingBeadVerticalDeductionMm',
    'steelFrameDeductionMm',
    'steelSashDeductionMm',
    'mullionDeductionMm',
    'transomDeductionMm',
    'cuttingWastePercent',
    'screwCountPerWindow',
  ];

  const items = recipeFields.map((field) => {
    const value = profileSystem.technicalValues[field];

    if (!isTechnicalValuePresent(value)) {
      return {
        field,
        label: technicalValueLabels[field],
        status: 'MISSING' as const,
      };
    }

    if (value.status !== 'VERIFIED') {
      return {
        field,
        label: technicalValueLabels[field],
        status: 'DRAFT' as const,
        value: value.value,
        unit: value.unit,
      };
    }

    return {
      field,
      label: technicalValueLabels[field],
      status: 'READY' as const,
      value: value.value,
      unit: value.unit,
    };
  });

  const rules = profileSystem.cuttingRules ?? [];
  const hasVerifiedRules = rules.length > 0 && rules.every((rule) => rule.status === 'VERIFIED');
  const ok = items.every((item) => item.status === 'READY') && hasVerifiedRules;

  return {
    ok,
    message: ok
      ? 'Malzeme recetesi icin dogrulanmis teknik degerler ve kesim kurallari hazir.'
      : 'Malzeme recetesi icin eksik teknik deger veya dogrulanmamis kesim kurali var. Kesin kesim listesi uretilmez.',
    items,
    rules,
  };
}

function cloneProfileSystem(profileSystem: ProductionProfileSystem): ProductionProfileSystem {
  return JSON.parse(JSON.stringify(profileSystem)) as ProductionProfileSystem;
}

const technicalValueLabels: Record<keyof ProfileSystemTechnicalValues, string> = {
  stockLengthMm: 'Profil stok boyu',
  horizontalFrameAdjustmentMm: 'Yatay kasa ekleme/dusum',
  verticalFrameAdjustmentMm: 'Dikey kasa ekleme/dusum',
  horizontalCutAngleDeg: 'Yatay kesim acisi',
  verticalCutAngleDeg: 'Dikey kesim acisi',
  sawKerfMm: 'Testere bicak payi',
  startTrimMm: 'Baslangic kirpma payi',
  endTrimMm: 'Bitis kirpma payi',
  weldingAllowanceMmPerEnd: 'Her uc kaynak payi',
  fixedGlassDeductionLeftMm: 'Sabit cam sol dusum',
  fixedGlassDeductionRightMm: 'Sabit cam sag dusum',
  fixedGlassDeductionTopMm: 'Sabit cam ust dusum',
  fixedGlassDeductionBottomMm: 'Sabit cam alt dusum',
  glazingBeadHorizontalDeductionMm: 'Cam citasi yatay dusum',
  glazingBeadVerticalDeductionMm: 'Cam citasi dikey dusum',
  steelFrameDeductionMm: 'Kasa destek saci dusumu',
  steelSashDeductionMm: 'Kanat destek saci dusumu',
  mullionDeductionMm: 'Dikey orta kayit dusumu',
  transomDeductionMm: 'Yatay kayit dusumu',
  cuttingWastePercent: 'Kesim fire orani',
  screwCountPerWindow: 'Pencere basi vida adedi',
  sectionWidthMm: 'Kesit genisligi',
  sectionHeightMm: 'Kesit yuksekligi',
  wallThicknessMm: 'Et kalinligi',
  materialThicknessMm: 'Malzeme kalinligi',
  weightKgPerMeter: 'Metre agirligi',
  glassMinMm: 'Minimum cam kalinligi',
  glassMaxMm: 'Maksimum cam kalinligi',
};
