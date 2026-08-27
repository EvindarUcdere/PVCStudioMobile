import { Ionicons } from '@expo/vector-icons';
import { ComponentProps } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { DesignProject } from '../../../domain/designs/entities/DesignProject';
import {
  buildWorkshopProductionRecipe,
  WorkshopRecipeLayerKind,
} from '../../../domain/designs/measurement/buildWorkshopProductionRecipe';
import { colors, radius, spacing, typography } from '../../../theme';

type WorkshopProductionRecipeCardProps = {
  design: DesignProject;
};

export function WorkshopProductionRecipeCard({ design }: WorkshopProductionRecipeCardProps) {
  const recipe = buildWorkshopProductionRecipe(design);

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Atolye Uretim Recetesi</Text>
          <Text style={styles.subtitle}>{recipe.designLabel}</Text>
        </View>
        <View style={styles.quantityBadge}>
          <Text style={styles.quantityText}>{recipe.orderQuantity} adet</Text>
        </View>
      </View>

      <View style={styles.totalRow}>
        <TotalBox label="Profil grup" value={String(recipe.totals.pvcProfileGroups)} />
        <TotalBox label="Cam/dolgu" value={String(recipe.totals.infillPieces)} />
        <TotalBox label="Aksesuar" value={String(recipe.totals.accessoryTargets)} />
      </View>

      <View style={styles.layerList}>
        {recipe.layers.map((layer) => (
          <View key={layer.kind} style={styles.layer}>
            <View style={styles.layerHeader}>
              <View style={styles.iconWrap}>
                <Ionicons name={iconForLayer(layer.kind)} size={15} color={colors.primary} />
              </View>
              <View style={styles.layerTitleWrap}>
                <Text style={styles.layerTitle}>{layer.title}</Text>
                <Text style={styles.layerSubtitle}>{layer.subtitle}</Text>
              </View>
            </View>
            {layer.lines.map((line) => (
              <View key={line.id} style={styles.line}>
                <View style={styles.lineText}>
                  <Text style={styles.lineLabel}>{line.label}</Text>
                  <Text style={styles.lineDetail}>{line.detail}</Text>
                </View>
                <Text style={styles.lineQuantity}>
                  {formatQuantity(line.quantity)} {line.unit}
                </Text>
              </View>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

function TotalBox({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.totalBox}>
      <Text style={styles.totalValue}>{value}</Text>
      <Text style={styles.totalLabel}>{label}</Text>
    </View>
  );
}

function iconForLayer(kind: WorkshopRecipeLayerKind): ComponentProps<typeof Ionicons>['name'] {
  const icons: Record<WorkshopRecipeLayerKind, ComponentProps<typeof Ionicons>['name']> = {
    frame: 'crop-outline',
    mullion: 'git-branch-outline',
    sash: 'open-outline',
    infill: 'albums-outline',
    accessory: 'construct-outline',
    roller_shutter: 'reorder-four-outline',
  };

  return icons[kind];
}

function formatQuantity(value: number): string {
  return value.toLocaleString('tr-TR', { maximumFractionDigits: 2 });
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: spacing.sm,
    padding: spacing.md,
  },
  header: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'space-between',
  },
  title: {
    ...typography.heading,
    color: colors.textPrimary,
    fontSize: 18,
    lineHeight: 24,
  },
  subtitle: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  quantityBadge: {
    backgroundColor: '#EAF4F1',
    borderColor: '#CFE5DF',
    borderRadius: radius.sm,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  quantityText: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '800',
  },
  totalRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  totalBox: {
    backgroundColor: '#FBFDFC',
    borderColor: '#DCEAE4',
    borderRadius: radius.sm,
    borderWidth: 1,
    flex: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  totalValue: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  totalLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  layerList: {
    gap: spacing.sm,
  },
  layer: {
    borderTopColor: colors.border,
    borderTopWidth: 1,
    gap: spacing.xs,
    paddingTop: spacing.sm,
  },
  layerHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
  },
  iconWrap: {
    alignItems: 'center',
    backgroundColor: '#EEF7F4',
    borderRadius: radius.sm,
    height: 28,
    justifyContent: 'center',
    width: 28,
  },
  layerTitleWrap: {
    flex: 1,
  },
  layerTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  layerSubtitle: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  line: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'space-between',
    paddingLeft: 36,
  },
  lineText: {
    flex: 1,
    gap: 2,
  },
  lineLabel: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  lineDetail: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  lineQuantity: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '800',
    minWidth: 72,
    textAlign: 'right',
  },
});
