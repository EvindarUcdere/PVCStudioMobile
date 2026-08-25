import { describe, expect, it } from 'vitest';

import {
  buildStockRequirementsFromProduction,
  checkStockAvailability,
  consumeReservedStock,
  createInventoryRemnant,
  getAvailableQuantity,
  InventoryItem,
  releaseReservedStock,
  reserveStock,
  returnConsumedStock,
  stockIn,
  StockMovement,
} from '../realInventory';
import { ProductionMaterialSummary } from '../../production-calculation/productionMaterialSummary';
import { StockOptimizationResult } from '../profileCutOptimization';

describe('realInventory', () => {
  it('calculates available quantity from on hand minus reserved', () => {
    expect(getAvailableQuantity(item({ onHandQuantity: 5, reservedQuantity: 3 }))).toBe(2);
  });

  it('reserves stock without changing on hand quantity', () => {
    const result = reserveStock({ item: item({ onHandQuantity: 5, reservedQuantity: 0 }), quantity: 3, idempotencyKey: 'reserve-1' });

    expect(result.status).toBe('APPLIED');
    if (result.status === 'APPLIED') {
      expect(result.item).toMatchObject({ onHandQuantity: 5, reservedQuantity: 3 });
      expect(getAvailableQuantity(result.item)).toBe(2);
    }
  });

  it('adds stock through an IN movement', () => {
    const result = stockIn({ item: item({ onHandQuantity: 5, reservedQuantity: 0 }), quantity: 4, idempotencyKey: 'in-1' });

    expect(result.status).toBe('APPLIED');
    if (result.status === 'APPLIED') {
      expect(result.item.onHandQuantity).toBe(9);
      expect(result.movement.movementType).toBe('IN');
    }
  });

  it('blocks over reserve', () => {
    const result = reserveStock({ item: item({ onHandQuantity: 5, reservedQuantity: 3 }), quantity: 3, idempotencyKey: 'reserve-1' });

    expect(result.status).toBe('INSUFFICIENT_STOCK');
  });

  it('consumes reserved stock and keeps available consistent', () => {
    const result = consumeReservedStock({ item: item({ onHandQuantity: 5, reservedQuantity: 3 }), quantity: 3, idempotencyKey: 'consume-1' });

    expect(result.status).toBe('APPLIED');
    if (result.status === 'APPLIED') {
      expect(result.item).toMatchObject({ onHandQuantity: 2, reservedQuantity: 0 });
      expect(getAvailableQuantity(result.item)).toBe(2);
    }
  });

  it('releases reserved stock on cancel before consumption', () => {
    const result = releaseReservedStock({ item: item({ onHandQuantity: 5, reservedQuantity: 3 }), quantity: 3, idempotencyKey: 'release-1' });

    expect(result.status).toBe('APPLIED');
    if (result.status === 'APPLIED') {
      expect(result.item).toMatchObject({ onHandQuantity: 5, reservedQuantity: 0 });
      expect(getAvailableQuantity(result.item)).toBe(5);
    }
  });

  it('does not double consume with the same idempotency key', () => {
    const existingMovement: StockMovement = {
      id: 'consume-1',
      companyId: 'company-1',
      inventoryItemId: 'inventory-1',
      movementType: 'CONSUME',
      quantity: 3,
      unit: 'BAR',
      idempotencyKey: 'consume-1',
      createdAt: '2026-08-17T00:00:00.000Z',
    };
    const result = consumeReservedStock({
      item: item({ onHandQuantity: 2, reservedQuantity: 0 }),
      quantity: 3,
      idempotencyKey: 'consume-1',
      existingMovements: [existingMovement],
    });

    expect(result.status).toBe('IDEMPOTENT_REPLAY');
    if (result.status === 'IDEMPOTENT_REPLAY') {
      expect(result.item.onHandQuantity).toBe(2);
    }
  });

  it('does not auto release consumed stock without explicit return', () => {
    const released = releaseReservedStock({
      item: item({ onHandQuantity: 2, reservedQuantity: 0 }),
      quantity: 1,
      idempotencyKey: 'release-after-consume',
    });
    const returned = returnConsumedStock({
      item: item({ onHandQuantity: 2, reservedQuantity: 0 }),
      quantity: 1,
      idempotencyKey: 'return-1',
    });

    expect(released.status).toBe('INSUFFICIENT_RESERVED_STOCK');
    expect(returned.status).toBe('APPLIED');
    if (returned.status === 'APPLIED') {
      expect(returned.item.onHandQuantity).toBe(3);
      expect(returned.movement.movementType).toBe('RETURN');
    }
  });

  it('maps profile optimizer requiredBars to BAR requirement', () => {
    const requirements = buildStockRequirementsFromProduction({
      materialSummary: emptySummary(),
      profileStockPlans: [stockPlan({ requiredBars: 3, profileId: 'profile-a', color: 'antrasit', variant: 'v1', stockLengthMm: 6000 })],
    });

    expect(requirements[0]).toMatchObject({
      itemType: 'PVC_PROFILE',
      referenceId: 'profile-a',
      requiredQuantity: 3,
      unit: 'BAR',
      color: 'antrasit',
      variant: 'v1',
      stockLengthMm: 6000,
    });
  });

  it('maps reinforcement optimizer requiredBars to reinforcement BAR requirement', () => {
    const requirements = buildStockRequirementsFromProduction({
      materialSummary: emptySummary(),
      reinforcementStockPlans: [stockPlan({ requiredBars: 2, profileId: 'steel-a', stockLengthMm: 3000 })],
    });

    expect(requirements[0]).toMatchObject({
      itemType: 'REINFORCEMENT',
      referenceId: 'steel-a',
      requiredQuantity: 2,
      unit: 'BAR',
      stockLengthMm: 3000,
    });
  });

  it('keeps additional production requirements for pvc panels and consumables', () => {
    const requirements = buildStockRequirementsFromProduction({
      materialSummary: emptySummary(),
      additionalRequirements: [
        {
          id: 'pvc-panel:m2',
          sourceMaterialRowId: 'panel-1',
          source: 'PVC_PANEL_BOM',
          itemType: 'PVC_PANEL',
          referenceId: 'pvc-panel',
          name: 'PVC dolgu panel',
          requiredQuantity: 1.4,
          unit: 'M2',
          trackingPolicy: 'TRACKED',
        },
        {
          id: 'consumable:screw:piece',
          sourceMaterialRowId: 'design-1',
          source: 'CONSUMABLE_BOM',
          itemType: 'CONSUMABLE',
          referenceId: 'screw',
          name: 'Vida',
          requiredQuantity: 12,
          unit: 'PIECE',
          trackingPolicy: 'TRACKED',
        },
      ],
    });

    expect(requirements.map((requirement) => requirement.itemType)).toEqual(['PVC_PANEL', 'CONSUMABLE']);
  });

  it('matches profile inventory by reference, color, variant and stock length', () => {
    const requirement = buildStockRequirementsFromProduction({
      materialSummary: emptySummary(),
      profileStockPlans: [stockPlan({ profileId: 'profile-a', color: 'antrasit', variant: 'v1', stockLengthMm: 6000 })],
    })[0]!;
    const availability = checkStockAvailability([requirement], [
      item({ id: 'wrong-color', referenceId: 'profile-a', color: 'beyaz', variant: 'v1', stockLengthMm: 6000, onHandQuantity: 9 }),
      item({ id: 'right', referenceId: 'profile-a', color: 'antrasit', variant: 'v1', stockLengthMm: 6000, onHandQuantity: 5 }),
    ]);

    expect(availability[0]).toMatchObject({ status: 'AVAILABLE', inventoryItem: { id: 'right' } });
  });

  it('maps accessory BOM quantity and unit directly', () => {
    const requirement = buildStockRequirementsFromProduction({
      materialSummary: {
        ...emptySummary(),
        accessoryRows: [{
          accessoryId: 'handle-a',
          stockCode: 'HND-A',
          name: 'Kol A',
          category: 'HANDLE',
          unit: 'PIECE',
          quantity: 2,
          sourceTargetIds: ['sash-1'],
          status: 'SUCCESS',
        }],
      },
    })[0]!;

    expect(checkStockAvailability([requirement], [item({ itemType: 'ACCESSORY', referenceId: 'handle-a', unit: 'PIECE', onHandQuantity: 5 })])[0]?.status).toBe('AVAILABLE');
  });

  it('reports unit mismatch without conversion', () => {
    const requirement = buildStockRequirementsFromProduction({
      materialSummary: {
        ...emptySummary(),
        accessoryRows: [{
          accessoryId: 'seal-a',
          name: 'Fitil',
          category: 'SEAL',
          unit: 'METER',
          quantity: 2,
          sourceTargetIds: ['sash-1'],
          status: 'SUCCESS',
        }],
      },
    })[0]!;

    expect(checkStockAvailability([requirement], [item({ itemType: 'ACCESSORY', referenceId: 'seal-a', unit: 'PIECE' })])[0]?.status).toBe('UNIT_MISMATCH');
  });

  it('reports missing inventory item separately from zero stock', () => {
    const requirement = buildStockRequirementsFromProduction({
      materialSummary: emptySummary(),
      profileStockPlans: [stockPlan({ profileId: 'missing-profile' })],
    })[0]!;

    expect(checkStockAvailability([requirement], [])[0]?.status).toBe('MISSING_INVENTORY_ITEM');
  });

  it('keeps glass as purchase requirement only when explicit policy says so', () => {
    const requirement = buildStockRequirementsFromProduction({
      materialSummary: {
        ...emptySummary(),
        glassRows: [{
          glassType: '4+16+4',
          thicknessMm: 24,
          widthMm: 800,
          heightMm: 1200,
          quantity: 1,
          sourceOpeningIds: ['glass-1'],
          status: 'SUCCESS',
        }],
      },
      glassPolicy: 'PURCHASE_TO_ORDER',
    })[0]!;

    expect(checkStockAvailability([requirement], [])[0]?.status).toBe('PURCHASE_TO_ORDER');
  });

  it('classifies remnant only when minimum reusable policy is explicit', () => {
    expect(createInventoryRemnant({
      companyId: 'company-1',
      itemType: 'PVC_PROFILE',
      referenceId: 'profile-a',
      lengthMm: 1500,
      sourceProductionId: 'production-1',
      minimumReusableRemnantMm: 1000,
    }).status).toBe('REUSABLE');

    expect(createInventoryRemnant({
      companyId: 'company-1',
      itemType: 'PVC_PROFILE',
      referenceId: 'profile-a',
      lengthMm: 1500,
      sourceProductionId: 'production-1',
      minimumReusableRemnantMm: null,
    }).status).toBe('UNKNOWN');
  });
});

function item(overrides: Partial<InventoryItem> = {}): InventoryItem {
  return {
    id: 'inventory-1',
    companyId: 'company-1',
    itemType: 'PVC_PROFILE',
    referenceId: 'profile-a',
    stockCode: 'PRF-A',
    name: 'Profil A',
    unit: 'BAR',
    onHandQuantity: 5,
    reservedQuantity: 0,
    minimumQuantity: null,
    location: null,
    color: null,
    variant: null,
    stockLengthMm: null,
    trackingPolicy: 'TRACKED',
    status: 'ACTIVE',
    createdAt: '2026-08-17T00:00:00.000Z',
    updatedAt: '2026-08-17T00:00:00.000Z',
    ...overrides,
  };
}

function emptySummary(): ProductionMaterialSummary {
  return {
    profileRows: [],
    glassRows: [],
    reinforcementRows: [],
    accessoryRows: [],
    warnings: [],
    blockers: [],
  };
}

function stockPlan(overrides: Partial<Extract<StockOptimizationResult, { status: 'COMPLETE' }>> = {}): StockOptimizationResult {
  return {
    status: 'COMPLETE',
    profileId: 'profile-a',
    color: null,
    variant: null,
    stockLengthMm: 6000,
    sawKerfMm: 3,
    kerfStrategy: 'PER_PIECE_CUT',
    bars: [],
    totalBars: 3,
    totalCutLengthMm: 5000,
    totalKerfLossMm: 9,
    totalWasteMm: 13000,
    requiredBars: 3,
    ...overrides,
  };
}
