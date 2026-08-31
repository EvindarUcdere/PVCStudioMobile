import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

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
import { controlSizes, colors, radius, spacing, typography } from '../../../theme';
import { navigateBackOrReplace } from '../../../navigation/safeNavigation';

export function JobsScreen() {
  const params = useLocalSearchParams<{ create?: string }>();
  const [jobs, setJobs] = useState<JobProject[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [name, setName] = useState('');
  const [search, setSearch] = useState('');
  const [customerPickerQuery, setCustomerPickerQuery] = useState('');
  const [isCustomerPickerOpen, setIsCustomerPickerOpen] = useState(false);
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
  const selectedCustomer = selectedCustomerId ? customerById.get(selectedCustomerId) ?? null : null;

  const customerPickerResults = useMemo(() => {
    const query = customerPickerQuery.trim().toLocaleLowerCase('tr-TR');

    if (!query) {
      return customers.slice(0, 12);
    }

    return customers
      .filter((customer) =>
        `${customer.fullName} ${customer.phone ?? ''} ${customer.address ?? ''}`
          .toLocaleLowerCase('tr-TR')
          .includes(query),
      )
      .slice(0, 12);
  }, [customerPickerQuery, customers]);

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
      setError('İşler yüklenemedi.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (params.create === '1') {
        setShowCreateForm(true);
      }
      void load();
    }, [load, params.create]),
  );

  async function saveJob() {
    if (saveInFlightRef.current || isSaving) {
      return;
    }

    if (!name.trim()) {
      setError('İş adı girilmeli.');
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
        title: `${saved.name} işi oluşturuldu`,
        description: customerName ? `${customerName} müşterisine bağlandı.` : 'Müşterisiz iş oluşturuldu.',
        entityType: 'job',
        entityId: saved.id,
        customerName,
      });
      setName('');
      setSelectedCustomerId(null);
      setCustomerPickerQuery('');
      setIsCustomerPickerOpen(false);
      setShowCreateForm(false);
      await load();
      router.push(routes.jobDetails(saved.id));
    } catch (saveError) {
      logger.error('Job save failed', saveError);
      setError('İş kaydedilemedi.');
    } finally {
      saveInFlightRef.current = false;
      setIsSaving(false);
    }
  }

  return (
    <AppScreen scroll={false}>
      <AppHeader
        title="İşler"
        subtitle="İş, müşteri veya şantiyeye göre tasarım yönetimi"
        rightAction={<AppButton label="Geri" variant="ghost" size="small" onPress={() => navigateBackOrReplace()} />}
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
                    accessibilityLabel="İş ara"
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
                  label={showCreateForm ? 'Kapat' : '+ Yeni İş'}
                  variant={showCreateForm ? 'secondary' : 'primary'}
                  onPress={() => {
                    setShowCreateForm((value) => !value);
                    setIsCustomerPickerOpen(false);
                  }}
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
                  <StatusFilterChip
                    label={item === 'all' ? 'Tumu' : jobStatusLabels[item]}
                    count={item === 'all' ? jobs.length : statusCounts[item]}
                    selected={statusFilter === item}
                    onPress={() => setStatusFilter(item)}
                  />
                )}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterRail}
              />

              {showCreateForm ? (
                <AppCard style={styles.formCard}>
                  <View style={styles.formHeader}>
                    <View style={styles.formIcon}>
                      <Ionicons name="document-text-outline" size={18} color={colors.primary} />
                    </View>
                    <View style={styles.formHeaderText}>
                      <Text style={styles.sectionTitle}>Yeni is</Text>
                      <Text style={styles.formSubtitle}>Müşteri veya şantiye için yeni iş dosyası açın.</Text>
                    </View>
                  </View>

                  <View style={styles.fieldGroup}>
                    <Text style={styles.formLabel}>İş adı</Text>
                    <TextInput
                      accessibilityLabel="İş adı"
                      onChangeText={setName}
                      placeholder="Orn: Ahmet Bey daire pencereleri"
                      placeholderTextColor={colors.textSecondary}
                      style={styles.input}
                      value={name}
                    />
                  </View>

                  <View style={styles.fieldGroup}>
                    <Text style={styles.formLabel}>Müşteri</Text>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setIsCustomerPickerOpen((value) => !value)}
                      style={({ pressed }) => [
                        styles.selectedCustomerRow,
                        pressed ? styles.selectedCustomerPressed : null,
                      ]}
                    >
                      <Ionicons name="person-outline" size={17} color={colors.textSecondary} />
                      <Text numberOfLines={1} style={styles.selectedCustomerText}>
                        {selectedCustomer?.fullName ?? 'Müşterisiz iş'}
                      </Text>
                      {selectedCustomer ? (
                        <Pressable
                          accessibilityRole="button"
                          onPress={(event) => {
                            event.stopPropagation();
                            setSelectedCustomerId(null);
                            setCustomerPickerQuery('');
                            setIsCustomerPickerOpen(false);
                          }}
                          style={styles.clearSelectionButton}
                        >
                          <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
                        </Pressable>
                      ) : (
                        <Ionicons
                          name={isCustomerPickerOpen ? 'chevron-up-outline' : 'chevron-down-outline'}
                          size={18}
                          color={colors.textSecondary}
                        />
                      )}
                    </Pressable>
                    {isCustomerPickerOpen ? (
                      <View style={styles.customerPicker}>
                        {customers.length > 0 ? (
                          <TextInput
                            accessibilityLabel="Müşteri ara"
                            autoCorrect={false}
                            onChangeText={setCustomerPickerQuery}
                            placeholder="Müşteri adı, telefon veya adres ara"
                            placeholderTextColor={colors.textSecondary}
                            returnKeyType="search"
                            style={styles.input}
                            value={customerPickerQuery}
                          />
                        ) : null}
                        <ScrollView
                          keyboardShouldPersistTaps="handled"
                          nestedScrollEnabled
                          showsVerticalScrollIndicator
                          style={styles.customerResultList}
                        >
                          <CustomerResult
                            title="Müşterisiz iş oluştur"
                            selected={selectedCustomerId === null}
                            onPress={() => {
                              setSelectedCustomerId(null);
                              setCustomerPickerQuery('');
                              setIsCustomerPickerOpen(false);
                            }}
                          />
                          {customerPickerResults.map((customer) => (
                            <CustomerResult
                              key={customer.id}
                              title={customer.fullName}
                              subtitle={customer.phone ?? customer.address ?? undefined}
                              selected={selectedCustomerId === customer.id}
                              onPress={() => {
                                setSelectedCustomerId(customer.id);
                                setCustomerPickerQuery('');
                                setIsCustomerPickerOpen(false);
                              }}
                            />
                          ))}
                          {customers.length === 0 ? (
                            <Text style={styles.emptyCustomerResult}>Kayitli musteri yok.</Text>
                          ) : customerPickerResults.length === 0 ? (
                            <Text style={styles.emptyCustomerResult}>Müşteri bulunamadı.</Text>
                          ) : null}
                        </ScrollView>
                      </View>
                    ) : null}
                  </View>
                  {error ? <Text style={styles.error}>{error}</Text> : null}
                  <AppButton
                    label="Is Olustur"
                    loading={isSaving}
                    disabled={isSaving}
                    onPress={() => void saveJob()}
                    style={styles.createSubmitButton}
                  />
                </AppCard>
              ) : error ? (
                <Text style={styles.error}>{error}</Text>
              ) : null}

              <View style={styles.listStatusRow}>
                <Text style={styles.resultText}>{filteredJobs.length} is gosteriliyor</Text>
                <Text style={styles.resultFilterText}>
                  {statusFilter === 'all' ? 'Tum durumlar' : jobStatusLabels[statusFilter]}
                </Text>
              </View>
              <View style={styles.jobTableHeader}>
                <Text style={[styles.jobTableHeadText, styles.jobNameColumn]}>Is</Text>
                <Text style={[styles.jobTableHeadText, styles.jobCustomerColumn]}>Müşteri</Text>
                <Text style={[styles.jobTableHeadText, styles.jobStatusColumn]}>Durum</Text>
                <Text style={[styles.jobTableHeadText, styles.jobDateColumn]}>Guncel</Text>
              </View>
            </View>
          }
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push(routes.jobDetails(item.id))}
              style={({ pressed }) => [styles.jobTableRow, pressed ? styles.jobTableRowPressed : null]}
            >
              <View style={styles.jobNameColumn}>
                <Text numberOfLines={1} style={styles.jobTableTitle}>
                  {item.name}
                </Text>
                {item.notes ? (
                  <Text numberOfLines={1} style={styles.jobTableMeta}>
                    {item.notes}
                  </Text>
                ) : null}
              </View>
              <View style={styles.jobCustomerColumn}>
                <Text numberOfLines={1} style={styles.jobTableCellText}>
                  {customerById.get(item.customerId ?? '')?.fullName ?? 'Müşterisiz'}
                </Text>
              </View>
              <View style={styles.jobStatusColumn}>
                <View style={[styles.statusBadge, getStatusBadgeStyle(item.status)]}>
                  <Text numberOfLines={1} style={styles.statusBadgeText}>
                    {jobStatusLabels[item.status]}
                  </Text>
                </View>
              </View>
              <Text numberOfLines={1} style={[styles.jobTableCellText, styles.jobDateColumn]}>
                {formatDate(item.updatedAt)}
              </Text>
            </Pressable>
          )}
          ListEmptyComponent={
            <EmptyState
              title={jobs.length === 0 ? 'Is yok' : 'Sonuc yok'}
              description={
                jobs.length === 0
                  ? 'Bir ev, oda veya şantiye için önce iş oluşturun.'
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

function CustomerResult({
  title,
  subtitle,
  selected,
  onPress,
}: {
  title: string;
  subtitle?: string | undefined;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.customerResultRow, selected ? styles.customerResultSelected : null]}
    >
      <View style={styles.customerResultMain}>
        <Text numberOfLines={1} style={styles.customerResultName}>
          {title}
        </Text>
        {subtitle ? (
          <Text numberOfLines={1} style={styles.customerResultMeta}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {selected ? <Text style={styles.customerResultCheck}>Seçili</Text> : null}
    </Pressable>
  );
}

function StatusFilterChip({
  label,
  count,
  selected,
  onPress,
}: {
  label: string;
  count: number;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.statusChip,
        selected ? styles.statusChipSelected : null,
        pressed ? styles.statusChipPressed : null,
      ]}
    >
      <Text style={[styles.statusChipText, selected ? styles.statusChipTextSelected : null]}>
        {label}
      </Text>
      <View style={[styles.statusChipCount, selected ? styles.statusChipCountSelected : null]}>
        <Text style={[styles.statusChipCountText, selected ? styles.statusChipCountTextSelected : null]}>
          {count}
        </Text>
      </View>
    </Pressable>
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
    borderRadius: radius.sm,
    borderWidth: 1,
    flex: 1,
    minHeight: controlSizes.medium,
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
    minHeight: controlSizes.medium,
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
    gap: spacing.md,
    marginBottom: spacing.md,
    padding: spacing.md,
  },
  formHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
  },
  formIcon: {
    alignItems: 'center',
    backgroundColor: '#E7F1EE',
    borderRadius: 16,
    height: 32,
    justifyContent: 'center',
    width: 32,
  },
  formHeaderText: {
    flex: 1,
  },
  sectionTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '800',
    lineHeight: 20,
  },
  formSubtitle: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 1,
  },
  fieldGroup: {
    gap: spacing.xs,
  },
  input: {
    ...typography.body,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    color: colors.textPrimary,
    minHeight: controlSizes.medium,
    paddingHorizontal: spacing.md,
  },
  statusChip: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.xs,
    minHeight: controlSizes.small,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
  },
  statusChipSelected: {
    backgroundColor: '#E7F1EE',
    borderColor: colors.primary,
  },
  statusChipPressed: {
    opacity: 0.82,
  },
  statusChipText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '800',
  },
  statusChipTextSelected: {
    color: colors.primary,
  },
  statusChipCount: {
    alignItems: 'center',
    backgroundColor: colors.background,
    borderRadius: 10,
    minWidth: 20,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  statusChipCountSelected: {
    backgroundColor: colors.primary,
  },
  statusChipCountText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: '800',
    lineHeight: 12,
  },
  statusChipCountTextSelected: {
    color: colors.surface,
  },
  customerPicker: {
    gap: spacing.sm,
  },
  formLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '700',
  },
  selectedCustomerRow: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    minHeight: controlSizes.medium,
    paddingHorizontal: spacing.md,
  },
  selectedCustomerPressed: {
    backgroundColor: '#E7F1EE',
  },
  selectedCustomerText: {
    ...typography.body,
    color: colors.textPrimary,
    flex: 1,
    fontWeight: '700',
  },
  clearSelectionButton: {
    padding: spacing.xs,
  },
  customerResultList: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    maxHeight: 190,
    overflow: 'hidden',
  },
  customerResultRow: {
    alignItems: 'center',
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    minHeight: controlSizes.medium,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  customerResultSelected: {
    backgroundColor: '#E7F1EE',
  },
  customerResultMain: {
    flex: 1,
  },
  customerResultName: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  customerResultMeta: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  customerResultCheck: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '700',
  },
  emptyCustomerResult: {
    ...typography.caption,
    color: colors.textSecondary,
    padding: spacing.sm,
  },
  createSubmitButton: {
    minHeight: controlSizes.medium,
    paddingVertical: spacing.sm,
  },
  resultText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '700',
  },
  resultFilterText: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '800',
  },
  listStatusRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  jobTableHeader: {
    alignItems: 'center',
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderTopLeftRadius: radius.sm,
    borderTopRightRadius: radius.sm,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.xs,
    minHeight: controlSizes.small,
    paddingHorizontal: spacing.sm,
  },
  jobTableHeadText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: '800',
    lineHeight: 14,
  },
  jobTableRow: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderBottomColor: colors.border,
    borderLeftColor: colors.border,
    borderLeftWidth: 1,
    borderRightColor: colors.border,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: spacing.xs,
    minHeight: controlSizes.medium,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  jobTableRowPressed: {
    backgroundColor: '#E7F1EE',
  },
  jobNameColumn: {
    flex: 1.25,
    minWidth: 0,
  },
  jobCustomerColumn: {
    flex: 1,
    minWidth: 0,
  },
  jobStatusColumn: {
    alignItems: 'flex-start',
    flex: 0.72,
    minWidth: 0,
  },
  jobDateColumn: {
    flex: 0.62,
    minWidth: 0,
    textAlign: 'right',
  },
  jobTableTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '800',
    lineHeight: 16,
  },
  jobTableCellText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontSize: 11,
    lineHeight: 15,
  },
  jobTableMeta: {
    ...typography.caption,
    color: colors.textSecondary,
    fontSize: 10,
    lineHeight: 14,
  },
  statusBadge: {
    borderRadius: radius.sm,
    maxWidth: 62,
    paddingHorizontal: 5,
    paddingVertical: 3,
  },
  statusBadgeText: {
    ...typography.caption,
    color: colors.surface,
    fontSize: 10,
    fontWeight: '700',
    lineHeight: 12,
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
