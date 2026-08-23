import { getPricingSettings } from '../../../database/repositories/PricingSettingsRepository';
import { DesignProject } from '../../../domain/designs/entities/DesignProject';
import {
  calculateDesignPriceEstimate,
  defaultPriceEstimateRates,
  PriceEstimateRates,
} from '../../../domain/designs/pricing/calculateDesignPriceEstimate';
import { calculateDesignMaterialSummary } from '../../../domain/designs/measurement/calculateDesignMaterialSummary';
import { calculateProductionProfilePricing } from '../../../domain/designs/pricing/productionProfilePricing';
import {
  cutsFromFramePieces,
  groupCutsByProfile,
  optimizeGroupedProfileCuts,
  OptimizeProfileCutsInput,
} from '../../../domain/inventory/profileCutOptimization';
import { buildQuotePdfData, buildWorkshopPdfData, QuotePdfData, WorkshopPdfData } from '../../../domain/pdf/pdfViewModels';
import {
  Accessory,
  calculateAccessoriesForTargets,
} from '../../../domain/production-calculation/accessoryCalculation';
import { createAccessoryTargetsFromMaterialSummary } from '../../../domain/production-calculation/accessoryTargets';
import { buildProductionMaterialSummary } from '../../../domain/production-calculation/productionMaterialSummary';
import { buildStockRequirementsFromProduction, checkStockAvailability } from '../../../domain/inventory/realInventory';
import { calculateFullDesignProduction } from '../../../domain/production-calculation/fullDesignProductionEngine';
import { evaluateProductionSafety, ProductionSafetyResult } from '../../../domain/production-calculation/productionSafety';
import { CompanyProductionRule, FrameCutPiece, ProductionProfileSystem } from '../../../domain/production-calculation/types';
import { getActiveCompanyId } from '../../../services/firebase/companyWorkspaceService';
import { listProductionProfilePrices } from '../../../services/firebase/productionProfilePriceCloudService';
import { listInventoryItems } from '../../../services/firebase/inventoryCloudService';
import { getProductionProfileSystemFromCloud } from '../../../services/firebase/productionProfileSystemCloudService';
import { listProductionProfileSystemsFromCloud } from '../../../services/firebase/productionProfileSystemCloudService';
import { logger } from '../../../services/logger';

export type PreparedPdfData = {
  workshopPdfData: WorkshopPdfData;
  quotePdfData: QuotePdfData;
  productionSafety: ProductionSafetyResult;
};

export async function preparePdfDataForDesign(design: DesignProject): Promise<PreparedPdfData | null> {
  const companyId = await getActiveCompanyId();
  const effectiveCompanyId = companyId ?? 'demo-pdf-company';
  const profileSelection = design.profileSystem;

  try {
    const materialSummary = calculateDesignMaterialSummary(design);

    const selectedProfileSystemId = profileSelection?.productionProfileSystemId;
    const [profileSystem, profileSystems, pricingSettings, profilePrices, inventoryItems] = await Promise.all([
      companyId && selectedProfileSystemId
        ? safelyGetProductionProfileSystem(companyId, selectedProfileSystemId)
        : Promise.resolve(null),
      companyId ? safelyListProductionProfileSystems(companyId) : Promise.resolve([]),
      safelyGetPricingSettings(),
      companyId ? safelyListProductionProfilePrices(companyId) : Promise.resolve([]),
      companyId ? safelyListInventoryItems(companyId) : Promise.resolve([]),
    ]);

    const demoProfileSystems = createFallbackDemoProfileSystems(effectiveCompanyId);
    const availableProfileSystems = [...profileSystems, ...demoProfileSystems];
    const profileSystemWithRules =
      selectProfileSystemForPdf(availableProfileSystems, selectedProfileSystemId) ??
      profileSystem ??
      demoProfileSystems[0] ??
      null;
    const resolvedProfileSystem = profileSystemWithRules
      ? resolveProfileSystemPartCodesFromCompatibilities(profileSystemWithRules, availableProfileSystems)
      : null;

    if (!resolvedProfileSystem) {
      const productionSafety = evaluateProductionSafety({ productionResult: null });
      return {
        workshopPdfData: buildWorkshopPdfData({ productionResult: null, materialSummary, productionSafety }),
        quotePdfData: buildQuotePdfData({
          estimate: calculateDesignPriceEstimate(design, pricingSettings),
        }),
        productionSafety,
      };
    }

    const fullProduction = calculateFullDesignProduction(design, resolvedProfileSystem);
    const productionResult = fullProduction.productionResult;
    const optimizationResults = productionResult.ok
      ? optimizeGroupedProfileCuts(createOptimizationInputs(resolvedProfileSystem, productionResult.frameCuts)).groups
      : [];
    const accessoryRules = (resolvedProfileSystem.companyProductionRules ?? []).filter(
      (rule) => rule.ruleType === 'ACCESSORY' && rule.status === 'ACTIVE',
    );
    const accessoryTargets = createAccessoryTargetsFromMaterialSummary(materialSummary, accessoryRules);
    const accessoryCalculation = calculateAccessoriesForTargets({
      companyId: effectiveCompanyId,
      productionProfileSystemId: resolvedProfileSystem.id,
      requirement: accessoryTargets.length > 0 && accessoryRules.length > 0 ? 'REQUIRED' : 'NOT_REQUIRED',
      targets: accessoryTargets,
      accessories: accessoriesFromAccessoryRules(effectiveCompanyId, accessoryRules),
      companyRules: accessoryRules,
    });
    const productionMaterialSummary = productionResult.ok
      ? buildProductionMaterialSummary({
          frameCuts: productionResult.frameCuts,
          cutResults: productionResult.cutResults,
          glassRows: fullProduction.glassCalculation.bomRows,
          reinforcementRows: fullProduction.reinforcementCalculation.bomRows,
          accessoryRows: accessoryCalculation.bomRows,
          warnings: [
            ...fullProduction.glassCalculation.issues.map((issue) => issue.message),
            ...fullProduction.reinforcementCalculation.issues.map((issue) => issue.message),
          ],
          blockers: [
            ...accessoryCalculation.issues.map((issue) => issue.message),
          ],
        })
      : undefined;
    const stockAvailability = productionMaterialSummary
      ? checkStockAvailability(
          buildStockRequirementsFromProduction({
            materialSummary: productionMaterialSummary,
            profileStockPlans: optimizationResults,
          }),
          inventoryItems,
        )
      : undefined;
    const productionSafety = evaluateProductionSafety({
      productionResult,
      stockOptimizationResults: optimizationResults,
      glassResults: fullProduction.glassCalculation.results,
      reinforcementResults: fullProduction.reinforcementCalculation.results,
      accessoryResults: accessoryCalculation.results,
    });
    const productionPricing =
      optimizationResults.length > 0
        ? calculateProductionProfilePricing({
            optimizationResults,
            profilePrices,
            pricingPolicy: pricingSettings.productionProfilePricingPolicy,
            legacyRates: pricingSettings,
          })
        : null;
    const estimate = calculateDesignPriceEstimate(design, pricingSettings);

    return {
      workshopPdfData: buildWorkshopPdfData({
        productionResult,
        materialSummary,
        stockOptimizationResults: optimizationResults,
        productionMaterialSummary,
        stockAvailability,
        productionSafety,
      }),
      quotePdfData: buildQuotePdfData({
        estimate,
        productionPricingResult: productionPricing,
      }),
      productionSafety,
    };
  } catch (error) {
    logger.error('PDF data preparation failed', error);
    return null;
  }
}

async function safelyGetPricingSettings(): Promise<PriceEstimateRates> {
  try {
    return await getPricingSettings();
  } catch (error) {
    logger.info('Pricing settings could not be loaded for PDF; using defaults.', { error });
    return defaultPriceEstimateRates;
  }
}

async function safelyGetProductionProfileSystem(
  companyId: string,
  profileSystemId: string,
): Promise<ProductionProfileSystem | null> {
  try {
    return await getProductionProfileSystemFromCloud(companyId, profileSystemId);
  } catch (error) {
    logger.info('Selected production profile could not be loaded; using PDF demo fallback.', {
      companyId,
      profileSystemId,
      error,
    });
    return null;
  }
}

async function safelyListProductionProfileSystems(companyId: string): Promise<ProductionProfileSystem[]> {
  try {
    return await listProductionProfileSystemsFromCloud(companyId);
  } catch (error) {
    logger.info('Production profile list could not be loaded; using PDF demo fallback.', { companyId, error });
    return [];
  }
}

async function safelyListProductionProfilePrices(
  companyId: string,
): Promise<Awaited<ReturnType<typeof listProductionProfilePrices>>> {
  try {
    return await listProductionProfilePrices(companyId);
  } catch (error) {
    logger.info('Production profile prices could not be loaded for PDF.', { companyId, error });
    return [];
  }
}

async function safelyListInventoryItems(companyId: string): Promise<Awaited<ReturnType<typeof listInventoryItems>>> {
  try {
    return await listInventoryItems(companyId);
  } catch (error) {
    logger.info('Inventory items could not be loaded for PDF.', { companyId, error });
    return [];
  }
}

function selectProfileSystemForPdf(
  profileSystems: ProductionProfileSystem[],
  selectedProfileSystemId: string | undefined,
): ProductionProfileSystem | null {
  if (selectedProfileSystemId) {
    const selected = profileSystems.find((profile) => profile.id === selectedProfileSystemId);
    if (selected && hasUsableCutRules(selected)) {
      return selected;
    }
  }

  return (
    profileSystems.find((profile) => profile.id === 'demo-case-70' && profile.status !== 'ARCHIVED' && hasUsableCutRules(profile)) ??
    profileSystems.find((profile) =>
      profile.status !== 'ARCHIVED' &&
      (profile.profileType ?? 'CASE') === 'CASE' &&
      hasUsableCutRules(profile)
    ) ??
    null
  );
}

function hasUsableCutRules(profileSystem: ProductionProfileSystem): boolean {
  const activeCutRuleTypes = new Set(
    (profileSystem.companyProductionRules ?? [])
      .filter((rule) => rule.ruleType === 'CUT' && rule.status === 'ACTIVE')
      .map((rule) => rule.resultProfileType),
  );

  return activeCutRuleTypes.has('CASE') && (activeCutRuleTypes.has('SASH') || activeCutRuleTypes.has('MULLION'));
}

function resolveProfileSystemPartCodesFromCompatibilities(
  profileSystem: ProductionProfileSystem,
  profileSystems: ProductionProfileSystem[],
): ProductionProfileSystem {
  const profilesById = new Map(profileSystems.map((profile) => [profile.id, profile]));

  return {
    ...profileSystem,
    frameProfileCode: profileSystem.stockCode ?? profileSystem.frameProfileCode,
    sashProfileCode:
      getCompatibleProfileStockCode(profileSystem, profilesById, 'SASH') ??
      profileSystem.sashProfileCode,
    mullionProfileCode:
      getCompatibleProfileStockCode(profileSystem, profilesById, 'MULLION') ??
      profileSystem.mullionProfileCode,
    transomProfileCode:
      getCompatibleProfileStockCode(profileSystem, profilesById, 'MULLION') ??
      profileSystem.transomProfileCode,
    glazingBeadProfileCode:
      getCompatibleProfileStockCode(profileSystem, profilesById, 'GLAZING_BEAD') ??
      profileSystem.glazingBeadProfileCode,
  };
}

function getCompatibleProfileStockCode(
  profileSystem: ProductionProfileSystem,
  profilesById: Map<string, ProductionProfileSystem>,
  compatibilityType: NonNullable<ProductionProfileSystem['profileType']>,
): string | undefined {
  const compatibility = (profileSystem.companyCompatibilities ?? []).find(
    (item) => item.status === 'ACTIVE' && item.compatibilityType === compatibilityType,
  );
  const targetProfile = compatibility ? profilesById.get(compatibility.targetProfileId) : undefined;
  return targetProfile?.stockCode ?? targetProfile?.frameProfileCode;
}

function createFallbackDemoProfileSystems(companyId: string): ProductionProfileSystem[] {
  const now = '2026-01-01T00:00:00.000Z';
  const ids = {
    case: 'demo-case-70',
    sash: 'demo-sash-70',
    doorSash: 'demo-door-sash-70',
    mullion: 'demo-mullion-70',
    glazingBead: 'demo-glazing-bead-24',
  };

  return [
    demoProfile({
      id: ids.case,
      companyId,
      now,
      stockCode: 'DEMO-KASA-70',
      displayName: 'Demo 70 Kasa Sistemi',
      profileType: 'CASE',
      compatibilities: [
        demoCompatibility({ companyId, now, sourceProfileId: ids.case, targetProfileId: ids.sash, compatibilityType: 'SASH' }),
        demoCompatibility({ companyId, now, sourceProfileId: ids.case, targetProfileId: ids.doorSash, compatibilityType: 'DOOR_SASH' }),
        demoCompatibility({ companyId, now, sourceProfileId: ids.case, targetProfileId: ids.mullion, compatibilityType: 'MULLION' }),
        demoCompatibility({ companyId, now, sourceProfileId: ids.case, targetProfileId: ids.glazingBead, compatibilityType: 'GLAZING_BEAD' }),
      ],
      rules: [
        demoCutRule({ companyId, now, productionProfileSystemId: ids.case, resultProfileType: 'CASE', referenceContext: 'OUTER_DIMENSION', valueMm: 60 }),
        demoCutRule({ companyId, now, productionProfileSystemId: ids.case, resultProfileType: 'SASH', referenceContext: 'SASH', valueMm: 120 }),
        demoCutRule({ companyId, now, productionProfileSystemId: ids.case, resultProfileType: 'DOOR_SASH', referenceContext: 'DOOR_SASH', valueMm: 140 }),
        demoCutRule({ companyId, now, productionProfileSystemId: ids.case, resultProfileType: 'MULLION', referenceContext: 'MULLION', valueMm: 80 }),
        demoGlazingRule({ companyId, now, productionProfileSystemId: ids.case, targetContext: 'FIXED_GLAZING_OPENING', valueMm: 100 }),
        demoGlazingRule({ companyId, now, productionProfileSystemId: ids.case, targetContext: 'SASH_INNER_OPENING', valueMm: 150 }),
        demoGlazingRule({ companyId, now, productionProfileSystemId: ids.case, targetContext: 'DOOR_GLAZING_OPENING', valueMm: 170 }),
        demoGlazingRule({ companyId, now, productionProfileSystemId: ids.case, targetContext: 'MULLION_OPENING', valueMm: 120 }),
      ],
    }),
    demoProfile({ id: ids.sash, companyId, now, stockCode: 'DEMO-KANAT-70', displayName: 'Demo 70 Kanat', profileType: 'SASH' }),
    demoProfile({ id: ids.doorSash, companyId, now, stockCode: 'DEMO-KAPI-KANAT-70', displayName: 'Demo 70 Kapi Kanadi', profileType: 'DOOR_SASH' }),
    demoProfile({ id: ids.mullion, companyId, now, stockCode: 'DEMO-ORTA-70', displayName: 'Demo 70 Orta Kayit', profileType: 'MULLION' }),
    demoProfile({ id: ids.glazingBead, companyId, now, stockCode: 'DEMO-CITA-24', displayName: 'Demo 24 Cam Citasi', profileType: 'GLAZING_BEAD' }),
  ];
}

function demoProfile({
  id,
  companyId,
  now,
  stockCode,
  displayName,
  profileType,
  compatibilities = [],
  rules = [],
}: {
  id: string;
  companyId: string;
  now: string;
  stockCode: string;
  displayName: string;
  profileType: NonNullable<ProductionProfileSystem['profileType']>;
  compatibilities?: NonNullable<ProductionProfileSystem['companyCompatibilities']>;
  rules?: CompanyProductionRule[];
}): ProductionProfileSystem {
  return {
    id,
    companyId,
    catalogProfileId: id,
    stockCode,
    manufacturerCode: null,
    displayName,
    brand: 'Demo Marka',
    seriesName: 'Demo 70',
    version: '1.0.0',
    profileType,
    materialType: 'PVC',
    color: 'white',
    status: 'VERIFIED',
    verificationStatus: 'measured',
    sourceReferences: [{ manufacturer: 'Demo', catalogName: 'Atolye test verisi', note: 'Gercek katalog verisi degildir.' }],
    profileCatalog: [],
    frameProfileCode: stockCode,
    sectionImageUrl: null,
    technicalSourceType: 'MANUAL',
    technicalSourceUrl: null,
    technicalSourcePage: null,
    technicalSourceNote: 'Demo/test uretim verisi',
    productionOverrides: {
      weldingAllowanceMethod: 'ADD_TO_CUT',
      weldingAllowanceMm: 4,
      weldingAllowanceScope: 'PER_PIECE_TOTAL',
      sawKerfMm: 3,
      kerfStrategy: 'PER_PIECE_CUT',
      stockLengthMm: 6000,
      trimmingAllowanceMm: 0,
      horizontalCutAngleDeg: 45,
      verticalCutAngleDeg: 45,
    },
    companyProductionRules: rules,
    companyCompatibilities: compatibilities,
    weldingAllowanceMode: 'ADD_TO_CUT_LENGTH',
    technicalValues: demoTechnicalValues(now),
    cuttingRules: [],
    createdAt: now,
    updatedAt: now,
  };
}

function demoTechnicalValues(now: string): ProductionProfileSystem['technicalValues'] {
  return {
    stockLengthMm: demoTechnicalValue(6000, 'MM', now),
    horizontalFrameAdjustmentMm: demoTechnicalValue(0, 'MM', now),
    verticalFrameAdjustmentMm: demoTechnicalValue(0, 'MM', now),
    horizontalCutAngleDeg: demoTechnicalValue(45, 'DEGREE', now),
    verticalCutAngleDeg: demoTechnicalValue(45, 'DEGREE', now),
    sawKerfMm: demoTechnicalValue(3, 'MM', now),
    startTrimMm: demoTechnicalValue(0, 'MM', now),
    endTrimMm: demoTechnicalValue(0, 'MM', now),
    weldingAllowanceMmPerEnd: demoTechnicalValue(2, 'MM', now),
    fixedGlassDeductionLeftMm: demoTechnicalValue(50, 'MM', now),
    fixedGlassDeductionRightMm: demoTechnicalValue(50, 'MM', now),
    fixedGlassDeductionTopMm: demoTechnicalValue(50, 'MM', now),
    fixedGlassDeductionBottomMm: demoTechnicalValue(50, 'MM', now),
  };
}

function demoTechnicalValue(value: number, unit: ProductionProfileSystem['technicalValues']['stockLengthMm']['unit'], now: string) {
  return {
    value,
    unit,
    status: 'VERIFIED' as const,
    source: 'Demo/test verisi',
    note: 'Gercek katalog verisi degildir.',
    verifiedAt: now,
  };
}

function demoCompatibility({
  companyId,
  now,
  sourceProfileId,
  targetProfileId,
  compatibilityType,
}: {
  companyId: string;
  now: string;
  sourceProfileId: string;
  targetProfileId: string;
  compatibilityType: NonNullable<ProductionProfileSystem['profileType']>;
}): NonNullable<ProductionProfileSystem['companyCompatibilities']>[number] {
  return {
    id: `${sourceProfileId}__${targetProfileId}__${compatibilityType}`,
    companyId,
    productionProfileSystemId: sourceProfileId,
    sourceProfileId,
    targetProfileId,
    compatibilityType,
    sourceType: 'WORKSHOP_VERIFIED',
    verificationStatus: 'VERIFIED',
    status: 'ACTIVE',
    createdAt: now,
    updatedAt: now,
  };
}

function demoCutRule({
  companyId,
  now,
  productionProfileSystemId,
  resultProfileType,
  referenceContext,
  valueMm,
}: {
  companyId: string;
  now: string;
  productionProfileSystemId: string;
  resultProfileType: NonNullable<ProductionProfileSystem['profileType']>;
  referenceContext: CompanyProductionRule['referenceContext'];
  valueMm: number;
}): CompanyProductionRule {
  return {
    id: `${productionProfileSystemId}-cut-${resultProfileType}`,
    companyId,
    productionProfileSystemId,
    ruleType: 'CUT',
    resultProfileType,
    resultProfileId: null,
    sourceProfileId: null,
    targetProfileId: null,
    referenceContext,
    operation: 'SUBTRACT',
    valueMm,
    sourceType: 'WORKSHOP_VERIFIED',
    verificationStatus: 'VERIFIED',
    verifiedAt: now,
    status: 'ACTIVE',
    note: 'Demo/test kesim hesabi',
    createdAt: now,
    updatedAt: now,
  };
}

function demoGlazingRule({
  companyId,
  now,
  productionProfileSystemId,
  targetContext,
  valueMm,
}: {
  companyId: string;
  now: string;
  productionProfileSystemId: string;
  targetContext: NonNullable<CompanyProductionRule['targetContext']>;
  valueMm: number;
}): CompanyProductionRule {
  return {
    id: `${productionProfileSystemId}-glass-${targetContext}`,
    companyId,
    productionProfileSystemId,
    ruleType: 'GLAZING',
    resultProfileType: 'GLAZING_BEAD',
    resultProfileId: null,
    sourceProfileId: null,
    targetProfileId: null,
    referenceContext: 'GLASS_OPENING',
    operation: 'SUBTRACT',
    valueMm,
    targetContext,
    widthOperation: 'SUBTRACT',
    widthValueMm: valueMm,
    heightOperation: 'SUBTRACT',
    heightValueMm: valueMm,
    glazingBeadProfileId: null,
    sourceType: 'WORKSHOP_VERIFIED',
    verificationStatus: 'VERIFIED',
    verifiedAt: now,
    status: 'ACTIVE',
    note: 'Demo/test cam hesabi',
    createdAt: now,
    updatedAt: now,
  };
}

function accessoriesFromAccessoryRules(companyId: string, rules: CompanyProductionRule[]): Accessory[] {
  const map = new Map<string, Accessory>();

  rules.forEach((rule) => {
    if (!rule.accessoryId || !rule.accessoryCategory || !rule.accessoryUnit) {
      return;
    }

    if (!map.has(rule.accessoryId)) {
      map.set(rule.accessoryId, {
        id: rule.accessoryId,
        companyId,
        stockCode: rule.accessoryId,
        name: rule.note?.trim() || rule.accessoryId,
        category: rule.accessoryCategory,
        unit: rule.accessoryUnit,
        isActive: true,
      });
    }
  });

  return [...map.values()];
}

function createOptimizationInputs(
  profileSystem: ProductionProfileSystem,
  frameCuts: FrameCutPiece[],
): OptimizeProfileCutsInput[] {
  return groupCutsByProfile(cutsFromFramePieces(frameCuts)).map((group) => ({
    profileId: group[0]?.profileId ?? profileSystem.catalogProfileId ?? profileSystem.id,
    color: group[0]?.color ?? profileSystem.color ?? null,
    variant: group[0]?.variant ?? null,
    stockLengthMm: profileSystem.productionOverrides?.stockLengthMm ?? profileSystem.technicalValues.stockLengthMm.value,
    sawKerfMm: profileSystem.productionOverrides?.sawKerfMm ?? profileSystem.technicalValues.sawKerfMm.value,
    kerfStrategy: profileSystem.productionOverrides?.kerfStrategy ?? null,
    cuts: group,
  }));
}
