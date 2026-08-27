import { DesignProject } from '../entities/DesignProject';
import { OpeningType } from '../enums/OpeningType';
import { DesignNode } from '../entities/DesignNode';
import {
  isGlasslessProductionDesign,
  isRollerShutterOnlyDesign,
} from '../utils/designProductType';
import { calculateDesignMaterialSummary } from './calculateDesignMaterialSummary';

export type WorkshopRecipeLayerKind =
  | 'frame'
  | 'mullion'
  | 'sash'
  | 'infill'
  | 'accessory'
  | 'roller_shutter';

export type WorkshopRecipeLine = {
  id: string;
  label: string;
  quantity: number;
  unit: 'adet' | 'takim' | 'm2';
  detail: string;
};

export type WorkshopRecipeLayer = {
  kind: WorkshopRecipeLayerKind;
  title: string;
  subtitle: string;
  lines: WorkshopRecipeLine[];
};

export type WorkshopProductionRecipe = {
  designLabel: string;
  orderQuantity: number;
  layers: WorkshopRecipeLayer[];
  totals: {
    pvcProfileGroups: number;
    infillPieces: number;
    accessoryTargets: number;
  };
};

export function buildWorkshopProductionRecipe(design: DesignProject): WorkshopProductionRecipe {
  const summary = calculateDesignMaterialSummary(design);
  const orderQuantity = Math.max(1, design.quantity);
  const splitCounts = countSplitNodes(design.rootNode);
  const openingGroups = groupOpeningPanels(summary.panels.filter((panel) => panel.usesSash));
  const glassPanels = summary.panels.filter((panel) => panel.infillType === 'glass');
  const pvcPanels = summary.panels.filter((panel) => panel.infillType === 'pvc_panel');
  const glasslessProduction = isGlasslessProductionDesign(design);
  const shutterOnly = isRollerShutterOnlyDesign(design);
  const layers: WorkshopRecipeLayer[] = [];

  if (summary.rollerShutterHeight) {
    layers.push({
      kind: 'roller_shutter',
      title: shutterOnly ? 'Panjur recetesi' : 'Panjur katmani',
      subtitle: `${summary.rollerShutterHeight} mm yukseklik, ${formatArea(summary.rollerShutterAreaSquareMeters)} m2`,
      lines: [
        {
          id: 'roller-shutter-area',
          label: 'Panjur alan hesabi',
          quantity: roundQuantity(summary.rollerShutterAreaSquareMeters * orderQuantity),
          unit: 'm2',
          detail: `${summary.designWidth} x ${summary.rollerShutterHeight} mm, siparis ${orderQuantity} adet`,
        },
      ],
    });
  }

  if (!shutterOnly) {
    layers.push({
      kind: 'frame',
      title: '1. Dis kasa',
      subtitle: `${summary.designWidth} x ${summary.designHeight} mm ana cerceve`,
      lines: [
        {
          id: 'outer-frame-set',
          label: 'Kasa profil takimi',
          quantity: orderQuantity,
          unit: 'takim',
          detail: 'Her takim: ust, alt, sol ve sag kasa profili',
        },
      ],
    });

    layers.push({
      kind: 'mullion',
      title: '2. Kayit ve bolmeler',
      subtitle: splitCounts.total > 0
        ? `${splitCounts.vertical} dikey, ${splitCounts.horizontal} yatay kayit`
        : 'Tek bolmeli tasarim',
      lines: splitCounts.total > 0
        ? [
            {
              id: 'mullion-profile',
              label: 'Orta kayit profili',
              quantity: splitCounts.total * orderQuantity,
              unit: 'adet',
              detail: `Tasarim basina ${splitCounts.total} kayit; her kayit ayri kesim satiri olur`,
            },
          ]
        : [
            {
              id: 'mullion-none',
              label: 'Kayit yok',
              quantity: 0,
              unit: 'adet',
              detail: 'Bu tasarimda bolme profili hesaplanmaz',
            },
          ],
    });

    layers.push({
      kind: 'sash',
      title: '3. Kanat profilleri',
      subtitle: summary.openingPanelCount > 0
        ? `${summary.openingPanelCount} acilir kanat`
        : 'Sabit dograma',
      lines: openingGroups.length > 0
        ? openingGroups.map((group) => ({
            id: `sash-${group.openingType}`,
            label: openingTypeLabel(group.openingType),
            quantity: group.count * orderQuantity,
            unit: 'takim' as const,
            detail: `Tasarim basina ${group.count} kanat; her kanat dort profil olarak hesaplanir`,
          }))
        : [
            {
              id: 'sash-none',
              label: 'Kanat yok',
              quantity: 0,
              unit: 'takim',
              detail: 'Sabit panellerde kanat profili olusmaz',
            },
          ],
    });

    layers.push({
      kind: 'infill',
      title: glasslessProduction ? '4. Dolgu/camsiz uretim' : '4. Cam ve dolgular',
      subtitle: glasslessProduction
        ? 'Cam siparis listesi kapali'
        : `${summary.glassCount} cam/dolgu alani`,
      lines: [
        ...glassPanels.map((panel, index) => ({
          id: `glass-${panel.panelId}`,
          label: `Cam ${index + 1}`,
          quantity: glasslessProduction ? 0 : orderQuantity,
          unit: 'adet' as const,
          detail: `${panel.glassWidth} x ${panel.glassHeight} mm, ${openingTypeLabel(panel.openingType)}`,
        })),
        ...pvcPanels.map((panel, index) => ({
          id: `pvc-panel-${panel.panelId}`,
          label: `PVC dolgu ${index + 1}`,
          quantity: orderQuantity,
          unit: 'adet' as const,
          detail: `${panel.glassWidth} x ${panel.glassHeight} mm, ${openingTypeLabel(panel.openingType)}`,
        })),
      ],
    });

    layers.push({
      kind: 'accessory',
      title: '5. Aksesuar hedefleri',
      subtitle: summary.openingPanelCount > 0
        ? `${summary.openingPanelCount} acilim icin aksesuar`
        : 'Sabit sistem aksesuar kontrolu',
      lines: createAccessoryLines(summary.openingPanelCount, orderQuantity),
    });
  }

  return {
    designLabel: `${design.name} - ${summary.designWidth} x ${summary.designHeight} mm`,
    orderQuantity,
    layers,
    totals: {
      pvcProfileGroups: 1 + splitCounts.total + summary.openingPanelCount,
      infillPieces: (glasslessProduction ? pvcPanels.length : glassPanels.length + pvcPanels.length) * orderQuantity,
      accessoryTargets: summary.openingPanelCount * orderQuantity,
    },
  };
}

function countSplitNodes(rootNode: DesignNode): { total: number; vertical: number; horizontal: number } {
  const visited = new Set<string>();
  const counts = { total: 0, vertical: 0, horizontal: 0 };

  function visit(node: DesignNode): void {
    if (visited.has(node.id)) {
      return;
    }

    visited.add(node.id);

    if (node.type === 'frame') {
      visit(node.child);
      return;
    }

    if (node.type === 'split') {
      counts.total += 1;
      if (node.direction === 'vertical') {
        counts.vertical += 1;
      } else {
        counts.horizontal += 1;
      }
      visit(node.first);
      visit(node.second);
    }
  }

  visit(rootNode);
  return counts;
}

function groupOpeningPanels(
  panels: { openingType: OpeningType }[],
): { openingType: OpeningType; count: number }[] {
  const groups = new Map<OpeningType, number>();

  panels.forEach((panel) => {
    groups.set(panel.openingType, (groups.get(panel.openingType) ?? 0) + 1);
  });

  return [...groups.entries()].map(([openingType, count]) => ({ openingType, count }));
}

function createAccessoryLines(openingPanelCount: number, orderQuantity: number): WorkshopRecipeLine[] {
  if (openingPanelCount <= 0) {
    return [
      {
        id: 'fixed-accessory-control',
        label: 'Sabit montaj aksesuari',
        quantity: orderQuantity,
        unit: 'takim',
        detail: 'Vida, takoz ve montaj sarfi stoktan kontrol edilir',
      },
    ];
  }

  const totalOpeningTargets = openingPanelCount * orderQuantity;

  return [
    {
      id: 'handle-target',
      label: 'Kol hedefi',
      quantity: totalOpeningTargets,
      unit: 'adet',
      detail: 'Her acilir kanat icin kol/aksesuar secimi',
    },
    {
      id: 'mechanism-target',
      label: 'Acilim mekanizmasi',
      quantity: totalOpeningTargets,
      unit: 'takim',
      detail: 'Menteseler, ispanyolet ve karsiliklar acilim tipine gore listelenir',
    },
  ];
}

function openingTypeLabel(openingType: OpeningType): string {
  const labels: Record<OpeningType, string> = {
    fixed: 'Sabit',
    'open-left': 'Sola acilir',
    'open-right': 'Saga acilir',
    tilt: 'Vasistas',
    'tilt-top': 'Ust vasistas',
    'tilt-bottom': 'Alt vasistas',
    'tilt-turn-left': 'Sol cift acilim',
    'tilt-turn-right': 'Sag cift acilim',
    'double-sash': 'Cift kanat',
    'door-left': 'Sol kapi kanadi',
    'door-right': 'Sag kapi kanadi',
    'sliding-left': 'Sola surme',
    'sliding-right': 'Saga surme',
  };

  return labels[openingType];
}

function formatArea(value: number): string {
  return roundQuantity(value).toLocaleString('tr-TR', { maximumFractionDigits: 2 });
}

function roundQuantity(value: number): number {
  return Math.round(value * 100) / 100;
}
