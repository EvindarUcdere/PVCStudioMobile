export type RollerShutterColorOption = {
  id: string;
  name: string;
  priceMultiplier: number;
};

export type RollerShutterQualityOption = {
  id: string;
  name: string;
  squareMeterPrice: number;
  boxCoverMeterPrice: number;
  bottomCoverMeterPrice: number;
  kitPrice: number;
};

export const rollerShutterColorOptions: RollerShutterColorOption[] = [
  { id: 'white', name: 'Beyaz', priceMultiplier: 1 },
  { id: 'anthracite', name: 'Antrasit', priceMultiplier: 1.18 },
  { id: 'cream', name: 'Krem', priceMultiplier: 1.08 },
  { id: 'golden-oak', name: 'Altin Mese', priceMultiplier: 1.28 },
  { id: 'walnut', name: 'Ceviz', priceMultiplier: 1.3 },
];

export const rollerShutterQualityOptions: RollerShutterQualityOption[] = [
  {
    id: 'standard',
    name: 'Standart',
    squareMeterPrice: 950,
    boxCoverMeterPrice: 240,
    bottomCoverMeterPrice: 180,
    kitPrice: 520,
  },
  {
    id: 'insulated',
    name: 'Izole Lamel',
    squareMeterPrice: 1250,
    boxCoverMeterPrice: 290,
    bottomCoverMeterPrice: 220,
    kitPrice: 650,
  },
  {
    id: 'premium',
    name: 'Premium',
    squareMeterPrice: 1550,
    boxCoverMeterPrice: 340,
    bottomCoverMeterPrice: 260,
    kitPrice: 780,
  },
];

export function getRollerShutterColorOption(colorId: string | null | undefined): RollerShutterColorOption {
  return rollerShutterColorOptions.find((option) => option.id === colorId) ?? rollerShutterColorOptions[0]!;
}

export function getRollerShutterQualityOption(
  qualityId: string | null | undefined,
): RollerShutterQualityOption {
  return rollerShutterQualityOptions.find((option) => option.id === qualityId) ?? rollerShutterQualityOptions[0]!;
}
