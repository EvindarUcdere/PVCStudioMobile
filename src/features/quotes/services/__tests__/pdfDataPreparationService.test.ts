import { describe, expect, it, vi } from 'vitest';

import { createEmptyDesignProject } from '../../../../domain/designs/factories/createEmptyDesignProject';
import { defaultPriceEstimateRates } from '../../../../domain/designs/pricing/calculateDesignPriceEstimate';
import { DesignNode } from '../../../../domain/designs/entities/DesignNode';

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
    expect(prepared?.productionSafety.canCreateProductionPdf).toBe(false);
    expect(prepared?.workshopPdfData.warnings).toContain('TASLAKTIR - URETIM ICIN KULLANMAYIN.');
    expect(prepared?.workshopPdfData.warnings).toContain(
      'Demo profil sistemi uretim icin kullanilamaz. Gercek firma profil sistemi secilmeli.',
    );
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

function panel(glassTypeId: string, insectScreen: 'fixed' | null): DesignNode {
  return {
    id: `panel-${glassTypeId}-${insectScreen ?? 'none'}`,
    type: 'panel',
    openingType: 'fixed',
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
