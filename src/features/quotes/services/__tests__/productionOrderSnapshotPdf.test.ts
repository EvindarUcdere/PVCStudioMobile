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
    const {
      buildProductionOrderPositionsAndProfileCutListHtmlForTest,
      buildProductionOrderSnapshotHtmlForTest,
    } = await import('../pdfService');
    const positions = [
      positionFixture(1, 'design-1', 'Mutfak Pencere'),
      positionFixture(2, 'design-2', 'Salon Kapi'),
      positionFixture(3, 'design-3', 'Blocked Kapi', { safetyStatus: 'BLOCKED' }),
    ];
    const order = orderFixture(positions);

    const html = buildProductionOrderSnapshotHtmlForTest(order, defaultCompanyProfile);

    expect(html).toContain('IMALAT POZ CIZIMLERI');
    expect(buildProductionOrderPositionsAndProfileCutListHtmlForTest(order, defaultCompanyProfile)).toContain(
      'POZLAR VE PROFIL KESIM LISTESI',
    );
    expect(buildProductionOrderPositionsAndProfileCutListHtmlForTest(order, defaultCompanyProfile)).toContain(
      'PROFIL KESIM LISTESI',
    );
    expect(html).toContain('Poz 1 / Ad: 1');
    expect(html).toContain('Poz 2 / Ad: 1');
    expect(html).toContain('Poz 3 / Ad: 1');
    expect(html).toContain('Siparis No');
    expect(html).toContain('Adres');
    expect(html).toContain('Musteri Telefon No');
    expect(html).toContain('Cari Unvan');
    expect(html).not.toContain('Fiyat Teklif Alani');
    expect(html).toContain('Toplam Poz Adedi');
    expect(html).toContain('Toplam Dograma Adedi');
    expect(html).not.toContain('cover-position-name');
    expect(html).not.toContain('Acilim: Eksik');
    expect(html).not.toContain('Cam/dolgu: Eksik');
    expect(html).not.toContain('POZ 1 Malzeme Listesi');
    expect(html).not.toContain('POZ 2 Malzeme Listesi');
    expect(html).not.toContain('POZ 3 Malzeme Listesi');
    expect(html).toContain('PROFIL KESIM LISTESI');
    expect(html).toContain('<th>Stok Kodu</th>');
    expect(html).toContain('<th>Profil</th>');
    expect(html).toContain('<th>Parca</th>');
    expect(html).toContain('<th>Yatay</th>');
    expect(html).toContain('<th>Dikey</th>');
    expect(html).toContain('<th>K. Acisi</th>');
    expect(html).toContain('Kasa Profilleri');
    expect(html).toContain('CAM / DOLGU LISTESI');
    expect(html).toContain('DESTEK SACI KESIM LISTESI');
    expect(html).toContain('AKSESUAR LISTESI');
    expect(html).toContain('STOK / CUBUK OPTIMIZASYONU');
    expect(html).toContain('Is Emri Toplam Malzeme Ozeti');
    expect(html).toContain('POZ 1');
    expect(html).toContain('POZ 2');
    expect(html).toContain('POZ 3');
    expect(html).toContain('POZ 3: Eksik kural');
    expect(html).not.toContain('URETIME HAZIR DEGIL');
    expect(html).not.toContain('Fiyat Snapshot');
    expect(html).not.toContain('Fiyat Dokumu');
    expect(html).not.toContain('grandTotal');
    expect(html).not.toContain('sash-left');
    expect(html).not.toContain('mullion-1');
  }, 10_000);

  it('prints offer totals only when price visibility is explicitly enabled', async () => {
    vi.stubGlobal('__DEV__', false);
    const { buildProductionOrderSnapshotHtmlForTest } = await import('../pdfService');
    const order = orderFixture([positionFixture(1, 'design-priced', 'Fiyatli Poz')]);

    const hiddenHtml = buildProductionOrderSnapshotHtmlForTest(order, defaultCompanyProfile, {
      quoteTotal: 12345,
      showPrices: false,
    });
    const adminHtml = buildProductionOrderSnapshotHtmlForTest(order, defaultCompanyProfile, {
      quoteTotal: 12345,
      showPrices: true,
    });

    expect(hiddenHtml).not.toContain('Fiyat Teklif Alani');
    expect(hiddenHtml).not.toContain('12.345 TL');
    expect(adminHtml).toContain('Fiyat Teklif Alani');
    expect(adminHtml).toContain('12.345 TL');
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

    expect(html).toContain('Gen: 733 / 734 / 733 | Yuk: 1585 / 635 mm');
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

    expect(html).toContain('legacy/taslak snapshot');
    expect(html).not.toContain('cover-position-safety');
  });

  it('keeps many positions in the compact drawing overview and avoids per-position material sections', async () => {
    vi.stubGlobal('__DEV__', false);
    const { buildProductionOrderSnapshotHtmlForTest } = await import('../pdfService');
    const order = orderFixture(
      Array.from({ length: 17 }, (_, index) =>
        positionFixture(index + 1, `design-${index + 1}`, `Poz ${index + 1}`),
      ),
    );

    const html = buildProductionOrderSnapshotHtmlForTest(order, defaultCompanyProfile);

    expect(html.match(/<div class="cover-position-card">/g)).toHaveLength(17);
    expect(html.match(/Malzeme Listesi/g)).toBeNull();
    expect(html.match(/PROFIL KESIM LISTESI/g)).toHaveLength(1);
    expect(html.match(/CAM \/ DOLGU LISTESI/g)).toHaveLength(1);
    expect(html).toContain('POZ 17');
  });

  it('aggregates repeated snapshot materials and keeps position references in production pdf tables', async () => {
    vi.stubGlobal('__DEV__', false);
    const { buildProductionOrderSnapshotHtmlForTest } = await import('../pdfService');
    const first = positionFixture(1, 'design-1', 'Mutfak Pencere');
    const second = positionFixture(2, 'design-2', 'Salon Pencere');

    first.productionOutputs.cuts = [
      { ...first.productionOutputs.cuts[0]!, stockCode: 'PVC-CUT-100', profileName: 'Kasa', quantity: 1 },
    ];
    second.productionOutputs.cuts = [
      { ...second.productionOutputs.cuts[0]!, stockCode: 'PVC-CUT-100', profileName: 'Kasa', quantity: 1 },
    ];
    first.productionOutputs.productionMaterials.profileRows = [
      { profileId: 'case-1', stockCode: 'PVC-100', profileType: 'CASE', cutLengthMm: 1100, quantity: 2, sourceIds: ['frame'] },
    ];
    second.productionOutputs.productionMaterials.profileRows = [
      { profileId: 'case-1', stockCode: 'PVC-100', profileType: 'CASE', cutLengthMm: 1100, quantity: 3, sourceIds: ['frame'] },
    ];
    first.productionOutputs.productionMaterials.glassRows = [
      { glassType: '4+16+4', widthMm: 900, heightMm: 1100, quantity: 1, sourceOpeningIds: ['panel-1'], status: 'SUCCESS' },
    ];
    second.productionOutputs.productionMaterials.glassRows = [
      { glassType: '4+16+4', widthMm: 900, heightMm: 1100, quantity: 2, sourceOpeningIds: ['panel-1'], status: 'SUCCESS' },
    ];
    first.productionOutputs.workshopPdfData.productionMaterialSummary = first.productionOutputs.productionMaterials;
    second.productionOutputs.workshopPdfData.productionMaterialSummary = second.productionOutputs.productionMaterials;
    const order = orderFixture([first, second]);

    const html = buildProductionOrderSnapshotHtmlForTest(order, defaultCompanyProfile);

    expect(html).toMatch(/PVC-CUT-100[\s\S]*Kasa[\s\S]*<td>2<\/td>[\s\S]*POZ 1, POZ 2/);
    expect(html).toMatch(/PVC-100[\s\S]*5 adet/);
    expect(html).toMatch(/4\+16\+4[\s\S]*3 adet/);
    expect(html).toContain('Bu PDF canli master veriden yeniden hesaplanmadi; ProductionOrder snapshot verisi kullanildi.');
  });

  it('keeps odd merged cut quantities intact in profile cut tables', async () => {
    vi.stubGlobal('__DEV__', false);
    const { buildProductionOrderSnapshotHtmlForTest } = await import('../pdfService');
    const position = positionFixture(1, 'design-odd-cuts', 'Uc Ayni Dikey Kesim');
    position.productionOutputs.cuts = [
      {
        profileId: 'case-1',
        stockCode: 'PVC-ODD',
        profileName: 'Kasa',
        profileType: 'CASE',
        cutLengthMm: 1180,
        quantity: 3,
        verticalAngle: 45,
        status: 'READY',
      },
    ];
    const order = orderFixture([position]);

    const html = buildProductionOrderSnapshotHtmlForTest(order, defaultCompanyProfile);

    expect(html).toMatch(/PVC-ODD[\s\S]*<td>Kasa<\/td>[\s\S]*<td>Dikey<\/td>[\s\S]*<td>3<\/td>[\s\S]*1\.180/);
    expect(html).not.toMatch(/PVC-ODD[\s\S]*<td>1<\/td>[\s\S]*PVC-ODD[\s\S]*<td>1<\/td>/);
  });

  it('multiplies production order cut rows by the frozen position quantity', async () => {
    vi.stubGlobal('__DEV__', false);
    const { buildProductionOrderProfileCutListHtmlForTest } = await import('../pdfService');
    const position = positionFixture(1, 'design-quantity-3', 'Uc Adet Pencere', { quantity: 3 });
    position.productionOutputs.cuts = [
      {
        profileId: 'case-1',
        stockCode: 'PVC-QTY',
        profileName: 'Kasa',
        profileType: 'CASE',
        cutLengthMm: 1100,
        quantity: 2,
        verticalAngle: 45,
        status: 'READY',
      },
    ];
    const order = orderFixture([position]);

    const html = buildProductionOrderProfileCutListHtmlForTest(order, defaultCompanyProfile);

    expect(html).toMatch(/PVC-QTY[\s\S]*<td>Kasa<\/td>[\s\S]*<td>Sag dikey<\/td>[\s\S]*<td>3<\/td>/);
    expect(html).toMatch(/PVC-QTY[\s\S]*<td>Kasa<\/td>[\s\S]*<td>Sol dikey<\/td>[\s\S]*<td>3<\/td>/);
  });

  it('prints cut angles inside stock bar plans', async () => {
    vi.stubGlobal('__DEV__', false);
    const { buildProductionOrderSnapshotHtmlForTest } = await import('../pdfService');
    const position = positionFixture(1, 'design-stock-angles', 'Egimli Kesim');
    position.productionOutputs.stockOptimization = [
      {
        status: 'COMPLETE',
        profileId: 'PVC-EGIM',
        stockLengthMm: 6000,
        sawKerfMm: 3,
        requiredBars: 1,
        totalCutLengthMm: 2460,
        totalKerfLossMm: 3,
        totalRemainingMm: 3537,
        bars: [
          {
            barIndex: 1,
            cuts: [
              { cutId: 'top-1', lengthMm: 1360, angleLabel: 'Sol 58 / Sag 32', partLabel: 'Ust egimli kasa profili' },
              { cutId: 'side-1', lengthMm: 1100, angleLabel: 'Alt 45 / Ust 45', partLabel: 'Sol dikey' },
            ],
            usedMaterialMm: 2463,
            kerfLossMm: 3,
            remainingMm: 3537,
          },
        ],
        warnings: [],
      },
    ];
    const order = orderFixture([position]);

    const html = buildProductionOrderSnapshotHtmlForTest(order, defaultCompanyProfile);

    expect(html).toContain('Kesimler ve Acilar');
    expect(html).toContain('1.360 mm (Ust egimli kasa profili; Sol 58 / Sag 32)');
    expect(html).toContain('1.100 mm (Sol dikey; Alt 45 / Ust 45)');
  });

  it('renders profile-cut-only PDFs from the production order snapshot', async () => {
    vi.stubGlobal('__DEV__', false);
    const { buildProductionOrderProfileCutListHtmlForTest } = await import('../pdfService');
    const order = orderFixture([positionFixture(1, 'profile-only-design', 'Profil Kesim Pozu')]);

    const html = buildProductionOrderProfileCutListHtmlForTest(order, defaultCompanyProfile);

    expect(html).toContain('PROFIL KESIM LISTESI');
    expect(html).toContain('PVC-001');
    expect(html).toContain('Kasa');
    expect(html).toContain('Bu PDF canli master veriden yeniden hesaplanmadi; ProductionOrder snapshot verisi kullanildi.');
    expect(html).not.toContain('<div class="cover-position-card">');
    expect(html).not.toContain('CAM / DOLGU LISTESI');
    expect(html).not.toContain('AKSESUAR LISTESI');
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
    quantity?: number;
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
    quantity: options.quantity ?? 1,
    sourceDesignVersion: 1,
    sourceDesignUpdatedAt: '2026-08-18T09:00:00.000Z',
    designSnapshot: {
      id: designId,
      name,
      width: design.width,
      height: design.height,
      quantity: options.quantity ?? design.quantity,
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
