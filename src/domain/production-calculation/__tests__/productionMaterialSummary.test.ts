import { describe, expect, it } from 'vitest';

import { buildProductionMaterialSummary } from '../productionMaterialSummary';
import { FrameCutPiece } from '../types';

describe('productionMaterialSummary', () => {
  it('combines profile, glass, reinforcement and accessory rows without recalculating quantities', () => {
    const summary = buildProductionMaterialSummary({
      frameCuts: [frameCut()],
      glassRows: [{
        glassType: '4+16+4',
        thicknessMm: 24,
        widthMm: 780,
        heightMm: 1180,
        quantity: 2,
        sourceOpeningIds: ['glass-1', 'glass-2'],
        status: 'SUCCESS',
      }],
      reinforcementRows: [{
        reinforcementProfileId: 'steel-1',
        stockCode: 'STL-001',
        name: 'Destek saci',
        cutLengthMm: 1400,
        quantity: 2,
        sourceCutResultIds: ['cut-1', 'cut-2'],
        sourceProfileIds: ['case-1'],
        status: 'SUCCESS',
      }],
      accessoryRows: [{
        accessoryId: 'handle-1',
        stockCode: 'HND-001',
        name: 'Kol',
        category: 'HANDLE',
        unit: 'PIECE',
        quantity: 2,
        sourceTargetIds: ['sash-1', 'sash-2'],
        status: 'SUCCESS',
      }],
    });

    expect(summary.profileRows[0]).toMatchObject({
      stockCode: 'FRAME-001',
      cutLengthMm: 1442,
      quantity: 2,
    });
    expect(summary.glassRows[0]?.quantity).toBe(2);
    expect(summary.reinforcementRows[0]?.cutLengthMm).toBe(1400);
    expect(summary.accessoryRows[0]?.stockCode).toBe('HND-001');
  });
});

function frameCut(): FrameCutPiece {
  return {
    component: 'OUTER_FRAME',
    profileCode: 'FRAME-001',
    reference: 'PRE_WELD_CUT_LENGTH',
    orientation: 'HORIZONTAL',
    cutLengthMm: 1442,
    quantity: 2,
    angleStartDeg: 45,
    angleEndDeg: 45,
    calculationTrace: [],
  };
}
