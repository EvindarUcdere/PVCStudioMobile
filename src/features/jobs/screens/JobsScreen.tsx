import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppButton } from '../../../components/ui/AppButton';
import { AppCard } from '../../../components/ui/AppCard';
import { AppHeader } from '../../../components/ui/AppHeader';
import { AppScreen } from '../../../components/ui/AppScreen';
import { EmptyState } from '../../../components/ui/EmptyState';
import { routes } from '../../../constants/routes';
import {
  createCustomerRepository,
  createJobRepository,
} from '../../../database/repositories/createRepositories';
import { Customer } from '../../../domain/customers/entities/Customer';
import { JobStatus, jobStatusLabels, jobStatuses } from '../../../domain/designs/enums/JobStatus';
import { JobProject } from '../../../domain/jobs/entities/JobProject';
import { createJobProject } from '../../../domain/jobs/factories/createJobProject';
import { recordActivity } from '../../../services/activityLogService';
import { backupJobToCloud } from '../../../services/firebase/fullSyncService';
import { logger } from '../../../services/logger';
import { colors, radius, spacing, typography } from '../../../theme';

export function JobsScreen() {
  const [jobs, setJobs] = useState<JobProject[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [name, setName] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<JobStatus | 'all'>('all');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saveInFlightRef = useRef(false);

  const customerById = useMemo(
    () => new Map(customers.map((customer) => [customer.id, customer])),
    [customers],
  );

  const statusCounts = useMemo(() => {
    const counts: Record<JobStatus, number> = {
      approved: 0,
      canceled: 0,
      done: 0,
      draft: 0,
      installation: 0,
      production: 0,
      quoted: 0,
    };

    for (const job of jobs) {
      counts[job.status] += 1;
    }

    return counts;
  }, [jobs]);

  const activeCount = useMemo(
    () => jobs.filter((job) => job.status !== 'done' && job.status !== 'canceled').length,
    [jobs],
  );

  const filteredJobs = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('tr-TR');

    return jobs.filter((job) => {
      if (statusFilter !== 'all' && job.status !== statusFilter) {
        return false;
      }

      if (!query) {
        return true;
      }

      const customerName = customerById.get(job.customerId ?? '')?.fullName ?? '';
      return `${job.name} ${customerName} ${job.notes ?? ''} ${jobStatusLabels[job.status]}`
        .toLocaleLowerCase('tr-TR')
        .includes(query);
    });
  }, [customerById, jobs, search, statusFilter]);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const jobRepository = await createJobRepository();
      const customerRepository = await createCustomerRepository();
      const [loadedJobs, loadedCustomers] = await Promise.all([
        jobRepository.list({ limit: 500 }),
        customerRepository.list({ limit: 200 }),
      ]);
      setJobs(loadedJobs);
      setCustomers(loadedCustomers);
    } catch (loadError) {
      logger.error('Jobs screen load failed', loadError);
      setError('Isler yuklenemedi.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function saveJob() {
    if (saveInFlightRef.current || isSaving) {
      return;
    }

    if (!name.trim()) {
      setError('Is adi girilmeli.');
      return;
    }

    saveInFlightRef.current = true;
    setIsSaving(true);
    setError(null);
    try {
      const repository = await createJobRepository();
      const saved = await repository.save(createJobProject({ name, customerId: selectedCustomerId }));
      const customerName = customerById.get(selectedCustomerId ?? '')?.fullName ?? null;
      void backupJobToCloud(saved);
      void recordActivity({
        type: 'job_created',
        title: `${saved.name} isi olusturuldu`,
        description: customerName ? `${customerName} musterisine baglandi.` : 'Musterisiz is olusturuldu.',
        entityType: 'job',
        entityId: saved.id,
        customerName,
      });
      setName('');
      setSelectedCustomerId(null);
      setShowCreateForm(false);
      await load();
      router.push(routes.jobDetails(saved.id));
    } catch (saveError) {
      logger.error('Job save failed', saveError);
      setError('Is kaydedilemedi.');
    } finally {
      saveInFlightRef.current = false;
      setIsSaving(false);
    }
  }

  return (
    <AppScreen scroll={false}>
      <AppHeader
        title="Isler"
        subtitle="Is, musteri veya santiyeye gore tasarim yonetimi"
        rightAction={<AppButton label="Geri" variant="ghost" onPress={() => router.back()} />}
      />
      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={filteredJobs}
          keyExtractor={(job) => job.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={jobs.length === 0 ? styles.emptyList : styles.list}
          ListHeaderComponent={
            <View style={styles.headerContent}>
              <View style={styles.toolbar}>
                <View style={styles.searchBox}>
                  <Text style={styles.searchLabel}>Ara</Text>
                  <TextInput
                    accessibilityLabel="Is ara"
                    autoCorrect={false}
                    clearButtonMode="while-editing"
                    onChangeText={setSearch}
                    placeholder="Is, musteri, not veya durum"
                    placeholderTextColor={colors.textSecondary}
                    returnKeyType="search"
                    style={styles.searchInput}
                    value={search}
                  />
                </View>
                <AppButton
                  label={showCreateForm ? 'Kapat' : '+ Yeni Is'}
                  variant={showCreateForm ? 'secondary' : 'primary'}
                  onPress={() => setShowCreateForm((value) => !value)}
                  style={styles.newJobButton}
                />
              </View>

              <View style={styles.summaryRow}>
                <SummaryBox label="Toplam" value={String(jobs.length)} />
                <SummaryBox label="Aktif" value={String(activeCount)} />
                <SummaryBox label="Listelenen" value={String(filteredJobs.length)} />
              </View>

              <FlatList
                data={['all', ...jobStatuses] as (JobStatus | 'all')[]}
                horizontal
                keyExtractor={(status) => status}
                keyboardShouldPersistTaps="handled"
                renderItem={({ item }) => (
                  <Chip
                    label={`${item === 'all' ? 'Tumu' : jobStatusLabels[item]} ${
                      item === 'all' ? jobs.length : statusCounts[item]
                    }`}
                    selected={statusFilter === item}
                    onPress={() => setStatusFilter(item)}
                  />
                )}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterRail}
              />

              {showCreateForm ? (
                <AppCard style={styles.formCard}>
                  <Text style={styles.sectionTitle}>Yeni is</Text>
                  <TextInput
                    accessibilityLabel="Is adi"
                    onChangeText={setName}
                    placeholder="Orn: Ahmet Bey daire pencereleri"
                    placeholderTextColor={colors.textSecondary}
                    style={styles.input}
                    value={name}
                  />
                  {customers.length > 0 ? (
                    <View style={styles.chips}>
                      <Chip
                        label="Musterisiz"
                        selected={selectedCustomerId === null}
                        onPress={() => setSelectedCustomerId(null)}
                      />
                      {customers.slice(0, 8).map((customer) => (
                        <Chip
                          key={customer.id}
                          label={customer.fullName}
                          selected={selectedCustomerId === customer.id}
                          onPress={() => setSelectedCustomerId(customer.id)}
                        />
                      ))}
                    </View>
                  ) : null}
                  {error ? <Text style={styles.error}>{error}</Text> : null}
                  <AppButton label="Is Olustur" loading={isSaving} disabled={isSaving} onPress={() => void saveJob()} />
                </AppCard>
              ) : error ? (
                <Text style={styles.error}>{error}</Text>
              ) : null}

              <Text style={styles.resultText}>{filteredJobs.length} is gosteriliyor</Text>
            </View>
          }
          renderItem={({ item }) => (
            <AppCard onPress={() => router.push(routes.jobDetails(item.id))} style={styles.jobCard}>
              <View style={styles.jobHeader}>
                <View style={styles.jobMain}>
                  <Text numberOfLines={1} style={styles.jobTitle}>
                    {item.name}
                  </Text>
                  <Text numberOfLines={1} style={styles.caption}>
                    {customerById.get(item.customerId ?? '')?.fullName ?? 'Musterisiz'}
                  </Text>
                </View>
                <View style={[styles.statusBadge, getStatusBadgeStyle(item.status)]}>
                  <Text style={styles.statusBadgeText}>{jobStatusLabels[item.status]}</Text>
                </View>
              </View>
              <View style={styles.jobMetaRow}>
                <Text style={styles.metaText}>Guncel: {formatDate(item.updatedAt)}</Text>
                {item.notes ? (
                  <Text numberOfLines={1} style={styles.metaText}>
                    Not: {item.notes}
                  </Text>
                ) : null}
              </View>
            </AppCard>
          )}
          ListEmptyComponent={
            <EmptyState
              title={jobs.length === 0 ? 'Is yok' : 'Sonuc yok'}
              description={
                jobs.length === 0
                  ? 'Bir ev, oda veya santiye icin once is olusturun.'
                  : 'Arama metnini veya durum filtresini degistirin.'
              }
            />
          }
        />
      )}
    </AppScreen>
  );
}

function SummaryBox({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.summaryBox}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={styles.summaryValue}>{value}</Text>
    </View>
  );
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <AppButton
      label={label}
      variant={selected ? 'primary' : 'secondary'}
      onPress={onPress}
      style={styles.chipButton}
    />
  );
}

function getStatusBadgeStyle(status: JobStatus) {
  switch (status) {
    case 'approved':
      return styles.statusApproved;
    case 'canceled':
      return styles.statusCanceled;
    case 'done':
      return styles.statusDone;
    case 'installation':
      return styles.statusInstallation;
    case 'production':
      return styles.statusProduction;
    case 'quoted':
      return styles.statusQuoted;
    case 'draft':
    default:
      return styles.statusDraft;
  }
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '-';
  }

  return new Intl.DateTimeFormat('tr-TR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
  }).format(date);
}

const styles = StyleSheet.create({
  center: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
  list: {
    gap: spacing.sm,
    paddingBottom: spacing.xxl,
  },
  headerContent: {
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  emptyList: {
    flexGrow: 1,
    gap: spacing.md,
    justifyContent: 'center',
  },
  toolbar: {
    alignItems: 'stretch',
    flexDirection: 'row',
    gap: spacing.sm,
  },
  searchBox: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    flex: 1,
    minHeight: 56,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  searchLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '700',
  },
  searchInput: {
    ...typography.body,
    color: colors.textPrimary,
    minHeight: 28,
    padding: 0,
  },
  newJobButton: {
    minHeight: 56,
    minWidth: 96,
    paddingHorizontal: spacing.md,
  },
  summaryRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  summaryBox: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    flex: 1,
    padding: spacing.sm,
  },
  summaryLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  summaryValue: {
    ...typography.heading,
    color: colors.textPrimary,
    fontSize: 20,
    lineHeight: 24,
  },
  filterRail: {
    gap: spacing.xs,
    paddingRight: spacing.md,
  },
  formCard: {
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  sectionTitle: {
    ...typography.heading,
    color: colors.textPrimary,
    fontSize: 18,
    lineHeight: 24,
  },
  input: {
    ...typography.body,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    color: colors.textPrimary,
    minHeight: 44,
    paddingHorizontal: spacing.sm,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  chipButton: {
    minHeight: 38,
    paddingHorizontal: spacing.sm,
  },
  resultText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '700',
  },
  jobCard: {
    gap: spacing.sm,
    paddingVertical: spacing.md,
  },
  jobHeader: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'space-between',
  },
  jobMain: {
    flex: 1,
    gap: 2,
  },
  jobTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  caption: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  jobMetaRow: {
    borderTopColor: colors.border,
    borderTopWidth: 1,
    gap: spacing.xs,
    paddingTop: spacing.sm,
  },
  metaText: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  statusBadge: {
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  statusBadgeText: {
    ...typography.caption,
    color: colors.surface,
    fontWeight: '700',
  },
  statusApproved: {
    backgroundColor: colors.primary,
  },
  statusCanceled: {
    backgroundColor: colors.error,
  },
  statusDone: {
    backgroundColor: colors.textSecondary,
  },
  statusDraft: {
    backgroundColor: colors.textSecondary,
  },
  statusInstallation: {
    backgroundColor: '#8B5CF6',
  },
  statusProduction: {
    backgroundColor: '#D97706',
  },
  statusQuoted: {
    backgroundColor: '#2563EB',
  },
  error: {
    ...typography.caption,
    color: colors.error,
  },
});
