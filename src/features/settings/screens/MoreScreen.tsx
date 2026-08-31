import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { AppCard } from '../../../components/ui/AppCard';
import { AppHeader } from '../../../components/ui/AppHeader';
import { AppScreen } from '../../../components/ui/AppScreen';
import { routes } from '../../../constants/routes';
import { UserPermission } from '../../../domain/access/userAccess';
import { isFirebaseConfigured } from '../../../services/firebase/firebaseConfig';
import { colors, spacing, typography } from '../../../theme';
import { useCurrentUserAccess } from '../../access/useCurrentUserAccess';

type MoreOption = {
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  permission: UserPermission;
  state?: string;
  onPress?: () => void;
};

const options: MoreOption[] = [
  {
    title: 'Teklifler',
    icon: 'document-text-outline',
    permission: 'VIEW_QUOTES',
    state: 'Aç',
    onPress: () => router.push(routes.quotes),
  },
  {
    title: 'Atölye',
    icon: 'construct-outline',
    permission: 'VIEW_WORKSHOP',
    state: 'Aç',
    onPress: () => router.push(routes.workshop),
  },
  {
    title: 'Gelir Gider',
    icon: 'cash-outline',
    permission: 'VIEW_FINANCE',
    state: 'Aç',
    onPress: () => router.push(routes.finance),
  },
  {
    title: 'İşler',
    icon: 'briefcase-outline',
    permission: 'VIEW_JOBS',
    state: 'Aç',
    onPress: () => router.push(routes.jobs),
  },
  {
    title: 'Ürünler',
    icon: 'cube-outline',
    permission: 'VIEW_STOCK',
    state: 'Liste',
    onPress: () => router.push(routes.products),
  },
  {
    title: 'Stok',
    icon: 'cube-outline',
    permission: 'VIEW_STOCK',
    state: 'Aç',
    onPress: () => router.push(routes.stock),
  },
  {
    title: 'Profil Parçaları',
    icon: 'layers-outline',
    permission: 'MANAGE_SETTINGS',
    state: 'Parça',
    onPress: () => router.push(routes.profileCatalog),
  },
  {
    title: 'Profil Sistemleri',
    icon: 'cut-outline',
    permission: 'MANAGE_SETTINGS',
    state: 'Üretim',
    onPress: () => router.push(routes.productionProfileSettings),
  },
  {
    title: 'Cam Kütüphanesi',
    icon: 'grid-outline',
    permission: 'VIEW_STOCK',
    state: 'Liste',
    onPress: () => router.push(`${routes.stock}?type=glass`),
  },
  {
    title: 'Geri Dönüşüm',
    icon: 'refresh-circle-outline',
    permission: 'MANAGE_SETTINGS',
    state: 'Geri al',
    onPress: () => router.push(routes.recycleBin),
  },
  {
    title: 'Firma Bilgileri',
    icon: 'business-outline',
    permission: 'MANAGE_SETTINGS',
    state: 'Aç',
    onPress: () => router.push(routes.companyProfile),
  },
  {
    title: 'Fiyat Ayarları',
    icon: 'calculator-outline',
    permission: 'EDIT_PRICES',
    state: 'Aç',
    onPress: () => router.push(routes.pricingSettings),
  },
  {
    title: 'Uygulama Ayarları',
    icon: 'settings-outline',
    permission: 'VIEW_JOBS',
    state: 'Aç',
    onPress: () => router.push(routes.appSettings),
  },
  {
    title: 'Hakkında',
    icon: 'information-circle-outline',
    permission: 'VIEW_JOBS',
    state: 'PVC Studio',
    onPress: () => router.push(routes.about),
  },
];

export function MoreScreen() {
  const firebaseReady = isFirebaseConfigured();
  const access = useCurrentUserAccess();
  const visibleOptions = options.filter((option) => access.has(option.permission));

  return (
    <AppScreen>
      <AppHeader title="Diğer" subtitle={`${access.profile.label} rolü için açık ekranlar.`} />
      <View style={styles.statusCard}>
        <Ionicons
          name={firebaseReady ? 'cloud-done-outline' : 'cloud-offline-outline'}
          size={22}
          color={firebaseReady ? colors.success : colors.textSecondary}
        />
        <View style={styles.statusText}>
          <Text style={styles.statusTitle}>Firebase</Text>
          <Text style={styles.statusCaption}>
            {firebaseReady ? 'Bulut yedekleme hazır' : 'Config girilmedi, lokal mod aktif'}
          </Text>
        </View>
      </View>
      <View style={styles.list}>
        {visibleOptions.map((option) => (
          <AppCard key={option.title} onPress={option.onPress}>
            <View style={styles.optionRow}>
              <Ionicons name={option.icon} size={23} color={colors.primary} />
              <Text style={styles.optionTitle}>{option.title}</Text>
              <Text style={styles.optionState}>{option.state ?? 'Aç'}</Text>
            </View>
          </AppCard>
        ))}
      </View>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: spacing.sm,
  },
  statusCard: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.md,
    marginBottom: spacing.md,
    padding: spacing.md,
  },
  statusText: {
    flex: 1,
  },
  statusTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  statusCaption: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  optionRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.md,
  },
  optionTitle: {
    ...typography.body,
    color: colors.textPrimary,
    flex: 1,
    fontWeight: '600',
  },
  optionState: {
    ...typography.caption,
    color: colors.textSecondary,
  },
});
