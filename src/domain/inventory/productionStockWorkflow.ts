import { ProductionSafetyResult } from '../production-calculation/productionSafety';
import { StockAvailabilityResult } from './realInventory';

const blockingStatuses = new Set<StockAvailabilityResult['status']>([
  'PARTIAL',
  'OUT_OF_STOCK',
  'MISSING_INVENTORY_ITEM',
  'UNIT_MISMATCH',
]);

export function getReservableStockRows(rows: StockAvailabilityResult[]): StockAvailabilityResult[] {
  return rows.filter((row) => row.status === 'AVAILABLE' && row.inventoryItem && row.requirement.trackingPolicy === 'TRACKED');
}

export function hasBlockingStockRows(rows: StockAvailabilityResult[]): boolean {
  return rows.some((row) => blockingStatuses.has(row.status));
}

export function canReserveProductionStock(
  rows: StockAvailabilityResult[],
  productionSafety?: Pick<ProductionSafetyResult, 'canCreateProductionPdf'> | undefined,
): boolean {
  if (productionSafety && !productionSafety.canCreateProductionPdf) {
    return false;
  }

  return rows.length > 0 && getReservableStockRows(rows).length > 0 && !hasBlockingStockRows(rows);
}

export function getStockAvailabilityLabel(row: StockAvailabilityResult): string {
  switch (row.status) {
    case 'AVAILABLE':
      return 'Stok yeterli';
    case 'PARTIAL':
      return 'Kismi stok';
    case 'OUT_OF_STOCK':
      return 'Stok yok';
    case 'MISSING_INVENTORY_ITEM':
      return 'Stok karti yok';
    case 'UNIT_MISMATCH':
      return 'Birim uyusmuyor';
    case 'PURCHASE_TO_ORDER':
      return 'Tedarik edilecek';
    case 'NOT_TRACKED':
      return 'Stoktan takip edilmiyor';
  }
}
