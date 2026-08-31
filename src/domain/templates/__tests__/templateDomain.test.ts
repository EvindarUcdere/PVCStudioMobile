import { describe, expect, it } from 'vitest';

import { designProjectSchema } from '../../designs/schemas/designProjectSchema';
import { validateDesignTree } from '../../designs/rules/validateDesignTree';
import { collectNodeIds, countPanels, collectPanels } from '../../designs/utils/findNodeById';
import { createDesignFromTemplate } from '../factories/createDesignFromTemplate';
import { templateCategories } from '../enums/TemplateCategory';
import { systemTemplates } from '../../../database/seeds/systemTemplates';

describe('system templates', () => {
  it('contains active system templates with unique ids', () => {
    expect(systemTemplates).toHaveLength(41);
    expect(new Set(systemTemplates.map((template) => template.id)).size).toBe(systemTemplates.length);
    expect(
      systemTemplates.every((template) => template.source === 'system' && template.isActive),
    ).toBe(true);
  });

  it('contains valid names, categories, dimensions and sort orders', () => {
    const sortOrders = systemTemplates.map((template) => template.sortOrder);

    expect(systemTemplates.every((template) => template.name.trim().length > 0)).toBe(true);
    expect(
      systemTemplates.every((template) => templateCategories.includes(template.category)),
    ).toBe(true);
    expect(
      systemTemplates.every((template) => template.defaultWidth > 0 && template.defaultHeight > 0),
    ).toBe(true);
    expect(sortOrders).toEqual([...sortOrders].sort((left, right) => left - right));
  });

  it('has valid design trees with unique node ids', () => {
    for (const template of systemTemplates) {
      const validation = validateDesignTree(template.rootNode);
      const nodeIds = collectNodeIds(template.rootNode);

      expect(validation.errors).toEqual([]);
      expect(new Set(nodeIds).size).toBe(nodeIds.length);
    }
  });

  it('models special, three-panel, four-panel, tilt and sliding templates correctly', () => {
    const custom = systemTemplates.find((template) => template.id === 'tpl-custom-empty-design');
    const three = systemTemplates.find((template) => template.id === 'tpl-three-panel-window');
    const four = systemTemplates.find((template) => template.id === 'tpl-four-panel-window');
    const topTilt = systemTemplates.find((template) => template.id === 'tpl-top-tilt-window');
    const sliding = systemTemplates.filter((template) => template.category === 'sliding');

    expect(custom ? countPanels(custom.rootNode) : 0).toBe(1);
    expect(collectPanels(custom!.rootNode)[0]?.openingType).toBe('fixed');
    expect(three ? countPanels(three.rootNode) : 0).toBe(3);
    expect(four ? countPanels(four.rootNode) : 0).toBe(4);
    expect(collectPanels(topTilt!.rootNode).some((panel) => panel.openingType === 'tilt-top')).toBe(
      true,
    );
    expect(
      sliding.every((template) =>
        collectPanels(template.rootNode).some((panel) => panel.openingType.startsWith('sliding')),
      ),
    ).toBe(true);
  });

  it('contains an arched top template', () => {
    const arched = systemTemplates.find((template) => template.id === 'tpl-arched-three-panel-window');

    expect(arched?.rootNode.type).toBe('frame');
    if (arched?.rootNode.type === 'frame') {
      expect(arched.rootNode.shape).toEqual({ type: 'arch-top', archHeight: 520 });
    }
  });

  it('contains the 1400x1400 fixed-left open-right reference template', () => {
    const reference = systemTemplates.find(
      (template) => template.id === 'tpl-reference-1400-fixed-left-open-right',
    );

    expect(reference?.defaultWidth).toBe(1400);
    expect(reference?.defaultHeight).toBe(1400);
    expect(collectPanels(reference!.rootNode).map((panel) => panel.openingType)).toEqual([
      'fixed',
      'open-right',
    ]);
  });

  it('contains PVC panel door templates for WC and storage doors', () => {
    const wcDoor = systemTemplates.find((template) => template.id === 'tpl-wc-full-pvc-door');
    const storageDoor = systemTemplates.find((template) => template.id === 'tpl-storage-half-pvc-door');

    expect(wcDoor?.category).toBe('door');
    expect(storageDoor?.category).toBe('door');
    expect(collectPanels(wcDoor!.rootNode).every((panel) => panel.glass?.glassTypeId === 'pvc-panel')).toBe(true);
    expect(collectPanels(storageDoor!.rootNode).some((panel) => panel.glass?.glassTypeId === 'pvc-panel')).toBe(true);
    expect(collectPanels(storageDoor!.rootNode).some((panel) => panel.glass?.glassTypeId !== 'pvc-panel')).toBe(true);
  });

  it('contains a triangle fixed window template', () => {
    const triangle = systemTemplates.find((template) => template.id === 'tpl-triangle-fixed-window');

    expect(triangle?.category).toBe('special');
    expect(triangle?.defaultWidth).toBe(1200);
    expect(triangle?.defaultHeight).toBe(1200);
    expect(triangle?.rootNode.type).toBe('frame');
    if (triangle?.rootNode.type === 'frame') {
      expect(triangle.rootNode.shape).toEqual({ type: 'triangle-top', peakRatio: 0.5 });
    }
    expect(collectPanels(triangle!.rootNode).map((panel) => panel.openingType)).toEqual(['fixed']);
  });

  it('contains a gable top mixed window template', () => {
    const gable = systemTemplates.find((template) => template.id === 'tpl-gable-three-panel-window');

    expect(gable?.category).toBe('special');
    expect(gable?.defaultWidth).toBe(1800);
    expect(gable?.defaultHeight).toBe(1200);
    expect(gable?.rootNode.type).toBe('frame');
    if (gable?.rootNode.type === 'frame') {
      expect(gable.rootNode.shape).toEqual({ type: 'gable-top', peakRatio: 0.5, shoulderRatio: 0.36 });
    }
    expect(collectPanels(gable!.rootNode).map((panel) => panel.openingType)).toEqual([
      'fixed',
      'fixed',
      'open-right',
      'fixed',
    ]);
  });

  it('contains one-side sloped special window templates for both short sides', () => {
    const rightShort = systemTemplates.find((template) => template.id === 'tpl-sloped-right-window');
    const leftShort = systemTemplates.find((template) => template.id === 'tpl-sloped-left-window');

    expect(rightShort?.category).toBe('special');
    expect(leftShort?.category).toBe('special');
    expect(rightShort?.rootNode.type).toBe('frame');
    expect(leftShort?.rootNode.type).toBe('frame');
    if (rightShort?.rootNode.type === 'frame') {
      expect(rightShort.rootNode.shape).toEqual({ type: 'sloped-top', highSide: 'left', shoulderRatio: 0.25 });
    }
    if (leftShort?.rootNode.type === 'frame') {
      expect(leftShort.rootNode.shape).toEqual({ type: 'sloped-top', highSide: 'right', shoulderRatio: 0.25 });
    }
    expect(collectPanels(rightShort!.rootNode).map((panel) => panel.openingType)).toEqual(['fixed']);
    expect(collectPanels(leftShort!.rootNode).map((panel) => panel.openingType)).toEqual(['fixed']);
  });

  it('contains a roller shutter only template', () => {
    const rollerShutter = systemTemplates.find((template) => template.id === 'tpl-roller-shutter-only');

    expect(rollerShutter?.category).toBe('special');
    expect(rollerShutter?.rootNode.type).toBe('frame');
    if (rollerShutter?.rootNode.type === 'frame') {
      expect(rollerShutter.rootNode.productType).toBe('roller_shutter_only');
      expect(rollerShutter.rootNode.rollerShutter).toMatchObject({
        enabled: true,
        height: 800,
        colorId: 'white',
        qualityId: 'standard',
      });
    }
  });

  it('contains a glassless production template', () => {
    const glassless = systemTemplates.find((template) => template.id === 'tpl-glassless-production');

    expect(glassless?.category).toBe('special');
    expect(glassless?.rootNode.type).toBe('frame');
    if (glassless?.rootNode.type === 'frame') {
      expect(glassless.rootNode.productType).toBe('glassless_production');
    }
    expect(collectPanels(glassless!.rootNode).map((panel) => panel.openingType)).toEqual([
      'fixed',
      'open-right',
    ]);
  });

  it('contains a glassless empty square template', () => {
    const glassless = systemTemplates.find((template) => template.id === 'tpl-glassless-empty-square');

    expect(glassless?.category).toBe('special');
    expect(glassless?.defaultWidth).toBe(1000);
    expect(glassless?.defaultHeight).toBe(1000);
    expect(glassless?.rootNode.type).toBe('frame');
    if (glassless?.rootNode.type === 'frame') {
      expect(glassless.rootNode.productType).toBe('glassless_production');
    }
    expect(collectPanels(glassless!.rootNode).map((panel) => panel.openingType)).toEqual(['fixed']);
  });
});

describe('createDesignFromTemplate', () => {
  it('creates an independent design project with renewed ids', () => {
    const template = systemTemplates[5]!;
    const templateNodeIds = collectNodeIds(template.rootNode);
    const project = createDesignFromTemplate({
      template,
      name: 'Salon Penceresi',
      width: 1700,
      height: 1400,
      quantity: 2,
    });
    const projectNodeIds = collectNodeIds(project.rootNode);

    expect(project.id).not.toBe(template.id);
    expect(project.templateId).toBe(template.id);
    expect(project.width).toBe(1700);
    expect(project.height).toBe(1400);
    expect(project.quantity).toBe(2);
    expect(projectNodeIds.every((id) => !templateNodeIds.includes(id))).toBe(true);
    expect(() => designProjectSchema.parse(project)).not.toThrow();
    expect(collectNodeIds(template.rootNode)).toEqual(templateNodeIds);
  });

  it('keeps selected production profile system metadata on the created design', () => {
    const template = systemTemplates[0]!;
    const project = createDesignFromTemplate({
      template,
      name: 'Mutfak Penceresi',
      width: 1200,
      height: 1400,
      quantity: 1,
      profileSystem: {
        brandId: 'standard-70',
        seriesId: 'standard-70',
        profileWidth: 70,
        chamberCount: 5,
        wallClass: 'B',
        gasketCount: null,
        gasketColor: null,
        steelThickness: null,
        interiorColorId: 'white',
        exteriorColorId: 'white',
        productionProfileSystemId: 'profile-system-1',
        productionProfileSystemName: 'TEST-BRAND TEST-SERIES',
        productionProfileSystemVersion: '1.0.0',
        productionProfileSystemStatus: 'VERIFIED',
      },
    });

    expect(project.profileSystem?.productionProfileSystemId).toBe('profile-system-1');
    expect(project.profileSystem?.productionProfileSystemVersion).toBe('1.0.0');
    expect(() => designProjectSchema.parse(project)).not.toThrow();
  });

  it('uses the entered height as the shutter height for roller shutter only designs', () => {
    const template = systemTemplates.find((item) => item.id === 'tpl-roller-shutter-only')!;
    const project = createDesignFromTemplate({
      template,
      name: 'Sadece Panjur',
      width: 1200,
      height: 1500,
      quantity: 1,
    });

    expect(project.rootNode.type).toBe('frame');
    if (project.rootNode.type === 'frame') {
      expect(project.rootNode.productType).toBe('roller_shutter_only');
      expect(project.rootNode.rollerShutter?.height).toBe(800);
    }
    expect(() => designProjectSchema.parse(project)).not.toThrow();
  });

  it('creates glassless production designs from the special template', () => {
    const template = systemTemplates.find((item) => item.id === 'tpl-glassless-production')!;
    const project = createDesignFromTemplate({
      template,
      name: 'Camsiz Uretim',
      width: 1400,
      height: 1400,
      quantity: 20,
    });

    expect(project.rootNode.type).toBe('frame');
    if (project.rootNode.type === 'frame') {
      expect(project.rootNode.productType).toBe('glassless_production');
    }
    expect(project.quantity).toBe(20);
    expect(() => designProjectSchema.parse(project)).not.toThrow();
  });

  it('can override one-side sloped shape from entered short and long side measurements', () => {
    const template = systemTemplates.find((item) => item.id === 'tpl-sloped-left-window')!;
    const project = createDesignFromTemplate({
      template,
      name: 'Ozel Eğimli Pencere',
      width: 1300,
      height: 1800,
      quantity: 1,
      rootShapeOverride: { type: 'sloped-top', highSide: 'right', shoulderRatio: 0.375 },
    });

    expect(project.rootNode.type).toBe('frame');
    if (project.rootNode.type === 'frame') {
      expect(project.rootNode.shape).toEqual({ type: 'sloped-top', highSide: 'right', shoulderRatio: 0.375 });
    }
    expect(() => designProjectSchema.parse(project)).not.toThrow();
  });
});
