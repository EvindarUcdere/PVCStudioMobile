import { DesignProject } from '../designs/entities/DesignProject';
import { OpeningType } from '../designs/enums/OpeningType';
import { calculateDesignLayout } from '../designs/layout/calculateDesignLayout';
import { PanelBounds, SplitBounds } from '../designs/layout/layoutTypes';
import { calculateArcLength, calculateCircularArchYAtX } from '../designs/utils/archGeometry';
import {
  getArchHeight,
  getSlopedHighSide,
  getSlopedShoulderRatio,
  isArchTopFrame,
  isSlopedTopFrame,
} from '../designs/utils/frameShape';
import { isGlasslessProductionDesign } from '../designs/utils/designProductType';
import {
  calculateCutWithCompanyRule,
  createMissingCutRuleResult,
  getOverallCutStatus,
} from './cutCalculation';
import { calculateGlassForOpenings, CompanyGlazingRule, GlazingCalculationResult, GlazingOpening } from './glazingCalculation';
import {
  calculateReinforcementsForCuts,
  ReinforcementCalculationResult,
  SourcePvcCutForReinforcement,
} from './reinforcementCalculation';
import { resolveCompanyCutRule } from './ruleResolution';
import {
  CalculatedCutResult,
  CalculationTraceItem,
  CutReferenceContext,
  FrameCutPiece,
  ProductionCalculationIssue,
  ProductionCalculationResult,
  ProductionProfileSystem,
  ProductionProfileType,
} from './types';
import { productionCalculationEngineVersion } from './productionFrameCalculator';

const straightCutAngleDeg = 90;

export type FullDesignProductionResult = {
  productionResult: ProductionCalculationResult;
  glassCalculation: GlazingCalculationResult;
  reinforcementCalculation: ReinforcementCalculationResult;
};

type ProfileCutPlan = {
  component: FrameCutPiece['component'];
  sourceNodeId?: string | undefined;
  profileType: ProductionProfileType;
  profileId: string;
  profileCode: string;
  referenceContext: CutReferenceContext;
  widthMm: number;
  heightMm: number;
  orientation?: FrameCutPiece['orientation'] | undefined;
};

export function calculateFullDesignProduction(
  design: DesignProject,
  profileSystem: ProductionProfileSystem | null,
  now = new Date(),
  relatedProfileSystems: ProductionProfileSystem[] = [],
): FullDesignProductionResult {
  const calculatedAt = now.toISOString();
  const baseFailure = {
    ok: false as const,
    calculationMode: 'PRODUCTION' as const,
    designId: design.id,
    engineVersion: productionCalculationEngineVersion,
    calculatedAt,
  };
  const profileIssues = validateProfileSystem(profileSystem);

  if (profileIssues.length > 0 || !profileSystem) {
    return {
      productionResult: { ...baseFailure, issues: profileIssues },
      glassCalculation: emptyGlassCalculation(),
      reinforcementCalculation: emptyReinforcementCalculation(profileIssues),
    };
  }

  const layoutResult = safeCalculateLayout(design);
  if (!layoutResult.ok) {
    return {
      productionResult: { ...baseFailure, issues: [layoutResult.issue] },
      glassCalculation: emptyGlassCalculation([layoutResult.issue]),
      reinforcementCalculation: emptyReinforcementCalculation([layoutResult.issue]),
    };
  }

  const plans = [
    outerFramePlan(design, profileSystem),
    ...layoutResult.splitBounds.map((split) => mullionPlan(split, layoutResult.scale, profileSystem, design)),
    ...layoutResult.panelBounds.flatMap((panel) => sashPlans(panel, profileSystem)),
  ];
  const profileCodeIssues = validateProfileCodesForPlans(plans);
  if (profileCodeIssues.length > 0) {
    return {
      productionResult: { ...baseFailure, issues: profileCodeIssues },
      glassCalculation: emptyGlassCalculation(profileCodeIssues),
      reinforcementCalculation: emptyReinforcementCalculation(profileCodeIssues),
    };
  }

  const frameCuts = plans.flatMap((plan) =>
    plan.component === 'OUTER_FRAME'
      ? createOuterFrameCutPieces(design, plan, profileSystem)
      : plan.component === 'MULLION'
        ? createMullionCutPieces(plan, profileSystem)
      : createCutPieces(plan, profileSystem),
  );
  const cutResults = frameCuts.map((piece) => piece.cutResult).filter((result): result is CalculatedCutResult => Boolean(result));
  const overallCutStatus = getOverallCutStatus(cutResults);
  const cutIssues = cutResults.flatMap((result) => (result.status === 'SUCCESS' ? [] : result.errors));
  const glasslessProduction = isGlasslessProductionDesign(design);
  const openings = glasslessProduction ? [] : layoutResult.panelBounds.map((panel) => glazingOpening(panel, design));
  const glazingRules = (profileSystem.companyProductionRules ?? []).flatMap((rule): CompanyGlazingRule[] => {
    if (
      rule.ruleType !== 'GLAZING'
      || !rule.targetContext
      || !rule.widthOperation
      || rule.widthValueMm === null
      || rule.widthValueMm === undefined
      || !rule.heightOperation
      || rule.heightValueMm === null
      || rule.heightValueMm === undefined
    ) {
      return [];
    }

    return [{
      id: rule.id,
      companyId: rule.companyId,
      productionProfileSystemId: rule.productionProfileSystemId,
      targetContext: rule.targetContext,
      profileId: rule.resultProfileId,
      glazingBeadProfileId: rule.glazingBeadProfileId,
      widthOperation: rule.widthOperation,
      widthValueMm: rule.widthValueMm,
      heightOperation: rule.heightOperation,
      heightValueMm: rule.heightValueMm,
      sourceType: rule.sourceType,
      verificationStatus: rule.verificationStatus,
      status: rule.status,
      note: rule.note,
      createdAt: rule.createdAt,
      updatedAt: rule.updatedAt,
    }];
  });
  const glassCalculation = glasslessProduction
    ? emptyGlassCalculation()
    : calculateGlassForOpenings({
        companyId: profileSystem.companyId,
        productionProfileSystemId: profileSystem.id,
        openings,
        companyRules: glazingRules,
        profileSystem,
      });
  const reinforcementRules = profileSystem.companyProductionRules?.filter((rule) => rule.ruleType === 'REINFORCEMENT') ?? [];
  const reinforcementProfileId = reinforcementRules.find((rule) => rule.reinforcementProfileId)?.reinforcementProfileId ?? null;
  const reinforcementCalculation = calculateReinforcementsForCuts({
    companyId: profileSystem.companyId,
    productionProfileSystemId: profileSystem.id,
    sourceCuts: sourceCutsFromResults(cutResults),
    requirement: reinforcementRules.length > 0 ? 'REQUIRED' : 'NOT_REQUIRED',
    reinforcementProfileId,
    companyRules: reinforcementRules,
    reinforcementProfiles: [profileSystem, ...relatedProfileSystems],
  });
  const allIssues = [
    ...cutIssues,
    ...glassCalculation.issues.map(productionIssueFromMessage),
    ...reinforcementCalculation.issues.map(productionIssueFromMessage),
  ];
  const overallStatus =
    allIssues.length > 0 || glassCalculation.overallStatus === 'BLOCKED' || reinforcementCalculation.overallStatus === 'BLOCKED'
      ? 'BLOCKED'
      : overallCutStatus === 'COMPLETE' && glassCalculation.overallStatus === 'COMPLETE' && reinforcementCalculation.overallStatus === 'COMPLETE'
        ? 'COMPLETE'
        : 'PARTIAL';

  if (overallStatus === 'BLOCKED') {
    return {
      productionResult: {
        ok: false,
        calculationMode: 'PRODUCTION',
        designId: design.id,
        engineVersion: productionCalculationEngineVersion,
        calculatedAt,
        issues: allIssues.length > 0 ? allIssues : [{ code: 'MISSING_CUT_RULE', message: 'Uretim agacinda hesaplanamayan satir var.' }],
      },
      glassCalculation,
      reinforcementCalculation,
    };
  }

  return {
    productionResult: {
      ok: true,
      calculationMode: 'PRODUCTION',
      designId: design.id,
      engineVersion: productionCalculationEngineVersion,
      calculatedAt,
      profileSystemSnapshot: JSON.parse(JSON.stringify(profileSystem)) as ProductionProfileSystem,
      frameCuts,
      cutResults,
      overallStatus,
    },
    glassCalculation,
    reinforcementCalculation,
  };
}

function validateProfileSystem(profileSystem: ProductionProfileSystem | null): ProductionCalculationIssue[] {
  if (!profileSystem) {
    return [{ code: 'PROFILE_SYSTEM_NOT_FOUND', message: 'Secilen profil sistemi bulunamadi.' }];
  }

  const issues: ProductionCalculationIssue[] = [];
  if (!profileSystem.frameProfileCode.trim()) {
    issues.push({ code: 'FRAME_PROFILE_NOT_FOUND', message: 'Kasa profil kodu eksik.', field: 'frameProfileCode' });
  }

  return issues;
}

function validateProfileCodesForPlans(plans: ProfileCutPlan[]): ProductionCalculationIssue[] {
  const issues: ProductionCalculationIssue[] = [];

  if (plans.some((plan) => plan.profileType === 'SASH' || plan.profileType === 'DOOR_SASH')) {
    const sashPlan = plans.find((plan) => plan.profileType === 'SASH' || plan.profileType === 'DOOR_SASH');
    if (!sashPlan?.profileCode.trim()) {
      issues.push({
        code: 'SASH_PROFILE_NOT_FOUND',
        message: 'Kanat profil kodu eksik. Acilir kanat/kapi kanadi icin gercek profil kodu secilmeli.',
        field: 'sashProfileCode',
      });
    }
  }

  if (plans.some((plan) => plan.profileType === 'MULLION')) {
    const mullionPlan = plans.find((plan) => plan.profileType === 'MULLION');
    if (!mullionPlan?.profileCode.trim()) {
      issues.push({
        code: 'MULLION_PROFILE_NOT_FOUND',
        message: 'Orta kayit profil kodu eksik. Bolmeli tasarim icin gercek orta kayit profili secilmeli.',
        field: 'mullionProfileCode',
      });
    }
  }

  return issues;
}

function safeCalculateLayout(design: DesignProject):
  | { ok: true; panelBounds: PanelBounds[]; splitBounds: SplitBounds[]; scale: number }
  | { ok: false; issue: ProductionCalculationIssue } {
  try {
    const layout = calculateDesignLayout({
      rootNode: design.rootNode,
      designWidth: design.width,
      designHeight: design.height,
      canvasWidth: design.width,
      canvasHeight: design.height,
      padding: 0,
    });
    return { ok: true, panelBounds: layout.panelBounds, splitBounds: layout.splitBounds, scale: layout.scale };
  } catch {
    return {
      ok: false,
      issue: { code: 'INVALID_WIDTH', message: 'Tasarim agaci uretim layout olcusune cevrilemedi.' },
    };
  }
}

function outerFramePlan(design: DesignProject, profileSystem: ProductionProfileSystem): ProfileCutPlan {
  return {
    component: 'OUTER_FRAME',
    profileType: 'CASE',
    profileId: profileSystem.catalogProfileId ?? profileSystem.id,
    profileCode: profileSystem.frameProfileCode,
    referenceContext: 'OUTER_DIMENSION',
    widthMm: design.width,
    heightMm: design.height,
  };
}

function mullionPlan(
  split: SplitBounds,
  scale: number,
  profileSystem: ProductionProfileSystem,
  design: DesignProject,
): ProfileCutPlan {
  const realLength = getMullionRealLength(split, scale, design);
  return {
    component: 'MULLION',
    sourceNodeId: split.nodeId,
    profileType: 'MULLION',
    profileId: profileSystem.mullionProfileCode ?? '',
    profileCode: profileSystem.mullionProfileCode ?? '',
    referenceContext: 'MULLION',
    widthMm: realLength,
    heightMm: realLength,
    orientation: split.direction === 'vertical' ? 'VERTICAL' : 'HORIZONTAL',
  };
}

function getMullionRealLength(split: SplitBounds, scale: number, design: DesignProject): number {
  const defaultLength = split.direction === 'vertical' ? split.height / scale : split.width / scale;
  const frame = design.rootNode.type === 'frame' ? design.rootNode : null;

  if (!frame || !isArchTopFrame(frame) || split.direction !== 'vertical') {
    return defaultLength;
  }

  const safeArchHeight = getSafeProductionArchHeight(
    design.width,
    design.height,
    getArchHeight(frame, design.height),
  );
  const realX = split.dividerX1 / scale;
  const realTop = split.dividerY1 / scale;
  const realBottom = split.dividerY2 / scale;

  if (realTop > safeArchHeight + 1) {
    return defaultLength;
  }

  const curveTop = getProductionArchTopYAtX(realX, design.width, safeArchHeight);
  return Math.max(1, realBottom - Math.max(realTop, curveTop));
}

function sashPlans(panel: PanelBounds, profileSystem: ProductionProfileSystem): ProfileCutPlan[] {
  if (panel.openingType === 'fixed') {
    return [];
  }

  const door = isDoorOpening(panel.openingType);
  const profileCode = door
    ? profileSystem.doorSashProfileCode ?? profileSystem.sashProfileCode ?? ''
    : profileSystem.sashProfileCode ?? '';

  return [{
    component: door ? 'DOOR_SASH' : 'SASH',
    sourceNodeId: panel.nodeId,
    profileType: door ? 'DOOR_SASH' : 'SASH',
    profileId: profileCode,
    profileCode,
    referenceContext: door ? 'DOOR_SASH' : 'SASH',
    widthMm: panel.realWidth,
    heightMm: panel.realHeight,
  }];
}

function createCutPieces(plan: ProfileCutPlan, profileSystem: ProductionProfileSystem): FrameCutPiece[] {
  return [
    createCutPiece(plan, profileSystem, 'HORIZONTAL', plan.widthMm, 2),
    createCutPiece(plan, profileSystem, 'VERTICAL', plan.heightMm, 2),
  ];
}

function createMullionCutPieces(
  plan: ProfileCutPlan,
  profileSystem: ProductionProfileSystem,
): FrameCutPiece[] {
  const orientation = plan.orientation ?? 'VERTICAL';
  const lengthMm = orientation === 'HORIZONTAL' ? plan.widthMm : plan.heightMm;
  const label = orientation === 'HORIZONTAL' ? 'Yatay T kayit profili' : 'Dik T kayit profili';

  return [withTraceLabel(createCutPiece(plan, profileSystem, orientation, lengthMm, 1), label)];
}

function createOuterFrameCutPieces(
  design: DesignProject,
  plan: ProfileCutPlan,
  profileSystem: ProductionProfileSystem,
): FrameCutPiece[] {
  const frame = design.rootNode.type === 'frame' ? design.rootNode : null;
  if (!frame) {
    return createCutPieces(plan, profileSystem);
  }

  if (isArchTopFrame(frame)) {
    return createArchOuterFrameCutPieces(design, frame, plan, profileSystem);
  }

  if (!isSlopedTopFrame(frame)) {
    return createCutPieces(plan, profileSystem);
  }

  const highSide = getSlopedHighSide(frame);
  const drop = design.height * getSlopedShoulderRatio(frame);
  const topLength = Math.sqrt(design.width ** 2 + drop ** 2);
  const lowSideHeight = Math.max(1, design.height - drop);
  const slopeAngle = Math.round((Math.atan2(drop, design.width) * 180) / Math.PI);
  const highVertical = createCutPiece(plan, profileSystem, 'VERTICAL', design.height, 1);
  const lowVertical = createCutPiece(plan, profileSystem, 'VERTICAL', lowSideHeight, 1);

  return [
    withTraceLabel(createCutPiece(plan, profileSystem, 'HORIZONTAL', design.width, 1), 'Alt kasa profili'),
    withTraceLabel(
      withAngles(
        createCutPiece(plan, profileSystem, 'HORIZONTAL', topLength, 1),
        45 + slopeAngle,
        Math.max(1, 45 - slopeAngle),
      ),
      `Ust egimli kasa profili (${slopeAngle} derece egim)`,
    ),
    withTraceLabel(
      highSide === 'left' ? highVertical : lowVertical,
      highSide === 'left' ? 'Sol uzun dik kasa profili' : 'Sol kisa dik kasa profili',
    ),
    withTraceLabel(
      highSide === 'left' ? lowVertical : highVertical,
      highSide === 'left' ? 'Sag kisa dik kasa profili' : 'Sag uzun dik kasa profili',
    ),
  ];
}

function createArchOuterFrameCutPieces(
  design: DesignProject,
  frame: NonNullable<DesignProject['rootNode']> & { type: 'frame' },
  plan: ProfileCutPlan,
  profileSystem: ProductionProfileSystem,
): FrameCutPiece[] {
  const safeArchHeight = getSafeProductionArchHeight(
    design.width,
    design.height,
    getArchHeight(frame, design.height),
  );
  const sideHeight = Math.max(1, design.height - safeArchHeight);
  const archLength = Math.round(calculateArcLength(design.width, safeArchHeight).arcLengthMm);

  return [
    withTraceLabel(createCutPiece(plan, profileSystem, 'HORIZONTAL', design.width, 1), 'Alt kasa profili'),
    withTraceLabel(
      withShapeLabel(createCutPiece(plan, profileSystem, 'HORIZONTAL', archLength, 1), 'Kavisli bukum'),
      `Ust kemer kasa profili (kavisli ${Math.round(safeArchHeight)} mm)`,
    ),
    withTraceLabel(createCutPiece(plan, profileSystem, 'VERTICAL', sideHeight, 2), 'Yan dik kasa profili'),
  ];
}

function getProductionArchTopYAtX(x: number, width: number, archHeight: number): number {
  return calculateCircularArchYAtX(x, width, archHeight);
}

function getSafeProductionArchHeight(width: number, height: number, archHeight: number): number {
  return Math.min(height * 0.46, width / 2, Math.max(20, archHeight));
}

function withAngles(piece: FrameCutPiece, angleStartDeg: number, angleEndDeg: number): FrameCutPiece {
  return {
    ...piece,
    angleStartDeg,
    angleEndDeg,
  };
}

function withShapeLabel(piece: FrameCutPiece, shapeLabel: string): FrameCutPiece {
  return {
    ...piece,
    shapeLabel,
  };
}

function withTraceLabel(piece: FrameCutPiece, label: string): FrameCutPiece {
  return {
    ...piece,
    calculationTrace: [
      { label: 'Parca', operation: 'INPUT', value: label, unit: 'TEXT' },
      ...piece.calculationTrace,
    ],
  };
}

function createCutPiece(
  plan: ProfileCutPlan,
  profileSystem: ProductionProfileSystem,
  orientation: FrameCutPiece['orientation'],
  referenceMeasurementMm: number,
  quantity: number,
): FrameCutPiece {
  const resolved = resolveCompanyCutRule({
    companyId: profileSystem.companyId,
    productionProfileSystemId: profileSystem.id,
    resultProfileType: plan.profileType,
    resultProfileId: plan.profileId,
    referenceContext: plan.referenceContext,
    companyRules: profileSystem.companyProductionRules,
  });
  const cutResult = resolved.status === 'MISSING'
    ? createMissingCutRuleResult({
        profileType: plan.profileType,
        profileId: plan.profileId,
        referenceContext: plan.referenceContext,
        referenceMeasurementMm,
        productionProfileSystemId: profileSystem.id,
      })
    : calculateCutWithCompanyRule({
        productionProfileSystem: profileSystem,
        profileType: plan.profileType,
        profileId: plan.profileId,
        referenceContext: plan.referenceContext,
        referenceMeasurementMm,
        rule: resolved.rule,
        ruleSource: resolved.source,
        weldedEndCount: 2,
        horizontalCutAngleDeg: profileSystem.productionOverrides?.horizontalCutAngleDeg ?? null,
        verticalCutAngleDeg: profileSystem.productionOverrides?.verticalCutAngleDeg ?? null,
      });
  const angles = getCutAnglesForPiece(plan, profileSystem, orientation);

  return {
    component: plan.component,
    sourceNodeId: plan.sourceNodeId,
    profileCode: plan.profileCode,
    reference: 'PRE_WELD_CUT_LENGTH',
    orientation,
    cutLengthMm: cutResult.status === 'SUCCESS' ? cutResult.finalCutLengthMm : 0,
    quantity,
    angleStartDeg: angles.start,
    angleEndDeg: angles.end,
    calculationTrace: traceForCut(referenceMeasurementMm, cutResult),
    cutResult,
  };
}

function getCutAnglesForPiece(
  plan: ProfileCutPlan,
  profileSystem: ProductionProfileSystem,
  orientation: FrameCutPiece['orientation'],
): { start: number; end: number } {
  if (plan.component === 'MULLION') {
    return { start: straightCutAngleDeg, end: straightCutAngleDeg };
  }

  const angle = orientation === 'HORIZONTAL'
    ? profileSystem.technicalValues.horizontalCutAngleDeg.value
    : profileSystem.technicalValues.verticalCutAngleDeg.value;
  return { start: angle, end: angle };
}

function traceForCut(referenceMeasurementMm: number, cutResult: CalculatedCutResult): CalculationTraceItem[] {
  return [
    { label: 'Referans olcu', operation: 'INPUT', value: referenceMeasurementMm, unit: 'MM' },
    {
      label: 'Kesim sonucu',
      operation: cutResult.status === 'SUCCESS' ? 'RESULT' : 'CHECK',
      value: cutResult.status === 'SUCCESS' ? cutResult.finalCutLengthMm : cutResult.status,
      unit: cutResult.status === 'SUCCESS' ? 'MM' : 'TEXT',
    },
  ];
}

function glazingOpening(panel: PanelBounds, design: DesignProject): GlazingOpening {
  return {
    openingId: panel.nodeId,
    moduleId: panel.nodeId,
    context: glazingContextForOpening(panel.openingType),
    widthMm: panel.realWidth,
    heightMm: panel.realHeight,
    glassType: undefined,
    glassThicknessMm: design.defaultGlass?.thickness ?? undefined,
  };
}

function glazingContextForOpening(openingType: OpeningType): GlazingOpening['context'] {
  if (isDoorOpening(openingType)) {
    return 'DOOR_GLAZING_OPENING';
  }

  if (openingType === 'fixed') {
    return 'FIXED_GLAZING_OPENING';
  }

  return 'SASH_INNER_OPENING';
}

function isDoorOpening(openingType: OpeningType): boolean {
  return openingType === 'door-left' || openingType === 'door-right';
}

function sourceCutsFromResults(results: CalculatedCutResult[]): SourcePvcCutForReinforcement[] {
  return results
    .filter((result): result is Extract<CalculatedCutResult, { status: 'SUCCESS' }> => result.status === 'SUCCESS')
    .map((result, index) => ({
      cutId: `${result.profileId ?? result.profileType}-${index}`,
      profileId: result.profileId,
      profileType: result.profileType,
      baseCutLengthMm: result.baseCutLengthMm,
      finalCutLengthMm: result.finalCutLengthMm,
    }));
}

function productionIssueFromMessage(issue: { message: string; code?: string }): ProductionCalculationIssue {
  return {
    code: issue.code === 'INVALID_GLASS_SIZE' ? 'INVALID_GLASS_SIZE' : 'MISSING_CUT_RULE',
    message: issue.message,
  };
}

function emptyGlassCalculation(issues: ProductionCalculationIssue[] = []): GlazingCalculationResult {
  return {
    results: [],
    overallStatus: issues.length > 0 ? 'BLOCKED' : 'COMPLETE',
    bomRows: [],
    issues: issues.map((issue) => ({
      code: 'MISSING_GLAZING_RULE',
      message: issue.message,
    })),
  };
}

function emptyReinforcementCalculation(issues: ProductionCalculationIssue[] = []): ReinforcementCalculationResult {
  return {
    results: [],
    overallStatus: issues.length > 0 ? 'BLOCKED' : 'COMPLETE',
    bomRows: [],
    issues: issues.map((issue) => ({
      code: 'MISSING_REINFORCEMENT_RULE',
      message: issue.message,
    })),
  };
}
