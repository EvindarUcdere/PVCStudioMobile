import { StockOptimizationResult } from './profileCutOptimization';
import { ProductionMaterialSummary } from '../production-calculation/productionMaterialSummary';

export type InventoryItemType =
  | 'PVC_PROFILE'
  | 'REINFORCEMENT'
  | 'ACCESSORY'
  | 'GLASS'
  | 'PVC_PANEL'
  | 'INSECT_SCREEN'
  | 'CONSUMABLE'
  | 'OTHER';

export type InventoryUnit = 'BAR' | 'PIECE' | 'METER' | 'M2' | 'SHEET' | 'SET' | 'KG' | 'BOX';

export type InventoryItemStatus = 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';

export type InventoryTrackingPolicy = 'TRACKED' | 'PURCHASE_TO_ORDER' | 'NOT_TRACKED';

export type StockMovementType = 'IN' | 'RESERVE' | 'RELEASE' | 'CONSUME' | 'ADJUST' | 'RETURN';

export type InventoryItem = {
  id: string;
  companyId: string;
  itemType: InventoryItemType;
  referenceId: string;
  stockCode?: string | undefined;
  name: string;
  unit: InventoryUnit;
  onHandQuantity: number;
  reservedQuantity: number;
  minimumQuantity?: number | null | undefined;
  location?: string | null | undefined;
  color?: string | null | undefined;
  variant?: string | null | undefined;
  stockLengthMm?: number | null | undefined;
  trackingPolicy: InventoryTrackingPolicy;
  status: InventoryItemStatus;
  createdAt: string;
  updatedAt: string;
};

export type StockMovement = {
  id: string;
  companyId: string;
  inventoryItemId: string;
  movementType: StockMovementType;
  quantity: number;
  unit: InventoryUnit;
  orderId?: string | null | undefined;
  productionId?: string | null | undefined;
  productionOrderId?: string | null | undefined;
  requirementId?: string | null | undefined;
  idempotencyKey: string;
  reason?: string | null | undefined;
  note?: string | null | undefined;
  createdAt: string;
  createdBy?: string | null | undefined;
};

export type StockRequirementSource =
  | 'PROFILE_STOCK_PLAN'
  | 'REINFORCEMENT_STOCK_PLAN'
  | 'ACCESSORY_BOM'
  | 'GLASS_BOM'
  | 'PVC_PANEL_BOM'
  | 'INSECT_SCREEN_BOM'
  | 'CONSUMABLE_BOM';

export type StockRequirement = {
  id: string;
  sourceMaterialRowId: string;
  source: StockRequirementSource;
  itemType: InventoryItemType;
  referenceId: string;
  stockCode?: string | undefined;
  name: string;
  requiredQuantity: number;
  unit: InventoryUnit;
  profileId?: string | undefined;
  color?: string | null | undefined;
  variant?: string | null | undefined;
  stockLengthMm?: number | undefined;
  requiredBars?: number | undefined;
  requiredLengthMm?: number | undefined;
  trackingPolicy?: InventoryTrackingPolicy | undefined;
};

export type StockAvailabilityStatus =
  | 'AVAILABLE'
  | 'PARTIAL'
  | 'OUT_OF_STOCK'
  | 'MISSING_INVENTORY_ITEM'
  | 'UNIT_MISMATCH'
  | 'NOT_TRACKED'
  | 'PURCHASE_TO_ORDER';

export type StockAvailabilityResult = {
  requirement: StockRequirement;
  status: StockAvailabilityStatus;
  inventoryItem?: InventoryItem | undefined;
  requiredQuantity: number;
  onHandQuantity?: number | undefined;
  reservedQuantity?: number | undefined;
  availableQuantity?: number | undefined;
  shortageQuantity?: number | undefined;
  message: string;
};

export type InventoryOperationResult =
  | {
      status: 'APPLIED';
      item: InventoryItem;
      movement: StockMovement;
    }
  | {
      status: 'IDEMPOTENT_REPLAY';
      item: InventoryItem;
      movement: StockMovement;
    }
  | {
      status:
        | 'INSUFFICIENT_STOCK'
        | 'INSUFFICIENT_RESERVED_STOCK'
        | 'UNIT_MISMATCH'
        | 'INVALID_QUANTITY'
        | 'NEGATIVE_STOCK';
      item: InventoryItem;
      message: string;
    };

export type InventoryRemnantStatus = 'REUSABLE' | 'SCRAP' | 'UNKNOWN';

export type InventoryRemnant = {
  id: string;
  companyId: string;
  itemType: 'PVC_PROFILE' | 'REINFORCEMENT';
  referenceId: string;
  lengthMm: number;
  color?: string | null | undefined;
  variant?: string | null | undefined;
  status: InventoryRemnantStatus;
  sourceProductionId: string;
  createdAt: string;
};

export function getAvailableQuantity(item: Pick<InventoryItem, 'onHandQuantity' | 'reservedQuantity'>): number {
  return item.onHandQuantity - item.reservedQuantity;
}

export function buildStockRequirementsFromProduction({
  materialSummary,
  profileStockPlans = [],
  reinforcementStockPlans = [],
  glassPolicy,
  additionalRequirements = [],
}: {
  materialSummary: ProductionMaterialSummary;
  profileStockPlans?: StockOptimizationResult[] | undefined;
  reinforcementStockPlans?: StockOptimizationResult[] | undefined;
  glassPolicy?: InventoryTrackingPolicy | undefined;
  additionalRequirements?: StockRequirement[] | undefined;
}): StockRequirement[] {
  return [
    ...stockRequirementsFromPlans(profileStockPlans, 'PVC_PROFILE', 'PROFILE_STOCK_PLAN'),
    ...stockRequirementsFromPlans(reinforcementStockPlans, 'REINFORCEMENT', 'REINFORCEMENT_STOCK_PLAN'),
    ...materialSummary.accessoryRows.map((row): StockRequirement => ({
      id: `accessory:${row.accessoryId}:${row.unit}`,
      sourceMaterialRowId: row.sourceTargetIds.join('|') || row.accessoryId,
      source: 'ACCESSORY_BOM',
      itemType: 'ACCESSORY',
      referenceId: row.accessoryId,
      stockCode: row.stockCode,
      name: row.name,
      requiredQuantity: row.quantity,
      unit: mapAccessoryUnit(row.unit),
      trackingPolicy: 'TRACKED',
    })),
    ...materialSummary.glassRows.map((row): StockRequirement => ({
      id: `glass:${row.glassType ?? 'glass'}:${row.widthMm}x${row.heightMm}:${row.thicknessMm ?? ''}`,
      sourceMaterialRowId: row.sourceOpeningIds.join('|'),
      source: 'GLASS_BOM',
      itemType: 'GLASS',
      referenceId: [row.glassType ?? 'glass', row.thicknessMm ?? '', row.widthMm, row.heightMm].join('|'),
      name: row.glassType ?? 'Cam',
      requiredQuantity: row.quantity,
      unit: 'PIECE',
      trackingPolicy: glassPolicy,
    })),
    ...additionalRequirements,
  ];
}

export function checkStockAvailability(
  requirements: StockRequirement[],
  inventoryItems: InventoryItem[],
): StockAvailabilityResult[] {
  return requirements.map((requirement) => {
    if (requirement.trackingPolicy === 'NOT_TRACKED') {
      return availabilityResult(requirement, 'NOT_TRACKED', undefined, 'Bu malzeme stoktan takip edilmiyor.');
    }

    if (requirement.trackingPolicy === 'PURCHASE_TO_ORDER') {
      return availabilityResult(requirement, 'PURCHASE_TO_ORDER', undefined, 'Bu malzeme siparise gore tedarik edilecek.');
    }

    const item = inventoryItems.find((candidate) => matchesRequirement(candidate, requirement));
    if (!item) {
      return availabilityResult(requirement, 'MISSING_INVENTORY_ITEM', undefined, 'Bu malzeme icin stok kaydi bulunamadi.');
    }

    if (item.unit !== requirement.unit) {
      return availabilityResult(requirement, 'UNIT_MISMATCH', item, 'Stok birimi ile ihtiyac birimi uyusmuyor.');
    }

    const availableQuantity = getAvailableQuantity(item);
    if (availableQuantity >= requirement.requiredQuantity) {
      return availabilityResult(requirement, 'AVAILABLE', item, 'Stok yeterli.');
    }

    if (availableQuantity > 0) {
      return availabilityResult(requirement, 'PARTIAL', item, 'Stok kismen yeterli.');
    }

    return availabilityResult(requirement, 'OUT_OF_STOCK', item, 'Stok yok.');
  });
}

export function reserveStock({
  item,
  quantity,
  idempotencyKey,
  existingMovements = [],
  now = new Date().toISOString(),
}: {
  item: InventoryItem;
  quantity: number;
  idempotencyKey: string;
  existingMovements?: StockMovement[] | undefined;
  now?: string | undefined;
}): InventoryOperationResult {
  const replay = existingMovements.find((movement) => movement.idempotencyKey === idempotencyKey);
  if (replay) {
    return { status: 'IDEMPOTENT_REPLAY', item, movement: replay };
  }

  if (!isValidQuantity(quantity)) {
    return { status: 'INVALID_QUANTITY', item, message: 'Miktar pozitif olmali.' };
  }

  if (getAvailableQuantity(item) < quantity) {
    return { status: 'INSUFFICIENT_STOCK', item, message: 'Rezerve edilecek kadar kullanilabilir stok yok.' };
  }

  const updated = touch({ ...item, reservedQuantity: item.reservedQuantity + quantity }, now);
  return { status: 'APPLIED', item: updated, movement: movementFor(updated, 'RESERVE', quantity, idempotencyKey, now) };
}

export function stockIn({
  item,
  quantity,
  idempotencyKey,
  existingMovements = [],
  now = new Date().toISOString(),
}: {
  item: InventoryItem;
  quantity: number;
  idempotencyKey: string;
  existingMovements?: StockMovement[] | undefined;
  now?: string | undefined;
}): InventoryOperationResult {
  const replay = existingMovements.find((movement) => movement.idempotencyKey === idempotencyKey);
  if (replay) {
    return { status: 'IDEMPOTENT_REPLAY', item, movement: replay };
  }

  if (!isValidQuantity(quantity)) {
    return { status: 'INVALID_QUANTITY', item, message: 'Miktar pozitif olmali.' };
  }

  const updated = touch({ ...item, onHandQuantity: item.onHandQuantity + quantity }, now);
  return { status: 'APPLIED', item: updated, movement: movementFor(updated, 'IN', quantity, idempotencyKey, now) };
}

export function consumeReservedStock({
  item,
  quantity,
  idempotencyKey,
  existingMovements = [],
  now = new Date().toISOString(),
}: {
  item: InventoryItem;
  quantity: number;
  idempotencyKey: string;
  existingMovements?: StockMovement[] | undefined;
  now?: string | undefined;
}): InventoryOperationResult {
  const replay = existingMovements.find((movement) => movement.idempotencyKey === idempotencyKey);
  if (replay) {
    return { status: 'IDEMPOTENT_REPLAY', item, movement: replay };
  }

  if (!isValidQuantity(quantity)) {
    return { status: 'INVALID_QUANTITY', item, message: 'Miktar pozitif olmali.' };
  }

  if (item.reservedQuantity < quantity) {
    return { status: 'INSUFFICIENT_RESERVED_STOCK', item, message: 'Tuketilecek kadar rezerve stok yok.' };
  }

  if (item.onHandQuantity < quantity) {
    return { status: 'NEGATIVE_STOCK', item, message: 'Stok negatif olamaz.' };
  }

  const updated = touch({
    ...item,
    onHandQuantity: item.onHandQuantity - quantity,
    reservedQuantity: item.reservedQuantity - quantity,
  }, now);
  return { status: 'APPLIED', item: updated, movement: movementFor(updated, 'CONSUME', quantity, idempotencyKey, now) };
}

export function releaseReservedStock({
  item,
  quantity,
  idempotencyKey,
  existingMovements = [],
  now = new Date().toISOString(),
}: {
  item: InventoryItem;
  quantity: number;
  idempotencyKey: string;
  existingMovements?: StockMovement[] | undefined;
  now?: string | undefined;
}): InventoryOperationResult {
  const replay = existingMovements.find((movement) => movement.idempotencyKey === idempotencyKey);
  if (replay) {
    return { status: 'IDEMPOTENT_REPLAY', item, movement: replay };
  }

  if (!isValidQuantity(quantity)) {
    return { status: 'INVALID_QUANTITY', item, message: 'Miktar pozitif olmali.' };
  }

  if (item.reservedQuantity < quantity) {
    return { status: 'INSUFFICIENT_RESERVED_STOCK', item, message: 'Cozulecek kadar rezerve stok yok.' };
  }

  const updated = touch({ ...item, reservedQuantity: item.reservedQuantity - quantity }, now);
  return { status: 'APPLIED', item: updated, movement: movementFor(updated, 'RELEASE', quantity, idempotencyKey, now) };
}

export function returnConsumedStock({
  item,
  quantity,
  idempotencyKey,
  existingMovements = [],
  now = new Date().toISOString(),
}: {
  item: InventoryItem;
  quantity: number;
  idempotencyKey: string;
  existingMovements?: StockMovement[] | undefined;
  now?: string | undefined;
}): InventoryOperationResult {
  const replay = existingMovements.find((movement) => movement.idempotencyKey === idempotencyKey);
  if (replay) {
    return { status: 'IDEMPOTENT_REPLAY', item, movement: replay };
  }

  if (!isValidQuantity(quantity)) {
    return { status: 'INVALID_QUANTITY', item, message: 'Miktar pozitif olmali.' };
  }

  const updated = touch({ ...item, onHandQuantity: item.onHandQuantity + quantity }, now);
  return { status: 'APPLIED', item: updated, movement: movementFor(updated, 'RETURN', quantity, idempotencyKey, now) };
}

export function createInventoryRemnant({
  companyId,
  itemType,
  referenceId,
  lengthMm,
  color,
  variant,
  sourceProductionId,
  minimumReusableRemnantMm,
  now = new Date().toISOString(),
}: {
  companyId: string;
  itemType: 'PVC_PROFILE' | 'REINFORCEMENT';
  referenceId: string;
  lengthMm: number;
  color?: string | null | undefined;
  variant?: string | null | undefined;
  sourceProductionId: string;
  minimumReusableRemnantMm?: number | null | undefined;
  now?: string | undefined;
}): InventoryRemnant {
  const status =
    typeof minimumReusableRemnantMm === 'number'
      ? lengthMm >= minimumReusableRemnantMm
        ? 'REUSABLE'
        : 'SCRAP'
      : 'UNKNOWN';

  return {
    id: `remnant-${sourceProductionId}-${referenceId}-${lengthMm}-${now}`,
    companyId,
    itemType,
    referenceId,
    lengthMm,
    color,
    variant,
    status,
    sourceProductionId,
    createdAt: now,
  };
}

function stockRequirementsFromPlans(
  plans: StockOptimizationResult[],
  itemType: 'PVC_PROFILE' | 'REINFORCEMENT',
  source: 'PROFILE_STOCK_PLAN' | 'REINFORCEMENT_STOCK_PLAN',
): StockRequirement[] {
  return plans.flatMap((plan) => {
    if (plan.status !== 'COMPLETE') {
      return [];
    }

    return [{
      id: `${itemType}:${plan.profileId}:${plan.color ?? ''}:${plan.variant ?? ''}:${plan.stockLengthMm}`,
      sourceMaterialRowId: plan.profileId,
      source,
      itemType,
      referenceId: plan.profileId,
      stockCode: plan.profileId,
      name: plan.profileId,
      requiredQuantity: plan.requiredBars,
      unit: 'BAR',
      profileId: plan.profileId,
      color: plan.color,
      variant: plan.variant,
      stockLengthMm: plan.stockLengthMm,
      requiredBars: plan.requiredBars,
      requiredLengthMm: plan.totalCutLengthMm,
      trackingPolicy: 'TRACKED',
    }];
  });
}

function matchesRequirement(item: InventoryItem, requirement: StockRequirement): boolean {
  return (
    item.status === 'ACTIVE' &&
    item.trackingPolicy === 'TRACKED' &&
    item.itemType === requirement.itemType &&
    item.referenceId === requirement.referenceId &&
    optionalEquals(item.color, requirement.color) &&
    optionalEquals(item.variant, requirement.variant) &&
    optionalEquals(item.stockLengthMm, requirement.stockLengthMm)
  );
}

function optionalEquals(first: string | number | null | undefined, second: string | number | null | undefined): boolean {
  return (first ?? null) === (second ?? null);
}

function availabilityResult(
  requirement: StockRequirement,
  status: StockAvailabilityStatus,
  item: InventoryItem | undefined,
  message: string,
): StockAvailabilityResult {
  const availableQuantity = item ? getAvailableQuantity(item) : undefined;
  return {
    requirement,
    status,
    inventoryItem: item,
    requiredQuantity: requirement.requiredQuantity,
    onHandQuantity: item?.onHandQuantity,
    reservedQuantity: item?.reservedQuantity,
    availableQuantity,
    shortageQuantity:
      typeof availableQuantity === 'number'
        ? Math.max(0, requirement.requiredQuantity - availableQuantity)
        : requirement.requiredQuantity,
    message,
  };
}

function mapAccessoryUnit(unit: 'PIECE' | 'METER' | 'SET'): InventoryUnit {
  const map: Record<'PIECE' | 'METER' | 'SET', InventoryUnit> = {
    PIECE: 'PIECE',
    METER: 'METER',
    SET: 'SET',
  };
  return map[unit];
}

function isValidQuantity(quantity: number): boolean {
  return Number.isFinite(quantity) && quantity > 0;
}

function touch(item: InventoryItem, now: string): InventoryItem {
  return { ...item, updatedAt: now };
}

function movementFor(
  item: InventoryItem,
  movementType: StockMovementType,
  quantity: number,
  idempotencyKey: string,
  now: string,
): StockMovement {
  return {
    id: `movement-${idempotencyKey}`,
    companyId: item.companyId,
    inventoryItemId: item.id,
    movementType,
    quantity,
    unit: item.unit,
    idempotencyKey,
    createdAt: now,
  };
}
