import { DesignNode } from '../entities/DesignNode';
import { DesignProject } from '../entities/DesignProject';
import { GlassSelection } from '../entities/GlassSelection';
import { InsectScreenType, PanelNode } from '../entities/PanelNode';
import { ProfileSystemSelection } from '../entities/ProfileSystemSelection';
import { OpeningType } from '../enums/OpeningType';
import { SplitDirection } from '../enums/SplitDirection';
import { defaultProfileColorId } from '../colors/profileColorOptions';
import { createPanelNode } from '../factories/createPanelNode';
import { createSplitNode } from '../factories/createSplitNode';
import { GlassPriceOption, ProfileSystemPriceOption } from '../pricing/calculateDesignPriceEstimate';
import {
  getRollerShutterColorOption,
  getRollerShutterQualityOption,
} from '../rollerShutterOptions';
import { collectPanels, countPanels } from './findNodeById';
import { getArchHeight, isArchTopFrame, withArchHeight } from './frameShape';
import { getPanelRealDimensions } from './getPanelDimensions';

export type AddPanelSide = 'left' | 'right' | 'top' | 'bottom';
export type AddPanelInfillType = 'glass' | 'pvc_panel';
export type PanelInfillType = 'glass' | 'pvc_panel';
export type MergePanelSide = 'left' | 'right' | 'top' | 'bottom';
export type ResizePanelDimension = 'width' | 'height';

export type MeasurementSplitValidationResult =
  | { isValid: true; normalizedSizesMm: number[] }
  | { isValid: false; error: string };

const pvcPanelGlass: GlassSelection = {
  glassTypeId: 'pvc-panel',
  formula: 'PVC dolgu',
  thickness: null,
  color: 'white',
  pattern: 'solid',
  lowE: false,
  tempered: false,
  laminated: false,
  decorativeBar: null,
};

export function updatePanelOpening(
  rootNode: DesignNode,
  panelId: string,
  openingType: OpeningType,
): DesignNode {
  if (isDoorAssemblyOpening(openingType)) {
    const doorAssemblyPanelIds = findDoorAssemblyPanelIds(rootNode, panelId);
    if (doorAssemblyPanelIds.length > 1) {
      return updatePanels(rootNode, new Set(doorAssemblyPanelIds), (panel) => ({
        ...panel,
        openingType,
      }));
    }
  }

  return updatePanel(rootNode, panelId, (panel) => ({
    ...panel,
    openingType,
  }));
}

export function updatePanelInsectScreen(
  rootNode: DesignNode,
  panelId: string,
  insectScreen: InsectScreenType | null,
): DesignNode {
  return updatePanel(rootNode, panelId, (panel) => ({ ...panel, insectScreen }));
}

export function updatePanelInfill(
  rootNode: DesignNode,
  panelId: string,
  infillType: PanelInfillType,
): DesignNode {
  return updatePanel(rootNode, panelId, (panel) => ({
    ...panel,
    glass: infillType === 'pvc_panel' ? pvcPanelGlass : null,
    insectScreen: infillType === 'pvc_panel' ? null : panel.insectScreen,
  }));
}

export function toggleRollerShutter(project: DesignProject): DesignProject {
  if (project.rootNode.type !== 'frame') {
    return project;
  }

  const enabled = Boolean(project.rootNode.rollerShutter?.enabled);

  return {
    ...project,
    rootNode: {
      ...project.rootNode,
      rollerShutter: enabled
        ? null
        : {
            enabled: true,
            height: 185,
            colorId: 'white',
            colorName: 'Beyaz',
            qualityId: 'standard',
            qualityName: 'Standart',
          },
    },
  };
}

export function updateRollerShutterColor(project: DesignProject, colorId: string): DesignProject {
  if (project.rootNode.type !== 'frame' || !project.rootNode.rollerShutter?.enabled) {
    return project;
  }

  const color = getRollerShutterColorOption(colorId);
  return {
    ...project,
    rootNode: {
      ...project.rootNode,
      rollerShutter: {
        ...project.rootNode.rollerShutter,
        colorId: color.id,
        colorName: color.name,
      },
    },
  };
}

export function updateRollerShutterQuality(project: DesignProject, qualityId: string): DesignProject {
  if (project.rootNode.type !== 'frame' || !project.rootNode.rollerShutter?.enabled) {
    return project;
  }

  const quality = getRollerShutterQualityOption(qualityId);
  return {
    ...project,
    rootNode: {
      ...project.rootNode,
      rollerShutter: {
        ...project.rootNode.rollerShutter,
        qualityId: quality.id,
        qualityName: quality.name,
      },
    },
  };
}

export function splitPanel(
  rootNode: DesignNode,
  panelId: string,
  direction: SplitDirection,
): DesignNode {
  return updatePanel(rootNode, panelId, (panel) =>
    createSplitNode({
      direction,
      first: panel,
      second: createPanelNode(),
    }),
  );
}

export function splitPanelByMeasurements(
  rootNode: DesignNode,
  panelId: string,
  direction: SplitDirection,
  sizesMm: number[],
  selectedSizeMm: number,
): DesignNode {
  const validation = validateMeasurementSplitSizes(sizesMm, selectedSizeMm);
  if (!validation.isValid) {
    return rootNode;
  }

  return updatePanel(rootNode, panelId, (panel) =>
    buildMeasuredSplitTree({
      direction,
      sourcePanel: panel,
      sizesMm: validation.normalizedSizesMm,
    }),
  );
}

export function validateMeasurementSplitSizes(
  sizesMm: number[],
  selectedSizeMm: number,
): MeasurementSplitValidationResult {
  const normalizedSizesMm = sizesMm.map((size) => Math.round(size));
  if (normalizedSizesMm.length < 2) {
    return { isValid: false, error: 'En az iki parca gerekli.' };
  }

  if (!Number.isFinite(selectedSizeMm) || selectedSizeMm <= 0) {
    return { isValid: false, error: 'Secili alan olcusu bulunamadi.' };
  }

  if (normalizedSizesMm.some((size) => !Number.isFinite(size) || size <= 0)) {
    return { isValid: false, error: 'Tum parca olculeri pozitif olmali.' };
  }

  const total = normalizedSizesMm.reduce((sum, size) => sum + size, 0);
  if (total !== Math.round(selectedSizeMm)) {
    return {
      isValid: false,
      error: `Parca olculeri toplami ${Math.round(selectedSizeMm)} mm olmali.`,
    };
  }

  return { isValid: true, normalizedSizesMm };
}

export function removePanel(rootNode: DesignNode, panelId: string): DesignNode {
  if (countPanels(rootNode) <= 1) {
    return rootNode;
  }

  return removeNode(rootNode, panelId).node ?? rootNode;
}

export function mergePanelWithAdjacent(
  rootNode: DesignNode,
  panelId: string,
  side: MergePanelSide,
): DesignNode {
  if (countPanels(rootNode) <= 1) {
    return rootNode;
  }

  const result = mergeNode(rootNode, panelId, side);
  return result.changed ? result.node : rootNode;
}

export function addPanelToDesignEdge(
  project: DesignProject,
  referencePanelId: string,
  side: AddPanelSide,
  sizeMm?: number,
  infillType: AddPanelInfillType = 'glass',
): DesignProject {
  if (project.rootNode.type !== 'frame') {
    return project;
  }

  const dimensions = getPanelRealDimensions({
    rootNode: project.rootNode,
    panelId: referencePanelId,
    designWidth: project.width,
    designHeight: project.height,
  });

  if (!dimensions) {
    return project;
  }

  if (side === 'left' || side === 'right') {
    const addedWidth = normalizeAddedSizeWithinBounds(sizeMm, dimensions.width / 2, dimensions.width);
    const existingWidth = dimensions.width - addedWidth;
    const rootNode = updatePanel(project.rootNode, referencePanelId, (panel) => {
      const newPanel = createAddedPanel(panel, infillType);

      return createSplitNode({
        direction: 'vertical',
        ratio: side === 'left' ? addedWidth / dimensions.width : existingWidth / dimensions.width,
        sizesMm: side === 'left' ? [addedWidth, existingWidth] : [existingWidth, addedWidth],
        first: side === 'left' ? newPanel : panel,
        second: side === 'left' ? panel : newPanel,
      });
    });

    return {
      ...project,
      rootNode,
    };
  }

  const addedHeight = normalizeAddedSizeWithinBounds(sizeMm, dimensions.height / 2, dimensions.height);
  const existingHeight = dimensions.height - addedHeight;
  const rootNode = updatePanel(project.rootNode, referencePanelId, (panel) => {
    const newPanel = createAddedPanel(panel, infillType);

    return createSplitNode({
      direction: 'horizontal',
      ratio: side === 'top' ? addedHeight / dimensions.height : existingHeight / dimensions.height,
      sizesMm: side === 'top' ? [addedHeight, existingHeight] : [existingHeight, addedHeight],
      first: side === 'top' ? newPanel : panel,
      second: side === 'top' ? panel : newPanel,
    });
  });

  return {
    ...project,
    rootNode,
  };
}

function createAddedPanel(sourcePanel: PanelNode, infillType: AddPanelInfillType): PanelNode {
  const panel = createPanelNode({
    glass: infillType === 'pvc_panel' ? pvcPanelGlass : null,
  });

  if (isDoorAssemblyOpening(sourcePanel.openingType) || infillType === 'pvc_panel') {
    return {
      ...panel,
      openingType: sourcePanel.openingType,
    };
  }

  return panel;
}

export function resizePanelInDesign(
  project: DesignProject,
  panelId: string,
  dimension: ResizePanelDimension,
  sizeMm: number,
): DesignProject {
  if (project.rootNode.type !== 'frame' || !Number.isFinite(sizeMm) || sizeMm <= 0) {
    return project;
  }

  const direction: SplitDirection = dimension === 'width' ? 'vertical' : 'horizontal';
  const resizedChild = resizePanelInNode({
    node: project.rootNode.child,
    panelId,
    direction,
    targetSize: sizeMm,
    realWidth: project.width,
    realHeight: project.height,
  });

  if (!resizedChild.changed) {
    return project;
  }

  return {
    ...project,
    rootNode: { ...project.rootNode, child: resizedChild.node },
  };
}

function normalizeAddedSizeWithinBounds(
  sizeMm: number | undefined,
  fallback: number,
  totalSize: number,
): number {
  const maxSize = Math.max(100, totalSize - 100);

  if (!Number.isFinite(sizeMm) || !sizeMm || sizeMm <= 0) {
    return Math.round(Math.min(Math.max(fallback, 100), Math.max(100, totalSize / 2)));
  }

  return Math.round(Math.min(Math.max(sizeMm, 100), maxSize));
}

function buildMeasuredSplitTree({
  direction,
  sourcePanel,
  sizesMm,
}: {
  direction: SplitDirection;
  sourcePanel: PanelNode;
  sizesMm: number[];
}): DesignNode {
  const [firstSize, ...restSizes] = sizesMm;
  if (firstSize === undefined || restSizes.length === 0) {
    return sourcePanel;
  }

  const restTotal = restSizes.reduce((sum, size) => sum + size, 0);
  const total = firstSize + restTotal;
  const first = sourcePanel;
  const second = restSizes.length === 1
    ? createPanelNode()
    : buildMeasuredSplitTree({
        direction,
        sourcePanel: createPanelNode(),
        sizesMm: restSizes,
      });

  return createSplitNode({
    direction,
    first,
    second,
    ratio: firstSize / total,
    sizesMm: [firstSize, restTotal],
  });
}

type ResizePanelInNodeInput = {
  node: DesignNode;
  panelId: string;
  direction: SplitDirection;
  targetSize: number;
  realWidth: number;
  realHeight: number;
};

type ResizePanelInNodeResult = {
  node: DesignNode;
  changed: boolean;
};

function resizePanelInNode({
  node,
  panelId,
  direction,
  targetSize,
  realWidth,
  realHeight,
}: ResizePanelInNodeInput): ResizePanelInNodeResult {
  if (node.type === 'panel') {
    return { node, changed: false };
  }

  if (node.type === 'frame') {
    const child = resizePanelInNode({
      node: node.child,
      panelId,
      direction,
      targetSize,
      realWidth,
      realHeight,
    });

    return {
      node: child.changed ? { ...node, child: child.node } : node,
      changed: child.changed,
    };
  }

  const firstWidth = node.direction === 'vertical' ? realWidth * node.ratio : realWidth;
  const secondWidth = node.direction === 'vertical' ? realWidth - firstWidth : realWidth;
  const firstHeight = node.direction === 'horizontal' ? realHeight * node.ratio : realHeight;
  const secondHeight = node.direction === 'horizontal' ? realHeight - firstHeight : realHeight;

  const firstContains = containsNode(node.first, panelId);
  const secondContains = containsNode(node.second, panelId);

  if (node.direction === direction && (firstContains || secondContains)) {
    const totalSize = direction === 'vertical' ? realWidth : realHeight;
    const clampedTarget = normalizeAddedSizeWithinBounds(targetSize, targetSize, totalSize);
    const ratio = firstContains ? clampedTarget / totalSize : (totalSize - clampedTarget) / totalSize;
    const nextRatio = clampSplitRatio(ratio);

    if (Math.abs(nextRatio - node.ratio) < 0.0001) {
      return { node, changed: false };
    }

    const nextFirstSize = Math.round(totalSize * nextRatio);
    const nextSecondSize = Math.round(totalSize - nextFirstSize);

    return {
      node: {
        ...node,
        ratio: nextRatio,
        sizesMm: [nextFirstSize, nextSecondSize],
      },
      changed: true,
    };
  }

  if (firstContains) {
    const first = resizePanelInNode({
      node: node.first,
      panelId,
      direction,
      targetSize,
      realWidth: firstWidth,
      realHeight: firstHeight,
    });

    return {
      node: first.changed ? { ...node, first: first.node } : node,
      changed: first.changed,
    };
  }

  if (secondContains) {
    const second = resizePanelInNode({
      node: node.second,
      panelId,
      direction,
      targetSize,
      realWidth: secondWidth,
      realHeight: secondHeight,
    });

    return {
      node: second.changed ? { ...node, second: second.node } : node,
      changed: second.changed,
    };
  }

  return { node, changed: false };
}

function containsNode(node: DesignNode, nodeId: string): boolean {
  if (node.id === nodeId) {
    return true;
  }

  if (node.type === 'panel') {
    return false;
  }

  if (node.type === 'frame') {
    return containsNode(node.child, nodeId);
  }

  return containsNode(node.first, nodeId) || containsNode(node.second, nodeId);
}

function clampSplitRatio(ratio: number): number {
  return Math.min(0.9, Math.max(0.1, ratio));
}

export function adjustArchHeight(project: DesignProject, delta: number): DesignProject {
  if (project.rootNode.type !== 'frame' || !isArchTopFrame(project.rootNode)) {
    return project;
  }

  const currentHeight = getArchHeight(project.rootNode, project.height);
  const minHeight = Math.round(project.height * 0.15);
  const maxHeight = Math.round(project.height * 0.6);
  const nextHeight = Math.min(maxHeight, Math.max(minHeight, currentHeight + delta));

  return {
    ...project,
    rootNode: withArchHeight(project.rootNode, nextHeight),
  };
}

function updatePanel(
  node: DesignNode,
  panelId: string,
  updater: (panel: PanelNode) => DesignNode,
): DesignNode {
  if (node.type === 'panel') {
    return node.id === panelId ? updater(node) : node;
  }

  if (node.type === 'frame') {
    return { ...node, child: updatePanel(node.child, panelId, updater) };
  }

  return {
    ...node,
    first: updatePanel(node.first, panelId, updater),
    second: updatePanel(node.second, panelId, updater),
  };
}

function updatePanels(
  node: DesignNode,
  panelIds: Set<string>,
  updater: (panel: PanelNode) => DesignNode,
): DesignNode {
  if (node.type === 'panel') {
    return panelIds.has(node.id) ? updater(node) : node;
  }

  if (node.type === 'frame') {
    return { ...node, child: updatePanels(node.child, panelIds, updater) };
  }

  return {
    ...node,
    first: updatePanels(node.first, panelIds, updater),
    second: updatePanels(node.second, panelIds, updater),
  };
}

function findDoorAssemblyPanelIds(rootNode: DesignNode, panelId: string): string[] {
  const groups = collectDoorAssemblyGroups(rootNode);
  const matchingGroups = groups.filter((group) => group.includes(panelId));
  const nearestGroup = matchingGroups.sort((first, second) => first.length - second.length)[0];

  return nearestGroup ?? [];
}

function collectDoorAssemblyGroups(node: DesignNode): string[][] {
  if (node.type === 'panel') {
    return [];
  }

  if (node.type === 'frame') {
    return collectDoorAssemblyGroups(node.child);
  }

  const childGroups = [...collectDoorAssemblyGroups(node.first), ...collectDoorAssemblyGroups(node.second)];
  if (node.direction !== 'horizontal') {
    return childGroups;
  }

  const panels = collectPanels(node);
  const isDoorAssembly =
    panels.length > 1 &&
    panels.some((panel) => isDoorAssemblyOpening(panel.openingType) || panel.glass?.glassTypeId === 'pvc-panel');

  return isDoorAssembly ? [...childGroups, panels.map((panel) => panel.id)] : childGroups;
}

function isDoorAssemblyOpening(openingType: OpeningType): boolean {
  return (
    openingType === 'door-left' ||
    openingType === 'door-right' ||
    openingType === 'sliding-left' ||
    openingType === 'sliding-right'
  );
}

export function updateProfileColor(project: DesignProject, colorId: string): DesignProject {
  return {
    ...project,
    profileSystem: {
      ...createDefaultProfileSystem(project.profileSystem),
      interiorColorId: colorId,
      exteriorColorId: colorId,
    },
  };
}

export function updateProfileSystemSelection(
  project: DesignProject,
  option: ProfileSystemPriceOption,
): DesignProject {
  const current = createDefaultProfileSystem(project.profileSystem);

  return {
    ...project,
    profileSystem: {
      ...current,
      seriesId: option.id,
      profileWidth: option.profileWidth,
      chamberCount: option.chamberCount,
      wallClass: option.wallClass,
    },
  };
}

export function updateDefaultGlassSelection(project: DesignProject, option: GlassPriceOption): DesignProject {
  const current = createDefaultGlass(project.defaultGlass);

  return {
    ...project,
    defaultGlass: {
      ...current,
      glassTypeId: option.id,
      formula: option.formula,
      thickness: option.thickness,
      lowE: option.lowE,
      tempered: option.tempered,
      laminated: option.laminated,
    },
  };
}

function createDefaultProfileSystem(
  current: ProfileSystemSelection | null,
): ProfileSystemSelection {
  return (
    current ?? {
      brandId: 'sample-brand-a',
      seriesId: 'standard-70',
      profileWidth: 70,
      chamberCount: 5,
      wallClass: 'B',
      gasketCount: 2,
      gasketColor: null,
      steelThickness: null,
      interiorColorId: defaultProfileColorId,
      exteriorColorId: defaultProfileColorId,
    }
  );
}

function createDefaultGlass(current: GlassSelection | null): GlassSelection {
  return (
    current ?? {
      glassTypeId: 'double-clear',
      formula: '4+12+4',
      thickness: 20,
      color: null,
      pattern: null,
      lowE: false,
      tempered: false,
      laminated: false,
      decorativeBar: null,
    }
  );
}

type MergeNodeResult = {
  node: DesignNode;
  changed: boolean;
};

function mergeNode(node: DesignNode, panelId: string, side: MergePanelSide): MergeNodeResult {
  if (node.type === 'panel') {
    return { node, changed: false };
  }

  if (node.type === 'frame') {
    const child = mergeNode(node.child, panelId, side);
    return {
      node: child.changed ? { ...node, child: child.node } : node,
      changed: child.changed,
    };
  }

  const direction = side === 'left' || side === 'right' ? 'vertical' : 'horizontal';
  if (node.direction === direction) {
    const groupMerge = mergeDirectionalGroup(node, panelId, side, direction);
    if (groupMerge.changed) {
      return groupMerge;
    }
  }

  const first = mergeNode(node.first, panelId, side);
  if (first.changed) {
    return { node: { ...node, first: first.node }, changed: true };
  }

  const second = mergeNode(node.second, panelId, side);
  if (second.changed) {
    return { node: { ...node, second: second.node }, changed: true };
  }

  return { node, changed: false };
}

function mergeDirectionalGroup(
  node: DesignNode,
  panelId: string,
  side: MergePanelSide,
  direction: SplitDirection,
): MergeNodeResult {
  const items = flattenDirection(node, direction);
  const selectedIndex = items.findIndex((item) => item.type === 'panel' && item.id === panelId);

  if (selectedIndex < 0) {
    return { node, changed: false };
  }

  const neighborIndex =
    side === 'left' || side === 'top' ? selectedIndex - 1 : selectedIndex + 1;
  const selected = items[selectedIndex];
  const neighbor = items[neighborIndex];

  if (selected?.type !== 'panel' || neighbor?.type !== 'panel') {
    return { node, changed: false };
  }

  const firstIndex = Math.min(selectedIndex, neighborIndex);
  const nextItems = [
    ...items.slice(0, firstIndex),
    selected,
    ...items.slice(firstIndex + 2),
  ];

  return {
    node: buildDirectionTree(direction, nextItems),
    changed: true,
  };
}

function flattenDirection(node: DesignNode, direction: SplitDirection): DesignNode[] {
  if (node.type === 'split' && node.direction === direction) {
    return [
      ...flattenDirection(node.first, direction),
      ...flattenDirection(node.second, direction),
    ];
  }

  return [node];
}

function buildDirectionTree(direction: SplitDirection, items: DesignNode[]): DesignNode {
  if (items.length <= 1) {
    return items[0]!;
  }

  const [first, ...rest] = items;
  const second = buildDirectionTree(direction, rest);
  const totalPanelCount = countPanels(first!) + countPanels(second);

  return createSplitNode({
    direction,
    first: first!,
    second,
    ratio: totalPanelCount > 0 ? countPanels(first!) / totalPanelCount : 0.5,
  });
}

type RemoveNodeResult = {
  node: DesignNode | null;
  removed: boolean;
  rebalanceDirection: SplitDirection | null;
};

function removeNode(node: DesignNode, panelId: string): RemoveNodeResult {
  if (node.type === 'panel') {
    return node.id === panelId
      ? { node: null, removed: true, rebalanceDirection: null }
      : { node, removed: false, rebalanceDirection: null };
  }

  if (node.type === 'frame') {
    const child = removeNode(node.child, panelId);
    return {
      node: child.node ? { ...node, child: child.node } : node,
      removed: child.removed,
      rebalanceDirection: null,
    };
  }

  const first = removeNode(node.first, panelId);
  const second = removeNode(node.second, panelId);

  if (first.node === null && second.node !== null) {
    return { node: second.node, removed: true, rebalanceDirection: node.direction };
  }

  if (first.node !== null && second.node === null) {
    return { node: first.node, removed: true, rebalanceDirection: node.direction };
  }

  if (first.node === null && second.node === null) {
    return {
      node,
      removed: first.removed || second.removed,
      rebalanceDirection: first.rebalanceDirection ?? second.rebalanceDirection,
    };
  }

  if (first.node === null || second.node === null) {
    return {
      node,
      removed: first.removed || second.removed,
      rebalanceDirection: first.rebalanceDirection ?? second.rebalanceDirection,
    };
  }

  const removed = first.removed || second.removed;
  const rebalanceDirection = first.rebalanceDirection ?? second.rebalanceDirection;

  return {
    node: {
      ...node,
      first: first.node,
      second: second.node,
      ratio: removed && rebalanceDirection === node.direction ? getBalancedRatio(first.node, second.node) : node.ratio,
    },
    removed,
    rebalanceDirection,
  };
}

function getBalancedRatio(first: DesignNode, second: DesignNode): number {
  const firstPanelCount = countPanels(first);
  const secondPanelCount = countPanels(second);
  const totalPanelCount = firstPanelCount + secondPanelCount;

  if (totalPanelCount <= 0) {
    return 0.5;
  }

  return firstPanelCount / totalPanelCount;
}
