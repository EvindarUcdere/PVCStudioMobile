import { describe, expect, it, vi } from 'vitest';

import { defaultCompanyProfile } from '../../../../domain/company/entities/CompanyProfile';
import { ProductionOrder, ProductionOrderPosition } from '../../../../domain/production-orders/entities/ProductionOrder';
import { createEmptyDesignProject } from '../../../../domain/designs/factories/createEmptyDesignProject';
import { createPanelNode } from '../../../../domain/designs/factories/createPanelNode';
import { createSplitNode } from '../../../../domain/designs/factories/createSplitNode';

vi.mock('expo-print', () => ({
  printToFileAsync: vi.fn(),
}));

vi.mock('expo-sharing', () => ({
  isAvailableAsync: vi.fn(),
  shareAsync: vi.fn(),
}));

vi.mock('expo', () => ({
  requireNativeModule: vi.fn(() => ({})),
}));

vi.mock('expo-modules-core', () => ({
  requireNativeModule: vi.fn(() => ({})),
}));

vi.mock('expo-sqlite', () => ({
  openDatabaseAsync: vi.fn(),
}));

vi.mock('react-native', () => ({
  Platform: { OS: 'web' },
  StyleSheet: { create: <T>(styles: T) => styles },
}));

vi.mock('../../../../database/repositories/CompanyProfileRepository', () => ({
  getCompanyProfile: vi.fn(async () => defaultCompanyProfile),
}));

describe('production order snapshot PDF', () => {
  it('renders the professional job-level PDF without child nodes as positions', async () => {
    vi.stubGlobal('__DEV__', false);
    const { buildProductionOrderSnapshotHtmlForTest } = await import('../pdfService');
    const positions = [
      positionFixture(1, 'design-1', 'Mutfak Pencere'),
      positionFixture(2, 'design-2', 'Salon Kapi'),
      positionFixture(3, 'design-3', 'Blocked Kapi', { safetyStatus: 'BLOCKED' }),
    ];
    const order = orderFixture(positions);

    const html = buildProductionOrderSnapshotHtmlForTest(order, defaultCompanyProfile);

    expect(html).toContain('Is Emri Ozeti');
    expect(html).toContain('Poz Ozeti ve Cizimler');
    expect(html).toContain('Poz: 1 / Ad: 1');
    expect(html).toContain('Poz: 2 / Ad: 1');
    expect(html).toContain('Poz: 3 / Ad: 1');
    expect(html).toContain('POZ 1 Malzeme Listesi');
    expect(html).toContain('POZ 2 Malzeme Listesi');
    expect(html).toContain('POZ 3 Malzeme Listesi');
    expect(html).toContain('PVC Kesim Listesi');
    expect(html).toContain('Cam / Dolgu Listesi');
    expect(html).toContain('Destek Saci / Takviye');
    expect(html).toContain('Aksesuar Listesi');
    expect(html).toContain('Is Emri Toplam Malzeme Ozeti');
    expect(html).toContain('URETIME HAZIR DEGIL');
    expect(html).not.toContain('Fiyat Snapshot');
    expect(html).not.toContain('Fiyat Dokumu');
    expect(html).not.toContain('grandTotal');
    expect(html).not.toContain('sash-left');
    expect(html).not.toContain('mullion-1');
  });

  it('renders measured split sizes for a multi-split single position', async () => {
    vi.stubGlobal('__DEV__', false);
    const { buildProductionOrderSnapshotHtmlForTest } = await import('../pdfService');
    const measuredRoot = {
      id: 'frame-measured',
      type: 'frame' as const,
      child: createSplitNode({
        direction: 'horizontal',
        ratio: 1585 / 2220,
        sizesMm: [1585, 635],
        first: createSplitNode({
          direction: 'vertical',
          ratio: 733 / 2200,
          sizesMm: [733, 1467],
          first: createPanelNode(),
          second: createSplitNode({
            direction: 'vertical',
            ratio: 734 / 1467,
            sizesMm: [734, 733],
            first: createPanelNode(),
            second: createPanelNode(),
          }),
        }),
        second: createPanelNode({ glass: { glassTypeId: 'pvc-panel', formula: 'PVC dolgu', thickness: null, color: 'white', pattern: 'solid', lowE: false, tempered: false, laminated: false, decorativeBar: null } }),
      }),
    };
    const order = orderFixture([
      positionFixture(1, 'multi-split', 'Cok Bolmeli Tek Poz', {
        width: 2200,
        height: 2220,
        rootNode: measuredRoot,
      }),
    ]);

    const html = buildProductionOrderSnapshotHtmlForTest(order, defaultCompanyProfile);

    expect(html).toContain('Toplam genislik');
    expect(html).toContain('733 / 734 / 733 mm');
    expect(html).toContain('Toplam yukseklik');
    expect(html).toContain('1585 / 635 mm');
    expect(html.match(/<div class="cover-position-drawing">/g)).toHaveLength(1);
    expect(html.match(/<div class="po-drawing-grid">/g)).toBeNull();
  });

  it('marks legacy positions explicitly', async () => {
    vi.stubGlobal('__DEV__', false);
    const { buildProductionOrderSnapshotHtmlForTest } = await import('../pdfService');
    const order = orderFixture([
      positionFixture(1, 'legacy-design', 'Legacy Poz', { calculationStatus: 'LEGACY' }),
    ]);

    const html = buildProductionOrderSnapshotHtmlForTest(order, defaultCompanyProfile);

    expect(html).toContain('TASLAK / LEGACY');
    expect(html).toContain('legacy/taslak snapshot');
  });
});

function orderFixture(positions: ProductionOrderPosition[]): ProductionOrder {
  return {
    id: 'production-order-job-1-v1',
    companyId: 'company-1',
    jobId: 'job-1',
    quoteId: null,
    productionNumber: 'job-1-R1',
    revisionNumber: 1,
    status: 'READY_FOR_PRODUCTION',
    positions,
    jobSnapshotFingerprint: 'fnv1a-job',
    createdAt: '2026-08-18T09:00:00.000Z',
    createdByUserId: null,
    updatedAt: '2026-08-18T09:00:00.000Z',
    supersedesProductionOrderId: null,
  };
}

function positionFixture(
  positionNo: number,
  designId: string,
  name: string,
  options: {
    width?: number;
    height?: number;
    rootNode?: ProductionOrderPosition['designSnapshot']['rootNode'];
    safetyStatus?: 'SAFE' | 'BLOCKED';
    calculationStatus?: 'COMPLETE' | 'LEGACY';
  } = {},
): ProductionOrderPosition {
  const design = createEmptyDesignProject({
    name,
    width: options.width ?? 1200,
    height: options.height ?? 1400,
    jobId: 'job-1',
  });
  const productionSafety = {
    status: options.safetyStatus ?? 'SAFE',
    issues: options.safetyStatus === 'BLOCKED' ? [{ code: 'CALCULATION_BLOCKED' as const, message: 'Eksik kural', severity: 'blocked' as const }] : [],
    canCreateProductionPdf: options.safetyStatus !== 'BLOCKED',
    canCreateDraftPreviewPdf: true,
  };
  const productionMaterials = {
    profileRows: [{ profileId: 'frame-1', stockCode: 'PVC-001', profileType: 'CASE' as const, cutLengthMm: 1100, quantity: 2, sourceIds: ['frame'] }],
    glassRows: [{ glassType: '4+16+4', widthMm: 900, heightMm: 1100, quantity: 1, sourceOpeningIds: ['panel-1'], status: 'SUCCESS' as const }],
    reinforcementRows: [{ reinforcementProfileId: 'sac-1', stockCode: 'SAC-001', cutLengthMm: 1050, quantity: 2, sourceCutResultIds: ['cut-1'], sourceProfileIds: ['frame-1'], status: 'SUCCESS' as const }],
    accessoryRows: [{ accessoryId: 'handle-1', stockCode: 'AKS-001', name: 'Kol', category: 'HANDLE' as const, unit: 'PIECE' as const, quantity: 1, sourceTargetIds: ['panel-1'], status: 'SUCCESS' as const }],
    warnings: [],
    blockers: [],
  };

  return {
    id: `position-${positionNo}`,
    positionNo,
    designId,
    quantity: 1,
    sourceDesignVersion: 1,
    sourceDesignUpdatedAt: '2026-08-18T09:00:00.000Z',
    designSnapshot: {
      id: designId,
      name,
      width: design.width,
      height: design.height,
      quantity: design.quantity,
      unit: 'mm',
      jobId: 'job-1',
      jobName: null,
      customerId: null,
      profileSystem: null,
      defaultGlass: null,
      accessories: [],
      rootNode: options.rootNode ?? design.rootNode,
      sourceUpdatedAt: '2026-08-18T09:00:00.000Z',
      sourceVersion: 1,
    },
    productionOutputs: {
      calculationVersion: 'production-order-v1',
      calculatedAt: '2026-08-18T09:00:00.000Z',
      profiles: [],
      cuts: [{ profileId: 'frame-1', stockCode: 'PVC-001', profileName: 'Kasa', profileType: 'CASE', cutLengthMm: 1100, quantity: 2, horizontalAngle: 45, verticalAngle: 45, status: 'READY' }],
      glazing: productionMaterials.glassRows,
      reinforcement: productionMaterials.reinforcementRows,
      accessories: productionMaterials.accessoryRows,
      productionMaterials,
      stockOptimization: [],
      stockAvailability: [],
      pricing: {
        pricingStatus: 'EXACT',
        pricingSource: 'PROFILE_PRICE',
        currency: 'TRY',
        grandTotal: 0,
        warnings: [],
        lines: [],
      },
      productionSafety,
      workshopPdfData: {
        calculationStatus: options.calculationStatus ?? 'COMPLETE',
        statusLabel: 'Uretime hazir',
        generatedAt: '2026-08-18T09:00:00.000Z',
        cutRows: [],
        profileCutListRows: [],
        stockPlans: [],
        productionMaterialSummary: productionMaterials,
        stockAvailability: [],
        warnings: options.calculationStatus === 'LEGACY' ? ['Legacy akis'] : [],
        productionSafety,
      },
      quotePdfData: {
        pricingStatus: 'EXACT',
        pricingSource: 'PROFILE_PRICE',
        currency: 'TRY',
        grandTotal: 0,
        warnings: [],
        lines: [],
      },
    },
    snapshotFingerprint: `fnv1a-position-${positionNo}`,
  };
}
