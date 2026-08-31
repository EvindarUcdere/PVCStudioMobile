import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { AppButton } from '../../../components/ui/AppButton';
import { AppCard } from '../../../components/ui/AppCard';
import { AppHeader } from '../../../components/ui/AppHeader';
import { AppScreen } from '../../../components/ui/AppScreen';
import { routes } from '../../../constants/routes';
import { StockItemType, stockItemTypeLabels } from '../../../domain/inventory/entities/StockItem';
import { controlSizes, colors, radius, spacing, typography } from '../../../theme';
import { navigateBackOrReplace } from '../../../navigation/safeNavigation';

type ProductCategory = {
  type: StockItemType;
  title: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
};

const productCategories: ProductCategory[] = [
  {
    type: 'pvc_profile',
    title: 'PVC profil',
    description: 'Kasa, kanat, orta kayit, T kasa ve yardimci profiller',
    icon: 'reorder-three-outline',
  },
  {
    type: 'glass',
    title: 'Cam',
    description: 'Cift cam, temperli cam, Low-E ve ozel cam tipleri',
    icon: 'tablet-portrait-outline',
  },
  {
    type: 'accessory',
    title: 'Aksesuar',
    description: 'Tek acilim, cift acilim, vasistas, surme ve kapi aksesuarlari',
    icon: 'construct-outline',
  },
  {
    type: 'hardware',
    title: 'Mekanizma',
    description: 'Kol, kilit, makas ve acilim mekanizmalari',
    icon: 'settings-outline',
  },
  {
    type: 'roller_shutter',
    title: 'Panjur',
    description: 'Panjur kutusu, lamel ve panjur sistem urunleri',
    icon: 'albums-outline',
  },
  {
    type: 'insect_screen',
    title: 'Sineklik',
    description: 'Sabit, surme ve yukari sineklik urunleri',
    icon: 'grid-outline',
  },
  {
    type: 'consumable',
    title: 'Sarf',
    description: 'Vida, dubel, conta, silikon ve montaj sarflari',
    icon: 'cube-outline',
  },
  {
    type: 'other',
    title: 'Diger',
    description: 'Standart kategoriye girmeyen ozel urunler',
    icon: 'ellipsis-horizontal-outline',
  },
];

export function ProductsScreen() {
  return (
    <AppScreen>
      <AppHeader
        title="Urunler"
        subtitle="Profil, cam, aksesuar ve stok urunleri"
        rightAction={<AppButton label="Geri" variant="ghost" size="small" onPress={() => navigateBackOrReplace()} />}
      />

      <AppCard style={styles.summaryCard}>
        <View style={styles.summaryHeader}>
          <Ionicons name="cube-outline" size={24} color={colors.primary} />
          <View style={styles.summaryText}>
            <Text style={styles.summaryTitle}>Urun merkezi</Text>
            <Text style={styles.caption}>
              Urunleri kategoriye gore yonetin. Liste, ekleme ve duzenleme stok kayitlari uzerinden calisir.
            </Text>
          </View>
        </View>
        <AppButton label="Tum urunleri listele" size="medium" onPress={() => router.push(routes.stock)} />
      </AppCard>

      <View style={styles.grid}>
        {productCategories.map((category) => (
          <AppCard key={category.type} style={styles.categoryCard}>
            <View style={styles.categoryHeader}>
              <View style={styles.iconWrap}>
                <Ionicons name={category.icon} size={22} color={colors.primary} />
              </View>
              <View style={styles.categoryTitleGroup}>
                <Text style={styles.categoryTitle}>{category.title}</Text>
                <Text style={styles.caption}>{stockItemTypeLabels[category.type]}</Text>
              </View>
            </View>
            <Text style={styles.categoryDescription}>{category.description}</Text>
            <View style={styles.actions}>
              <AppButton
                label="Liste"
                variant="secondary"
                size="medium"
                onPress={() => router.push(`/stock?type=${category.type}`)}
                style={styles.actionButton}
              />
              <AppButton
                label="+ Ekle"
                size="medium"
                onPress={() => router.push(`/stock?type=${category.type}&add=1`)}
                style={styles.actionButton}
              />
            </View>
          </AppCard>
        ))}
      </View>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  summaryCard: {
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  summaryHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.md,
  },
  summaryText: {
    flex: 1,
  },
  summaryTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  caption: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  grid: {
    gap: spacing.sm,
  },
  categoryCard: {
    gap: spacing.sm,
  },
  categoryHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
  },
  iconWrap: {
    alignItems: 'center',
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radius.full,
    borderWidth: 1,
    height: controlSizes.medium,
    justifyContent: 'center',
    width: 42,
  },
  categoryTitleGroup: {
    flex: 1,
  },
  categoryTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  categoryDescription: {
    ...typography.caption,
    color: colors.textPrimary,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  actionButton: {
    flex: 1,
  },
});
