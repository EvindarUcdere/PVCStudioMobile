import { Pressable, StyleSheet, Text, View } from 'react-native';

import { DesignProject } from '../../../domain/designs/entities/DesignProject';
import {
  GlassPriceOption,
  getDefaultGlassPriceOption,
  getDefaultProfileSystemPriceOption,
  PriceEstimateRates,
  ProfileSystemPriceOption,
} from '../../../domain/designs/pricing/calculateDesignPriceEstimate';
import { isGlasslessProductionDesign } from '../../../domain/designs/utils/designProductType';
import { controlSizes, colors, radius, spacing, typography } from '../../../theme';

type DesignSpecificationPickerProps = {
  design: DesignProject;
  rates: PriceEstimateRates;
  showPrices?: boolean;
  onSelectProfileSystem: (option: ProfileSystemPriceOption) => void;
  onSelectGlassType: (option: GlassPriceOption) => void;
};

export function DesignSpecificationPicker({
  design,
  rates,
  showPrices = true,
  onSelectProfileSystem,
  onSelectGlassType,
}: DesignSpecificationPickerProps) {
  const selectedProfileId =
    design.profileSystem?.seriesId ?? getDefaultProfileSystemPriceOption(rates).id;
  const selectedGlassId = design.defaultGlass?.glassTypeId ?? getDefaultGlassPriceOption(rates).id;
  const glasslessProduction = isGlasslessProductionDesign(design);

  return (
    <View style={styles.panel}>
      <Text style={styles.title}>{glasslessProduction ? 'Profil kalitesi' : 'Kalite ve cam'}</Text>
      <View style={styles.group}>
        <Text style={styles.caption}>Profil kalitesi</Text>
        <View style={styles.table}>
          <View style={styles.tableHeader}>
            <Text style={[styles.headerCell, styles.nameCell]}>Profil</Text>
            <Text style={[styles.headerCell, styles.sizeCell]}>Seri</Text>
            {showPrices ? <Text style={[styles.headerCell, styles.priceCell]}>TL/m</Text> : null}
          </View>
          {rates.profileSystems.map((option) => (
            <ProfileTableRow
              key={option.id}
              option={option}
              selected={selectedProfileId === option.id}
              showPrices={showPrices}
              onPress={() => onSelectProfileSystem(option)}
            />
          ))}
        </View>
      </View>
      {!glasslessProduction ? (
        <View style={styles.group}>
          <Text style={styles.caption}>Cam tipi</Text>
          <View style={styles.table}>
            <View style={styles.tableHeader}>
              <Text style={[styles.headerCell, styles.nameCell]}>Cam</Text>
              <Text style={[styles.headerCell, styles.sizeCell]}>Formul</Text>
              {showPrices ? <Text style={[styles.headerCell, styles.priceCell]}>TL/m2</Text> : null}
            </View>
            {rates.glassTypes.map((option) => (
              <GlassTableRow
                key={option.id}
                option={option}
                selected={selectedGlassId === option.id}
                showPrices={showPrices}
                onPress={() => onSelectGlassType(option)}
              />
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

function ProfileTableRow({
  option,
  selected,
  showPrices,
  onPress,
}: {
  option: ProfileSystemPriceOption;
  selected: boolean;
  showPrices: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.tableRow, selected ? styles.tableRowSelected : null]}
    >
      <Text numberOfLines={1} style={[styles.nameText, selected ? styles.selectedText : null]}>
        {option.name}
      </Text>
      <Text numberOfLines={1} style={styles.sizeText}>
        {option.profileWidth} mm
      </Text>
      {showPrices ? (
        <Text numberOfLines={1} style={styles.priceText}>
          {formatCurrency(option.meterPrice)}
        </Text>
      ) : null}
    </Pressable>
  );
}

function GlassTableRow({
  option,
  selected,
  showPrices,
  onPress,
}: {
  option: GlassPriceOption;
  selected: boolean;
  showPrices: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.tableRow, selected ? styles.tableRowSelected : null]}
    >
      <Text numberOfLines={1} style={[styles.nameText, selected ? styles.selectedText : null]}>
        {option.name}
      </Text>
      <Text numberOfLines={1} style={styles.sizeText}>
        {option.formula ?? 'Ozel'}
      </Text>
      {showPrices ? (
        <Text numberOfLines={1} style={styles.priceText}>
          {formatCurrency(option.squareMeterPrice)}
        </Text>
      ) : null}
    </Pressable>
  );
}

function formatCurrency(value: number): string {
  return `${Math.round(value).toLocaleString('tr-TR')} TL`;
}

const styles = StyleSheet.create({
  panel: {
    gap: spacing.md,
  },
  title: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '700',
  },
  group: {
    gap: spacing.sm,
  },
  caption: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  table: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    overflow: 'hidden',
  },
  tableHeader: {
    backgroundColor: '#EEF6F2',
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    flexDirection: 'row',
    minHeight: 32,
    paddingHorizontal: spacing.sm,
  },
  headerCell: {
    ...typography.caption,
    color: colors.primary,
    fontSize: 11,
    fontWeight: '800',
    paddingVertical: spacing.xs,
  },
  tableRow: {
    alignItems: 'center',
    borderBottomColor: '#E8EFEC',
    borderBottomWidth: 1,
    flexDirection: 'row',
    minHeight: controlSizes.small,
    paddingHorizontal: spacing.sm,
  },
  tableRowSelected: {
    backgroundColor: '#E7F3EF',
    borderLeftColor: colors.primary,
    borderLeftWidth: 3,
  },
  nameCell: {
    flex: 1.4,
  },
  sizeCell: {
    flex: 0.75,
    textAlign: 'right',
  },
  priceCell: {
    flex: 0.85,
    textAlign: 'right',
  },
  nameText: {
    ...typography.body,
    color: colors.textPrimary,
    flex: 1.4,
    fontSize: 12,
    fontWeight: '700',
  },
  selectedText: {
    color: colors.primary,
  },
  sizeText: {
    ...typography.caption,
    color: colors.textSecondary,
    flex: 0.75,
    fontSize: 11,
    textAlign: 'right',
  },
  priceText: {
    ...typography.caption,
    color: colors.textPrimary,
    flex: 0.85,
    fontSize: 11,
    fontWeight: '800',
    textAlign: 'right',
  },
});
