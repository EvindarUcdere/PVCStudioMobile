import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '../../../components/ui/AppButton';
import { AppCard } from '../../../components/ui/AppCard';
import { AppHeader } from '../../../components/ui/AppHeader';
import { AppScreen } from '../../../components/ui/AppScreen';
import { EmptyState } from '../../../components/ui/EmptyState';
import { routes } from '../../../constants/routes';
import {
  createCustomerRepository,
  createDesignRepository,
} from '../../../database/repositories/createRepositories';
import { Customer } from '../../../domain/customers/entities/Customer';
import { DesignProject } from '../../../domain/designs/entities/DesignProject';
import { jobStatusLabels } from '../../../domain/designs/enums/JobStatus';
import { backupCustomerToCloud } from '../../../services/firebase/fullSyncService';
import { logger } from '../../../services/logger';
import { colors, spacing, typography } from '../../../theme';

export function CustomerDetailsScreen() {
  const { customerId } = useLocalSearchParams<{ customerId: string }>();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [designs, setDesigns] = useState<DesignProject[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const groupedDesigns = groupDesignsByJobName(designs);

  const loadCustomer = useCallback(async () => {
    if (!customerId) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const customerRepository = await createCustomerRepository();
      const designRepository = await createDesignRepository();
      const loadedCustomer = await customerRepository.getById(customerId);
      setCustomer(loadedCustomer);
      setDesigns(await designRepository.list({ customerId }));
    } catch (loadError) {
      logger.error('Customer details load failed', loadError);
      setError('Musteri yuklenemedi.');
    } finally {
      setIsLoading(false);
    }
  }, [customerId]);

  useFocusEffect(
    useCallback(() => {
      void loadCustomer();
    }, [loadCustomer]),
  );

  async function deleteCustomer() {
    if (!customer) {
      return;
    }

    Alert.alert('Musteriyi sil', 'Bu musteri karti arsivlenecek.', [
      { text: 'Vazgec', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: () => {
          void softDeleteCustomer(customer);
        },
      },
    ]);
  }

  async function softDeleteCustomer(target: Customer) {
    try {
      const repository = await createCustomerRepository();
      const deleted = await repository.softDelete(target.id);
      void backupCustomerToCloud(deleted);
      router.replace(routes.customers);
    } catch (deleteError) {
      logger.error('Customer delete failed', deleteError);
      setError('Musteri silinemedi.');
    }
  }

  if (isLoading) {
    return (
      <AppScreen centered>
        <ActivityIndicator color={colors.primary} />
      </AppScreen>
    );
  }

  if (!customer) {
    return (
      <AppScreen centered>
        <EmptyState
          title="Musteri bulunamadi"
          description={error ?? 'Secilen musteri kaydi bulunamadi.'}
          action={<AppButton label="Musterilere Don" onPress={() => router.replace(routes.customers)} />}
        />
      </AppScreen>
    );
  }

  return (
    <AppScreen scroll={false}>
      <AppHeader
        title={customer.fullName}
        subtitle="Musteri detaylari"
        rightAction={<AppButton label="Geri" variant="ghost" onPress={() => router.back()} />}
      />
      <FlatList
        data={groupedDesigns}
        keyExtractor={(item) => item.key}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.headerContent}>
            <AppCard style={styles.infoCard}>
              <Info label="Musteri No" value={formatCustomerCode(customer.id)} />
              <Info label="Telefon" value={customer.phone ?? 'Yok'} />
              <Info label="Adres" value={customer.address ?? 'Yok'} />
              <Info label="Not" value={customer.notes ?? 'Yok'} />
              <Info label="Guncelleme" value={new Date(customer.updatedAt).toLocaleDateString('tr-TR')} />
            </AppCard>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <View style={styles.actions}>
              <AppButton
                label="Yeni Tasarim"
                onPress={() => router.push(routes.newDesignForCustomer(customer.id))}
                style={styles.actionButton}
              />
              <AppButton
                label="Sil"
                variant="secondary"
                onPress={() => void deleteCustomer()}
                style={styles.actionButton}
              />
            </View>
            <Text style={styles.sectionTitle}>Bagli tasarimlar</Text>
          </View>
        }
        renderItem={({ item }) => (
          <View style={styles.jobGroup}>
            <Text style={styles.jobGroupTitle}>{item.title}</Text>
            <View style={styles.tableHeader}>
              <Text style={[styles.tableHeaderText, styles.designColumn]}>Tasarim</Text>
              <Text style={[styles.tableHeaderText, styles.measureColumn]}>Olcu</Text>
              <Text style={[styles.tableHeaderText, styles.qtyColumn]}>Adet</Text>
              <Text style={[styles.tableHeaderText, styles.statusColumn]}>Durum</Text>
            </View>
            {item.designs.map((design) => (
              <Pressable
                key={design.id}
                onPress={() => router.push(routes.designDetails(design.id))}
                style={({ pressed }) => [styles.tableRow, pressed ? styles.pressedRow : null]}
              >
                <View style={[styles.tableCell, styles.designColumn]}>
                  <Text style={styles.designTitle} numberOfLines={2}>
                    {design.name}
                  </Text>
                  <Text style={styles.tableSubText}>{new Date(design.updatedAt).toLocaleDateString('tr-TR')}</Text>
                </View>
                <View style={[styles.tableCell, styles.measureColumn]}>
                  <Text style={styles.tableText}>{`${design.width} x ${design.height}`}</Text>
                  <Text style={styles.tableSubText}>mm</Text>
                </View>
                <View style={[styles.tableCell, styles.qtyColumn]}>
                  <Text style={styles.tableText}>{design.quantity}</Text>
                </View>
                <View style={[styles.tableCell, styles.statusColumn]}>
                  <Text style={styles.tableText} numberOfLines={2}>
                    {jobStatusLabels[design.jobStatus]}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        )}
        ListEmptyComponent={
          <EmptyState
            title="Bagli tasarim yok"
            description="Sonraki adimda tasarim kaydederken musteri secimini buraya baglayacagiz."
          />
        }
      />
    </AppScreen>
  );
}

type DesignJobGroup = {
  key: string;
  title: string;
  designs: DesignProject[];
};

function groupDesignsByJobName(designs: DesignProject[]): DesignJobGroup[] {
  const groups = new Map<string, DesignJobGroup>();

  designs.forEach((design) => {
    const title = design.jobName ?? 'Tekil isler';
    const key = title.toLocaleLowerCase('tr-TR');
    const current = groups.get(key);

    if (current) {
      current.designs.push(design);
      return;
    }

    groups.set(key, { key, title, designs: [design] });
  });

  return Array.from(groups.values());
}

function formatCustomerCode(customerId: string): string {
  return customerId.slice(0, 8).toUpperCase();
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: spacing.md,
    paddingBottom: spacing.xxl,
  },
  headerContent: {
    gap: spacing.md,
  },
  infoCard: {
    gap: spacing.sm,
  },
  infoRow: {
    flexDirection: 'row',
    gap: spacing.md,
    justifyContent: 'space-between',
  },
  infoLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    flex: 1,
  },
  infoValue: {
    ...typography.caption,
    color: colors.textPrimary,
    flex: 1.4,
    fontWeight: '700',
    textAlign: 'right',
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  actionButton: {
    flex: 1,
  },
  sectionTitle: {
    ...typography.heading,
    color: colors.textPrimary,
    fontSize: 18,
    lineHeight: 24,
  },
  jobGroup: {
    gap: 0,
  },
  jobGroupTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
    marginBottom: spacing.xs,
  },
  tableHeader: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: 6,
    flexDirection: 'row',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  tableHeaderText: {
    ...typography.caption,
    color: colors.surface,
    fontWeight: '800',
  },
  tableRow: {
    alignItems: 'stretch',
    backgroundColor: colors.surface,
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    borderLeftColor: colors.border,
    borderLeftWidth: 1,
    borderRightColor: colors.border,
    borderRightWidth: 1,
    flexDirection: 'row',
    minHeight: 62,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  pressedRow: {
    opacity: 0.84,
  },
  tableCell: {
    justifyContent: 'center',
    paddingRight: spacing.xs,
  },
  designColumn: {
    flex: 1.55,
  },
  measureColumn: {
    flex: 1,
  },
  qtyColumn: {
    alignItems: 'center',
    flex: 0.5,
  },
  statusColumn: {
    alignItems: 'flex-end',
    flex: 1,
  },
  designTitle: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  tableText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  tableSubText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontSize: 11,
  },
  caption: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  error: {
    ...typography.caption,
    color: colors.error,
  },
});
