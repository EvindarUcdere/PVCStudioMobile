import { describe, expect, it } from 'vitest';

import {
  buildProductionOrderPosition,
  buildProductionSnapshot,
  createJobDesignVersionSetFingerprint,
  createJobSnapshotFingerprint,
  needsNewJobProductionRevision,
  needsNewProductionRevision,
  sanitizeForSnapshot,
} from '../buildProductionSnapshot';
import { createEmptyDesignProject } from '../../designs/factories/createEmptyDesignProject';
import { productionOrderSchema } from '../productionOrderSchema';
import { DesignNode } from '../../designs/entities/DesignNode';

describe('buildProductionSnapshot', () => {
  it('freezes design dimensions and source version at creation time', () => {
    const design = {
      ...createEmptyDesignProject({ name: 'Kapi R1', width: 1500, height: 2100, jobId: 'job-1' }),
      id: 'design-1',
      version: 3,
      updatedAt: '2026-08-18T08:00:00.000Z',
    };
    const snapshot = buildProductionSnapshot({
      design,
      prepared: preparedData(),
      calculatedAt: '2026-08-18T09:00:00.000Z',
    });

    design.width = 1600;

    expect(snapshot.design.width).toBe(1500);
    expect(snapshot.design.height).toBe(2100);
    expect(snapshot.design.sourceVersion).toBe(3);
    expect(snapshot.cuts[0]).toMatchObject({ cutLengthMm: 1442, ruleTrace: 'rule-64' });
  });

  it('removes undefined and replaces non-finite numbers before persistence', () => {
    expect(sanitizeForSnapshot({ a: undefined, b: Number.NaN, c: Number.POSITIVE_INFINITY, d: 10 })).toEqual({
      b: null,
      c: null,
      d: 10,
    });
  });

  it('detects when the live design version is newer than the production order source version', () => {
    expect(needsNewProductionRevision({ designVersion: 4, currentProductionOrderSourceDesignVersion: 3 })).toBe(true);
    expect(needsNewProductionRevision({ designVersion: 3, currentProductionOrderSourceDesignVersion: 3 })).toBe(false);
    expect(needsNewProductionRevision({ designVersion: 3, currentProductionOrderSourceDesignVersion: null })).toBe(false);
  });

  it('creates one production position for one design', () => {
    const design = designFixture('design-1', 'Poz 1', 1);
    const position = buildProductionOrderPosition({
      positionNo: 1,
      design,
      prepared: preparedData(),
      calculatedAt: '2026-08-18T09:00:00.000Z',
    });

    expect(position).toMatchObject({
      id: 'position-1',
      positionNo: 1,
      designId: 'design-1',
      quantity: 1,
      sourceDesignVersion: 1,
    });
    expect(position.productionOutputs.cuts).toHaveLength(1);
    expect(position.productionOutputs.glazing).toHaveLength(1);
    expect(position.productionOutputs.reinforcement).toHaveLength(1);
    expect(position.productionOutputs.accessories).toHaveLength(1);
  });

  it('keeps three designs as three positions in one job snapshot fingerprint', () => {
    const designs = [
      designFixture('design-1', 'Poz 1', 1),
      designFixture('design-2', 'Poz 2', 1),
      designFixture('design-3', 'Poz 3', 1),
    ];
    const positions = designs.map((design, index) => buildProductionOrderPosition({
      positionNo: index + 1,
      design,
      prepared: preparedData(),
    }));

    expect(positions).toHaveLength(3);
    expect(new Set(positions.map((position) => position.designId))).toEqual(new Set(['design-1', 'design-2', 'design-3']));
    expect(createJobSnapshotFingerprint(positions)).toMatch(/^fnv1a-/);
    expect(createJobDesignVersionSetFingerprint(designs)).toBe(createJobDesignVersionSetFingerprint([...designs].reverse()));
  });

  it('treats a double sash design as one position, not child-node positions', () => {
    const design = {
      ...designFixture('double-sash-design', 'Cift Kanat', 2),
      rootNode: {
        ...designFixture('double-sash-design-root', 'Root', 1).rootNode,
        child: {
          id: 'split-1',
          type: 'split',
          direction: 'vertical',
          ratio: 0.5,
          first: {
            id: 'sash-left',
            type: 'panel',
            openingType: 'open-left',
            insectScreen: null,
            glass: null,
            accessories: [],
            notes: null,
          },
          second: {
            id: 'sash-right',
            type: 'panel',
            openingType: 'open-right',
            insectScreen: null,
            glass: null,
            accessories: [],
            notes: null,
          },
        } as DesignNode,
      },
    };

    const position = buildProductionOrderPosition({
      positionNo: 1,
      design,
      prepared: preparedData(),
    });

    expect(position.positionNo).toBe(1);
    expect(position.designId).toBe('double-sash-design');
  });

  it('detects job-level revision when only one design changes and keeps the old order immutable', () => {
    const designA = designFixture('design-1', 'Poz 1', 1);
    const designB = designFixture('design-2', 'Poz 2', 1);
    const positions = [designA, designB].map((design, index) => buildProductionOrderPosition({
      positionNo: index + 1,
      design,
      prepared: preparedData(),
    }));
    const order = productionOrderSchema.parse({
      id: 'production-order-job-1-v1',
      companyId: 'company-1',
      jobId: 'job-1',
      quoteId: null,
      productionNumber: 'job-1-R1',
      revisionNumber: 1,
      status: 'READY_FOR_PRODUCTION',
      positions,
      jobSnapshotFingerprint: createJobSnapshotFingerprint(positions),
      createdAt: '2026-08-18T09:00:00.000Z',
      createdByUserId: null,
      updatedAt: '2026-08-18T09:00:00.000Z',
      supersedesProductionOrderId: null,
    });
    const changedDesignB = { ...designB, version: 2 };

    expect(needsNewJobProductionRevision({ designs: [designA, changedDesignB], currentProductionOrder: order })).toBe(true);
    expect(order.positions.find((position) => position.designId === 'design-2')?.sourceDesignVersion).toBe(1);
  });

  it('parses legacy per-design production orders as a one-position order', () => {
    const design = designFixture('design-legacy', 'Legacy Poz', 1);
    const snapshot = buildProductionSnapshot({
      design,
      prepared: preparedData(),
      calculatedAt: '2026-08-18T09:00:00.000Z',
    });
    const parsed = productionOrderSchema.parse({
      id: 'legacy-order',
      companyId: 'company-1',
      jobId: 'job-1',
      designId: 'design-legacy',
      quoteId: null,
      productionNumber: 'job-1-design-legacy-R1',
      revisionNumber: 1,
      status: 'READY_FOR_PRODUCTION',
      sourceDesignVersion: 1,
      sourceDesignUpdatedAt: design.updatedAt,
      snapshot,
      snapshotFingerprint: snapshot.fingerprint,
      createdAt: '2026-08-18T09:00:00.000Z',
      createdByUserId: null,
      updatedAt: '2026-08-18T09:00:00.000Z',
      supersedesProductionOrderId: null,
    });

    expect(parsed.positions).toHaveLength(1);
    expect(parsed.positions[0]?.designId).toBe('design-legacy');
    expect(parsed.jobSnapshotFingerprint).toBe(snapshot.fingerprint);
  });
});

function designFixture(id: string, name: string, version: number) {
  return {
    ...createEmptyDesignProject({ name, width: 1500, height: 2100, jobId: 'job-1' }),
    id,
    version,
    createdAt: `2026-08-18T0${version}:00:00.000Z`,
    updatedAt: `2026-08-18T0${version}:30:00.000Z`,
  };
}

function preparedData() {
  const productionSafety = {
    status: 'SAFE' as const,
    issues: [],
    canCreateProductionPdf: true,
    canCreateDraftPreviewPdf: true,
  };

  return {
    productionSafety,
    quotePdfData: {
      pricingStatus: 'EXACT' as const,
      pricingSource: 'PROFILE_PRICE' as const,
      currency: 'TRY',
      grandTotal: 1000,
      warnings: [],
      lines: [{ label: 'Profil satis tutari', amount: 1000, currency: 'TRY', status: 'EXACT' as const }],
    },
    workshopPdfData: {
      calculationStatus: 'COMPLETE' as const,
      statusLabel: 'Uretime hazir',
      generatedAt: '2026-08-18T09:00:00.000Z',
      cutRows: [{
        profileId: 'frame-1',
        stockCode: 'STK-001',
        profileName: 'Kasa',
        profileType: 'CASE',
        color: 'white',
        cutLengthMm: 1442,
        quantity: 2,
        horizontalAngle: 45,
        verticalAngle: 45,
        status: 'READY' as const,
        ruleTrace: 'rule-64',
      }],
      profileCutListRows: [],
      stockPlans: [{
        status: 'COMPLETE' as const,
        profileId: 'frame-1',
        stockLengthMm: 6000,
        sawKerfMm: 3,
        requiredBars: 1,
        bars: [],
        warnings: [],
      }],
      productionMaterialSummary: {
        profileRows: [{
          profileId: 'frame-1',
          stockCode: 'STK-001',
          profileType: 'CASE',
          cutLengthMm: 1442,
          quantity: 2,
          sourceIds: ['top'],
        }],
        glassRows: [{
          glassType: '4+16+4',
          widthMm: 900,
          heightMm: 1200,
          quantity: 1,
          sourceOpeningIds: ['panel-1'],
          status: 'SUCCESS' as const,
        }],
        reinforcementRows: [{
          reinforcementProfileId: 'sac-1',
          cutLengthMm: 1400,
          quantity: 2,
          sourceCutResultIds: ['cut-1'],
          sourceProfileIds: ['frame-1'],
          status: 'SUCCESS' as const,
        }],
        accessoryRows: [{
          accessoryId: 'handle-1',
          name: 'Kapi kolu',
          category: 'HANDLE' as const,
          unit: 'PIECE' as const,
          quantity: 1,
          sourceTargetIds: ['panel-1'],
          status: 'SUCCESS' as const,
        }],
        warnings: [],
        blockers: [],
      },
      stockAvailability: [],
      warnings: [],
      productionSafety,
    },
  };
}
