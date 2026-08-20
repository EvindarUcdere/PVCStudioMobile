import { getPricingSettings } from '../../../database/repositories/PricingSettingsRepository';
import { DesignProject } from '../../../domain/designs/entities/DesignProject';
import { calculateDesignPriceEstimate } from '../../../domain/designs/pricing/calculateDesignPriceEstimate';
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
import { logger } from '../../../services/logger';

export type PreparedPdfData = {
  workshopPdfData: WorkshopPdfData;
  quotePdfData: QuotePdfData;
  productionSafety: ProductionSafetyResult;
};

export async function preparePdfDataForDesign(design: DesignProject): Promise<PreparedPdfData | null> {
  const companyId = await getActiveCompanyId();
  const profileSelection = design.profileSystem;

  try {
    const materialSummary = calculateDesignMaterialSummary(design);

    if (!companyId || !profileSelection?.productionProfileSystemId || !profileSelection.productionProfileSystemVersion) {
      const pricingSettings = await getPricingSettings();
      const productionSafety = evaluateProductionSafety({ productionResult: null });

      return {
        workshopPdfData: buildWorkshopPdfData({ productionResult: null, materialSummary, productionSafety }),
        quotePdfData: buildQuotePdfData({
          estimate: calculateDesignPriceEstimate(design, pricingSettings),
        }),
        productionSafety,
      };
    }

    const [profileSystem, pricingSettings, profilePrices, inventoryItems] = await Promise.all([
      getProductionProfileSystemFromCloud(companyId, profileSelection.productionProfileSystemId),
      getPricingSettings(),
      listProductionProfilePrices(companyId),
      listInventoryItems(companyId),
    ]);

    if (!profileSystem) {
      const productionSafety = evaluateProductionSafety({ productionResult: null });
      return {
        workshopPdfData: buildWorkshopPdfData({ productionResult: null, materialSummary, productionSafety }),
        quotePdfData: buildQuotePdfData({
          estimate: calculateDesignPriceEstimate(design, pricingSettings),
        }),
        productionSafety,
      };
    }

    const fullProduction = calculateFullDesignProduction(design, profileSystem);
    const productionResult = fullProduction.productionResult;
    const optimizationResults = productionResult.ok
      ? optimizeGroupedProfileCuts(createOptimizationInputs(profileSystem, productionResult.frameCuts)).groups
      : [];
    const accessoryRules = (profileSystem.companyProductionRules ?? []).filter(
      (rule) => rule.ruleType === 'ACCESSORY' && rule.status === 'ACTIVE',
    );
    const accessoryTargets = createAccessoryTargetsFromMaterialSummary(materialSummary, accessoryRules);
    const accessoryCalculation = calculateAccessoriesForTargets({
      companyId,
      productionProfileSystemId: profileSystem.id,
      requirement: accessoryTargets.length > 0 && accessoryRules.length > 0 ? 'REQUIRED' : 'NOT_REQUIRED',
      targets: accessoryTargets,
      accessories: accessoriesFromAccessoryRules(companyId, accessoryRules),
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
