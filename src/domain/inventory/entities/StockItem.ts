export type StockItemType =
  | 'pvc_profile'
  | 'glass'
  | 'accessory'
  | 'hardware'
  | 'roller_shutter'
  | 'insect_screen'
  | 'consumable'
  | 'other';

export type StockUnit = 'meter' | 'square_meter' | 'piece' | 'set' | 'kg' | 'box';

export type StockItemMetadata = Record<string, string | number | null>;

export type StockItem = {
  id: string;
  name: string;
  type: StockItemType;
  quantity: number;
  unit: StockUnit;
  minimumQuantity: number;
  purchasePrice: number | null;
  isActive: boolean;
  notes: string | null;
  metadata: StockItemMetadata;
  createdAt: string;
  updatedAt: string;
  syncStatus: 'local' | 'pending' | 'synced' | 'conflict';
  version: number;
};

export const stockItemTypeLabels: Record<StockItemType, string> = {
  pvc_profile: 'PVC profil',
  glass: 'Cam',
  accessory: 'Aksesuar',
  hardware: 'Mekanizma',
  roller_shutter: 'Panjur',
  insect_screen: 'Sineklik',
  consumable: 'Sarf',
  other: 'Diğer',
};

export const stockUnitLabels: Record<StockUnit, string> = {
  meter: 'metre',
  square_meter: 'm2',
  piece: 'adet',
  set: 'takım',
  kg: 'kg',
  box: 'kutu',
};
