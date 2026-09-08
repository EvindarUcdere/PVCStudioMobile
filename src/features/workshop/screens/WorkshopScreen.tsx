import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Platform, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppButton } from '../../../components/ui/AppButton';
import { AppCard } from '../../../components/ui/AppCard';
import { AppHeader } from '../../../components/ui/AppHeader';
import { AppScreen } from '../../../components/ui/AppScreen';
import { EmptyState } from '../../../components/ui/EmptyState';
import { routes } from '../../../constants/routes';
import {
  createCustomerRepository,
  createDesignRepository,
  createJobRepository,
  createPaymentRepository,
  createQuoteRepository,
  createStockRepository,
} from '../../../database/repositories/createRepositories';
import { getPricingSettings } from '../../../database/repositories/PricingSettingsRepository';
import { Customer } from '../../../domain/customers/entities/Customer';
import { DesignProject } from '../../../domain/designs/entities/DesignProject';
import { JobStatus, jobStatusLabels } from '../../../domain/designs/enums/JobStatus';
import {
  calculateDesignPriceEstimate,
  PriceEstimateRates,
} from '../../../domain/designs/pricing/calculateDesignPriceEstimate';
import { calculateDesignStockNeeds } from '../../../domain/inventory/calculateDesignStockNeeds';
import { StockItem } from '../../../domain/inventory/entities/StockItem';
import { JobProject } from '../../../domain/jobs/entities/JobProject';
import { PaymentPlan } from '../../../domain/payments/entities/PaymentPlan';
import { ProductionOrder } from '../../../domain/production-orders/entities/ProductionOrder';
import { Quote } from '../../../domain/quotes/entities/Quote';
import { backupDesignToCloud, backupJobToCloud } from '../../../services/firebase/fullSyncService';
import { getActiveCompanyId } from '../../../services/firebase/companyWorkspaceService';
import { listProductionOrdersForCompany } from '../../../services/firebase/productionOrderCloudService';
import { recordActivity } from '../../../services/activityLogService';
import { logger } from '../../../services/logger';
import { controlSizes, colors, radius, spacing, typography } from '../../../theme';
import { shareJobProductionPdf } from '../../quotes/services/pdfService';
import { navigateBackOrReplace } from '../../../navigation/safeNavigation';
import { useCurrentUserAccess } from '../../access/useCurrentUserAccess';

const workshopStatuses: JobStatus[] = ['approved', 'production', 'installation', 'done'];

type WorkshopJobGroup = {
  id: string;
  title: string;
  job: JobProject | null;
  customer: Customer | null;
  quote: Quote | null;
  paymentPlan: PaymentPlan | null;
  productionOrderCount: number;
  designs: DesignProject[];
};

type WorkshopStatusFilter = 'active' | 'approved' | 'production' | 'installation' | 'done';

const workshopFilterOptions: { value: WorkshopStatusFilter; label: string }[] = [
  { value: 'active', label: 'Aktif' },
  { value: 'approved', label: 'Başlamadı' },
  { value: 'production', label: 'Kesim' },
  { value: 'installation', label: 'Montaj' },
  { value: 'done', label: 'Biten' },
];

export function WorkshopScreen() {
  const access = useCurrentUserAccess();
  const [designs, setDesigns] = useState<DesignProject[]>([]);
  const [jobs, setJobs] = useState<JobProject[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [paymentPlans, setPaymentPlans] = useState<PaymentPlan[]>([]);
  const [productionOrders, setProductionOrders] = useState<ProductionOrder[]>([]);
  const [stockItems, setStockItems] = useState<StockItem[]>([]);
  const [rates, setRates] = useState<PriceEstimateRates | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<WorkshopStatusFilter>('active');

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const designRepository = await createDesignRepository();
      const jobRepository = await createJobRepository();
      const quoteRepository = await createQuoteRepository();
      const paymentRepository = await createPaymentRepository();
      const customerRepository = await createCustomerRepository();
      const stockRepository = await createStockRepository();
      const [loadedDesigns, loadedJobs, loadedQuotes, loadedPaymentPlans, loadedCustomers, loadedStockItems, loadedRates] = await Promise.all([
        designRepository.list({ limit: 500 }),
        jobRepository.list({ limit: 500 }),
        quoteRepository.list({ limit: 500 }),
        paymentRepository.listPlans({ limit: 500 }).catch((paymentLoadError) => {
          logger.info('Workshop payment plans could not be loaded.', { error: paymentLoadError });
          return [] as PaymentPlan[];
        }),
        customerRepository.list({ limit: 500 }),
        stockRepository.list({ includeInactive: false, limit: 500 }),
        getPricingSettings(),
      ]);
      const companyId = await getActiveCompanyId();
      const loadedProductionOrders = companyId ? await listProductionOrdersForCompany(companyId) : [];
      const acceptedQuoteDesignIds = new Set(
        loadedQuotes
          .filter((quote) => quote.status === 'accepted')
          .flatMap((quote) => (quote.items.length > 0 ? quote.items.map((item) => item.designId) : [quote.designId])),
      );
      const syncedDesigns = await Promise.all(
        loadedDesigns.map(async (design) => {
          const shouldMoveToApproval =
            acceptedQuoteDesignIds.has(design.id) &&
            !['approved', 'production', 'installation', 'done'].includes(design.jobStatus);

          if (!shouldMoveToApproval) {
            return design;
          }

          const updated = await designRepository.update({ ...design, jobStatus: 'approved' });
          void backupDesignToCloud(updated);

          if (updated.jobId) {
            const updatedJob = await jobRepository.updateStatus(updated.jobId, 'approved');
            void backupJobToCloud(updatedJob);
          }

          return updated;
        }),
      );

      setDesigns(syncedDesigns.filter((design) => workshopStatuses.includes(design.jobStatus)));
      setJobs(loadedJobs);
      setCustomers(loadedCustomers);
      setQuotes(loadedQuotes);
      setPaymentPlans(loadedPaymentPlans);
      setProductionOrders(loadedProductionOrders);
      setStockItems(loadedStockItems);
      setRates(loadedRates);
    } catch (loadError) {
      logger.error('Workshop screen load failed', loadError);
      setError('Atolye listesi yuklenemedi.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const grouped = useMemo(
    () => ({
      approved: designs.filter((design) => design.jobStatus === 'approved'),
      production: designs.filter((design) => design.jobStatus === 'production'),
      installation: designs.filter((design) => design.jobStatus === 'installation'),
      done: designs.filter((design) => design.jobStatus === 'done'),
    }),
    [designs],
  );
  const filteredDesigns = useMemo(() => filterWorkshopDesigns(designs, jobs, customers, search), [
    customers,
    designs,
    jobs,
    search,
  ]);
  const statusFilteredDesigns = useMemo(
    () => filteredDesigns.filter((design) => matchesWorkshopStatusFilter(design, statusFilter)),
    [filteredDesigns, statusFilter],
  );
  const jobGroups = useMemo(
    () => buildWorkshopJobGroups(statusFilteredDesigns, jobs, customers, quotes, paymentPlans, productionOrders),
    [customers, statusFilteredDesigns, jobs, paymentPlans, productionOrders, quotes],
  );
  const showPrices = !access.isLoading && access.has('VIEW_PRICES');

  async function updateGroupStatus(group: WorkshopJobGroup, jobStatus: JobStatus) {
    if (group.designs.length === 0) {
      return;
    }

    setUpdatingId(group.id);
    setError(null);
    try {
      const repository = await createDesignRepository();
      const jobRepository = await createJobRepository();
      const updatedDesigns = await Promise.all(
        group.designs.map((design) =>
          design.jobStatus === jobStatus || design.jobStatus === 'done'
            ? Promise.resolve(design)
            : repository.update({ ...design, jobStatus }),
        ),
      );

      updatedDesigns.forEach((updated) => void backupDesignToCloud(updated));

      if (group.job) {
        const nextJobStatus = getNextJobStatus(updatedDesigns);
        const updatedJob = await jobRepository.updateStatus(group.job.id, nextJobStatus);
        void backupJobToCloud(updatedJob);
      }

      void recordActivity({
        type: 'workshop_status_changed',
        title: `${group.title} durumu ${jobStatusLabels[jobStatus]} yapildi`,
        description: `${updatedDesigns.length} tasarim toplu guncellendi.`,
        entityType: group.job ? 'job' : 'design',
        entityId: group.job?.id ?? group.designs[0]!.id,
        customerName: group.customer?.fullName ?? null,
      });

      await load();
    } catch (statusError) {
      logger.error('Workshop group status update failed', statusError);
      setError('Toplu durum guncellenemedi.');
    } finally {
      setUpdatingId(null);
    }
  }

  async function shareJobProductionForm(group: WorkshopJobGroup) {
    if (!rates || group.designs.length === 0) {
      setError('Toplu imalat PDF icin bu ise bagli tasarim olmali.');
      return;
    }

    setUpdatingId(group.id);
    setError(null);
    try {
      await shareJobProductionPdf({
        jobName: group.title,
        customerName: group.customer?.fullName ?? '',
        customerPhone: group.customer?.phone ?? '',
        designs: group.designs,
        rates,
        stockItems,
        showPrices,
      });
    } catch (pdfError) {
      logger.error('Workshop job production PDF share failed', pdfError);
      setError('Toplu imalat PDF paylasilamadi.');
    } finally {
      setUpdatingId(null);
    }
  }

  if (isLoading) {
    return (
      <AppScreen centered>
        <ActivityIndicator color={colors.primary} />
      </AppScreen>
    );
  }

  return (
    <AppScreen scroll={false}>
      <AppHeader
        title="Atolye"
        subtitle="Onaylanan, uretimdeki ve montajdaki isler"
        rightAction={<AppButton label="Geri" variant="ghost" size="small" onPress={() => navigateBackOrReplace()} />}
      />
      <TextInput
        accessibilityLabel="Atolye ara"
        onChangeText={setSearch}
        placeholder="Musteri, is veya tasarim ara"
        placeholderTextColor={colors.textSecondary}
        style={styles.searchInput}
        value={search}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <FlatList
        data={jobGroups}
        keyExtractor={(group) => group.id}
        contentContainerStyle={jobGroups.length === 0 ? styles.emptyList : styles.list}
        ListHeaderComponent={
          <View style={styles.headerContent}>
            <View style={styles.summaryGrid}>
              <SummaryBox label="Onay" value={grouped.approved.length} />
              <SummaryBox label="Kesim" value={grouped.production.length} />
              <SummaryBox label="Montaj" value={grouped.installation.length} />
              <SummaryBox label="Bitti" value={grouped.done.length} />
            </View>
            <View style={styles.filterRow}>
              {workshopFilterOptions.map((option) => (
                <AppButton
                  key={option.value}
                  label={option.label}
                  size="small"
                  variant={statusFilter === option.value ? 'primary' : 'secondary'}
                  onPress={() => setStatusFilter(option.value)}
                  style={styles.filterButton}
                />
              ))}
            </View>
            <AppButton
              label="Yeni Tasarim"
              variant="secondary"
              onPress={() => router.push(routes.newDesign)}
              style={styles.newDesignButton}
            />
          </View>
        }
        renderItem={({ item }) => (
          <WorkshopJobCard
            group={item}
            stockItems={stockItems}
            rates={rates}
            showPrices={showPrices}
            updatingId={updatingId}
            onOpenJob={() => {
              if (item.job) {
                router.push(routes.jobDetails(item.job.id));
                return;
              }
              const firstDesign = item.designs[0];
              if (firstDesign) {
                router.push(routes.designEditor(firstDesign.id));
              }
            }}
            onShareJobPdf={() => void shareJobProductionForm(item)}
            onAdvanceGroup={(status) => void updateGroupStatus(item, status)}
          />
        )}
        ListEmptyComponent={
          <EmptyState
            title="Atolyede is yok"
            description="Teklif kabul edilince veya tasarim durumu Onay/Uretim/Montaj/Bitti olunca burada gorunur."
            action={<AppButton label="Yeni Tasarim" onPress={() => router.push(routes.newDesign)} />}
          />
        }
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={7}
        removeClippedSubviews={Platform.OS === 'android'}
      />
    </AppScreen>
  );
}

function getNextJobStatus(designs: DesignProject[]): JobStatus {
  if (designs.length === 0) {
    return 'draft';
  }

  if (designs.every((design) => design.jobStatus === 'done')) {
    return 'done';
  }

  if (designs.some((design) => design.jobStatus === 'installation')) {
    return 'installation';
  }

  if (designs.some((design) => design.jobStatus === 'production')) {
    return 'production';
  }

  if (designs.some((design) => design.jobStatus === 'approved')) {
    return 'approved';
  }

  if (designs.some((design) => design.jobStatus === 'quoted')) {
    return 'quoted';
  }

  return 'draft';
}
function SummaryBox({ label, value }: { label: string; value: number }) {
  return (
    <AppCard style={styles.summaryBox}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={styles.summaryValue}>{value}</Text>
    </AppCard>
  );
}

function WorkshopJobCard({
  group,
  stockItems,
  rates,
  showPrices,
  updatingId,
  onOpenJob,
  onShareJobPdf,
  onAdvanceGroup,
}: {
  group: WorkshopJobGroup;
  stockItems: StockItem[];
  rates: PriceEstimateRates | null;
  showPrices: boolean;
  updatingId: string | null;
  onOpenJob: () => void;
  onShareJobPdf: () => void;
  onAdvanceGroup: (status: JobStatus) => void;
}) {
  const totalQuantity = group.designs.reduce((sum, design) => sum + design.quantity, 0);
  const totalPrice = showPrices && rates
    ? group.designs.reduce((sum, design) => sum + calculateDesignPriceEstimate(design, rates).total, 0)
    : 0;
  const missingNeedCount = rates
    ? group.designs.flatMap((design) =>
        calculateDesignStockNeeds(design, stockItems, rates).filter((need) => need.status === 'missing'),
      ).length
    : 0;
  const statusSummary = buildGroupStatusSummary(group.designs);
  const stageStatus = getGroupStageStatus(group.designs);
  const paymentStatus = getPaymentStatusLabel(group.paymentPlan, group.quote);
  const nextStatus = getGroupNextStatus(group.designs);
  const firstDesign = group.designs[0] ?? null;
  const needsProductionOrder = Boolean(group.job && group.productionOrderCount === 0);

  return (
    <AppCard style={styles.jobGroupCard} onPress={onOpenJob}>
      <View style={styles.cardHeader}>
        <View style={styles.titleColumn}>
          <Text style={styles.groupTitle}>{group.title}</Text>
          <Text style={styles.caption}>
            {group.customer?.fullName ?? 'Musterisiz'} - {group.designs.length} tasarim - {totalQuantity} adet
          </Text>
        </View>
        <View style={[styles.badge, styles.paymentBadge]}>
          <Text style={styles.paymentBadgeText}>{paymentStatus}</Text>
        </View>
      </View>
      {needsProductionOrder ? (
        <View style={styles.warningBox}>
          <Text style={styles.warningTitle}>Uretim emri yok</Text>
          <Text style={styles.warningText}>Bu is atolyede gorunuyor ama kesim PDF/recete icin uretim emri henuz olusturulmamis.</Text>
        </View>
      ) : null}
      <Text style={styles.caption}>{statusSummary}</Text>
      <WorkshopStageRow status={stageStatus} />
      <Text numberOfLines={2} style={styles.designNames}>
        {group.designs.slice(0, 3).map((design) => design.name).join(', ')}
        {group.designs.length > 3 ? ` +${group.designs.length - 3}` : ''}
      </Text>
      <Info
        label="Toplu stok"
        value={missingNeedCount > 0 ? `${missingNeedCount} eksik kalem` : 'Yeterli gorunuyor'}
      />
      {showPrices ? <Info label="Toplam ücret" value={formatCurrency(totalPrice)} /> : null}
      <View style={styles.actions}>
        <AppButton
          label={group.job ? 'Detay' : 'Tasarim'}
          variant="secondary"
          size="medium"
          disabled={!group.job && !firstDesign}
          onPress={onOpenJob}
          style={styles.actionButton}
        />
        <AppButton
          label="PDF"
          size="medium"
          disabled={updatingId === group.id}
          loading={updatingId === group.id}
          onPress={onShareJobPdf}
          style={styles.actionButton}
        />
        <AppButton
          label={nextStatus.status === 'production' ? 'Kesime Al' : nextStatus.label}
          size="medium"
          variant={nextStatus.status === null ? 'secondary' : 'primary'}
          disabled={nextStatus.status === null || updatingId === group.id}
          onPress={() => (nextStatus.status ? onAdvanceGroup(nextStatus.status) : undefined)}
          style={styles.actionButton}
        />
      </View>
    </AppCard>
  );
}

/*
function WorkshopDesignCard({
  design,
  stockItems,
  rates,
  showPrices,
  isUpdating,
  onOpen,
  onShareProductionPdf,
  onProduction,
  onInstallation,
  onDone,
}: {
  design: DesignProject;
  stockItems: StockItem[];
  rates: PriceEstimateRates | null;
  showPrices: boolean;
  isUpdating: boolean;
  onOpen: () => void;
  onShareProductionPdf: () => void;
  onProduction: () => void;
  onInstallation: () => void;
  onDone: () => void;
}) {
  const needs = rates ? calculateDesignStockNeeds(design, stockItems, rates) : [];
  const missingNeeds = needs.filter((need) => need.status === 'missing');
  const designPrice = showPrices && rates ? calculateDesignPriceEstimate(design, rates).total : 0;

  return (
    <View style={styles.designSubCard}>
      <View style={styles.cardHeader}>
        <View style={styles.titleColumn}>
          <Text style={styles.title}>{design.name}</Text>
          <Text style={styles.caption}>
            {design.width} x {design.height} mm - {design.quantity} adet
          </Text>
        </View>
        <View style={[styles.badge, getStatusStyle(design.jobStatus)]}>
          <Text style={styles.badgeText}>{jobStatusLabels[design.jobStatus]}</Text>
        </View>
      </View>
      <Info label="Musteri/Is" value={design.jobName ?? 'Belirtilmedi'} />
      {showPrices ? <Info label="Tasarım tutarı" value={formatCurrency(designPrice)} /> : null}
      <Info
        label="Stok"
        value={missingNeeds.length > 0 ? `${missingNeeds.length} eksik kalem` : 'Yeterli gorunuyor'}
      />
      <WorkshopProductionRecipeCard design={design} />
      {needs.slice(0, 4).map((need) => (
        <View key={need.id} style={styles.needRow}>
          <Text style={styles.needLabel}>{need.label}</Text>
          <Text style={styles.needValue}>
            {need.requiredQuantity.toLocaleString('tr-TR', { maximumFractionDigits: 2 })}{' '}
            {stockUnitLabels[need.unit]}
          </Text>
        </View>
      ))}
      <View style={styles.actions}>
        <AppButton label="Tasarim" variant="secondary" size="medium" onPress={onOpen} style={styles.actionButton} />
        <AppButton
          label="Imalat PDF"
          variant="secondary"
          size="medium"
          disabled={isUpdating}
          onPress={onShareProductionPdf}
          style={styles.actionButton}
        />
      </View>
      <View style={styles.actions}>
        <AppButton
          label="Uretime Al"
          size="medium"
          disabled={isUpdating || design.jobStatus === 'production'}
          loading={isUpdating}
          onPress={onProduction}
          style={styles.actionButton}
        />
      </View>
      <View style={styles.actions}>
        <AppButton
          label="Montaja Al"
          variant="secondary"
          size="medium"
          disabled={isUpdating || design.jobStatus === 'installation'}
          onPress={onInstallation}
          style={styles.actionButton}
        />
        <AppButton
          label="Bitti"
          variant="secondary"
          size="medium"
          disabled={isUpdating}
          onPress={onDone}
          style={styles.actionButton}
        />
      </View>
    </View>
  );
}

*/
function buildWorkshopJobGroups(
  designs: DesignProject[],
  jobs: JobProject[],
  customers: Customer[],
  quotes: Quote[],
  paymentPlans: PaymentPlan[],
  productionOrders: ProductionOrder[],
): WorkshopJobGroup[] {
  const jobById = new Map(jobs.map((job) => [job.id, job]));
  const customerById = new Map(customers.map((customer) => [customer.id, customer]));
  const paymentPlanByQuoteId = new Map(paymentPlans.map((paymentPlan) => [paymentPlan.quoteId, paymentPlan]));
  const productionOrderCountByJobId = productionOrders.reduce((counts, order) => {
    counts.set(order.jobId, (counts.get(order.jobId) ?? 0) + 1);
    return counts;
  }, new Map<string, number>());
  const groups = new Map<string, WorkshopJobGroup>();

  designs.forEach((design) => {
    const job = design.jobId ? jobById.get(design.jobId) ?? null : null;
    const customer = job?.customerId ? customerById.get(job.customerId) ?? null : null;
    const quote = findQuoteForWorkshopGroup(quotes, job?.id ?? null, design.id);
    const paymentPlan = quote ? paymentPlanByQuoteId.get(quote.id) ?? null : null;
    const groupId = job?.id ?? `single:${design.id}`;
    const existing = groups.get(groupId);

    if (existing) {
      existing.designs.push(design);
      if (!existing.quote && quote) {
        existing.quote = quote;
        existing.paymentPlan = paymentPlan;
      }
      existing.productionOrderCount = Math.max(existing.productionOrderCount, job ? productionOrderCountByJobId.get(job.id) ?? 0 : 0);
      return;
    }

    groups.set(groupId, {
      id: groupId,
      title: job?.name ?? design.jobName ?? design.name,
      job,
      customer,
      quote,
      paymentPlan,
      productionOrderCount: job ? productionOrderCountByJobId.get(job.id) ?? 0 : 0,
      designs: [design],
    });
  });

  return Array.from(groups.values()).sort(
    (first, second) =>
      getWorkshopGroupPriority(second) - getWorkshopGroupPriority(first) ||
      getWorkshopGroupUpdatedAt(second).localeCompare(getWorkshopGroupUpdatedAt(first)) ||
      second.designs.length - first.designs.length,
  );
}

function getWorkshopGroupPriority(group: WorkshopJobGroup): number {
  if (group.designs.some((design) => design.jobStatus === 'production')) {
    return 4;
  }
  if (group.designs.some((design) => design.jobStatus === 'installation')) {
    return 3;
  }
  if (group.productionOrderCount === 0) {
    return 2;
  }
  if (group.designs.some((design) => design.jobStatus === 'approved')) {
    return 1;
  }
  return 0;
}

function getWorkshopGroupUpdatedAt(group: WorkshopJobGroup): string {
  return group.designs.reduce(
    (latest, design) => (design.updatedAt > latest ? design.updatedAt : latest),
    group.job?.updatedAt ?? '',
  );
}

function matchesWorkshopStatusFilter(design: DesignProject, filter: WorkshopStatusFilter): boolean {
  if (filter === 'active') {
    return design.jobStatus !== 'done';
  }

  return design.jobStatus === filter;
}

function findQuoteForWorkshopGroup(quotes: Quote[], jobId: string | null, designId: string): Quote | null {
  return (
    quotes.find(
      (quote) =>
        (jobId ? quote.jobId === jobId : false) ||
        quote.designId === designId ||
        quote.items.some((item) => item.designId === designId),
    ) ?? null
  );
}

function getPaymentStatusLabel(paymentPlan: PaymentPlan | null, quote: Quote | null): string {
  if (!quote) {
    return 'Teklif yok';
  }

  if (!paymentPlan) {
    return 'Plan yok';
  }

  if (paymentPlan.remainingAmount <= 0) {
    return 'Ödendi';
  }

  if (paymentPlan.paidNowAmount > 0) {
    return 'Kısmi ödendi';
  }

  return 'Planlandı';
}

function buildGroupStatusSummary(designs: DesignProject[]): string {
  const counts = designs.reduce(
    (totals, design) => ({
      approved: totals.approved + (design.jobStatus === 'approved' ? 1 : 0),
      production: totals.production + (design.jobStatus === 'production' ? 1 : 0),
      installation: totals.installation + (design.jobStatus === 'installation' ? 1 : 0),
      done: totals.done + (design.jobStatus === 'done' ? 1 : 0),
    }),
    { approved: 0, production: 0, installation: 0, done: 0 },
  );

  return [
    counts.approved ? `${counts.approved} başlamadı` : null,
    counts.production ? `${counts.production} kesimde` : null,
    counts.installation ? `${counts.installation} montajda` : null,
    counts.done ? `${counts.done} bitti` : null,
  ].filter(Boolean).join(' / ');
}

function getGroupStageStatus(designs: DesignProject[]): JobStatus {
  if (designs.length === 0) {
    return 'approved';
  }

  if (designs.every((design) => design.jobStatus === 'done')) {
    return 'done';
  }

  if (designs.some((design) => design.jobStatus === 'installation')) {
    return 'installation';
  }

  if (designs.some((design) => design.jobStatus === 'production')) {
    return 'production';
  }

  return 'approved';
}

function getGroupNextStatus(designs: DesignProject[]): { label: string; status: JobStatus | null } {
  if (designs.every((design) => design.jobStatus === 'done')) {
    return { label: 'Bitti', status: null };
  }

  if (designs.some((design) => design.jobStatus === 'installation')) {
    return { label: 'Bitir', status: 'done' };
  }

  if (designs.some((design) => design.jobStatus === 'production')) {
    return { label: 'Montaja Al', status: 'installation' };
  }

  return { label: 'Kesime Al', status: 'production' };
}

function WorkshopStageRow({ status }: { status: JobStatus }) {
  const stages: { status: JobStatus; label: string }[] = [
    { status: 'approved', label: 'Onay' },
    { status: 'production', label: 'Kesim' },
    { status: 'installation', label: 'Montaj' },
    { status: 'done', label: 'Bitti' },
  ];
  const activeIndex = stages.findIndex((stage) => stage.status === status);

  return (
    <View style={styles.stageRow}>
      {stages.map((stage, index) => {
        const isComplete = index < activeIndex;
        const isActive = index === activeIndex;

        return (
          <View key={stage.status} style={styles.stageItem}>
            <View style={[styles.stageDot, isComplete || isActive ? styles.stageDotActive : null]} />
            <Text style={[styles.stageLabel, isActive ? styles.stageLabelActive : null]}>{stage.label}</Text>
          </View>
        );
      })}
    </View>
  );
}

function filterWorkshopDesigns(
  designs: DesignProject[],
  jobs: JobProject[],
  customers: Customer[],
  search: string,
): DesignProject[] {
  const query = search.trim().toLocaleLowerCase('tr-TR');
  if (!query) {
    return designs;
  }

  const jobById = new Map(jobs.map((job) => [job.id, job]));
  const customerById = new Map(customers.map((customer) => [customer.id, customer]));

  return designs.filter((design) => {
    const job = design.jobId ? jobById.get(design.jobId) : null;
    const customer = job?.customerId ? customerById.get(job.customerId) : null;
    const haystack = [
      design.name,
      design.jobName,
      job?.name,
      customer?.fullName,
      customer?.phone,
      jobStatusLabels[design.jobStatus],
    ]
      .filter(Boolean)
      .join(' ')
      .toLocaleLowerCase('tr-TR');

    return haystack.includes(query);
  });
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

function formatCurrency(value: number): string {
  return `${Math.round(value).toLocaleString('tr-TR')} TL`;
}

const styles = StyleSheet.create({
  emptyList: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  list: {
    gap: spacing.md,
    paddingBottom: spacing.xxl,
  },
  headerContent: {
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  searchInput: {
    ...typography.body,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    color: colors.textPrimary,
    marginBottom: spacing.sm,
    minHeight: controlSizes.medium,
    paddingHorizontal: spacing.sm,
  },
  summaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  filterButton: {
    minHeight: controlSizes.small,
  },
  summaryBox: {
    gap: spacing.xs,
    padding: spacing.sm,
    width: '48%',
  },
  newDesignButton: {
    minHeight: controlSizes.medium,
  },
  summaryLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  summaryValue: {
    ...typography.heading,
    color: colors.textPrimary,
    fontSize: 22,
    lineHeight: 28,
  },
  card: {
    gap: spacing.sm,
  },
  jobGroupCard: {
    gap: spacing.sm,
  },
  designList: {
    gap: spacing.sm,
  },
  designSubCard: {
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    gap: spacing.sm,
    padding: spacing.sm,
  },
  cardHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.md,
    justifyContent: 'space-between',
  },
  titleColumn: {
    flex: 1,
    gap: spacing.xs,
  },
  title: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  groupTitle: {
    ...typography.heading,
    color: colors.textPrimary,
    fontSize: 18,
    lineHeight: 24,
  },
  caption: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  designNames: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  badge: {
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  badgeApproved: {
    backgroundColor: colors.primary,
  },
  badgeProduction: {
    backgroundColor: colors.warning,
  },
  badgeInstallation: {
    backgroundColor: colors.success,
  },
  badgeDone: {
    backgroundColor: colors.textSecondary,
  },
  badgeText: {
    ...typography.caption,
    color: colors.surface,
    fontWeight: '700',
  },
  paymentBadge: {
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderWidth: 1,
    maxWidth: 128,
  },
  paymentBadgeText: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '800',
    textAlign: 'center',
  },
  warningBox: {
    backgroundColor: '#FFF8E8',
    borderColor: colors.warning,
    borderRadius: radius.sm,
    borderWidth: 1,
    gap: spacing.xs,
    padding: spacing.sm,
  },
  warningTitle: {
    ...typography.caption,
    color: colors.warning,
    fontWeight: '800',
  },
  warningText: {
    ...typography.caption,
    color: colors.textPrimary,
  },
  stageRow: {
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.xs,
    padding: spacing.xs,
  },
  stageItem: {
    alignItems: 'center',
    flex: 1,
    gap: spacing.xs,
  },
  stageDot: {
    backgroundColor: colors.border,
    borderRadius: radius.full,
    height: 8,
    width: 8,
  },
  stageDotActive: {
    backgroundColor: colors.primary,
  },
  stageLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '700',
    textAlign: 'center',
  },
  stageLabelActive: {
    color: colors.primary,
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
    flex: 1,
    fontWeight: '700',
    textAlign: 'right',
  },
  needRow: {
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'space-between',
    padding: spacing.sm,
  },
  needLabel: {
    ...typography.caption,
    color: colors.textPrimary,
    flex: 1,
    fontWeight: '700',
  },
  needValue: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '700',
    textAlign: 'right',
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  actionButton: {
    flex: 1,
    minHeight: controlSizes.medium,
  },
  error: {
    ...typography.caption,
    color: colors.error,
    marginBottom: spacing.sm,
  },
});
