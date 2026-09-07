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
  groupCutsByProfile,
  optimizeGroupedProfileCuts,
  OptimizeProfileCutsInput,
  ProfileCutForOptimization,
} from '../../../domain/inventory/profileCutOptimization';
import { buildQuotePdfData, buildWorkshopPdfData, QuotePdfData, WorkshopPdfData } from '../../../domain/pdf/pdfViewModels';
import {
  Accessory,
  calculateAccessoriesForTargets,
} from '../../../domain/production-calculation/accessoryCalculation';
import { CalculatedGlassResult } from '../../../domain/production-calculation/glazingCalculation';
import { createAccessoryTargetsFromMaterialSummary } from '../../../domain/production-calculation/accessoryTargets';
import {
  buildProductionMaterialSummary,
  ProductionMaterialProfileRow,
  ProductionMaterialSummary,
} from '../../../domain/production-calculation/productionMaterialSummary';
import {
  buildStockRequirementsFromProduction,
  checkStockAvailability,
  InventoryItem,
  StockRequirement,
} from '../../../domain/inventory/realInventory';
import { calculateFullDesignProduction } from '../../../domain/production-calculation/fullDesignProductionEngine';
import { optimizeReinforcementStock } from '../../../domain/production-calculation/reinforcementCalculation';
import { evaluateProductionSafety, ProductionSafetyResult } from '../../../domain/production-calculation/productionSafety';
import { CompanyProductionRule, ProductionProfileSystem } from '../../../domain/production-calculation/types';
import { getActiveCompanyId } from '../../../services/firebase/companyWorkspaceService';
import { listProductionProfilePrices } from '../../../services/firebase/productionProfilePriceCloudService';
import { listInventoryItems } from '../../../services/firebase/inventoryCloudService';
import {
  getProductionProfileSystemFromCloud,
  listProductionProfileSystemsFromCloud,
} from '../../../services/firebase/productionProfileSystemCloudService';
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
      ? applyDesignProfileSelectionOverrides(
          resolveProfileSystemPartCodesFromCompatibilities(profileSystemWithRules, availableProfileSystems),
          profileSelection,
        )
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

    const fullProduction = calculateFullDesignProduction(design, resolvedProfileSystem, new Date(), availableProfileSystems);
    const productionResult = fullProduction.productionResult;
    const accessoryRules = createAccessoryRulesWithDefaults(resolvedProfileSystem, effectiveCompanyId);
    const accessoryTargets = createAccessoryTargetsFromMaterialSummary(materialSummary, accessoryRules);
    const accessoryCalculation = calculateAccessoriesForTargets({
      companyId: effectiveCompanyId,
      productionProfileSystemId: resolvedProfileSystem.id,
      requirement: accessoryTargets.length > 0 && accessoryRules.length > 0 ? 'REQUIRED' : 'NOT_REQUIRED',
      targets: accessoryTargets,
      accessories: accessoriesFromAccessoryRules(effectiveCompanyId, accessoryRules, inventoryItems),
      companyRules: accessoryRules,
    });
    const glazingBeadRows = productionResult.ok
      ? createGlazingBeadRows(resolvedProfileSystem, fullProduction.glassCalculation.results)
      : { rows: [], warnings: [] };
    const productionMaterialSummary = productionResult.ok
      ? scaleProductionMaterialSummary(
          buildProductionMaterialSummary({
            frameCuts: productionResult.frameCuts,
            cutResults: productionResult.cutResults,
            extraProfileRows: glazingBeadRows.rows,
            glassRows: fullProduction.glassCalculation.bomRows,
            reinforcementRows: fullProduction.reinforcementCalculation.bomRows,
            accessoryRows: accessoryCalculation.bomRows,
            warnings: [
              ...fullProduction.glassCalculation.issues.map((issue) => issue.message),
              ...fullProduction.reinforcementCalculation.issues.map((issue) => issue.message),
              ...glazingBeadRows.warnings,
            ],
            blockers: [
              ...accessoryCalculation.issues.map((issue) => issue.message),
            ],
          }),
          design.quantity,
        )
      : undefined;
    const optimizationResults = productionMaterialSummary
      ? optimizeGroupedProfileCuts(createOptimizationInputsFromMaterialSummary(
          resolvedProfileSystem,
          availableProfileSystems,
          productionMaterialSummary,
        )).groups
      : [];
    const reinforcementStockPlans = productionMaterialSummary
      ? optimizeReinforcementStock({
          bomRows: productionMaterialSummary.reinforcementRows,
          reinforcementProfiles: availableProfileSystems,
        })
      : [];
    const stockAvailability = productionMaterialSummary
      ? checkStockAvailability(
          buildStockRequirementsFromProduction({
            materialSummary: productionMaterialSummary,
            profileStockPlans: optimizationResults,
            reinforcementStockPlans,
            glassPolicy: 'PURCHASE_TO_ORDER',
            additionalRequirements: createAdditionalStockRequirements({
              design,
              materialSummary,
              profileSystem: resolvedProfileSystem,
            }),
          }),
          inventoryItems,
        )
      : undefined;
    const baseProductionSafety = evaluateProductionSafety({
      productionResult,
      stockOptimizationResults: [...optimizationResults, ...reinforcementStockPlans],
      glassResults: fullProduction.glassCalculation.results,
      reinforcementResults: fullProduction.reinforcementCalculation.results,
      accessoryResults: accessoryCalculation.results,
    });
    const productionSafety = applyProductionMaterialSummarySafety(baseProductionSafety, productionMaterialSummary);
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
        stockOptimizationResults: [...optimizationResults, ...reinforcementStockPlans],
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
    if (selected && selected.status !== 'ARCHIVED') {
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
    doorSashProfileCode:
      getCompatibleProfileStockCode(profileSystem, profilesById, 'DOOR_SASH') ??
      profileSystem.doorSashProfileCode ??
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

function applyDesignProfileSelectionOverrides(
  profileSystem: ProductionProfileSystem,
  profileSelection: DesignProject['profileSystem'],
): ProductionProfileSystem {
  return {
    ...profileSystem,
    frameProfileCode: profileSelection?.productionFrameProfileCode ?? profileSystem.frameProfileCode,
    sashProfileCode: profileSelection?.productionSashProfileCode ?? profileSystem.sashProfileCode,
    doorSashProfileCode: profileSelection?.productionDoorSashProfileCode ?? profileSystem.doorSashProfileCode,
    mullionProfileCode: profileSelection?.productionMullionProfileCode ?? profileSystem.mullionProfileCode,
    transomProfileCode: profileSelection?.productionTransomProfileCode ?? profileSystem.transomProfileCode,
    glazingBeadProfileCode: profileSelection?.productionGlazingBeadProfileCode ?? profileSystem.glazingBeadProfileCode,
    gasketCode: profileSelection?.productionGasketCode ?? profileSystem.gasketCode,
    hardwareSetCode: profileSelection?.productionHardwareSetCode ?? profileSystem.hardwareSetCode,
  };
}

function createAccessoryRulesWithDefaults(
  profileSystem: ProductionProfileSystem,
  companyId: string,
): CompanyProductionRule[] {
  const activeRules = (profileSystem.companyProductionRules ?? []).filter(
    (rule) => rule.ruleType === 'ACCESSORY' && rule.status === 'ACTIVE',
  );
  const now = new Date().toISOString();
  const defaults: {
    context: NonNullable<CompanyProductionRule['accessoryTargetContext']>;
    accessoryId: string;
    category: NonNullable<CompanyProductionRule['accessoryCategory']>;
    quantity: number;
  }[] = [
    { context: 'TURN_SASH', accessoryId: profileSystem.hardwareSetCode?.trim() || 'STD-PENCERE-KOLU', category: 'HANDLE', quantity: 1 },
    { context: 'DOOR', accessoryId: 'STD-KAPI-MENTESE', category: 'HINGE', quantity: 3 },
    { context: 'DOOR_SASH', accessoryId: 'STD-KAPI-KOLU', category: 'HANDLE', quantity: 1 },
    { context: 'SLIDING_SASH', accessoryId: 'STD-SURME-SET', category: 'MECHANISM', quantity: 1 },
  ];

  const missingDefaults = defaults
    .filter((defaultRule) => !activeRules.some((rule) => rule.accessoryTargetContext === defaultRule.context))
    .map((defaultRule) =>
      createDefaultAccessoryRule({
        companyId,
        now,
        productionProfileSystemId: profileSystem.id,
        targetContext: defaultRule.context,
        accessoryId: defaultRule.accessoryId,
        category: defaultRule.category,
        quantity: defaultRule.quantity,
      }),
    );

  return [...activeRules, ...missingDefaults];
}

export function createFallbackDemoProfileSystems(companyId: string): ProductionProfileSystem[] {
  const now = '2026-01-01T00:00:00.000Z';
  const ids = {
    case: 'demo-case-70',
    sash: 'demo-sash-70',
    doorSash: 'demo-door-sash-70',
    mullion: 'demo-mullion-70',
    glazingBead: 'demo-glazing-bead-24',
    reinforcement: 'demo-reinforcement-40',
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
        demoCompatibility({ companyId, now, sourceProfileId: ids.case, targetProfileId: ids.reinforcement, compatibilityType: 'REINFORCEMENT' }),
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
        demoReinforcementRule({ companyId, now, productionProfileSystemId: ids.case, reinforcementProfileId: ids.reinforcement }),
        demoAccessoryRule({ companyId, now, productionProfileSystemId: ids.case, targetContext: 'TURN_SASH', accessoryId: 'DEMO-KOL', category: 'HANDLE', quantity: 1 }),
        demoAccessoryRule({ companyId, now, productionProfileSystemId: ids.case, targetContext: 'DOOR', accessoryId: 'DEMO-MENTESE', category: 'HINGE', quantity: 3 }),
        demoAccessoryRule({ companyId, now, productionProfileSystemId: ids.case, targetContext: 'DOOR_SASH', accessoryId: 'DEMO-KAPI-KOL', category: 'HANDLE', quantity: 1 }),
        demoAccessoryRule({ companyId, now, productionProfileSystemId: ids.case, targetContext: 'SLIDING_SASH', accessoryId: 'DEMO-SURME-SET', category: 'MECHANISM', quantity: 1 }),
      ],
    }),
    demoProfile({ id: ids.sash, companyId, now, stockCode: 'DEMO-KANAT-70', displayName: 'Demo 70 Kanat', profileType: 'SASH' }),
    demoProfile({ id: ids.doorSash, companyId, now, stockCode: 'DEMO-KAPI-KANAT-70', displayName: 'Demo 70 Kapi Kanadi', profileType: 'DOOR_SASH' }),
    demoProfile({ id: ids.mullion, companyId, now, stockCode: 'DEMO-ORTA-70', displayName: 'Demo 70 Orta Kayit', profileType: 'MULLION' }),
    demoProfile({ id: ids.glazingBead, companyId, now, stockCode: 'DEMO-CITA-24', displayName: 'Demo 24 Cam Citasi', profileType: 'GLAZING_BEAD' }),
    demoProfile({ id: ids.reinforcement, companyId, now, stockCode: 'DEMO-SAC-40', displayName: 'Demo Destek Saci', profileType: 'REINFORCEMENT', materialType: 'STEEL' }),
  ];
}

function demoProfile({
  id,
  companyId,
  now,
  stockCode,
  displayName,
  profileType,
  materialType = 'PVC',
  compatibilities = [],
  rules = [],
}: {
  id: string;
  companyId: string;
  now: string;
  stockCode: string;
  displayName: string;
  profileType: NonNullable<ProductionProfileSystem['profileType']>;
  materialType?: ProductionProfileSystem['materialType'];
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
    materialType,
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
    glazingBeadHorizontalDeductionMm: demoTechnicalValue(30, 'MM', now),
    glazingBeadVerticalDeductionMm: demoTechnicalValue(30, 'MM', now),
    screwCountPerWindow: demoTechnicalValue(12, 'PIECE', now),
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

function demoReinforcementRule({
  companyId,
  now,
  productionProfileSystemId,
  reinforcementProfileId,
}: {
  companyId: string;
  now: string;
  productionProfileSystemId: string;
  reinforcementProfileId: string;
}): CompanyProductionRule {
  return {
    id: `${productionProfileSystemId}-reinforcement`,
    companyId,
    productionProfileSystemId,
    ruleType: 'REINFORCEMENT',
    resultProfileType: null,
    resultProfileId: null,
    sourceProfileId: null,
    targetProfileId: null,
    sourceProfileType: null,
    reinforcementProfileId,
    reinforcementReferenceContext: 'PVC_FINAL_CUT_LENGTH',
    quantityRule: 'ONE_PER_SOURCE_PIECE',
    referenceContext: 'PROFILE_LENGTH',
    operation: 'SUBTRACT',
    valueMm: 40,
    sourceType: 'WORKSHOP_VERIFIED',
    verificationStatus: 'VERIFIED',
    verifiedAt: now,
    status: 'ACTIVE',
    note: 'Demo/test destek saci hesabi',
    createdAt: now,
    updatedAt: now,
  };
}

function createDefaultAccessoryRule({
  companyId,
  now,
  productionProfileSystemId,
  targetContext,
  accessoryId,
  category,
  quantity,
}: {
  companyId: string;
  now: string;
  productionProfileSystemId: string;
  targetContext: NonNullable<CompanyProductionRule['accessoryTargetContext']>;
  accessoryId: string;
  category: NonNullable<CompanyProductionRule['accessoryCategory']>;
  quantity: number;
}): CompanyProductionRule {
  return {
    id: `${productionProfileSystemId}-default-accessory-${targetContext}-${accessoryId}`,
    companyId,
    productionProfileSystemId,
    ruleType: 'ACCESSORY',
    resultProfileType: null,
    resultProfileId: null,
    sourceProfileId: null,
    targetProfileId: null,
    referenceContext: 'OTHER',
    operation: 'ADD',
    valueMm: 0,
    accessoryTargetContext: targetContext,
    accessoryId,
    accessoryCategory: category,
    accessoryUnit: 'PIECE',
    quantityCalculationType: 'FIXED_PER_TARGET',
    quantity,
    sourceType: 'WORKSHOP_VERIFIED',
    verificationStatus: 'VERIFIED',
    verifiedAt: now,
    status: 'ACTIVE',
    note: 'Otomatik temel aksesuar hesabi',
    createdAt: now,
    updatedAt: now,
  };
}

function demoAccessoryRule({
  companyId,
  now,
  productionProfileSystemId,
  targetContext,
  accessoryId,
  category,
  quantity,
}: {
  companyId: string;
  now: string;
  productionProfileSystemId: string;
  targetContext: NonNullable<CompanyProductionRule['accessoryTargetContext']>;
  accessoryId: string;
  category: NonNullable<CompanyProductionRule['accessoryCategory']>;
  quantity: number;
}): CompanyProductionRule {
  return {
    id: `${productionProfileSystemId}-accessory-${targetContext}-${accessoryId}`,
    companyId,
    productionProfileSystemId,
    ruleType: 'ACCESSORY',
    resultProfileType: null,
    resultProfileId: null,
    sourceProfileId: null,
    targetProfileId: null,
    referenceContext: 'OTHER',
    operation: 'ADD',
    valueMm: 0,
    accessoryTargetContext: targetContext,
    accessoryId,
    accessoryCategory: category,
    accessoryUnit: 'PIECE',
    quantityCalculationType: 'FIXED_PER_TARGET',
    quantity,
    sourceType: 'WORKSHOP_VERIFIED',
    verificationStatus: 'VERIFIED',
    verifiedAt: now,
    status: 'ACTIVE',
    note: 'Demo/test aksesuar hesabi',
    createdAt: now,
    updatedAt: now,
  };
}

function accessoriesFromAccessoryRules(
  companyId: string,
  rules: CompanyProductionRule[],
  inventoryItems: InventoryItem[],
): Accessory[] {
  const map = new Map<string, Accessory>();

  rules.forEach((rule) => {
    if (!rule.accessoryId || !rule.accessoryCategory || !rule.accessoryUnit) {
      return;
    }

    const inventoryItem = inventoryItems.find((item) =>
      item.status === 'ACTIVE'
      && item.itemType === 'ACCESSORY'
      && (
        item.referenceId === rule.accessoryId
        || item.stockCode === rule.accessoryId
        || item.id === rule.accessoryId
      ),
    );
    if (!map.has(rule.accessoryId)) {
      map.set(rule.accessoryId, {
        id: rule.accessoryId,
        companyId,
        stockCode: inventoryItem?.stockCode ?? rule.accessoryId,
        name: inventoryItem?.name ?? rule.note?.trim() ?? rule.accessoryId,
        category: rule.accessoryCategory,
        unit: rule.accessoryUnit,
        isActive: true,
      });
    }
  });

  return [...map.values()];
}

function createGlazingBeadRows(
  profileSystem: ProductionProfileSystem,
  glassResults: CalculatedGlassResult[],
): { rows: ProductionMaterialProfileRow[]; warnings: string[] } {
  const glazingBeadCode = profileSystem.glazingBeadProfileCode?.trim();
  const horizontalDeduction = profileSystem.technicalValues.glazingBeadHorizontalDeductionMm?.value;
  const verticalDeduction = profileSystem.technicalValues.glazingBeadVerticalDeductionMm?.value;

  if (!glazingBeadCode) {
    return { rows: [], warnings: ['Cam citasi kodu secilmedigi icin cita kesim satiri olusturulmadi.'] };
  }

  if (!Number.isFinite(horizontalDeduction) || !Number.isFinite(verticalDeduction)) {
    return { rows: [], warnings: ['Cam citasi yatay/dikey dusum degeri eksik oldugu icin cita kesim satiri olusturulmadi.'] };
  }

  const rows = glassResults.flatMap<ProductionMaterialProfileRow>((result) => {
    if (result.status !== 'SUCCESS') {
      return [];
    }

    const horizontalLength = result.glassWidthMm - horizontalDeduction!;
    const verticalLength = result.glassHeightMm - verticalDeduction!;

    if (horizontalLength <= 0 || verticalLength <= 0) {
      return [];
    }

    return [
      {
        profileId: profileSystem.glazingBeadProfileCode,
        stockCode: glazingBeadCode,
        profileType: 'GLAZING_BEAD',
        cutLengthMm: horizontalLength,
        quantity: 2,
        angleStartDeg: profileSystem.productionOverrides?.horizontalCutAngleDeg ?? profileSystem.technicalValues.horizontalCutAngleDeg.value,
        angleEndDeg: profileSystem.productionOverrides?.horizontalCutAngleDeg ?? profileSystem.technicalValues.horizontalCutAngleDeg.value,
        sourceIds: [`${result.openingId}:cam-citasi-yatay`],
      },
      {
        profileId: profileSystem.glazingBeadProfileCode,
        stockCode: glazingBeadCode,
        profileType: 'GLAZING_BEAD',
        cutLengthMm: verticalLength,
        quantity: 2,
        angleStartDeg: profileSystem.productionOverrides?.verticalCutAngleDeg ?? profileSystem.technicalValues.verticalCutAngleDeg.value,
        angleEndDeg: profileSystem.productionOverrides?.verticalCutAngleDeg ?? profileSystem.technicalValues.verticalCutAngleDeg.value,
        sourceIds: [`${result.openingId}:cam-citasi-dikey`],
      },
    ];
  });

  return {
    rows,
    warnings: rows.length === 0 && glassResults.some((result) => result.status === 'SUCCESS')
      ? ['Cam citasi hesabi sifir veya negatif sonuc verdigi icin cita kesim satiri olusturulmadi.']
      : [],
  };
}

function scaleProductionMaterialSummary(
  summary: ProductionMaterialSummary,
  quantity: number,
): ProductionMaterialSummary {
  const multiplier = Number.isFinite(quantity) && quantity > 0 ? quantity : 1;
  if (multiplier === 1) {
    return summary;
  }

  return {
    ...summary,
    profileRows: summary.profileRows.map((row) => ({ ...row, quantity: row.quantity * multiplier })),
    glassRows: summary.glassRows.map((row) => ({ ...row, quantity: row.quantity * multiplier })),
    reinforcementRows: summary.reinforcementRows.map((row) => ({ ...row, quantity: row.quantity * multiplier })),
    accessoryRows: summary.accessoryRows.map((row) => ({ ...row, quantity: row.quantity * multiplier })),
  };
}

function createAdditionalStockRequirements({
  design,
  materialSummary,
  profileSystem,
}: {
  design: DesignProject;
  materialSummary: ReturnType<typeof calculateDesignMaterialSummary>;
  profileSystem: ProductionProfileSystem;
}): StockRequirement[] {
  return [
    ...createPvcPanelRequirements(design, materialSummary),
    ...createInsectScreenRequirements(design, materialSummary),
    ...createConsumableRequirements(design, materialSummary, profileSystem),
  ];
}

function applyProductionMaterialSummarySafety(
  safety: ProductionSafetyResult,
  productionMaterialSummary: ProductionMaterialSummary | undefined,
): ProductionSafetyResult {
  const blockingMessages = [
    ...(productionMaterialSummary?.blockers ?? []),
    ...(productionMaterialSummary?.warnings.filter(isBlockingProductionMaterialWarning) ?? []),
  ].filter((message, index, messages) => messages.indexOf(message) === index);

  if (blockingMessages.length === 0) {
    return safety;
  }

  const issues = [
    ...safety.issues,
    ...blockingMessages.map((message) => ({
      code: 'CALCULATION_BLOCKED' as const,
      message,
      severity: 'blocked' as const,
    })),
  ];

  return {
    status: 'BLOCKED',
    issues,
    canCreateProductionPdf: false,
    canCreateDraftPreviewPdf: true,
  };
}

function isBlockingProductionMaterialWarning(message: string): boolean {
  return message.includes('Cam citasi');
}

function createPvcPanelRequirements(
  design: DesignProject,
  materialSummary: ReturnType<typeof calculateDesignMaterialSummary>,
): StockRequirement[] {
  const rows = new Map<string, StockRequirement>();

  materialSummary.panels
    .filter((panel) => panel.infillType === 'pvc_panel')
    .forEach((panel) => {
      const areaM2 = roundQuantity((panel.glassWidth * panel.glassHeight) / 1_000_000);
      if (areaM2 <= 0) {
        return;
      }

      const key = 'pvc-panel';
      const existing = rows.get(key);
      const quantity = areaM2 * design.quantity;

      if (existing) {
        existing.requiredQuantity = roundQuantity(existing.requiredQuantity + quantity);
        existing.sourceMaterialRowId = `${existing.sourceMaterialRowId}|${panel.panelId}`;
        return;
      }

      rows.set(key, {
        id: 'pvc-panel:m2',
        sourceMaterialRowId: panel.panelId,
        source: 'PVC_PANEL_BOM',
        itemType: 'PVC_PANEL',
        referenceId: key,
        stockCode: key,
        name: 'PVC dolgu panel',
        requiredQuantity: quantity,
        unit: 'M2',
        trackingPolicy: 'TRACKED',
      });
    });

  return [...rows.values()];
}

function createInsectScreenRequirements(
  design: DesignProject,
  materialSummary: ReturnType<typeof calculateDesignMaterialSummary>,
): StockRequirement[] {
  const rows = new Map<string, StockRequirement>();

  materialSummary.panels
    .filter((panel) => panel.insectScreen)
    .forEach((panel) => {
      const screenType = panel.insectScreen!;
      const key = `insect-screen:${screenType}`;
      const existing = rows.get(key);

      if (existing) {
        existing.requiredQuantity += design.quantity;
        existing.sourceMaterialRowId = `${existing.sourceMaterialRowId}|${panel.panelId}`;
        return;
      }

      rows.set(key, {
        id: `${key}:piece`,
        sourceMaterialRowId: panel.panelId,
        source: 'INSECT_SCREEN_BOM',
        itemType: 'INSECT_SCREEN',
        referenceId: key,
        stockCode: key,
        name: insectScreenName(screenType),
        requiredQuantity: design.quantity,
        unit: 'PIECE',
        trackingPolicy: 'TRACKED',
      });
    });

  return [...rows.values()];
}

function createConsumableRequirements(
  design: DesignProject,
  materialSummary: ReturnType<typeof calculateDesignMaterialSummary>,
  profileSystem: ProductionProfileSystem,
): StockRequirement[] {
  const ruleRequirements = createConsumableRuleRequirements(design, materialSummary, profileSystem);
  const screwCount = profileSystem.technicalValues.screwCountPerWindow?.value;
  if (!Number.isFinite(screwCount) || screwCount! <= 0) {
    return ruleRequirements;
  }

  return [...ruleRequirements, {
    id: 'consumable:screw:piece',
    sourceMaterialRowId: materialSummary.panels.map((panel) => panel.panelId).join('|') || design.id,
    source: 'CONSUMABLE_BOM',
    itemType: 'CONSUMABLE',
    referenceId: 'screw',
    stockCode: profileSystem.hardwareSetCode || 'screw',
    name: 'Montaj/uretim vidasi',
    requiredQuantity: Math.ceil(screwCount! * design.quantity),
    unit: 'PIECE',
    trackingPolicy: 'TRACKED',
  }];
}

function createConsumableRuleRequirements(
  design: DesignProject,
  materialSummary: ReturnType<typeof calculateDesignMaterialSummary>,
  profileSystem: ProductionProfileSystem,
): StockRequirement[] {
  return (profileSystem.companyProductionRules ?? [])
    .filter((rule) => rule.ruleType === 'PROCESSING' && rule.status === 'ACTIVE')
    .flatMap((rule) => {
      if (!rule.accessoryId || !rule.accessoryUnit || !rule.quantityCalculationType) {
        return [];
      }

      const requiredQuantity = calculateConsumableRuleQuantity(rule, design, materialSummary);
      if (!Number.isFinite(requiredQuantity) || requiredQuantity <= 0) {
        return [];
      }

      return [{
        id: `consumable:${rule.accessoryId}:${rule.accessoryUnit}`,
        sourceMaterialRowId: rule.id,
        source: 'CONSUMABLE_BOM' as const,
        itemType: 'CONSUMABLE' as const,
        referenceId: rule.accessoryId,
        stockCode: rule.accessoryId,
        name: rule.note?.trim() || rule.accessoryId,
        requiredQuantity: roundQuantity(requiredQuantity),
        unit: mapConsumableRuleUnit(rule.accessoryUnit),
        trackingPolicy: 'TRACKED' as const,
      }];
    });
}

function calculateConsumableRuleQuantity(
  rule: CompanyProductionRule,
  design: DesignProject,
  materialSummary: ReturnType<typeof calculateDesignMaterialSummary>,
): number {
  const quantity = rule.quantity;
  if (typeof quantity !== 'number' || !Number.isFinite(quantity)) {
    return Number.NaN;
  }

  if (rule.quantityCalculationType === 'PER_SASH') {
    return quantity * materialSummary.openingPanelCount * design.quantity;
  }

  if (rule.quantityCalculationType === 'PER_DOOR') {
    return quantity * materialSummary.panels.filter((panel) =>
      panel.openingType === 'door-left' || panel.openingType === 'door-right',
    ).length * design.quantity;
  }

  if (rule.quantityCalculationType === 'PER_METER') {
    const perimeterMeters = ((design.width + design.height) * 2) / 1000;
    return quantity * perimeterMeters * design.quantity;
  }

  if (rule.quantityCalculationType === 'CUSTOM') {
    return Number.NaN;
  }

  return quantity * design.quantity;
}

function mapConsumableRuleUnit(unit: 'PIECE' | 'METER' | 'SET'): StockRequirement['unit'] {
  const map: Record<'PIECE' | 'METER' | 'SET', StockRequirement['unit']> = {
    PIECE: 'PIECE',
    METER: 'METER',
    SET: 'SET',
  };
  return map[unit];
}

function createOptimizationInputsFromMaterialSummary(
  fallbackProfileSystem: ProductionProfileSystem,
  profileSystems: ProductionProfileSystem[],
  materialSummary: ProductionMaterialSummary,
): OptimizeProfileCutsInput[] {
  const cuts = materialSummary.profileRows.flatMap<ProfileCutForOptimization>((row) =>
    Array.from({ length: Math.max(0, Math.round(row.quantity)) }, (_, index) => ({
      cutId: `${row.stockCode ?? row.profileId ?? row.profileType}-${row.cutLengthMm}-${index}`,
      profileId: row.stockCode ?? row.profileId ?? String(row.profileType),
      profileType: String(row.profileType),
      lengthMm: row.cutLengthMm,
      angleStartDeg: row.angleStartDeg,
      angleEndDeg: row.angleEndDeg,
      partLabel: row.sourceIds.join(', ') || String(row.profileType),
    })),
  );

  return groupCutsByProfile(cuts).map((group) => {
    const profile = findProductionProfileForStockPlan(
      group[0]?.profileId,
      profileSystems,
    ) ?? fallbackProfileSystem;

    return {
      profileId: group[0]?.profileId ?? fallbackProfileSystem.catalogProfileId ?? fallbackProfileSystem.id,
      color: group[0]?.color ?? profile.color ?? null,
      variant: group[0]?.variant ?? profile.seriesName ?? null,
      stockLengthMm: profile.productionOverrides?.stockLengthMm ?? profile.technicalValues.stockLengthMm.value,
      sawKerfMm: profile.productionOverrides?.sawKerfMm ?? profile.technicalValues.sawKerfMm.value,
      kerfStrategy: profile.productionOverrides?.kerfStrategy ?? fallbackProfileSystem.productionOverrides?.kerfStrategy ?? null,
      cuts: group,
    };
  });
}

function findProductionProfileForStockPlan(
  profileId: string | undefined,
  profileSystems: ProductionProfileSystem[],
): ProductionProfileSystem | null {
  if (!profileId) {
    return null;
  }

  return (
    profileSystems.find((profile) =>
      profile.id === profileId
      || profile.catalogProfileId === profileId
      || profile.stockCode === profileId
      || profile.frameProfileCode === profileId
      || profile.sashProfileCode === profileId
      || profile.doorSashProfileCode === profileId
      || profile.mullionProfileCode === profileId
      || profile.transomProfileCode === profileId
      || profile.glazingBeadProfileCode === profileId,
    ) ?? null
  );
}

function insectScreenName(value: string): string {
  const labels: Record<string, string> = {
    fixed: 'Sabit sineklik',
    'sliding-horizontal': 'Surgulu sag/sol sineklik',
    'sliding-vertical': 'Surgulu yukari sineklik',
  };
  return labels[value] ?? 'Sineklik';
}

function roundQuantity(value: number): number {
  return Math.round(value * 100) / 100;
}
