import { describe, expect, it } from 'vitest';

import {
  canReserveProductionStock,
  getReservableStockRows,
  getStockAvailabilityLabel,
  hasBlockingStockRows,
} from '../productionStockWorkflow';
import { InventoryItem, StockAvailabilityResult } from '../realInventory';

describe('productionStockWorkflow', () => {
  it('allows reserve when all tracked stock rows are available', () => {
    const rows = [availabilityRow({ status: 'AVAILABLE' })];

    expect(canReserveProductionStock(rows, { canCreateProductionPdf: true })).toBe(true);
    expect(getReservableStockRows(rows)).toHaveLength(1);
  });

  it('blocks reserve for insufficient or missing stock', () => {
    const rows = [
      availabilityRow({ status: 'AVAILABLE' }),
      availabilityRow({ status: 'PARTIAL', inventoryItem: item({ onHandQuantity: 1 }) }),
    ];

    expect(hasBlockingStockRows(rows)).toBe(true);
    expect(canReserveProductionStock(rows, { canCreateProductionPdf: true })).toBe(false);
  });

  it('keeps purchase-to-order rows non blocking but not reservable', () => {
    const rows = [
      availabilityRow({ status: 'PURCHASE_TO_ORDER', inventoryItem: undefined, trackingPolicy: 'PURCHASE_TO_ORDER' }),
      availabilityRow({ status: 'AVAILABLE' }),
    ];

    expect(hasBlockingStockRows(rows)).toBe(false);
    expect(getReservableStockRows(rows)).toHaveLength(1);
    expect(canReserveProductionStock(rows, { canCreateProductionPdf: true })).toBe(true);
  });

  it('blocks reserve when production safety blocks production pdf', () => {
    expect(canReserveProductionStock([availabilityRow({ status: 'AVAILABLE' })], { canCreateProductionPdf: false })).toBe(false);
  });

  it('returns user-facing labels for status rows', () => {
    expect(getStockAvailabilityLabel(availabilityRow({ status: 'UNIT_MISMATCH' }))).toBe('Birim uyusmuyor');
    expect(getStockAvailabilityLabel(availabilityRow({ status: 'NOT_TRACKED', trackingPolicy: 'NOT_TRACKED' }))).toBe(
      'Stoktan takip edilmiyor',
    );
  });
});

function availabilityRow({
  status,
  inventoryItem = item(),
  trackingPolicy = 'TRACKED',
}: {
  status: StockAvailabilityResult['status'];
  inventoryItem?: InventoryItem | undefined;
  trackingPolicy?: StockAvailabilityResult['requirement']['trackingPolicy'];
}): StockAvailabilityResult {
  return {
    requirement: {
      id: `req-${status}`,
      sourceMaterialRowId: 'row-1',
      source: 'PROFILE_STOCK_PLAN',
      itemType: 'PVC_PROFILE',
      referenceId: 'profile-a',
      name: 'Profil A',
      requiredQuantity: 2,
      unit: 'BAR',
      trackingPolicy,
    },
    status,
    inventoryItem,
    requiredQuantity: 2,
    onHandQuantity: inventoryItem?.onHandQuantity,
    reservedQuantity: inventoryItem?.reservedQuantity,
    availableQuantity: inventoryItem ? inventoryItem.onHandQuantity - inventoryItem.reservedQuantity : undefined,
    shortageQuantity: status === 'AVAILABLE' ? 0 : 1,
    message: status,
  };
}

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
    stockLengthMm: 6000,
    trackingPolicy: 'TRACKED',
    status: 'ACTIVE',
    createdAt: '2026-08-17T00:00:00.000Z',
    updatedAt: '2026-08-17T00:00:00.000Z',
    ...overrides,
  };
}
