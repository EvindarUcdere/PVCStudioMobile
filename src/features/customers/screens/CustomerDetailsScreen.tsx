import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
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
import { controlSizes, colors, radius, spacing, typography } from '../../../theme';
import { navigateBackOrReplace } from '../../../navigation/safeNavigation';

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
        rightAction={<AppButton label="Geri" variant="ghost" size="small" onPress={() => navigateBackOrReplace()} />}
      />
      <FlatList
        data={groupedDesigns}
        keyExtractor={(item) => item.key}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.headerContent}>
            <AppCard style={styles.infoCard}>
              <SectionHeader icon="person-outline" title="Musteri karti" />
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
                size="medium"
                onPress={() => router.push(routes.newDesignForCustomer(customer.id))}
                style={styles.actionButton}
              />
              <AppButton
                label="Sil"
                variant="secondary"
                size="medium"
                onPress={() => void deleteCustomer()}
                style={styles.actionButton}
              />
            </View>
            <SectionHeader icon="albums-outline" title="Bagli tasarimlar" />
          </View>
        }
        renderItem={({ item }) => (
          <AppCard style={styles.jobGroup}>
            <View style={styles.jobGroupHeader}>
              <Text style={styles.jobGroupTitle}>{item.title}</Text>
              <Text style={styles.caption}>{item.designs.length} tasarim</Text>
            </View>
            {item.designs.map((design) => (
              <Pressable
                key={design.id}
                onPress={() => router.push(routes.designDetails(design.id))}
                style={({ pressed }) => [styles.designRow, pressed ? styles.pressedRow : null]}
              >
                <View style={styles.designRowBody}>
                  <Text style={styles.designTitle} numberOfLines={2}>
                    {design.name}
                  </Text>
                  <Text style={styles.tableSubText}>
                    {design.width} x {design.height} mm - {design.quantity} adet
                  </Text>
                </View>
                <Text style={styles.statusPill}>{jobStatusLabels[design.jobStatus]}</Text>
              </Pressable>
            ))}
          </AppCard>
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

function SectionHeader({ icon, title }: { icon: keyof typeof Ionicons.glyphMap; title: string }) {
  return (
    <View style={styles.sectionHeader}>
      <View style={styles.sectionIcon}>
        <Ionicons name={icon} size={18} color={colors.primary} />
      </View>
      <Text style={styles.sectionTitle}>{title}</Text>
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
    alignItems: 'center',
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: spacing.md,
    justifyContent: 'space-between',
    paddingVertical: spacing.xs,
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
  sectionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
  },
  sectionIcon: {
    alignItems: 'center',
    backgroundColor: '#E7F1EE',
    borderRadius: radius.sm,
    height: controlSizes.small,
    justifyContent: 'center',
    width: controlSizes.small,
  },
  jobGroup: {
    gap: spacing.sm,
  },
  jobGroupHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'space-between',
  },
  jobGroupTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  designRow: {
    alignItems: 'center',
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    minHeight: controlSizes.medium,
    padding: spacing.sm,
  },
  pressedRow: {
    opacity: 0.84,
  },
  designRowBody: {
    flex: 1,
    minWidth: 0,
  },
  designTitle: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  statusPill: {
    ...typography.caption,
    backgroundColor: '#E7F1EE',
    borderRadius: radius.full,
    color: colors.primary,
    fontWeight: '900',
    overflow: 'hidden',
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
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
