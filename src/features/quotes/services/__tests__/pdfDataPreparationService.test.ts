import { describe, expect, it, vi } from 'vitest';

import { createEmptyDesignProject } from '../../../../domain/designs/factories/createEmptyDesignProject';
import { defaultPriceEstimateRates } from '../../../../domain/designs/pricing/calculateDesignPriceEstimate';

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
    expect(prepared?.workshopPdfData.warnings).toEqual([]);
  });
});
