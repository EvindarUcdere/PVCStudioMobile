import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createEmptyDesignProject } from '../../../../domain/designs/factories/createEmptyDesignProject';
import { defaultPriceEstimateRates } from '../../../../domain/designs/pricing/calculateDesignPriceEstimate';
import { DesignNode } from '../../../../domain/designs/entities/DesignNode';
import { InventoryItem } from '../../../../domain/inventory/realInventory';
import {
  CompanyProductionRule,
  ProductionProfileSystem,
  ProfileSystemTechnicalValues,
  TechnicalValue,
} from '../../../../domain/production-calculation/types';
import { getActiveCompanyId } from '../../../../services/firebase/companyWorkspaceService';
import { listInventoryItems } from '../../../../services/firebase/inventoryCloudService';
import {
  getProductionProfileSystemFromCloud,
  listProductionProfileSystemsFromCloud,
} from '../../../../services/firebase/productionProfileSystemCloudService';

vi.mock('../../../../services/firebase/companyWorkspaceService', () => ({
  getActiveCompanyId: vi.fn(async () => null),
}));

vi.mock('../../../../database/repositories/PricingSettingsRepository', () => ({
  getPricingSettings: vi.fn(async () => defaultPriceEstimateRates),
}));

vi.mock('../../../../services/firebase/productionProfilePriceCloudService', () => ({
  listProductionProfilePrices: vi.fn(async () => []),
}));

vi.mock('../../../../services/firebase/inventoryCloudService', () => ({
  listInventoryItems: vi.fn(async () => []),
}));

vi.mock('../../../../services/firebase/productionProfileSystemCloudService', () => ({
  getProductionProfileSystemFromCloud: vi.fn(async () => null),
  listProductionProfileSystemsFromCloud: vi.fn(async () => []),
}));

describe('preparePdfDataForDesign', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getActiveCompanyId).mockResolvedValue(null);
    vi.mocked(getProductionProfileSystemFromCloud).mockResolvedValue(null);
    vi.mocked(listProductionProfileSystemsFromCloud).mockResolvedValue([]);
    vi.mocked(listInventoryItems).mockResolvedValue([]);
  });

  it('produces demo profile cut rows when no production profile is selected', async () => {
    const { preparePdfDataForDesign } = await import('../pdfDataPreparationService');
    const design = createEmptyDesignProject({
      name: 'Demo poz',
      width: 1200,
      height: 1400,
      quantity: 3,
      jobId: 'job-1',
    });

    const prepared = await preparePdfDataForDesign(design);

    expect(prepared?.workshopPdfData.cutRows.length).toBeGreaterThan(0);
    expect(prepared?.workshopPdfData.profileCutListRows.length).toBeGreaterThan(0);
    expect(prepared?.workshopPdfData.cutRows[0]?.stockCode).toBe('DEMO-KASA-70');
    expect(
      prepared?.workshopPdfData.productionMaterialSummary?.profileRows.some((row) =>
        row.profileType === 'GLAZING_BEAD' && row.stockCode === 'DEMO-CITA-24',
      ),
    ).toBe(true);
    expect(
      prepared?.workshopPdfData.productionMaterialSummary?.profileRows.some((row) =>
        row.stockCode === 'DEMO-KASA-70' && row.quantity === 6,
      ),
    ).toBe(true);
    expect(prepared?.workshopPdfData.productionMaterialSummary?.reinforcementRows.length).toBeGreaterThan(0);
    expect(prepared?.productionSafety.canCreateProductionPdf).toBe(true);
    expect(prepared?.workshopPdfData.statusLabel).toBe('Uretime hazir');
    expect(prepared?.workshopPdfData.warnings).not.toContain('TASLAKTIR - URETIM ICIN KULLANMAYIN.');
  });

  it('adds pvc panel, insect screen and consumable requirements to real stock checks', async () => {
    const { preparePdfDataForDesign } = await import('../pdfDataPreparationService');
    const design = {
      ...createEmptyDesignProject({
        name: 'Ek stok kalemleri',
        width: 1600,
        height: 1400,
        quantity: 2,
        jobId: 'job-1',
      }),
      rootNode: {
        id: 'frame-1',
        type: 'frame' as const,
        child: split('vertical', panel('pvc-panel', null), panel('double-glass', 'fixed')),
      },
    };

    const prepared = await preparePdfDataForDesign(design);
    const requirementTypes = prepared?.workshopPdfData.stockAvailability?.map((row) => row.requirement.itemType) ?? [];

    expect(requirementTypes).toContain('PVC_PANEL');
    expect(requirementTypes).toContain('INSECT_SCREEN');
    expect(requirementTypes).toContain('CONSUMABLE');
    expect(
      prepared?.workshopPdfData.stockAvailability?.some((row) =>
        row.requirement.itemType === 'GLASS' && row.status === 'PURCHASE_TO_ORDER',
      ),
    ).toBe(true);
  });

  it('creates a production-ready material package for a verified real profile system', async () => {
    const { preparePdfDataForDesign } = await import('../pdfDataPreparationService');
    const profileSystem = realProfileSystem();
    vi.mocked(getActiveCompanyId).mockResolvedValue('company-1');
    vi.mocked(getProductionProfileSystemFromCloud).mockResolvedValue(profileSystem);
    vi.mocked(listProductionProfileSystemsFromCloud).mockResolvedValue(realProfileCatalog(profileSystem));
    vi.mocked(listInventoryItems).mockResolvedValue(accessoryInventory());
    const design = {
      ...createEmptyDesignProject({
        name: 'Gercek profil testi',
        width: 1800,
        height: 2100,
        quantity: 2,
        jobId: 'job-1',
      }),
      profileSystem: selectedProfileSystem(),
      rootNode: {
        id: 'frame-real',
        type: 'frame' as const,
        child: split('vertical', panel('double-glass', null, 'open-left'), panel('double-glass', null, 'door-right')),
      },
    };

    const prepared = await preparePdfDataForDesign(design);
    const summary = prepared?.workshopPdfData.productionMaterialSummary;

    expect(prepared?.productionSafety.status).toBe('SAFE');
    expect(prepared?.productionSafety.canCreateProductionPdf).toBe(true);
    expect(prepared?.workshopPdfData.warnings).toEqual([]);
    expect(summary?.profileRows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ stockCode: 'REAL-KASA-70', profileType: 'CASE' }),
        expect.objectContaining({ stockCode: 'REAL-KANAT-70', profileType: 'SASH' }),
        expect.objectContaining({ stockCode: 'REAL-KAPI-KANAT-70', profileType: 'DOOR_SASH' }),
        expect.objectContaining({ stockCode: 'REAL-ORTA-70', profileType: 'MULLION' }),
        expect.objectContaining({ stockCode: 'REAL-CITA-24', profileType: 'GLAZING_BEAD' }),
      ]),
    );
    expect(summary?.glassRows.length).toBeGreaterThan(0);
    expect(summary?.reinforcementRows.length).toBeGreaterThan(0);
    expect(summary?.reinforcementRows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ stockCode: 'REAL-SAC-70' }),
      ]),
    );
    expect(summary?.accessoryRows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ stockCode: 'REAL-HINGE', quantity: 2 }),
        expect.objectContaining({ stockCode: 'REAL-HANDLE', quantity: 4 }),
      ]),
    );
    expect(prepared?.workshopPdfData.stockPlans.length).toBeGreaterThan(0);
  });

  it('blocks production when a selected real profile system misses the required sash code', async () => {
    const { preparePdfDataForDesign } = await import('../pdfDataPreparationService');
    const profileSystem = realProfileSystem({
      sashProfileCode: '',
      companyCompatibilities: realProfileSystem().companyCompatibilities?.filter((item) =>
        item.compatibilityType !== 'SASH' && item.compatibilityType !== 'DOOR_SASH',
      ),
    });
    vi.mocked(getActiveCompanyId).mockResolvedValue('company-1');
    vi.mocked(getProductionProfileSystemFromCloud).mockResolvedValue(profileSystem);
    vi.mocked(listProductionProfileSystemsFromCloud).mockResolvedValue(realProfileCatalog(profileSystem));
    vi.mocked(listInventoryItems).mockResolvedValue(accessoryInventory());
    const design = {
      ...createEmptyDesignProject({
        name: 'Eksik kanat kodu',
        width: 1200,
        height: 1400,
        jobId: 'job-1',
      }),
      profileSystem: selectedProfileSystem(),
      rootNode: {
        id: 'frame-sash-missing',
        type: 'frame' as const,
        child: panel('double-glass', null, 'open-left'),
      },
    };

    const prepared = await preparePdfDataForDesign(design);

    expect(prepared?.productionSafety.status).toBe('BLOCKED');
    expect(prepared?.productionSafety.canCreateProductionPdf).toBe(false);
    expect(prepared?.productionSafety.issues).toContainEqual(
      expect.objectContaining({ code: 'CALCULATION_BLOCKED', message: expect.stringContaining('Kanat profil kodu eksik') }),
    );
    expect(prepared?.workshopPdfData.warnings).toContain('URETIM ICIN KULLANMAYIN.');
  });

  it('blocks production when glazing bead rows cannot be created for a real glass design', async () => {
    const { preparePdfDataForDesign } = await import('../pdfDataPreparationService');
    const profileSystem = realProfileSystem({
      glazingBeadProfileCode: '',
      companyCompatibilities: realProfileSystem().companyCompatibilities?.filter((item) =>
        item.compatibilityType !== 'GLAZING_BEAD',
      ),
    });
    vi.mocked(getActiveCompanyId).mockResolvedValue('company-1');
    vi.mocked(getProductionProfileSystemFromCloud).mockResolvedValue(profileSystem);
    vi.mocked(listProductionProfileSystemsFromCloud).mockResolvedValue(realProfileCatalog(profileSystem));
    vi.mocked(listInventoryItems).mockResolvedValue(accessoryInventory());
    const design = {
      ...createEmptyDesignProject({
        name: 'Eksik cam citasi',
        width: 1200,
        height: 1400,
        jobId: 'job-1',
      }),
      profileSystem: selectedProfileSystem(),
    };

    const prepared = await preparePdfDataForDesign(design);

    expect(prepared?.productionSafety.status).toBe('BLOCKED');
    expect(prepared?.productionSafety.canCreateProductionPdf).toBe(false);
    expect(prepared?.productionSafety.issues).toContainEqual(
      expect.objectContaining({ message: 'Cam citasi kodu secilmedigi icin cita kesim satiri olusturulmadi.' }),
    );
    expect(prepared?.workshopPdfData.warnings).toContain('TASLAKTIR - URETIM ICIN KULLANMAYIN.');
  });
});

function split(direction: 'horizontal' | 'vertical', first: DesignNode, second: DesignNode): DesignNode {
  return {
    id: `split-${direction}`,
    type: 'split',
    direction,
    ratio: 0.5,
    first,
    second,
  };
}

function panel(
  glassTypeId: string,
  insectScreen: 'fixed' | null,
  openingType: 'fixed' | 'open-left' | 'open-right' | 'door-left' | 'door-right' = 'fixed',
): DesignNode {
  return {
    id: `panel-${glassTypeId}-${insectScreen ?? 'none'}-${openingType}`,
    type: 'panel',
    openingType,
    insectScreen,
    glass: {
      glassTypeId,
      formula: glassTypeId === 'pvc-panel' ? 'PVC dolgu' : '4+16+4',
      thickness: glassTypeId === 'pvc-panel' ? null : 24,
      color: null,
      pattern: null,
      lowE: false,
      tempered: false,
      laminated: false,
      decorativeBar: null,
    },
    accessories: [],
    notes: null,
  };
}

function selectedProfileSystem() {
  return {
    brandId: 'real-brand',
    seriesId: 'real-70',
    profileWidth: 70,
    chamberCount: 5,
    wallClass: 'B' as const,
    gasketCount: 2,
    gasketColor: null,
    steelThickness: 1.5,
    interiorColorId: 'white',
    exteriorColorId: 'white',
    productionProfileSystemId: 'real-case-70',
    productionProfileSystemName: 'Real 70',
    productionProfileSystemVersion: '1.0.0',
    productionProfileSystemStatus: 'VERIFIED' as const,
  };
}

function realProfileCatalog(caseSystem: ProductionProfileSystem): ProductionProfileSystem[] {
  return [
    caseSystem,
    childProfile('real-sash-70', 'REAL-KANAT-70', 'SASH'),
    childProfile('real-door-sash-70', 'REAL-KAPI-KANAT-70', 'DOOR_SASH'),
    childProfile('real-mullion-70', 'REAL-ORTA-70', 'MULLION'),
    childProfile('real-glazing-bead-24', 'REAL-CITA-24', 'GLAZING_BEAD'),
    childProfile('real-steel-70', 'REAL-SAC-70', 'REINFORCEMENT'),
  ];
}

function realProfileSystem(overrides: Partial<ProductionProfileSystem> = {}): ProductionProfileSystem {
  const now = '2026-08-29T00:00:00.000Z';
  return {
    id: 'real-case-70',
    companyId: 'company-1',
    catalogProfileId: 'real-case-70',
    stockCode: 'REAL-KASA-70',
    manufacturerCode: null,
    displayName: 'Real 70 Kasa Sistemi',
    brand: 'Real',
    seriesName: '70',
    version: '1.0.0',
    profileType: 'CASE',
    materialType: 'PVC',
    color: 'white',
    status: 'VERIFIED',
    verificationStatus: 'measured',
    sourceReferences: [{ manufacturer: 'Atolye', catalogName: 'Gercek test katalogu' }],
    profileCatalog: [],
    frameProfileCode: 'REAL-KASA-70',
    sashProfileCode: 'REAL-KANAT-70',
    doorSashProfileCode: 'REAL-KAPI-KANAT-70',
    mullionProfileCode: 'REAL-ORTA-70',
    glazingBeadProfileCode: 'REAL-CITA-24',
    hardwareSetCode: 'REAL-VIDA',
    productionOverrides: {
      weldingAllowanceMethod: 'ADD_TO_CUT',
      weldingAllowanceMm: 4,
      weldingAllowanceScope: 'PER_PIECE_TOTAL',
      sawKerfMm: 3,
      kerfStrategy: 'PER_PIECE_CUT',
      stockLengthMm: 6000,
      horizontalCutAngleDeg: 45,
      verticalCutAngleDeg: 45,
    },
    companyCompatibilities: [
      compatibility('real-sash-70', 'SASH'),
      compatibility('real-door-sash-70', 'DOOR_SASH'),
      compatibility('real-mullion-70', 'MULLION'),
      compatibility('real-glazing-bead-24', 'GLAZING_BEAD'),
    ],
    companyProductionRules: [
      cutRule('case-cut', 'CASE', 'OUTER_DIMENSION', 64),
      cutRule('sash-cut', 'SASH', 'SASH', 120),
      cutRule('door-cut', 'DOOR_SASH', 'DOOR_SASH', 140),
      cutRule('mullion-cut', 'MULLION', 'MULLION', 80),
      glazingRule('fixed-glass', 'FIXED_GLAZING_OPENING', 100),
      glazingRule('sash-glass', 'SASH_INNER_OPENING', 150),
      glazingRule('door-glass', 'DOOR_GLAZING_OPENING', 170),
      reinforcementRule(),
      accessoryRule('door-hinge', 'DOOR', 'HINGE', 'hinge-real'),
      accessoryRule('door-handle', 'DOOR_SASH', 'HANDLE', 'handle-real'),
      accessoryRule('turn-handle', 'TURN_SASH', 'HANDLE', 'handle-real'),
    ],
    weldingAllowanceMode: 'ADD_TO_CUT_LENGTH',
    technicalValues: technicalValues(),
    cuttingRules: [],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function childProfile(
  id: string,
  stockCode: string,
  profileType: NonNullable<ProductionProfileSystem['profileType']>,
): ProductionProfileSystem {
  const now = '2026-08-29T00:00:00.000Z';
  return {
    ...realProfileSystem({ companyCompatibilities: [], companyProductionRules: [] }),
    id,
    catalogProfileId: id,
    stockCode,
    displayName: stockCode,
    profileType,
    frameProfileCode: stockCode,
    sashProfileCode: undefined,
    doorSashProfileCode: undefined,
    mullionProfileCode: undefined,
    glazingBeadProfileCode: undefined,
    createdAt: now,
    updatedAt: now,
  };
}

function compatibility(
  targetProfileId: string,
  compatibilityType: NonNullable<ProductionProfileSystem['profileType']>,
): NonNullable<ProductionProfileSystem['companyCompatibilities']>[number] {
  return {
    id: `compat-${targetProfileId}`,
    companyId: 'company-1',
    productionProfileSystemId: 'real-case-70',
    sourceProfileId: 'real-case-70',
    targetProfileId,
    compatibilityType,
    sourceType: 'WORKSHOP_VERIFIED',
    verificationStatus: 'VERIFIED',
    status: 'ACTIVE',
    createdAt: '2026-08-29T00:00:00.000Z',
    updatedAt: '2026-08-29T00:00:00.000Z',
  };
}

function cutRule(
  id: string,
  resultProfileType: NonNullable<CompanyProductionRule['resultProfileType']>,
  referenceContext: CompanyProductionRule['referenceContext'],
  valueMm: number,
): CompanyProductionRule {
  return baseRule({
    id,
    ruleType: 'CUT',
    resultProfileType,
    resultProfileId: null,
    referenceContext,
    operation: 'SUBTRACT',
    valueMm,
  });
}

function glazingRule(
  id: string,
  targetContext: NonNullable<CompanyProductionRule['targetContext']>,
  valueMm: number,
): CompanyProductionRule {
  return baseRule({
    id,
    ruleType: 'GLAZING',
    targetContext,
    referenceContext: 'GLASS_OPENING',
    operation: 'SUBTRACT',
    valueMm,
    widthOperation: 'SUBTRACT',
    widthValueMm: valueMm,
    heightOperation: 'SUBTRACT',
    heightValueMm: valueMm,
  });
}

function reinforcementRule(): CompanyProductionRule {
  return baseRule({
    id: 'steel-rule',
    ruleType: 'REINFORCEMENT',
    sourceProfileType: null,
    reinforcementProfileId: 'real-steel-70',
    reinforcementReferenceContext: 'PVC_FINAL_CUT_LENGTH',
    quantityRule: 'ONE_PER_SOURCE_PIECE',
    referenceContext: 'PROFILE_LENGTH',
    operation: 'SUBTRACT',
    valueMm: 40,
  });
}

function accessoryRule(
  id: string,
  accessoryTargetContext: NonNullable<CompanyProductionRule['accessoryTargetContext']>,
  accessoryCategory: NonNullable<CompanyProductionRule['accessoryCategory']>,
  accessoryId: string,
): CompanyProductionRule {
  return baseRule({
    id,
    ruleType: 'ACCESSORY',
    accessoryTargetContext,
    accessoryCategory,
    accessoryId,
    accessoryUnit: 'PIECE',
    quantityCalculationType: 'FIXED_PER_TARGET',
    quantity: 1,
    referenceContext: 'OTHER',
    operation: 'ADD',
    valueMm: 0,
  });
}

function baseRule(overrides: Partial<CompanyProductionRule> & Pick<CompanyProductionRule, 'id' | 'ruleType'>): CompanyProductionRule {
  const { id, ruleType, ...rest } = overrides;
  return {
    id,
    companyId: 'company-1',
    productionProfileSystemId: 'real-case-70',
    ruleType,
    resultProfileType: null,
    resultProfileId: null,
    referenceContext: 'OTHER',
    operation: 'SUBTRACT',
    valueMm: 0,
    sourceType: 'WORKSHOP_VERIFIED',
    verificationStatus: 'VERIFIED',
    verifiedAt: '2026-08-29T00:00:00.000Z',
    verifiedByUserId: 'test',
    status: 'ACTIVE',
    createdAt: '2026-08-29T00:00:00.000Z',
    updatedAt: '2026-08-29T00:00:00.000Z',
    ...rest,
  };
}

function technicalValues(): ProfileSystemTechnicalValues {
  return {
    stockLengthMm: tv(6000, 'MM'),
    horizontalFrameAdjustmentMm: tv(0, 'MM'),
    verticalFrameAdjustmentMm: tv(0, 'MM'),
    horizontalCutAngleDeg: tv(45, 'DEGREE'),
    verticalCutAngleDeg: tv(45, 'DEGREE'),
    sawKerfMm: tv(3, 'MM'),
    startTrimMm: tv(0, 'MM'),
    endTrimMm: tv(0, 'MM'),
    weldingAllowanceMmPerEnd: tv(2, 'MM'),
    glazingBeadHorizontalDeductionMm: tv(8, 'MM'),
    glazingBeadVerticalDeductionMm: tv(8, 'MM'),
    screwCountPerWindow: tv(12, 'PIECE'),
    glassMinMm: tv(20, 'MM'),
    glassMaxMm: tv(32, 'MM'),
  };
}

function tv(value: number, unit: TechnicalValue['unit']): TechnicalValue {
  return {
    value,
    unit,
    status: 'VERIFIED',
    verifiedAt: '2026-08-29T00:00:00.000Z',
  };
}

function accessoryInventory(): InventoryItem[] {
  const now = '2026-08-29T00:00:00.000Z';
  return [
    inventoryItem('hinge-real', 'REAL-HINGE', 'Kapi mentesesi', 100),
    inventoryItem('handle-real', 'REAL-HANDLE', 'Kol', 100),
    inventoryItem('REAL-VIDA', 'REAL-VIDA', 'Vida', 1000, 'CONSUMABLE'),
  ].map((item) => ({ ...item, createdAt: now, updatedAt: now }));
}

function inventoryItem(
  referenceId: string,
  stockCode: string,
  name: string,
  onHandQuantity: number,
  itemType: InventoryItem['itemType'] = 'ACCESSORY',
): InventoryItem {
  return {
    id: `stock-${referenceId}`,
    companyId: 'company-1',
    itemType,
    referenceId,
    stockCode,
    name,
    unit: 'PIECE',
    onHandQuantity,
    reservedQuantity: 0,
    trackingPolicy: 'TRACKED',
    status: 'ACTIVE',
    createdAt: '2026-08-29T00:00:00.000Z',
    updatedAt: '2026-08-29T00:00:00.000Z',
  };
}
