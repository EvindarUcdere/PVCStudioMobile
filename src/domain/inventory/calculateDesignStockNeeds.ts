import { DesignProject } from '../designs/entities/DesignProject';
import {
  calculateDesignPriceEstimate,
  defaultPriceEstimateRates,
  PriceEstimateRates,
} from '../designs/pricing/calculateDesignPriceEstimate';
import { isGlasslessProductionDesign } from '../designs/utils/designProductType';
import { collectPanels } from '../designs/utils/findNodeById';
import { StockItem, StockItemType, StockUnit } from './entities/StockItem';

export type DesignStockNeedStatus = 'ok' | 'low' | 'missing';

export type DesignStockNeed = {
  id: string;
  type: StockItemType;
  label: string;
  requiredQuantity: number;
  availableQuantity: number;
  missingQuantity: number;
  unit: StockUnit;
  status: DesignStockNeedStatus;
  detail: string;
  stockMatcherKey?: string;
};

export function calculateDesignStockNeeds(
  design: DesignProject,
  stockItems: StockItem[],
  rates: Partial<PriceEstimateRates> = defaultPriceEstimateRates,
): DesignStockNeed[] {
  const estimate = calculateDesignPriceEstimate(design, rates);
  const glasslessProduction = isGlasslessProductionDesign(design);
  const quantity = estimate.summary.quantity;
  const profileNeed = estimate.profileLengthMeters * quantity;
  const glassNeed = estimate.glassAreaSquareMeters * quantity;
  const hardwareNeed = estimate.summary.openingPanelCount * quantity;
  const insectScreenNeed =
    collectPanels(design.rootNode).filter((panel) => panel.insectScreen !== null).length * quantity;

  return [
    createNeed({
      id: 'profile',
      type: 'pvc_profile',
      label: `${estimate.selectedProfileSystem.name} profil`,
      requiredQuantity: profileNeed,
      unit: 'meter',
      detail: `Renk: ${estimate.selectedColor.name}`,
      stockItems,
    }),
    createNeed({
      id: 'glass',
      type: 'glass',
      label: estimate.selectedGlassType.name,
      requiredQuantity: glasslessProduction ? 0 : glassNeed,
      unit: 'square_meter',
      detail: `${estimate.summary.glassCount * quantity} cam parcasi`,
      stockItems,
    }),
    createNeed({
      id: 'hardware',
      type: 'hardware',
      label: 'Acilim mekanizmasi',
      requiredQuantity: hardwareNeed,
      unit: 'piece',
      detail: `${estimate.summary.openingPanelCount * quantity} acilir kanat`,
      stockItems,
    }),
    ...createRollerShutterNeeds({
      design,
      quantity,
      rollerShutterHeight: estimate.summary.rollerShutterHeight,
      rollerShutterAreaSquareMeters: estimate.summary.rollerShutterAreaSquareMeters,
      rollerShutterColorName: estimate.selectedRollerShutterColor?.name ?? 'Beyaz',
      rollerShutterQualityName: estimate.selectedRollerShutterQuality?.name ?? 'Standart',
      stockItems,
    }),
    createNeed({
      id: 'insect-screen',
      type: 'insect_screen',
      label: 'Sineklik',
      requiredQuantity: insectScreenNeed,
      unit: 'piece',
      detail: `${insectScreenNeed} acilir panelde sineklik`,
      stockItems,
    }),
  ].filter((need) => need.requiredQuantity > 0);
}

export function matchesStockNeed(item: StockItem, need: DesignStockNeed): boolean {
  if (!item.isActive || item.type !== need.type || !isCompatibleUnit(item.unit, need.unit)) {
    return false;
  }

  switch (need.stockMatcherKey) {
    case 'roller_shutter_lamel':
      return isRollerShutterLamel(item);
    case 'roller_shutter_box_cover_185':
      return isRollerShutterBoxCover(item, 185);
    case 'roller_shutter_box_cover_220':
      return isRollerShutterBoxCover(item, 220);
    case 'roller_shutter_box_cover_255':
      return isRollerShutterBoxCover(item, 255);
    case 'roller_shutter_bottom_cover_185':
      return isRollerShutterBottomCover(item, 185);
    case 'roller_shutter_bottom_cover_220':
      return isRollerShutterBottomCover(item, 220);
    case 'roller_shutter_bottom_cover_255':
      return isRollerShutterBottomCover(item, 255);
    case 'roller_shutter_kit_185':
      return isRollerShutterKit(item, 185);
    case 'roller_shutter_kit_220':
      return isRollerShutterKit(item, 220);
    case 'roller_shutter_kit_255':
      return isRollerShutterKit(item, 255);
    default:
      return true;
  }
}

function createRollerShutterNeeds({
  design,
  quantity,
  rollerShutterHeight,
  rollerShutterAreaSquareMeters,
  rollerShutterColorName,
  rollerShutterQualityName,
  stockItems,
}: {
  design: DesignProject;
  quantity: number;
  rollerShutterHeight: number | null;
  rollerShutterAreaSquareMeters: number;
  rollerShutterColorName: string;
  rollerShutterQualityName: string;
  stockItems: StockItem[];
}): DesignStockNeed[] {
  if (!rollerShutterHeight || rollerShutterAreaSquareMeters <= 0) {
    return [];
  }

  const boxSize = selectRollerShutterBoxSize(rollerShutterHeight);
  const widthMeters = (design.width / 1000) * quantity;
  const selectionDetail = `Renk: ${rollerShutterColorName}, kalite: ${rollerShutterQualityName}`;

  return [
    createNeed({
      id: 'roller-shutter-lamel',
      type: 'roller_shutter',
      label: 'Panjur lamel',
      requiredQuantity: rollerShutterAreaSquareMeters * quantity,
      unit: 'square_meter',
      detail: `${rollerShutterHeight} mm panjur x ${design.width} mm genislik - ${selectionDetail}`,
      stockItems,
      stockMatcherKey: 'roller_shutter_lamel',
    }),
    createNeed({
      id: `roller-shutter-box-cover-${boxSize}`,
      type: 'roller_shutter',
      label: `Storbox ${boxSize} mm kutu kapagi`,
      requiredQuantity: widthMeters,
      unit: 'meter',
      detail: `${design.width} mm genislik icin kutu kapagi - ${selectionDetail}`,
      stockItems,
      stockMatcherKey: `roller_shutter_box_cover_${boxSize}`,
    }),
    createNeed({
      id: `roller-shutter-bottom-cover-${boxSize}`,
      type: 'roller_shutter',
      label: `Storbox ${boxSize} mm alt kapak`,
      requiredQuantity: widthMeters,
      unit: 'meter',
      detail: `${design.width} mm genislik icin alt kapak - ${selectionDetail}`,
      stockItems,
      stockMatcherKey: `roller_shutter_bottom_cover_${boxSize}`,
    }),
    createNeed({
      id: `roller-shutter-kit-${boxSize}`,
      type: 'roller_shutter',
      label: `Storbox ${boxSize} mm kit`,
      requiredQuantity: quantity,
      unit: 'set',
      detail: `${quantity} adet panjurlu tasarim icin kit - ${selectionDetail}`,
      stockItems,
      stockMatcherKey: `roller_shutter_kit_${boxSize}`,
    }),
  ];
}

function createNeed({
  id,
  type,
  label,
  requiredQuantity,
  unit,
  detail,
  stockItems,
  stockMatcherKey,
}: {
  id: string;
  type: StockItemType;
  label: string;
  requiredQuantity: number;
  unit: StockUnit;
  detail: string;
  stockItems: StockItem[];
  stockMatcherKey?: string;
}): DesignStockNeed {
  const availableQuantity = sumAvailableStock(stockItems, {
    type,
    unit,
    ...(stockMatcherKey ? { stockMatcherKey } : {}),
  });
  const missingQuantity = Math.max(0, requiredQuantity - availableQuantity);

  return {
    id,
    type,
    label,
    requiredQuantity: roundQuantity(requiredQuantity),
    availableQuantity: roundQuantity(availableQuantity),
    missingQuantity: roundQuantity(missingQuantity),
    unit,
    status: getNeedStatus(requiredQuantity, availableQuantity),
    detail,
    ...(stockMatcherKey ? { stockMatcherKey } : {}),
  };
}

function sumAvailableStock(
  stockItems: StockItem[],
  need: { type: StockItemType; unit: StockUnit; stockMatcherKey?: string },
): number {
  return stockItems
    .filter((item) =>
      matchesStockNeed(item, {
        id: '',
        label: '',
        requiredQuantity: 0,
        availableQuantity: 0,
        missingQuantity: 0,
        status: 'ok',
        detail: '',
        ...need,
      }),
    )
    .reduce((total, item) => total + item.quantity, 0);
}

function isCompatibleUnit(stockUnit: StockUnit, requiredUnit: StockUnit): boolean {
  if (stockUnit === requiredUnit) {
    return true;
  }

  return requiredUnit === 'piece' && stockUnit === 'set';
}

function getNeedStatus(requiredQuantity: number, availableQuantity: number): DesignStockNeedStatus {
  if (availableQuantity < requiredQuantity) {
    return 'missing';
  }

  if (availableQuantity <= requiredQuantity * 1.15) {
    return 'low';
  }

  return 'ok';
}

function roundQuantity(value: number): number {
  return Math.round(value * 100) / 100;
}

function selectRollerShutterBoxSize(heightMm: number): 185 | 220 | 255 {
  if (heightMm <= 1400) {
    return 185;
  }

  if (heightMm <= 2200) {
    return 220;
  }

  return 255;
}

function isRollerShutterLamel(item: StockItem): boolean {
  const text = stockSearchText(item);
  return text.includes('lamel') || item.unit === 'square_meter';
}

function isRollerShutterBoxCover(item: StockItem, size: number): boolean {
  const text = stockSearchText(item);
  return text.includes('kutu kapagi') && text.includes(String(size)) && !text.includes('alt kapak') && !text.includes('kit');
}

function isRollerShutterBottomCover(item: StockItem, size: number): boolean {
  const text = stockSearchText(item);
  return text.includes('alt kapak') && text.includes(String(size));
}

function isRollerShutterKit(item: StockItem, size: number): boolean {
  const text = stockSearchText(item);
  return text.includes('kit') && text.includes(String(size));
}

function stockSearchText(item: StockItem): string {
  return [
    item.name,
    item.notes ?? '',
    ...Object.values(item.metadata).map((value) => (value === null ? '' : String(value))),
  ]
    .join(' ')
    .toLocaleLowerCase('tr-TR');
}
