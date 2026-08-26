import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AppButton } from '../../../components/ui/AppButton';
import { AppCard } from '../../../components/ui/AppCard';
import { AppHeader } from '../../../components/ui/AppHeader';
import { AppScreen } from '../../../components/ui/AppScreen';
import { routes } from '../../../constants/routes';
import { UserPermission } from '../../../domain/access/userAccess';
import { isFirebaseConfigured } from '../../../services/firebase/firebaseConfig';
import {
  backupAllLocalDataToCloud,
  restoreAllCloudDataToLocal,
} from '../../../services/firebase/fullSyncService';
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
    state: 'Ac',
    onPress: () => router.push(routes.quotes),
  },
  {
    title: 'Atolye',
    icon: 'construct-outline',
    permission: 'VIEW_WORKSHOP',
    state: 'Ac',
    onPress: () => router.push(routes.workshop),
  },
  {
    title: 'Gelir / Gider',
    icon: 'cash-outline',
    permission: 'VIEW_FINANCE',
    state: 'Ac',
    onPress: () => router.push(routes.finance),
  },
  {
    title: 'Isler',
    icon: 'briefcase-outline',
    permission: 'VIEW_JOBS',
    state: 'Ac',
    onPress: () => router.push(routes.jobs),
  },
  {
    title: 'Urunler',
    icon: 'cube-outline',
    permission: 'VIEW_STOCK',
    state: 'Liste',
    onPress: () => router.push(routes.products),
  },
  {
    title: 'Stok',
    icon: 'cube-outline',
    permission: 'VIEW_STOCK',
    state: 'Ac',
    onPress: () => router.push(routes.stock),
  },
  {
    title: 'Hareketler',
    icon: 'time-outline',
    permission: 'MANAGE_SETTINGS',
    state: 'Ac',
    onPress: () => router.push(routes.activity),
  },
  {
    title: 'Geri Donusum',
    icon: 'refresh-circle-outline',
    permission: 'MANAGE_SETTINGS',
    state: 'Geri al',
    onPress: () => router.push(routes.recycleBin),
  },
  {
    title: 'Fiyat Ayarlari',
    icon: 'calculator-outline',
    permission: 'EDIT_PRICES',
    state: 'Ac',
    onPress: () => router.push(routes.pricingSettings),
  },
  {
    title: 'Firma Bilgileri',
    icon: 'business-outline',
    permission: 'MANAGE_SETTINGS',
    state: 'Ac',
    onPress: () => router.push(routes.companyProfile),
  },
  {
    title: 'Profil Parcalari',
    icon: 'layers-outline',
    permission: 'MANAGE_SETTINGS',
    state: 'Parca',
    onPress: () => router.push(routes.profileCatalog),
  },
  {
    title: 'Profil Sistemi',
    icon: 'cut-outline',
    permission: 'MANAGE_SETTINGS',
    state: 'Uretim',
    onPress: () => router.push(routes.productionProfileSettings),
  },
  {
    title: 'Cam Kutuphanesi',
    icon: 'grid-outline',
    permission: 'EDIT_PRICES',
    state: 'Duzenle',
    onPress: () => router.push(routes.pricingSettings),
  },
  {
    title: 'Uygulama Ayarlari',
    icon: 'settings-outline',
    permission: 'VIEW_JOBS',
    state: 'Ac',
    onPress: () => router.push(routes.appSettings),
  },
  {
    title: 'Hakkinda',
    icon: 'information-circle-outline',
    permission: 'VIEW_JOBS',
    state: 'PVC Studio',
    onPress: () => router.push(routes.about),
  },
];

export function MoreScreen() {
  const firebaseReady = isFirebaseConfigured();
  const access = useCurrentUserAccess();
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const visibleOptions = options.filter((option) => access.has(option.permission));

  async function backupAll() {
    if (!firebaseReady) {
      setSyncError('Firebase config girilmedi. Once .env dosyasini doldurun.');
      setSyncMessage(null);
      return;
    }

    setIsSyncing(true);
    setSyncError(null);
    setSyncMessage(null);
    try {
      const result = await backupAllLocalDataToCloud();
      if (!result) {
        setSyncError('Bulut yedegi basarisiz oldu.');
        return;
      }

      setSyncMessage(
        `${result.customers} musteri, ${result.jobs} is, ${result.designs} tasarim, ${result.quotes} teklif, ${result.cashTransactions} kasa kaydi, ${result.stockItems} stok urunu buluta yedeklendi. Firma kodu: ${result.companyId}`,
      );
    } finally {
      setIsSyncing(false);
    }
  }

  async function restoreAll() {
    if (!firebaseReady) {
      setSyncError('Firebase config girilmedi. Once .env dosyasini doldurun.');
      setSyncMessage(null);
      return;
    }

    setIsSyncing(true);
    setSyncError(null);
    setSyncMessage(null);
    try {
      const result = await restoreAllCloudDataToLocal();
      if (!result) {
        setSyncError('Buluttan geri yukleme basarisiz oldu.');
        return;
      }

      const cloudTotals = result.cloudTotals;
      const updatedTotal =
        result.customers +
        result.jobs +
        result.designs +
        result.quotes +
        result.cashTransactions +
        result.stockItems;
      const cloudSummary = cloudTotals
        ? `Bulutta ${cloudTotals.customers} musteri, ${cloudTotals.jobs} is, ${cloudTotals.designs} tasarim, ${cloudTotals.quotes} teklif, ${cloudTotals.cashTransactions} kasa kaydi, ${cloudTotals.stockItems} stok urunu bulundu. `
        : '';

      setSyncMessage(
        `${cloudSummary}${updatedTotal} kayit bu telefonda guncellendi. Veriler zaten guncelse 0 gorunmesi normaldir. Firma kodu: ${result.companyId}`,
      );
    } finally {
      setIsSyncing(false);
    }
  }

  return (
    <AppScreen>
      <AppHeader title="Diger" subtitle={`${access.profile.label} rolu icin acik ekranlar.`} />
      <View style={styles.statusCard}>
        <Ionicons
          name={firebaseReady ? 'cloud-done-outline' : 'cloud-offline-outline'}
          size={22}
          color={firebaseReady ? colors.success : colors.textSecondary}
        />
        <View style={styles.statusText}>
          <Text style={styles.statusTitle}>Firebase</Text>
          <Text style={styles.statusCaption}>
            {firebaseReady ? 'Bulut yedekleme hazir' : 'Config girilmedi, lokal mod aktif'}
          </Text>
        </View>
      </View>
      {access.has('MANAGE_SETTINGS') ? (
        <AppCard style={styles.backupCard}>
          <Text style={styles.backupTitle}>Yedekleme / Kurtarma</Text>
          <Text style={styles.backupCaption}>
            Normal kullanimda veriler internet varken otomatik senkronlanir. Bu butonlari telefon
            degisimi, sorun sonrasi kurtarma veya elle guvenlik yedegi almak icin kullanin.
          </Text>
          <View style={styles.syncActions}>
            <AppButton
              label="Tum Verileri Buluta Yedekle"
              variant="secondary"
              loading={isSyncing}
              disabled={isSyncing}
              onPress={() => void backupAll()}
              style={styles.syncButton}
            />
            <AppButton
              label="Buluttaki Verileri Bu Telefona Al"
              variant="secondary"
              disabled={isSyncing}
              onPress={() => void restoreAll()}
              style={styles.syncButton}
            />
          </View>
        </AppCard>
      ) : null}
      {syncMessage ? <Text style={styles.success}>{syncMessage}</Text> : null}
      {syncError ? <Text style={styles.error}>{syncError}</Text> : null}
      <View style={styles.list}>
        {visibleOptions.map((option) => (
          <AppCard key={option.title} onPress={option.onPress}>
            <View style={styles.optionRow}>
              <Ionicons name={option.icon} size={23} color={colors.primary} />
              <Text style={styles.optionTitle}>{option.title}</Text>
              <Text style={styles.optionState}>{option.state ?? 'Ac'}</Text>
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
  backupCard: {
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  backupTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  backupCaption: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  syncActions: {
    gap: spacing.sm,
  },
  syncButton: {
    flex: 1,
  },
  success: {
    ...typography.caption,
    color: colors.success,
    marginBottom: spacing.sm,
  },
  error: {
    ...typography.caption,
    color: colors.error,
    marginBottom: spacing.sm,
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
