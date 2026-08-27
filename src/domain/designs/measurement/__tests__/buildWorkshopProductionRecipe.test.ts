import { describe, expect, it } from 'vitest';

import { createEmptyDesignProject } from '../../factories/createEmptyDesignProject';
import { createPanelNode } from '../../factories/createPanelNode';
import { createSplitNode } from '../../factories/createSplitNode';
import { buildWorkshopProductionRecipe } from '../buildWorkshopProductionRecipe';

describe('buildWorkshopProductionRecipe', () => {
  it('builds layer by layer atelier recipe for a multi sash design', () => {
    const project = {
      ...createEmptyDesignProject({ name: 'Dort bolmeli', width: 2200, height: 1300, quantity: 2 }),
      rootNode: {
        id: 'frame-1',
        type: 'frame' as const,
        child: createSplitNode({
          direction: 'vertical',
          first: createSplitNode({
            direction: 'vertical',
            first: panel('fixed-left', 'fixed'),
            second: panel('open-left', 'open-left'),
          }),
          second: createSplitNode({
            direction: 'vertical',
            first: panel('open-right', 'open-right'),
            second: panel('fixed-right', 'fixed'),
          }),
        }),
      },
    };

    const recipe = buildWorkshopProductionRecipe(project);

    expect(recipe.layers.map((layer) => layer.kind)).toEqual([
      'frame',
      'mullion',
      'sash',
      'infill',
      'accessory',
    ]);
    expect(recipe.layers[1]?.lines[0]).toMatchObject({
      label: 'Orta kayit profili',
      quantity: 6,
    });
    expect(recipe.layers[2]?.lines).toEqual([
      expect.objectContaining({ label: 'Sola acilir', quantity: 2 }),
      expect.objectContaining({ label: 'Saga acilir', quantity: 2 }),
    ]);
    expect(recipe.totals).toMatchObject({
      pvcProfileGroups: 6,
      infillPieces: 8,
      accessoryTargets: 4,
    });
  });

  it('uses a panjur only recipe for shutter only designs', () => {
    const project = {
      ...createEmptyDesignProject({ name: 'Sadece panjur', width: 1200, height: 1500, quantity: 3 }),
      rootNode: {
        id: 'roller-frame',
        type: 'frame' as const,
        productType: 'roller_shutter_only' as const,
        shape: 'rect' as const,
        rollerShutter: {
          enabled: true,
          height: 800,
          colorId: 'white',
          colorName: 'Beyaz',
          qualityId: 'standard',
          qualityName: 'Standart',
        },
        child: panel('roller-panel', 'fixed'),
      },
    };

    const recipe = buildWorkshopProductionRecipe(project);

    expect(recipe.layers).toHaveLength(1);
    expect(recipe.layers[0]).toMatchObject({
      kind: 'roller_shutter',
      title: 'Panjur recetesi',
    });
    expect(recipe.layers[0]?.lines[0]).toMatchObject({
      quantity: 5.4,
      unit: 'm2',
    });
  });
});

function panel(id: string, openingType: ReturnType<typeof createPanelNode>['openingType']) {
  return {
    ...createPanelNode(),
    id,
    openingType,
  };
}
