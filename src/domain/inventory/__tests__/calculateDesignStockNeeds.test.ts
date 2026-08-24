import { describe, expect, it } from 'vitest';

import { createEmptyDesignProject } from '../../designs/factories/createEmptyDesignProject';
import { calculateDesignStockNeeds } from '../calculateDesignStockNeeds';
import { StockItem } from '../entities/StockItem';

describe('calculateDesignStockNeeds', () => {
  it('compares estimated design material needs against active stock', () => {
    const design = {
      ...createEmptyDesignProject({ name: 'Test pencere', width: 1200, height: 1400 }),
      quantity: 2,
    };
    const stockItems: StockItem[] = [
      createStockItem({ type: 'pvc_profile', quantity: 100, unit: 'meter' }),
      createStockItem({ type: 'glass', quantity: 1, unit: 'square_meter' }),
      createStockItem({ type: 'hardware', quantity: 5, unit: 'piece' }),
      createStockItem({ type: 'pvc_profile', quantity: 999, unit: 'meter', isActive: false }),
    ];

    const needs = calculateDesignStockNeeds(design, stockItems);

    expect(needs.find((need) => need.id === 'profile')?.status).toBe('ok');
    expect(needs.find((need) => need.id === 'glass')?.status).toBe('missing');
    expect(needs.find((need) => need.id === 'glass')?.missingQuantity).toBeGreaterThan(0);
  });

  it('calculates roller shutter stock needs by lamel, box cover, bottom cover and kit', () => {
    const base = createEmptyDesignProject({ name: 'Panjurlu pencere', width: 1200, height: 1400 });
    const design = {
      ...base,
      quantity: 2,
      rootNode: {
        ...base.rootNode,
        rollerShutter: { enabled: true, height: 185 },
      },
    };
    const stockItems: StockItem[] = [
      createStockItem({
        name: 'Storbox panjur lamel - Beyaz',
        type: 'roller_shutter',
        quantity: 1,
        unit: 'square_meter',
      }),
      createStockItem({
        name: 'Storbox panjur kutu kapagi 185 mm - Beyaz',
        type: 'roller_shutter',
        quantity: 3,
        unit: 'meter',
      }),
      createStockItem({
        name: 'Storbox panjur kutu alt kapak 185 mm - Beyaz',
        type: 'roller_shutter',
        quantity: 3,
        unit: 'meter',
      }),
      createStockItem({
        name: 'Storbox panjur kutu TK 185 mm kit - Beyaz',
        type: 'roller_shutter',
        quantity: 2,
        unit: 'set',
      }),
    ];

    const needs = calculateDesignStockNeeds(design, stockItems);
    const lamelNeed = needs.find((need) => need.id === 'roller-shutter-lamel');
    const boxCoverNeed = needs.find((need) => need.id === 'roller-shutter-box-cover-185');
    const bottomCoverNeed = needs.find((need) => need.id === 'roller-shutter-bottom-cover-185');
    const kitNeed = needs.find((need) => need.id === 'roller-shutter-kit-185');

    expect(lamelNeed?.unit).toBe('square_meter');
    expect(lamelNeed?.requiredQuantity).toBe(0.44);
    expect(boxCoverNeed?.requiredQuantity).toBe(2.4);
    expect(bottomCoverNeed?.requiredQuantity).toBe(2.4);
    expect(kitNeed?.requiredQuantity).toBe(2);
    expect(needs.filter((need) => need.id.startsWith('roller-shutter')).every((need) => need.status !== 'missing')).toBe(
      true,
    );
  });

  it('tracks only roller shutter materials for roller shutter only designs', () => {
    const base = createEmptyDesignProject({ name: 'Sadece Panjur', width: 1200, height: 1500 });
    const design = {
      ...base,
      rootNode: {
        ...base.rootNode,
        productType: 'roller_shutter_only' as const,
        rollerShutter: { enabled: true, height: 800 },
      },
    };

    const needs = calculateDesignStockNeeds(design, []);

    expect(needs.some((need) => need.id === 'profile')).toBe(false);
    expect(needs.some((need) => need.id === 'glass')).toBe(false);
    expect(needs.some((need) => need.id === 'hardware')).toBe(false);
    expect(needs.find((need) => need.id === 'roller-shutter-lamel')?.requiredQuantity).toBe(1.8);
    expect(needs.some((need) => need.id === 'roller-shutter-box-cover-220')).toBe(true);
    expect(needs.every((need) => need.type === 'roller_shutter')).toBe(true);
  });

  it('excludes glass stock for glassless production designs', () => {
    const base = createEmptyDesignProject({ name: 'Camsiz Uretim', width: 1400, height: 1400 });
    const design = {
      ...base,
      quantity: 10,
      rootNode: {
        ...base.rootNode,
        productType: 'glassless_production' as const,
      },
    };

    const needs = calculateDesignStockNeeds(design, []);

    expect(needs.some((need) => need.id === 'profile')).toBe(true);
    expect(needs.some((need) => need.id === 'glass')).toBe(false);
    expect(needs.some((need) => need.id === 'hardware')).toBe(false);
  });
});

function createStockItem(input: Partial<StockItem>): StockItem {
  return {
    id: `${input.type}-${input.unit}-${input.quantity}`,
    name: input.name ?? 'Test stok',
    type: input.type ?? 'pvc_profile',
    quantity: input.quantity ?? 0,
    unit: input.unit ?? 'meter',
    minimumQuantity: 0,
    purchasePrice: null,
    isActive: input.isActive ?? true,
    notes: null,
    metadata: {},
    createdAt: '2026-07-23T00:00:00.000Z',
    updatedAt: '2026-07-23T00:00:00.000Z',
    syncStatus: 'local',
    version: 1,
  };
}
