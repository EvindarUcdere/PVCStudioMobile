import { DesignProject } from '../entities/DesignProject';
import { GlassSelection } from '../entities/GlassSelection';
import { ProfileSystemSelection } from '../entities/ProfileSystemSelection';
import { defaultProfileColorId, getProfileColorOption } from '../colors/profileColorOptions';
import {
  getRollerShutterColorOption,
  getRollerShutterQualityOption,
  RollerShutterColorOption,
  RollerShutterQualityOption,
  rollerShutterColorOptions,
  rollerShutterQualityOptions,
} from '../rollerShutterOptions';
import {
  calculateDesignMaterialSummary,
  DesignMaterialSummary,
} from '../measurement/calculateDesignMaterialSummary';
import { isGlasslessProductionDesign } from '../utils/designProductType';
import type { ProductionProfilePricingPolicy } from './productionProfilePricing';

export type ProfileSystemPriceOption = {
  id: string;
  name: string;
  profileWidth: number;
  chamberCount: number | null;
  wallClass: 'A' | 'B' | 'C' | null;
  meterPrice: number;
};

export type GlassPriceOption = {
  id: string;
  name: string;
  squareMeterPrice: number;
  formula: string | null;
  thickness: number | null;
  lowE: boolean;
  tempered: boolean;
  laminated: boolean;
};

export type ColorPriceOption = {
  id: string;
  name: string;
  multiplier: number;
};

export type PriceEstimateRates = {
  profileMeterPrice: number;
  glassSquareMeterPrice: number;
  openingPanelPrice: number;
  fixedPanelPrice: number;
  archSurcharge: number;
  serviceLaborRate: number;
  profileSystems: ProfileSystemPriceOption[];
  glassTypes: GlassPriceOption[];
  colorMultipliers: ColorPriceOption[];
  rollerShutterColors: RollerShutterColorOption[];
  rollerShutterQualities: RollerShutterQualityOption[];
  customColorMultiplier: number;
  productionProfilePricingPolicy: ProductionProfilePricingPolicy;
};

export type DesignPriceEstimate = {
  summary: DesignMaterialSummary;
  rates: PriceEstimateRates;
  selectedProfileSystem: ProfileSystemPriceOption;
  selectedGlassType: GlassPriceOption;
  selectedColor: ColorPriceOption;
  selectedRollerShutterColor: RollerShutterColorOption | null;
  selectedRollerShutterQuality: RollerShutterQualityOption | null;
  profileLengthMeters: number;
  glassAreaSquareMeters: number;
  rollerShutterSubtotal: number;
  profileSubtotal: number;
  glassSubtotal: number;
  hardwareSubtotal: number;
  colorMultiplier: number;
  archSubtotal: number;
  materialSubtotal: number;
  serviceLaborSubtotal: number;
  unitTotal: number;
  total: number;
};

export const defaultPriceEstimateRates: PriceEstimateRates = {
  profileMeterPrice: 420,
  glassSquareMeterPrice: 950,
  openingPanelPrice: 650,
  fixedPanelPrice: 120,
  archSurcharge: 850,
  serviceLaborRate: 20,
  customColorMultiplier: 1.22,
  productionProfilePricingPolicy: {
    pricingMethod: 'USED_LENGTH',
    billKerfLossToCustomer: false,
    markupPercent: null,
  },
  profileSystems: [
    {
      id: 'economy-60',
      name: 'Ekonomik 60 mm',
      profileWidth: 60,
      chamberCount: 4,
      wallClass: 'C',
      meterPrice: 340,
    },
    {
      id: 'standard-70',
      name: 'Standart 70 mm',
      profileWidth: 70,
      chamberCount: 5,
      wallClass: 'B',
      meterPrice: 420,
    },
    {
      id: 'premium-76',
      name: 'Premium 76 mm',
      profileWidth: 76,
      chamberCount: 6,
      wallClass: 'A',
      meterPrice: 560,
    },
    {
      id: 'premium-82',
      name: 'Premium 82 mm',
      profileWidth: 82,
      chamberCount: 7,
      wallClass: 'A',
      meterPrice: 680,
    },
  ],
  glassTypes: [
    {
      id: 'single-clear',
      name: 'Tek cam',
      squareMeterPrice: 620,
      formula: '4 mm',
      thickness: 4,
      lowE: false,
      tempered: false,
      laminated: false,
    },
    {
      id: 'double-clear',
      name: 'Cift cam',
      squareMeterPrice: 950,
      formula: '4+12+4',
      thickness: 20,
      lowE: false,
      tempered: false,
      laminated: false,
    },
    {
      id: 'double-low-e',
      name: 'Low-E cift cam',
      squareMeterPrice: 1250,
      formula: '4 Low-E+12+4',
      thickness: 20,
      lowE: true,
      tempered: false,
      laminated: false,
    },
    {
      id: 'tempered-double',
      name: 'Temperli cift cam',
      squareMeterPrice: 1480,
      formula: '4T+12+4T',
      thickness: 20,
      lowE: false,
      tempered: true,
      laminated: false,
    },
  ],
  colorMultipliers: [
    { id: defaultProfileColorId, name: 'Beyaz', multiplier: 1 },
    { id: 'anthracite', name: 'Antrasit', multiplier: 1.18 },
    { id: 'black', name: 'Siyah', multiplier: 1.2 },
    { id: 'cream', name: 'Krem', multiplier: 1.08 },
    { id: 'golden-oak', name: 'Altin Mese', multiplier: 1.28 },
    { id: 'walnut', name: 'Ceviz', multiplier: 1.3 },
    { id: 'dark-oak', name: 'Koyu Mese', multiplier: 1.32 },
    { id: 'gray', name: 'Gri', multiplier: 1.12 },
    { id: 'silver', name: 'Gumus', multiplier: 1.1 },
  ],
  rollerShutterColors: rollerShutterColorOptions,
  rollerShutterQualities: rollerShutterQualityOptions,
};

export function calculateDesignPriceEstimate(
  design: DesignProject,
  inputRates: Partial<PriceEstimateRates> = defaultPriceEstimateRates,
): DesignPriceEstimate {
  const rates = normalizePriceEstimateRates(inputRates);
  const summary = calculateDesignMaterialSummary(design);
  const glasslessProduction = isGlasslessProductionDesign(design);
  const selectedProfileSystem = getSelectedProfileSystem(design.profileSystem, rates);
  const selectedGlassType = getSelectedGlassType(design.defaultGlass, rates);
  const selectedColor = getSelectedColor(design.profileSystem, rates);
  const rootFrame = design.rootNode.type === 'frame' ? design.rootNode : null;
  const selectedRollerShutterColor = rootFrame?.rollerShutter?.enabled
    ? getSelectedRollerShutterColor(rootFrame.rollerShutter.colorId, rates)
    : null;
  const selectedRollerShutterQuality = rootFrame?.rollerShutter?.enabled
    ? getSelectedRollerShutterQuality(rootFrame.rollerShutter.qualityId, rates)
    : null;
  const profileLengthMeters = roundMoney(calculateProfileLengthMeters(summary));
  const glassAreaSquareMeters = glasslessProduction ? 0 : roundMoney(calculateGlassAreaSquareMeters(summary));
  const rollerShutterSubtotal = roundMoney(
    calculateRollerShutterSubtotal(summary, selectedRollerShutterColor, selectedRollerShutterQuality),
  );
  const colorMultiplier = selectedColor.multiplier;
  const profileSubtotal = roundMoney(profileLengthMeters * selectedProfileSystem.meterPrice * colorMultiplier);
  const glassSubtotal = roundMoney(glassAreaSquareMeters * selectedGlassType.squareMeterPrice);
  const hardwareSubtotal = roundMoney(
    summary.openingPanelCount * rates.openingPanelPrice + summary.fixedPanelCount * rates.fixedPanelPrice,
  );
  const archSubtotal = summary.archHeight ? rates.archSurcharge : 0;
  const materialSubtotal = roundMoney(
    profileSubtotal + glassSubtotal + hardwareSubtotal + archSubtotal + rollerShutterSubtotal,
  );
  const serviceLaborSubtotal = roundMoney(materialSubtotal * (rates.serviceLaborRate / 100));
  const unitTotal = roundMoney(materialSubtotal + serviceLaborSubtotal);

  return {
    summary,
    rates,
    selectedProfileSystem,
    selectedGlassType,
    selectedColor,
    selectedRollerShutterColor,
    selectedRollerShutterQuality,
    profileLengthMeters,
    glassAreaSquareMeters,
    rollerShutterSubtotal,
    profileSubtotal,
    glassSubtotal,
    hardwareSubtotal,
    colorMultiplier,
    archSubtotal,
    materialSubtotal,
    serviceLaborSubtotal,
    unitTotal,
    total: roundMoney(unitTotal * summary.quantity),
  };
}

export function getDefaultProfileSystemPriceOption(
  inputRates: Partial<PriceEstimateRates> = defaultPriceEstimateRates,
): ProfileSystemPriceOption {
  const rates = normalizePriceEstimateRates(inputRates);
  return rates.profileSystems.find((option) => option.id === 'standard-70') ?? rates.profileSystems[0]!;
}

export function getDefaultGlassPriceOption(
  inputRates: Partial<PriceEstimateRates> = defaultPriceEstimateRates,
): GlassPriceOption {
  const rates = normalizePriceEstimateRates(inputRates);
  return rates.glassTypes.find((option) => option.id === 'double-clear') ?? rates.glassTypes[0]!;
}

export function normalizePriceEstimateRates(
  inputRates: Partial<PriceEstimateRates> = defaultPriceEstimateRates,
): PriceEstimateRates {
  return {
    ...defaultPriceEstimateRates,
    ...inputRates,
    profileSystems: inputRates.profileSystems ?? defaultPriceEstimateRates.profileSystems,
    glassTypes: inputRates.glassTypes ?? defaultPriceEstimateRates.glassTypes,
    colorMultipliers: inputRates.colorMultipliers ?? defaultPriceEstimateRates.colorMultipliers,
    rollerShutterColors: inputRates.rollerShutterColors ?? defaultPriceEstimateRates.rollerShutterColors,
    rollerShutterQualities: inputRates.rollerShutterQualities ?? defaultPriceEstimateRates.rollerShutterQualities,
    customColorMultiplier: inputRates.customColorMultiplier ?? defaultPriceEstimateRates.customColorMultiplier,
    productionProfilePricingPolicy:
      inputRates.productionProfilePricingPolicy ?? defaultPriceEstimateRates.productionProfilePricingPolicy,
  };
}

function getSelectedRollerShutterColor(
  colorId: string | null | undefined,
  rates: PriceEstimateRates,
): RollerShutterColorOption {
  return rates.rollerShutterColors.find((option) => option.id === colorId) ?? getRollerShutterColorOption(colorId);
}

function getSelectedRollerShutterQuality(
  qualityId: string | null | undefined,
  rates: PriceEstimateRates,
): RollerShutterQualityOption {
  return (
    rates.rollerShutterQualities.find((option) => option.id === qualityId) ??
    getRollerShutterQualityOption(qualityId)
  );
}

function calculateProfileLengthMeters(summary: DesignMaterialSummary): number {
  if (summary.panels.length === 0) {
    return 0;
  }

  const outerPerimeter = ((summary.designWidth + summary.designHeight) * 2) / 1000;
  const panelPerimeters = summary.panels.reduce(
    (total, panel) => total + ((panel.panelWidth + panel.panelHeight) * 2) / 1000,
    0,
  );

  return outerPerimeter + panelPerimeters * 0.55;
}

function calculateGlassAreaSquareMeters(summary: DesignMaterialSummary): number {
  return summary.panels.reduce(
    (total, panel) =>
      panel.infillType === 'glass'
        ? total + (panel.glassWidth * panel.glassHeight) / 1_000_000
        : total,
    0,
  );
}

function calculateRollerShutterSubtotal(
  summary: DesignMaterialSummary,
  color: RollerShutterColorOption | null,
  quality: RollerShutterQualityOption | null,
): number {
  if (!summary.rollerShutterHeight || summary.rollerShutterAreaSquareMeters <= 0 || !color || !quality) {
    return 0;
  }

  const widthMeters = summary.designWidth / 1000;
  const material =
    summary.rollerShutterAreaSquareMeters * quality.squareMeterPrice +
    widthMeters * quality.boxCoverMeterPrice +
    widthMeters * quality.bottomCoverMeterPrice +
    quality.kitPrice;

  return material * color.priceMultiplier;
}

function getSelectedProfileSystem(
  profileSystem: ProfileSystemSelection | null,
  rates: PriceEstimateRates,
): ProfileSystemPriceOption {
  const fallback = getDefaultProfileSystemPriceOption(rates);
  const selected = rates.profileSystems.find((option) => option.id === profileSystem?.seriesId);
  return selected ?? { ...fallback, meterPrice: rates.profileMeterPrice };
}

function getSelectedGlassType(
  glass: GlassSelection | null,
  rates: PriceEstimateRates,
): GlassPriceOption {
  const fallback = getDefaultGlassPriceOption(rates);
  const selected = rates.glassTypes.find((option) => option.id === glass?.glassTypeId);
  return selected ?? { ...fallback, squareMeterPrice: rates.glassSquareMeterPrice };
}

function getSelectedColor(
  profileSystem: ProfileSystemSelection | null,
  rates: PriceEstimateRates,
): ColorPriceOption {
  const colorId = profileSystem?.exteriorColorId ?? profileSystem?.interiorColorId ?? defaultProfileColorId;
  const selected = rates.colorMultipliers.find((option) => option.id === colorId);

  if (selected) {
    return selected;
  }

  const color = getProfileColorOption(colorId);
  return {
    id: color.id,
    name: color.name,
    multiplier: color.id === defaultProfileColorId ? 1 : rates.customColorMultiplier,
  };
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}
