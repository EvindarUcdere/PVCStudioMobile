import { describe, expect, it } from 'vitest';

import { createEmptyDesignProject } from '../factories/createEmptyDesignProject';
import { createPanelNode } from '../factories/createPanelNode';
import { createSplitNode } from '../factories/createSplitNode';
import { validateDesignTree } from '../rules/validateDesignTree';
import { designProjectSchema } from '../schemas/designProjectSchema';
import { designNodeSchema } from '../schemas/designNodeSchema';
import { cloneDesignProject } from '../utils/cloneDesignProject';
import { createDesignAutoName, withAutoDesignName } from '../utils/createDesignAutoName';
import {
  addPanelToDesignEdge,
  adjustArchHeight,
  mergePanelWithAdjacent,
  removePanel,
  resizePanelInDesign,
  splitPanel,
  splitPanelByMeasurements,
  updatePanelInfill,
  updatePanelInsectScreen,
  updatePanelOpening,
  updateProfileColor,
} from '../utils/editDesignTree';
import { collectNodeIds, collectPanels, countPanels } from '../utils/findNodeById';
import { getPanelRealDimensions } from '../utils/getPanelDimensions';

describe('design domain factories', () => {
  it('creates an empty design with a root frame and fixed panel', () => {
    const project = createEmptyDesignProject({
      name: 'Salon Penceresi',
      width: 1700,
      height: 1400,
      quantity: 1,
    });

    expect(project.rootNode.type).toBe('frame');
    if (project.rootNode.type !== 'frame') {
      throw new Error('Expected root frame');
    }

    expect(project.rootNode.child.type).toBe('panel');

    if (project.rootNode.child.type === 'panel') {
      expect(project.rootNode.child.openingType).toBe('fixed');
    }

    expect(countPanels(project.rootNode)).toBe(1);
  });

  it('creates unique node ids', () => {
    const first = createPanelNode();
    const second = createPanelNode();
    const split = createSplitNode({ direction: 'vertical', first, second });
    const ids = collectNodeIds(split);

    expect(new Set(ids).size).toBe(ids.length);
  });

  it('validates a split with the default ratio', () => {
    const split = createSplitNode({
      direction: 'horizontal',
      first: createPanelNode(),
      second: createPanelNode(),
    });

    expect(split.ratio).toBe(0.5);
    expect(validateDesignTree({ id: 'root', type: 'frame', child: split }).isValid).toBe(true);
  });
});

describe('design tree validation', () => {
  it('rejects invalid split ratio', () => {
    const split = createSplitNode({
      direction: 'vertical',
      first: createPanelNode(),
      second: createPanelNode(),
      ratio: 1,
    });

    const result = validateDesignTree({ id: 'root', type: 'frame', child: split });

    expect(result.isValid).toBe(false);
    expect(result.errors.some((error) => error.includes('ratio'))).toBe(true);
  });

  it('detects duplicate node ids', () => {
    const first = createPanelNode();
    const second = { ...createPanelNode(), id: first.id };
    const split = createSplitNode({ direction: 'vertical', first, second });

    const result = validateDesignTree({ id: 'root', type: 'frame', child: split });

    expect(result.isValid).toBe(false);
    expect(result.errors.some((error) => error.includes('Duplicate node id'))).toBe(true);
  });

  it('accepts a valid tree and rejects a broken root', () => {
    const project = createEmptyDesignProject({ name: 'Valid' });

    expect(validateDesignTree(project.rootNode).isValid).toBe(true);
    expect(validateDesignTree(createPanelNode()).isValid).toBe(false);
  });
});

describe('design project clone', () => {
  it('renews project and node ids without mutating the original', () => {
    const original = createEmptyDesignProject({ name: 'Salon Penceresi' });
    const originalIds = collectNodeIds(original.rootNode);

    const copy = cloneDesignProject(original);
    const copiedIds = collectNodeIds(copy.rootNode);

    expect(copy.id).not.toBe(original.id);
    expect(copy.name).toBe('Salon Penceresi - Kopya');
    expect(copy.version).toBe(1);
    expect(copy.deletedAt).toBeNull();
    expect(copiedIds.every((id) => !originalIds.includes(id))).toBe(true);
    expect(original.name).toBe('Salon Penceresi');
    expect(collectNodeIds(original.rootNode)).toEqual(originalIds);
  });

  it('remaps panel accessory target ids', () => {
    const original = createEmptyDesignProject({ name: 'Aksesuarli' });
    const originalPanel = collectPanels(original.rootNode)[0];

    if (!originalPanel) {
      throw new Error('Expected a panel');
    }

    const projectWithAccessory = {
      ...original,
      rootNode: {
        ...original.rootNode,
        child: {
          ...originalPanel,
          accessories: [
            {
              id: 'accessory-1',
              accessoryTypeId: 'standard-handle',
              scope: 'panel' as const,
              targetNodeId: originalPanel.id,
              quantity: 1,
              notes: null,
            },
          ],
        },
      },
    };

    const copy = cloneDesignProject(projectWithAccessory);
    const copiedPanel = collectPanels(copy.rootNode)[0];

    expect(copiedPanel).toBeDefined();
    expect(copiedPanel?.id).not.toBe(originalPanel.id);
    expect(copiedPanel?.accessories[0]?.targetNodeId).toBe(copiedPanel?.id);
    expect(copiedPanel?.accessories[0]?.id).not.toBe('accessory-1');
  });
});

describe('design tree editing', () => {
  it('creates an automatic name from panel count and opening directions', () => {
    const left = { ...createPanelNode(), openingType: 'fixed' as const };
    const middle = { ...createPanelNode(), openingType: 'open-right' as const };
    const right = { ...createPanelNode(), openingType: 'fixed' as const };
    const project = {
      ...createEmptyDesignProject({ name: 'Yan Sabit Orta Acilir' }),
      rootNode: {
        id: 'auto-name-frame',
        type: 'frame' as const,
        child: createSplitNode({
          direction: 'vertical',
          ratio: 1 / 3,
          first: left,
          second: createSplitNode({
            direction: 'vertical',
            ratio: 0.5,
            first: middle,
            second: right,
          }),
        }),
      },
    };

    expect(createDesignAutoName(project)).toBe('Sol Sabit Orta Acilir Sag Sabit');
  });

  it('updates the design name after a structural edit', () => {
    const project = createEmptyDesignProject({ name: 'Klasik Tek Sabit' });
    const panel = collectPanels(project.rootNode)[0];

    if (!panel) {
      throw new Error('Expected a panel');
    }

    const splitProject = withAutoDesignName({
      ...project,
      rootNode: splitPanel(project.rootNode, panel.id, 'vertical'),
    });

    expect(splitProject.name).toBe('Sol Sabit Sag Sabit');
  });

  it('names horizontal layouts with top and bottom positions', () => {
    const top = { ...createPanelNode(), openingType: 'tilt-bottom' as const };
    const bottom = createPanelNode();
    const project = {
      ...createEmptyDesignProject({ name: 'Ust Vasistas Alt Sabit' }),
      rootNode: {
        id: 'auto-name-horizontal-frame',
        type: 'frame' as const,
        child: createSplitNode({
          direction: 'horizontal',
          ratio: 0.28,
          first: top,
          second: bottom,
        }),
      },
    };

    expect(createDesignAutoName(project)).toBe('Ust Vasistas Alt Sabit');
  });

  it('splits a selected panel and keeps the tree valid', () => {
    const project = createEmptyDesignProject({ name: 'Editor' });
    const panel = collectPanels(project.rootNode)[0];

    if (!panel) {
      throw new Error('Expected a panel');
    }

    const nextRoot = splitPanel(project.rootNode, panel.id, 'vertical');

    expect(countPanels(nextRoot)).toBe(2);
    expect(validateDesignTree(nextRoot).isValid).toBe(true);
  });

  it('splits a selected 2220 mm area by exact measured heights', () => {
    const project = createEmptyDesignProject({ name: 'Measured Split', width: 900, height: 2220 });
    const panel = collectPanels(project.rootNode)[0];

    if (!panel) {
      throw new Error('Expected a panel');
    }

    const nextRoot = splitPanelByMeasurements(project.rootNode, panel.id, 'horizontal', [1585, 635], 2220);

    expect(countPanels(nextRoot)).toBe(2);
    if (nextRoot.type !== 'frame' || nextRoot.child.type !== 'split') {
      throw new Error('Expected measured split child');
    }

    expect(nextRoot.child.sizesMm).toEqual([1585, 635]);
    expect(Math.round(nextRoot.child.ratio * 2220)).toBe(1585);
    expect(validateDesignTree(nextRoot).isValid).toBe(true);
  });

  it('splits a selected 2200 mm area into three measured widths', () => {
    const project = createEmptyDesignProject({ name: 'Triple Split', width: 2200, height: 1200 });
    const panel = collectPanels(project.rootNode)[0];

    if (!panel) {
      throw new Error('Expected a panel');
    }

    const nextRoot = splitPanelByMeasurements(project.rootNode, panel.id, 'vertical', [733, 734, 733], 2200);

    expect(countPanels(nextRoot)).toBe(3);
    if (
      nextRoot.type !== 'frame' ||
      nextRoot.child.type !== 'split' ||
      nextRoot.child.second.type !== 'split'
    ) {
      throw new Error('Expected nested measured split');
    }

    expect(nextRoot.child.sizesMm).toEqual([733, 1467]);
    expect(nextRoot.child.second.sizesMm).toEqual([734, 733]);
    expect(validateDesignTree(nextRoot).isValid).toBe(true);
  });

  it('supports nested measured split without changing the sibling area', () => {
    const project = createEmptyDesignProject({ name: 'Nested Split', width: 2200, height: 2220 });
    const panel = collectPanels(project.rootNode)[0];

    if (!panel) {
      throw new Error('Expected a panel');
    }

    const horizontalRoot = splitPanelByMeasurements(project.rootNode, panel.id, 'horizontal', [1585, 635], 2220);
    const topPanel = collectPanels(horizontalRoot).find((item) => item.id === panel.id);

    if (!topPanel) {
      throw new Error('Expected top panel to keep original id');
    }

    const nestedRoot = splitPanelByMeasurements(horizontalRoot, topPanel.id, 'vertical', [733, 734, 733], 2200);
    const bottomPanelDimensions = getPanelRealDimensions({
      rootNode: nestedRoot,
      panelId: collectPanels(horizontalRoot).find((item) => item.id !== panel.id)!.id,
      designWidth: 2200,
      designHeight: 2220,
    });

    expect(countPanels(nestedRoot)).toBe(4);
    expect(bottomPanelDimensions?.height).toBe(635);
    expect(validateDesignTree(nestedRoot).isValid).toBe(true);
  });

  it('keeps measured split sizes after schema save and reload', () => {
    const project = createEmptyDesignProject({ name: 'Reload Split', width: 900, height: 2220 });
    const panel = collectPanels(project.rootNode)[0];

    if (!panel) {
      throw new Error('Expected a panel');
    }

    const rootNode = splitPanelByMeasurements(project.rootNode, panel.id, 'horizontal', [1585, 635], 2220);
    const parsed = designProjectSchema.parse(JSON.parse(JSON.stringify({ ...project, rootNode })));

    if (parsed.rootNode.type !== 'frame' || parsed.rootNode.child.type !== 'split') {
      throw new Error('Expected parsed split');
    }

    expect(parsed.rootNode.child.sizesMm).toEqual([1585, 635]);
  });

  it('rejects measured split when parts do not match selected size', () => {
    const project = createEmptyDesignProject({ name: 'Invalid Split', width: 900, height: 2220 });
    const panel = collectPanels(project.rootNode)[0];

    if (!panel) {
      throw new Error('Expected a panel');
    }

    const nextRoot = splitPanelByMeasurements(project.rootNode, panel.id, 'horizontal', [1585, 600], 2220);

    expect(nextRoot).toBe(project.rootNode);
    expect(countPanels(nextRoot)).toBe(1);
  });

  it('updates panel opening type', () => {
    const project = createEmptyDesignProject({ name: 'Opening' });
    const panel = collectPanels(project.rootNode)[0];

    if (!panel) {
      throw new Error('Expected a panel');
    }

    const nextRoot = updatePanelOpening(project.rootNode, panel.id, 'open-right');
    const updatedPanel = collectPanels(nextRoot).find((item) => item.id === panel.id);

    expect(updatedPanel?.openingType).toBe('open-right');
  });

  it('applies door opening to both top glass and bottom PVC sections in one door leaf', () => {
    const topGlass = createPanelNode();
    const bottomPvc = {
      ...createPanelNode({
        glass: {
          glassTypeId: 'pvc-panel',
          formula: 'PVC dolgu',
          thickness: null,
          color: 'white',
          pattern: 'solid',
          lowE: false,
          tempered: false,
          laminated: false,
          decorativeBar: null,
        },
      }),
      openingType: 'door-right' as const,
    };
    const rootNode = {
      id: 'half-pvc-door-frame',
      type: 'frame' as const,
      child: createSplitNode({
        direction: 'horizontal',
        ratio: 0.45,
        first: topGlass,
        second: bottomPvc,
      }),
    };

    const updatedRoot = updatePanelOpening(rootNode, topGlass.id, 'door-left');
    const panels = collectPanels(updatedRoot);

    expect(panels.find((panel) => panel.id === topGlass.id)?.openingType).toBe('door-left');
    expect(panels.find((panel) => panel.id === bottomPvc.id)?.openingType).toBe('door-left');
  });

  it('adds bottom PVC infill only inside the selected leaf of a double door', () => {
    const leftDoor = { ...createPanelNode(), id: 'left-door', openingType: 'door-left' as const };
    const rightDoor = { ...createPanelNode(), id: 'right-door', openingType: 'door-right' as const };
    const project = {
      ...createEmptyDesignProject({ name: 'Cift Kapi', width: 1600, height: 2100 }),
      rootNode: {
        id: 'double-door-frame',
        type: 'frame' as const,
        child: createSplitNode({
          direction: 'vertical',
          ratio: 0.5,
          first: leftDoor,
          second: rightDoor,
        }),
      },
    };

    const nextProject = addPanelToDesignEdge(project, rightDoor.id, 'bottom', 600, 'pvc_panel');
    const panels = collectPanels(nextProject.rootNode);
    const leftDoorDimensions = getPanelRealDimensions({
      rootNode: nextProject.rootNode,
      panelId: leftDoor.id,
      designWidth: project.width,
      designHeight: project.height,
    });
    const pvcPanel = panels.find((panel) => panel.glass?.glassTypeId === 'pvc-panel');
    const rightTopDimensions = getPanelRealDimensions({
      rootNode: nextProject.rootNode,
      panelId: rightDoor.id,
      designWidth: project.width,
      designHeight: project.height,
    });
    const rightBottomDimensions = pvcPanel
      ? getPanelRealDimensions({
          rootNode: nextProject.rootNode,
          panelId: pvcPanel.id,
          designWidth: project.width,
          designHeight: project.height,
        })
      : null;

    expect(countPanels(nextProject.rootNode)).toBe(3);
    expect(leftDoorDimensions).toMatchObject({ width: 800, height: 2100 });
    expect(rightTopDimensions).toMatchObject({ width: 800, height: 1500 });
    expect(rightBottomDimensions).toMatchObject({ width: 800, height: 600 });
    expect(pvcPanel?.openingType).toBe('door-right');
    expect(validateDesignTree(nextProject.rootNode).isValid).toBe(true);
  });

  it('keeps selected insect screen when opening type changes', () => {
    const project = createEmptyDesignProject({ name: 'Insect screen' });
    const panel = collectPanels(project.rootNode)[0];

    if (!panel) {
      throw new Error('Expected a panel');
    }

    const withScreen = updatePanelInsectScreen(project.rootNode, panel.id, 'sliding-horizontal');
    const nextRoot = updatePanelOpening(withScreen, panel.id, 'fixed');
    const updatedPanel = collectPanels(nextRoot).find((item) => item.id === panel.id);

    expect(updatedPanel?.openingType).toBe('fixed');
    expect(updatedPanel?.insectScreen).toBe('sliding-horizontal');
  });

  it('changes only the selected panel infill between glass and PVC panel', () => {
    const first = createPanelNode();
    const second = createPanelNode();
    const rootNode = {
      id: 'infill-frame',
      type: 'frame' as const,
      child: createSplitNode({
        direction: 'vertical',
        first,
        second,
      }),
    };

    const withScreen = updatePanelInsectScreen(rootNode, second.id, 'fixed');
    const withPvc = updatePanelInfill(withScreen, second.id, 'pvc_panel');
    const panelsWithPvc = collectPanels(withPvc);
    const selectedPvc = panelsWithPvc.find((panel) => panel.id === second.id);
    const untouched = panelsWithPvc.find((panel) => panel.id === first.id);

    expect(selectedPvc?.glass?.glassTypeId).toBe('pvc-panel');
    expect(selectedPvc?.insectScreen).toBeNull();
    expect(untouched?.glass).toBeNull();

    const withGlass = updatePanelInfill(withPvc, second.id, 'glass');
    const selectedGlass = collectPanels(withGlass).find((panel) => panel.id === second.id);

    expect(selectedGlass?.glass).toBeNull();
    expect(validateDesignTree(withGlass).isValid).toBe(true);
  });

  it('removes a selected panel by promoting its sibling', () => {
    const project = createEmptyDesignProject({ name: 'Remove' });
    const panel = collectPanels(project.rootNode)[0];

    if (!panel) {
      throw new Error('Expected a panel');
    }

    const splitRoot = splitPanel(project.rootNode, panel.id, 'horizontal');
    const secondPanel = collectPanels(splitRoot).find((item) => item.id !== panel.id);

    if (!secondPanel) {
      throw new Error('Expected a second panel');
    }

    const nextRoot = removePanel(splitRoot, secondPanel.id);

    expect(countPanels(nextRoot)).toBe(1);
    expect(validateDesignTree(nextRoot).isValid).toBe(true);
  });

  it('rebalances remaining sibling panels after removing the middle panel from a triple split', () => {
    const left = createPanelNode();
    const middle = createPanelNode();
    const right = createPanelNode();
    const rootNode = {
      id: 'triple-frame',
      type: 'frame' as const,
      child: createSplitNode({
        direction: 'vertical',
        ratio: 1 / 3,
        first: left,
        second: createSplitNode({
          direction: 'vertical',
          ratio: 0.5,
          first: middle,
          second: right,
        }),
      }),
    };

    const nextRoot = removePanel(rootNode, middle.id);

    expect(countPanels(nextRoot)).toBe(2);
    expect(validateDesignTree(nextRoot).isValid).toBe(true);

    if (nextRoot.type !== 'frame' || nextRoot.child.type !== 'split') {
      throw new Error('Expected a frame with a split child');
    }

    expect(nextRoot.child.ratio).toBe(0.5);
  });

  it('keeps the parent height ratio when removing a panel inside one horizontal row', () => {
    const topLeft = createPanelNode();
    const topMiddle = createPanelNode();
    const topRight = createPanelNode();
    const bottomLeft = createPanelNode();
    const bottomRight = createPanelNode();
    const rootNode = {
      id: 'two-row-frame',
      type: 'frame' as const,
      child: createSplitNode({
        direction: 'horizontal',
        ratio: 0.38,
        first: createSplitNode({
          direction: 'vertical',
          ratio: 1 / 3,
          first: topLeft,
          second: createSplitNode({
            direction: 'vertical',
            ratio: 0.5,
            first: topMiddle,
            second: topRight,
          }),
        }),
        second: createSplitNode({
          direction: 'vertical',
          ratio: 0.5,
          first: bottomLeft,
          second: bottomRight,
        }),
      }),
    };

    const nextRoot = removePanel(rootNode, topMiddle.id);

    expect(validateDesignTree(nextRoot).isValid).toBe(true);
    if (nextRoot.type !== 'frame' || nextRoot.child.type !== 'split') {
      throw new Error('Expected a frame with a split child');
    }

    expect(nextRoot.child.ratio).toBe(0.38);
    expect(nextRoot.child.first.type).toBe('split');
    if (nextRoot.child.first.type === 'split') {
      expect(nextRoot.child.first.ratio).toBe(0.5);
    }
  });

  it('merges the selected middle panel with its right neighbor', () => {
    const left = createPanelNode();
    const middle = createPanelNode();
    const right = createPanelNode();
    const rootNode = {
      id: 'merge-right-frame',
      type: 'frame' as const,
      child: createSplitNode({
        direction: 'vertical',
        ratio: 1 / 3,
        first: left,
        second: createSplitNode({
          direction: 'vertical',
          ratio: 0.5,
          first: middle,
          second: right,
        }),
      }),
    };

    const nextRoot = mergePanelWithAdjacent(rootNode, middle.id, 'right');

    expect(countPanels(nextRoot)).toBe(2);
    expect(validateDesignTree(nextRoot).isValid).toBe(true);
    expect(collectPanels(nextRoot).some((panel) => panel.id === middle.id)).toBe(true);
    expect(collectPanels(nextRoot).some((panel) => panel.id === right.id)).toBe(false);
  });

  it('merges the selected middle panel with its left neighbor without changing the parent row height', () => {
    const topLeft = createPanelNode();
    const topMiddle = createPanelNode();
    const topRight = createPanelNode();
    const bottom = createPanelNode();
    const rootNode = {
      id: 'merge-left-frame',
      type: 'frame' as const,
      child: createSplitNode({
        direction: 'horizontal',
        ratio: 0.4,
        first: createSplitNode({
          direction: 'vertical',
          ratio: 1 / 3,
          first: topLeft,
          second: createSplitNode({
            direction: 'vertical',
            ratio: 0.5,
            first: topMiddle,
            second: topRight,
          }),
        }),
        second: bottom,
      }),
    };

    const nextRoot = mergePanelWithAdjacent(rootNode, topMiddle.id, 'left');

    expect(countPanels(nextRoot)).toBe(3);
    expect(validateDesignTree(nextRoot).isValid).toBe(true);
    if (nextRoot.type !== 'frame' || nextRoot.child.type !== 'split') {
      throw new Error('Expected a frame with a split child');
    }

    expect(nextRoot.child.ratio).toBe(0.4);
    expect(collectPanels(nextRoot).some((panel) => panel.id === topMiddle.id)).toBe(true);
    expect(collectPanels(nextRoot).some((panel) => panel.id === topLeft.id)).toBe(false);
  });

  it('adds a new panel to the design right edge without changing the outer width', () => {
    const project = createEmptyDesignProject({ name: 'Add right', width: 1000, height: 1200 });
    const panel = collectPanels(project.rootNode)[0];

    if (!panel) {
      throw new Error('Expected a panel');
    }

    const nextProject = addPanelToDesignEdge(project, panel.id, 'right', 300);

    expect(nextProject.width).toBe(1000);
    expect(nextProject.height).toBe(1200);
    expect(countPanels(nextProject.rootNode)).toBe(2);
    expect(validateDesignTree(nextProject.rootNode).isValid).toBe(true);
    expect(nextProject.rootNode.type).toBe('frame');
    if (nextProject.rootNode.type === 'frame' && nextProject.rootNode.child.type === 'split') {
      expect(nextProject.rootNode.child.ratio).toBe(0.7);
    }
  });

  it('adds a new panel to the design bottom edge without changing the outer height', () => {
    const project = createEmptyDesignProject({ name: 'Add bottom', width: 1000, height: 900 });
    const panel = collectPanels(project.rootNode)[0];

    if (!panel) {
      throw new Error('Expected a panel');
    }

    const nextProject = addPanelToDesignEdge(project, panel.id, 'bottom', 250);

    expect(nextProject.width).toBe(1000);
    expect(nextProject.height).toBe(900);
    expect(countPanels(nextProject.rootNode)).toBe(2);
    expect(validateDesignTree(nextProject.rootNode).isValid).toBe(true);
  });

  it('can add a PVC panel infill without changing outer dimensions', () => {
    const project = createEmptyDesignProject({ name: 'Add pvc', width: 1000, height: 900 });
    const panel = collectPanels(project.rootNode)[0];

    if (!panel) {
      throw new Error('Expected a panel');
    }

    const nextProject = addPanelToDesignEdge(project, panel.id, 'right', 300, 'pvc_panel');
    const panels = collectPanels(nextProject.rootNode);

    expect(nextProject.width).toBe(1000);
    expect(panels.some((nextPanel) => nextPanel.glass?.glassTypeId === 'pvc-panel')).toBe(true);
  });

  it('resizes a selected door infill area without changing outer dimensions', () => {
    const project = createEmptyDesignProject({ name: 'Kiler Kapisi', width: 800, height: 2100 });
    const basePanel = collectPanels(project.rootNode)[0];

    if (!basePanel) {
      throw new Error('Expected a panel');
    }

    const withBottomPvc = addPanelToDesignEdge(project, basePanel.id, 'bottom', 900, 'pvc_panel');
    const glassPanel = collectPanels(withBottomPvc.rootNode).find(
      (panel) => panel.glass?.glassTypeId !== 'pvc-panel',
    );

    if (!glassPanel) {
      throw new Error('Expected a glass panel');
    }

    const resized = resizePanelInDesign(withBottomPvc, glassPanel.id, 'height', 600);

    expect(resized.width).toBe(800);
    expect(resized.height).toBe(2100);
    expect(validateDesignTree(resized.rootNode).isValid).toBe(true);
    expect(resized.rootNode.type).toBe('frame');
    if (resized.rootNode.type === 'frame' && resized.rootNode.child.type === 'split') {
      expect(Math.round(resized.rootNode.child.ratio * resized.height)).toBe(600);
    }
  });

  it('resizes top glass and bottom PVC door sections by typed millimeter values', () => {
    const topGlass = createPanelNode();
    const bottomPvc = createPanelNode({
      glass: {
        glassTypeId: 'pvc-panel',
        formula: 'PVC dolgu',
        thickness: null,
        color: 'white',
        pattern: 'solid',
        lowE: false,
        tempered: false,
        laminated: false,
        decorativeBar: null,
      },
    });
    const project = {
      ...createEmptyDesignProject({ name: 'Kiler Kapisi', width: 800, height: 2100 }),
      rootNode: {
        id: 'storage-door-frame',
        type: 'frame' as const,
        child: createSplitNode({
          direction: 'horizontal',
          ratio: 0.45,
          first: topGlass,
          second: bottomPvc,
        }),
      },
    };

    const resizedTopGlass = resizePanelInDesign(project, topGlass.id, 'height', 700);
    const topAfterGlassResize = getPanelRealDimensions({
      rootNode: resizedTopGlass.rootNode,
      panelId: topGlass.id,
      designWidth: resizedTopGlass.width,
      designHeight: resizedTopGlass.height,
    });
    const bottomAfterGlassResize = getPanelRealDimensions({
      rootNode: resizedTopGlass.rootNode,
      panelId: bottomPvc.id,
      designWidth: resizedTopGlass.width,
      designHeight: resizedTopGlass.height,
    });

    expect(resizedTopGlass.width).toBe(800);
    expect(resizedTopGlass.height).toBe(2100);
    expect(topAfterGlassResize?.height).toBe(700);
    expect(bottomAfterGlassResize?.height).toBe(1400);

    const resizedBottomPvc = resizePanelInDesign(resizedTopGlass, bottomPvc.id, 'height', 1000);
    const topAfterPvcResize = getPanelRealDimensions({
      rootNode: resizedBottomPvc.rootNode,
      panelId: topGlass.id,
      designWidth: resizedBottomPvc.width,
      designHeight: resizedBottomPvc.height,
    });
    const bottomAfterPvcResize = getPanelRealDimensions({
      rootNode: resizedBottomPvc.rootNode,
      panelId: bottomPvc.id,
      designWidth: resizedBottomPvc.width,
      designHeight: resizedBottomPvc.height,
    });

    expect(resizedBottomPvc.width).toBe(800);
    expect(resizedBottomPvc.height).toBe(2100);
    expect(topAfterPvcResize?.height).toBe(1100);
    expect(bottomAfterPvcResize?.height).toBe(1000);
    expect(validateDesignTree(resizedBottomPvc.rootNode).isValid).toBe(true);
  });

  it('adjusts arch height for arched frame designs', () => {
    const project = {
      ...createEmptyDesignProject({ name: 'Arch', width: 1800, height: 1800 }),
      rootNode: {
        ...createEmptyDesignProject({ name: 'Arch child' }).rootNode,
        shape: { type: 'arch-top' as const, archHeight: 520 },
      },
    };

    const nextProject = adjustArchHeight(project, 50);

    expect(nextProject.rootNode.type).toBe('frame');
    if (
      nextProject.rootNode.type === 'frame' &&
      typeof nextProject.rootNode.shape === 'object' &&
      nextProject.rootNode.shape.type === 'arch-top'
    ) {
      expect(nextProject.rootNode.shape.archHeight).toBe(570);
    }
    expect(validateDesignTree(nextProject.rootNode).isValid).toBe(true);
  });

  it('updates profile colors and creates a default profile selection when needed', () => {
    const project = createEmptyDesignProject({ name: 'Color' });

    const nextProject = updateProfileColor(project, 'black');

    expect(nextProject.profileSystem?.seriesId).toBe('standard-70');
    expect(nextProject.profileSystem?.interiorColorId).toBe('black');
    expect(nextProject.profileSystem?.exteriorColorId).toBe('black');
    expect(() => designProjectSchema.parse(nextProject)).not.toThrow();
  });
});

describe('design zod schemas', () => {
  it('accepts a valid design project', () => {
    const project = createEmptyDesignProject({ name: 'Valid' });

    expect(() => designProjectSchema.parse(project)).not.toThrow();
  });

  it('rejects invalid dimensions and quantity', () => {
    const project = createEmptyDesignProject({ name: 'Invalid' });

    expect(() => designProjectSchema.parse({ ...project, width: -1 })).toThrow();
    expect(() => designProjectSchema.parse({ ...project, height: 0 })).toThrow();
    expect(() => designProjectSchema.parse({ ...project, quantity: 0 })).toThrow();
  });

  it('rejects invalid opening type and invalid json shape', () => {
    const panel = createPanelNode();

    expect(() => designNodeSchema.parse({ ...panel, openingType: 'sideways' })).toThrow();
    expect(() => designNodeSchema.parse({ type: 'split', ratio: 0.5 })).toThrow();
  });
});
