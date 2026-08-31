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
    description: 'Kasa, kanat, orta kayıt, T kasa ve yardımcı profiller',
    icon: 'reorder-three-outline',
  },
  {
    type: 'glass',
    title: 'Cam',
    description: 'Çift cam, temperli cam, Low-E ve özel cam tipleri',
    icon: 'tablet-portrait-outline',
  },
  {
    type: 'accessory',
    title: 'Aksesuar',
    description: 'Tek açılım, çift açılım, vasistas, sürme ve kapı aksesuarları',
    icon: 'construct-outline',
  },
  {
    type: 'hardware',
    title: 'Mekanizma',
    description: 'Kol, kilit, makas ve açılım mekanizmaları',
    icon: 'settings-outline',
  },
  {
    type: 'roller_shutter',
    title: 'Panjur',
    description: 'Panjur kutusu, lamel ve panjur sistem ürünleri',
    icon: 'albums-outline',
  },
  {
    type: 'insect_screen',
    title: 'Sineklik',
    description: 'Sabit, sürme ve yukarı sineklik ürünleri',
    icon: 'grid-outline',
  },
  {
    type: 'consumable',
    title: 'Sarf',
    description: 'Vida, dübel, conta, silikon ve montaj sarfları',
    icon: 'cube-outline',
  },
  {
    type: 'other',
    title: 'Diğer',
    description: 'Standart kategoriye girmeyen özel ürünler',
    icon: 'ellipsis-horizontal-outline',
  },
];

export function ProductsScreen() {
  return (
    <AppScreen>
      <AppHeader
        title="Ürünler"
        subtitle="Profil, cam, aksesuar ve stok ürünleri"
        rightAction={<AppButton label="Geri" variant="ghost" size="small" onPress={() => navigateBackOrReplace()} />}
      />

      <AppCard style={styles.summaryCard}>
        <View style={styles.summaryHeader}>
          <Ionicons name="cube-outline" size={24} color={colors.primary} />
          <View style={styles.summaryText}>
            <Text style={styles.summaryTitle}>Ürün merkezi</Text>
            <Text style={styles.caption}>
              Ürünleri kategoriye göre yönetin. Liste, ekleme ve düzenleme stok kayıtları üzerinden çalışır.
            </Text>
          </View>
        </View>
        <AppButton label="Tüm ürünleri listele" size="medium" onPress={() => router.push(routes.stock)} />
      </AppCard>

      <AppCard style={styles.summaryCard}>
        <View style={styles.summaryHeader}>
          <Ionicons name="cut-outline" size={24} color={colors.primary} />
          <View style={styles.summaryText}>
            <Text style={styles.summaryTitle}>Profil sistemleri</Text>
            <Text style={styles.caption}>
              Üretimde kullanılan profil sistemi, kesim kuralı, stok boyu ve profil fiyatlarını yönetin.
            </Text>
          </View>
        </View>
        <AppButton
          label="Profil sistemlerini aç"
          size="medium"
          onPress={() => router.push(routes.productionProfileSettings)}
        />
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
