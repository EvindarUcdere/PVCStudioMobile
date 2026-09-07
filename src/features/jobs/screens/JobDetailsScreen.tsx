import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';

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
import { calculateDesignPriceEstimate, PriceEstimateRates } from '../../../domain/designs/pricing/calculateDesignPriceEstimate';
import { calculateDesignStockNeeds } from '../../../domain/inventory/calculateDesignStockNeeds';
import { StockItem, stockUnitLabels } from '../../../domain/inventory/entities/StockItem';
import { InventoryRemnant, StockAvailabilityResult, StockMovement } from '../../../domain/inventory/realInventory';
import {
  canReserveProductionStock,
  getReservableStockRows,
  getStockAvailabilityLabel,
} from '../../../domain/inventory/productionStockWorkflow';
import { JobProject } from '../../../domain/jobs/entities/JobProject';
import { PaymentInstallment, PaymentPlan } from '../../../domain/payments/entities/PaymentPlan';
import { needsNewJobProductionRevision } from '../../../domain/production-orders/buildProductionSnapshot';
import { ProductionOrder } from '../../../domain/production-orders/entities/ProductionOrder';
import { Quote } from '../../../domain/quotes/entities/Quote';
import { recordActivity } from '../../../services/activityLogService';
import { getActiveCompanyId } from '../../../services/firebase/companyWorkspaceService';
import { backupDesignToCloud, backupJobToCloud } from '../../../services/firebase/fullSyncService';
import {
  applyInventoryMovement,
  listStockMovements,
  saveInventoryRemnant,
} from '../../../services/firebase/inventoryCloudService';
import {
  createProductionOrderFromJob,
  listProductionOrdersForJob,
} from '../../../services/firebase/productionOrderCloudService';
import { logger } from '../../../services/logger';
import { controlSizes, colors, radius, spacing, typography } from '../../../theme';
import { useCurrentUserAccess } from '../../access/useCurrentUserAccess';
import { preparePdfDataForDesign, PreparedPdfData } from '../../quotes/services/pdfDataPreparationService';
import { navigateBackOrReplace } from '../../../navigation/safeNavigation';
import {
  shareJobProductionPdf,
  shareJobProfileCutListPdf,
  shareJobPositionsAndProfileCutListPdf,
  shareProductionOrderPositionsAndProfileCutListPdf,
  shareProductionOrderProfileCutListPdf,
  shareProductionOrderSnapshotPdf,
} from '../../quotes/services/pdfService';

type MaterialTotal = {
  key: string;
  label: string;
  requiredQuantity: number;
  availableQuantity: number;
  unit: StockItem['unit'];
};

export function JobDetailsScreen() {
  const access = useCurrentUserAccess();
  const { jobId } = useLocalSearchParams<{ jobId: string }>();
  const [job, setJob] = useState<JobProject | null>(null);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [designs, setDesigns] = useState<DesignProject[]>([]);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [paymentPlan, setPaymentPlan] = useState<PaymentPlan | null>(null);
  const [paymentInstallments, setPaymentInstallments] = useState<PaymentInstallment[]>([]);
  const [stockItems, setStockItems] = useState<StockItem[]>([]);
  const [rates, setRates] = useState<PriceEstimateRates | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSharingPdf, setIsSharingPdf] = useState(false);
  const [isSendingWorkshop, setIsSendingWorkshop] = useState(false);
  const [isCheckingProductionStock, setIsCheckingProductionStock] = useState(false);
  const [isReservingStock, setIsReservingStock] = useState(false);
  const [isConsumingStock, setIsConsumingStock] = useState(false);
  const [isReleasingStock, setIsReleasingStock] = useState(false);
  const [productionStockRows, setProductionStockRows] = useState<StockAvailabilityResult[]>([]);
  const [productionRemnants, setProductionRemnants] = useState<InventoryRemnant[]>([]);
  const [productionStockMessage, setProductionStockMessage] = useState<string | null>(null);
  const [productionSafetyIssues, setProductionSafetyIssues] = useState<string[]>([]);
  const [productionSafetyBlocked, setProductionSafetyBlocked] = useState(false);
  const [productionOrders, setProductionOrders] = useState<ProductionOrder[]>([]);
  const [isCreatingProductionOrder, setIsCreatingProductionOrder] = useState(false);
  const [realStockMovements, setRealStockMovements] = useState<StockMovement[]>([]);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let isActive = true;

      async function load() {
        if (!jobId) {
          setIsLoading(false);
          return;
        }

        setIsLoading(true);
        setError(null);
        try {
          const jobRepository = await createJobRepository();
          const designRepository = await createDesignRepository();
          const quoteRepository = await createQuoteRepository();
          const paymentRepository = await createPaymentRepository();
          const stockRepository = await createStockRepository();
          const customerRepository = await createCustomerRepository();
          const loadedJob = await jobRepository.getById(jobId);

          if (!loadedJob) {
            if (isActive) {
              setJob(null);
              setIsLoading(false);
            }
            return;
          }

          const [loadedDesigns, loadedQuotes, loadedStockItems, loadedRates, loadedCustomer, companyId] = await Promise.all([
            designRepository.list({ jobId, limit: 500 }),
            quoteRepository.list({ jobId, limit: 1 }),
            stockRepository.list({ includeInactive: false, limit: 500 }),
            getPricingSettings(),
            loadedJob.customerId ? customerRepository.getById(loadedJob.customerId) : Promise.resolve(null),
            getActiveCompanyId(),
          ]);
          const [movements, orders] = companyId
            ? await Promise.all([listStockMovements(companyId), listProductionOrdersForJob(companyId, loadedJob.id)])
            : [[], []];
          const loadedQuote = loadedQuotes[0] ?? null;
          const loadedPaymentPlan = loadedQuote ? await paymentRepository.getPlanByQuoteId(loadedQuote.id) : null;
          const loadedInstallments = loadedPaymentPlan
            ? await paymentRepository.listInstallmentsByPlan(loadedPaymentPlan.id)
            : [];

          if (isActive) {
            setJob(loadedJob);
            setDesigns(loadedDesigns);
            setQuote(loadedQuote);
            setPaymentPlan(loadedPaymentPlan);
            setPaymentInstallments(loadedInstallments);
            setStockItems(loadedStockItems);
            setRates(loadedRates);
            setCustomer(loadedCustomer);
            setProductionOrders(orders);
            setRealStockMovements(movements.filter((movement) => isJobMovement(movement, jobId, orders)));
          }
        } catch (loadError) {
          logger.error('Job details load failed', loadError);
          if (isActive) {
            setError('İş detayları yüklenemedi.');
          }
        } finally {
          if (isActive) {
            setIsLoading(false);
          }
        }
      }

      void load();

      return () => {
        isActive = false;
      };
    }, [jobId]),
  );

  const total = useMemo(
    () => designs.reduce((sum, design) => sum + (rates ? calculateDesignPriceEstimate(design, rates).total : 0), 0),
    [designs, rates],
  );
  const materialTotals = useMemo(
    () => (rates ? calculateJobMaterialTotals(designs, stockItems, rates) : []),
    [designs, rates, stockItems],
  );
  const quoteTotal = quote?.total ?? total;
  const paidAmount = useMemo(() => calculatePaidAmount(paymentPlan, paymentInstallments), [
    paymentInstallments,
    paymentPlan,
  ]);
  const remainingAmount = Math.max(0, quoteTotal - paidAmount);
  const nextDueInstallment = paymentInstallments
    .filter((installment) => installment.status === 'pending')
    .sort((first, second) => first.dueDate.localeCompare(second.dueDate))[0];
  const canReserveCurrentProductionStock = useMemo(
    () => canReserveProductionStock(productionStockRows, { canCreateProductionPdf: true }),
    [productionStockRows],
  );
  const reservableRows = useMemo(() => getReservableStockRows(productionStockRows), [productionStockRows]);
  const trackedProductionRows = useMemo(
    () => productionStockRows.filter((row) => row.inventoryItem && row.requirement.trackingPolicy === 'TRACKED'),
    [productionStockRows],
  );
  const currentProductionOrderId = productionOrders[0]?.id ?? null;
  const productionOrderSafety = useMemo(() => summarizeJobProductionSafety(productionOrders), [productionOrders]);
  const showPrices = !access.isLoading && access.has('VIEW_PRICES');
  const stockSafetyLabel =
    productionStockRows.length === 0 && !productionStockMessage
      ? 'Kontrol bekliyor'
      : productionSafetyBlocked
        ? 'UYARI'
        : 'SAFE';

  async function shareJobPdf() {
    if (!job || !rates || designs.length === 0 || isSharingPdf) {
      setError('Toplu imalat PDF için bu işe bağlı en az bir tasarım olmalı.');
      return;
    }

    setIsSharingPdf(true);
    setError(null);
    try {
      if (productionOrders.length > 0) {
        for (const order of productionOrders) {
          await shareProductionOrderSnapshotPdf(order, {
            jobName: job.name,
            customerName: customer?.fullName ?? '',
            customerPhone: customer?.phone ?? '',
            customerAddress: customer?.address ?? '',
            accountTitle: customer?.fullName ?? '',
            quoteTotal: showPrices ? quoteTotal : null,
            showPrices,
          });
        }
        return;
      }

      Alert.alert(
        'Legacy imalat PDF',
        'Bu iste ProductionOrder snapshot yok. PDF canli tasarim verisinden taslak olarak olusturulacak.',
      );
      await shareJobProductionPdf({
        jobName: job.name,
        customerName: customer?.fullName ?? '',
        customerPhone: customer?.phone ?? '',
        designs,
        rates,
        stockItems,
        showPrices,
      });
    } catch (pdfError) {
      logger.error('Job production PDF share failed', pdfError);
      setError('Toplu imalat PDF paylaşılamadı.');
    } finally {
      setIsSharingPdf(false);
    }
  }

  async function shareJobCutListPdf() {
    if (!job || isSharingPdf || (productionOrders.length === 0 && (!rates || designs.length === 0))) {
      setError('Profil kesim PDF icin bu ise bagli en az bir tasarim olmali.');
      return;
    }

    setIsSharingPdf(true);
    setError(null);
    try {
      if (productionOrders.length > 0) {
        for (const order of productionOrders) {
          await shareProductionOrderProfileCutListPdf(order, {
            jobName: job.name,
            customerName: customer?.fullName ?? '',
            customerPhone: customer?.phone ?? '',
            customerAddress: customer?.address ?? '',
            accountTitle: customer?.fullName ?? '',
            quoteTotal: showPrices ? quoteTotal : null,
            showPrices,
          });
        }
        return;
      }

      Alert.alert(
        'Legacy profil kesim PDF',
        'Bu iste ProductionOrder snapshot yok. PDF canli tasarim verisinden taslak olarak olusturulacak.',
      );
      await shareJobProfileCutListPdf({
        jobName: job.name,
        customerName: customer?.fullName ?? '',
        customerPhone: customer?.phone ?? '',
        designs,
        rates: rates!,
        stockItems,
        showPrices,
      });
    } catch (pdfError) {
      logger.error('Job profile cut list PDF share failed', pdfError);
      setError('Profil kesim PDF paylasilamadi.');
    } finally {
      setIsSharingPdf(false);
    }
  }

  async function sharePositionsAndProfileCutListPdf() {
    if (!job || isSharingPdf || (productionOrders.length === 0 && (!rates || designs.length === 0))) {
      setError('Pozlar ve profil kesim PDF icin bu ise bagli en az bir tasarim olmali.');
      return;
    }

    setIsSharingPdf(true);
    setError(null);
    try {
      if (productionOrders.length > 0) {
        for (const order of productionOrders) {
          await shareProductionOrderPositionsAndProfileCutListPdf(order, {
            jobName: job.name,
            customerName: customer?.fullName ?? '',
            customerPhone: customer?.phone ?? '',
            customerAddress: customer?.address ?? '',
            accountTitle: customer?.fullName ?? '',
            quoteTotal: showPrices ? quoteTotal : null,
            showPrices,
          });
        }
        return;
      }

      Alert.alert(
        'Legacy poz/kesim PDF',
        'Bu iste ProductionOrder snapshot yok. PDF canli tasarim verisinden taslak olarak olusturulacak.',
      );
      await shareJobPositionsAndProfileCutListPdf({
        jobName: job.name,
        customerName: customer?.fullName ?? '',
        customerPhone: customer?.phone ?? '',
        customerAddress: customer?.address ?? '',
        accountTitle: customer?.fullName ?? '',
        quoteTotal: showPrices ? quoteTotal : null,
        showPrices,
        designs,
        rates: rates!,
        stockItems,
      });
    } catch (pdfError) {
      logger.error('Positions and profile cut list PDF share failed', pdfError);
      setError('Pozlar ve profil kesim PDF paylasilamadi.');
    } finally {
      setIsSharingPdf(false);
    }
  }

  async function sendJobToWorkshop() {
    if (!job || designs.length === 0 || isSendingWorkshop) {
      setError('Atolyeye gondermek icin bu ise bagli en az bir tasarim olmali.');
      return;
    }

    setIsSendingWorkshop(true);
    setError(null);
    try {
      const designRepository = await createDesignRepository();
      const jobRepository = await createJobRepository();
      const quoteRepository = await createQuoteRepository();
      const nextDesigns: DesignProject[] = [];

      for (const design of designs) {
        const nextStatus = getWorkshopReadyStatus(design.jobStatus);
        const updatedDesign =
          nextStatus === design.jobStatus
            ? design
            : await designRepository.update({ ...design, jobStatus: nextStatus });
        nextDesigns.push(updatedDesign);

        if (updatedDesign !== design) {
          void backupDesignToCloud(updatedDesign);
        }
      }

      const updatedJob = await jobRepository.updateStatus(job.id, 'approved');
      void backupJobToCloud(updatedJob);
      if (quote && quote.status !== 'accepted') {
        const acceptedQuote = await quoteRepository.updateStatus(quote.id, 'accepted');
        setQuote(acceptedQuote);
      }
      void recordActivity({
        type: 'workshop_status_changed',
        title: `${job.name} toplu olarak atolyeye gonderildi`,
        description: `${nextDesigns.length} tasarim tek is olarak Onay adimina alindi.`,
        entityType: 'job',
        entityId: job.id,
        customerName: customer?.fullName ?? null,
      });

      setDesigns(nextDesigns);
      setJob(updatedJob);
    } catch (sendError) {
      logger.error('Job send to workshop failed', sendError);
      setError('Is toplu olarak atolyeye gonderilemedi.');
    } finally {
      setIsSendingWorkshop(false);
    }
  }

  async function createProductionOrders() {
    if (!job || designs.length === 0 || isCreatingProductionOrder) {
      setError('Uretim emri icin bu ise bagli en az bir tasarim olmali.');
      return;
    }

    if (!access.has('MANAGE_PRODUCTION')) {
      setError('Bu rolde uretim emri olusturma yetkisi yok. Tam Yetkili veya Atolye roluyle giris yapin.');
      return;
    }

    setIsCreatingProductionOrder(true);
    setError(null);
    try {
      const companyId = await getActiveCompanyId();
      if (!companyId) {
        setError('Aktif firma bulunamadi. Uretim emri olusturulamadi.');
        return;
      }

      const created = await createProductionOrderFromJob({
        companyId,
        job,
        designs,
        quote,
      });

      const refreshed = await listProductionOrdersForJob(companyId, job.id);
      setProductionOrders(refreshed);
      setProductionStockMessage(
        created
          ? created.status === 'DRAFT'
            ? `1 taslak üretim emri / ${created.positions.length} poz uyarılarla oluşturuldu.`
            : `1 üretim emri / ${created.positions.length} poz snapshot olarak oluşturuldu.`
          : 'Üretim emri oluşturulamadı.',
      );
      if (!created) {
        setError('Uretim emri olusturulamadi. Yetki veya uretim kurallarini kontrol edin.');
      }
    } catch (createError) {
      logger.error('Production order create from job failed', createError);
      setError('Üretim emri oluşturulamadı. Firma yetkisi, internet ve iş tasarımlarını kontrol edin.');
    } finally {
      setIsCreatingProductionOrder(false);
    }
  }

  async function shareProductionOrderPdf(order: ProductionOrder) {
    if (isSharingPdf) {
      return;
    }

    setIsSharingPdf(true);
    setError(null);
    try {
      await shareProductionOrderSnapshotPdf(order, {
        jobName: job?.name ?? '',
        customerName: customer?.fullName ?? '',
        customerPhone: customer?.phone ?? '',
        customerAddress: customer?.address ?? '',
        accountTitle: customer?.fullName ?? '',
        quoteTotal: showPrices ? quoteTotal : null,
        showPrices,
      });
    } catch (pdfError) {
      logger.error('Production order snapshot PDF share failed', pdfError);
      setError('Uretim emri PDF paylasilamadi.');
    } finally {
      setIsSharingPdf(false);
    }
  }

  async function checkProductionStock() {
    if (designs.length === 0 || isCheckingProductionStock) {
      setProductionStockMessage('Stok kontrolu icin bu ise bagli en az bir tasarim olmali.');
      return;
    }

    setIsCheckingProductionStock(true);
    setError(null);
    setProductionStockMessage(null);
    setProductionSafetyIssues([]);
    try {
      const companyId = await getActiveCompanyId();
      const prepared = await Promise.all(designs.map((design) => preparePdfDataForDesign(design)));
      const rows = aggregateProductionStockRows(
        prepared.flatMap((item) => item?.workshopPdfData.stockAvailability ?? []),
      );
      const remnants = companyId && job ? buildProductionRemnants(companyId, job.id, prepared) : [];
      const blocked = prepared.some((item) => item?.workshopPdfData.productionSafety?.canCreateProductionPdf === false);
      const issues = prepared.flatMap((item) =>
        item?.workshopPdfData.productionSafety?.issues.map((issue) => issue.message) ?? [],
      );

      setProductionStockRows(rows);
      setProductionRemnants(remnants);
      setProductionSafetyBlocked(blocked);
      setProductionSafetyIssues(uniqueStrings(issues).slice(0, 4));
      setProductionStockMessage(
        blocked
          ? 'Üretim hesabında eksik kural var. Stok satırları varsa ayırma yine yapılabilir.'
          : rows.length === 0
            ? 'Gerçek stok ihtiyacı bulunamadı.'
            : canReserveProductionStock(rows, { canCreateProductionPdf: true })
              ? 'Stok kontrolü tamam. Üretime ayırma yapılabilir.'
              : 'Eksik veya uyumsuz stok var. Üretime ayırma kapatıldı.',
      );
    } catch (stockError) {
      logger.error('Production stock check failed', stockError);
      setProductionStockMessage('Gercek stok kontrolu yapilamadi.');
    } finally {
      setIsCheckingProductionStock(false);
    }
  }

  function confirmReserveProductionStock() {
    Alert.alert('Uretime ayir', 'Yeterli stoklar bu is icin rezerve edilecek. Devam edilsin mi?', [
      { text: 'Vazgec', style: 'cancel' },
      { text: 'Uretime Ayir', onPress: () => void reserveProductionStock() },
    ]);
  }

  async function reserveProductionStock() {
    if (!job || !canReserveCurrentProductionStock || isReservingStock) {
      setProductionStockMessage('Stok ayirma icin once basarili stok kontrolu gerekli.');
      return;
    }

    setIsReservingStock(true);
    setProductionStockMessage(null);
    const appliedRows: StockAvailabilityResult[] = [];
    try {
      const companyId = await getActiveCompanyId();
      if (!companyId) {
        setProductionStockMessage('Aktif firma bulunamadi. Stok ayirma yapilmadi.');
        return;
      }

      for (const row of reservableRows) {
        const result = await applyInventoryMovement({
          companyId,
          inventoryItemId: row.inventoryItem!.id,
          quantity: row.requiredQuantity,
          idempotencyKey: `job:${job.id}:reserve:${row.requirement.id}`,
          movementType: 'RESERVE',
          orderId: job.id,
          productionId: job.id,
          productionOrderId: currentProductionOrderId,
          requirementId: row.requirement.id,
          reason: 'Uretime ayirma',
        });

        if (!result || (result.status !== 'APPLIED' && result.status !== 'IDEMPOTENT_REPLAY')) {
          throw new Error(result?.status ?? 'RESERVE_FAILED');
        }
        appliedRows.push(row);
      }

      setProductionStockMessage('Stoklar uretime ayrildi.');
      await checkProductionStock();
      await refreshJobStockMovements(job.id);
    } catch (reserveError) {
      logger.error('Production stock reserve failed', reserveError);
      await compensateReservedRows(appliedRows);
      setProductionStockMessage('Stok ayirma tamamlanamadi. Uygulanan ayirmalar geri cozulmeye calisildi.');
    } finally {
      setIsReservingStock(false);
    }
  }

  function confirmConsumeProductionStock() {
    Alert.alert('Malzemeyi uretime cikar', 'Rezerve edilen stoklar eldeki stoktan dusulecek. Devam edilsin mi?', [
      { text: 'Vazgec', style: 'cancel' },
      { text: 'Uretime Cikar', onPress: () => void consumeProductionStock() },
    ]);
  }

  async function consumeProductionStock() {
    if (!job || trackedProductionRows.length === 0 || isConsumingStock) {
      setProductionStockMessage('Cikis icin once stok kontrolu yapilmali.');
      return;
    }

    setIsConsumingStock(true);
    try {
      const companyId = await getActiveCompanyId();
      if (!companyId) {
        setProductionStockMessage('Aktif firma bulunamadi. Stok cikisi yapilmadi.');
        return;
      }

      await applyMovementForRows(companyId, job.id, trackedProductionRows, 'CONSUME', 'Malzeme uretime cikisi');
      await saveProductionRemnants(productionRemnants);
      setProductionStockMessage('Rezerve stoklar uretime cikarildi.');
      await checkProductionStock();
      await refreshJobStockMovements(job.id);
    } catch (consumeError) {
      logger.error('Production stock consume failed', consumeError);
      setProductionStockMessage('Stok cikisi tamamlanamadi. Rezerve miktarlari kontrol edin.');
    } finally {
      setIsConsumingStock(false);
    }
  }

  function confirmReleaseProductionStock() {
    Alert.alert('Rezervasyonu kaldir', 'Tuketilmemis rezerve stoklar geri acilacak. Devam edilsin mi?', [
      { text: 'Vazgec', style: 'cancel' },
      { text: 'Rezervasyonu Kaldir', onPress: () => void releaseProductionStock() },
    ]);
  }

  async function releaseProductionStock() {
    if (!job || trackedProductionRows.length === 0 || isReleasingStock) {
      setProductionStockMessage('Rezervasyon cozmek icin once stok kontrolu yapilmali.');
      return;
    }

    setIsReleasingStock(true);
    try {
      const companyId = await getActiveCompanyId();
      if (!companyId) {
        setProductionStockMessage('Aktif firma bulunamadi. Rezervasyon kaldirilmadi.');
        return;
      }

      await applyMovementForRows(companyId, job.id, trackedProductionRows, 'RELEASE', 'Uretim rezervasyonu iptali');
      setProductionStockMessage('Rezervasyon kaldirildi.');
      await checkProductionStock();
      await refreshJobStockMovements(job.id);
    } catch (releaseError) {
      logger.error('Production stock release failed', releaseError);
      setProductionStockMessage('Rezervasyon kaldirilamadi. Tuketilmis stok otomatik iade edilmez.');
    } finally {
      setIsReleasingStock(false);
    }
  }

  async function refreshJobStockMovements(currentJobId: string) {
    const companyId = await getActiveCompanyId();
    if (!companyId) {
      setRealStockMovements([]);
      return;
    }

    const movements = await listStockMovements(companyId);
    setRealStockMovements(movements.filter((movement) => isJobMovement(movement, currentJobId, productionOrders)));
  }

  async function compensateReservedRows(rows: StockAvailabilityResult[]) {
    if (!job || rows.length === 0) {
      return;
    }

    const companyId = await getActiveCompanyId();
    if (!companyId) {
      return;
    }

    await Promise.all(rows.map((row) => applyInventoryMovement({
      companyId,
      inventoryItemId: row.inventoryItem!.id,
      quantity: row.requiredQuantity,
      idempotencyKey: `job:${job.id}:reserve-compensation:${row.requirement.id}:${Date.now()}`,
      movementType: 'RELEASE',
      orderId: job.id,
      productionId: job.id,
      productionOrderId: currentProductionOrderId,
      requirementId: row.requirement.id,
      reason: 'Basarisiz toplu ayirma telafisi',
    })));
  }

  async function applyMovementForRows(
    companyId: string,
    currentJobId: string,
    rows: StockAvailabilityResult[],
    movementType: 'CONSUME' | 'RELEASE',
    reason: string,
  ) {
    for (const row of rows) {
      const result = await applyInventoryMovement({
        companyId,
        inventoryItemId: row.inventoryItem!.id,
        quantity: row.requiredQuantity,
        idempotencyKey: `job:${currentJobId}:${movementType.toLocaleLowerCase('tr-TR')}:${row.requirement.id}`,
        movementType,
        orderId: currentJobId,
        productionId: currentJobId,
        productionOrderId: currentProductionOrderId,
        requirementId: row.requirement.id,
        reason,
      });

      if (!result || (result.status !== 'APPLIED' && result.status !== 'IDEMPOTENT_REPLAY')) {
        throw new Error(result?.status ?? `${movementType}_FAILED`);
      }
    }
  }

  if (isLoading) {
    return (
      <AppScreen centered>
        <ActivityIndicator color={colors.primary} />
      </AppScreen>
    );
  }

  if (!job) {
    return (
      <AppScreen centered>
        <EmptyState
          title="İş bulunamadı"
          description={error ?? 'Seçilen iş kaydı bulunamadı.'}
          action={<AppButton label="İşlere Dön" onPress={() => router.replace(routes.jobs)} />}
        />
      </AppScreen>
    );
  }

  return (
    <AppScreen>
      <AppHeader title={job.name} subtitle="Çoklu tasarım işi" rightAction={<AppButton label="Geri" variant="ghost" size="small" onPress={() => navigateBackOrReplace()} />} />
      <AppCard style={styles.overviewCard}>
        <View style={styles.overviewHeader}>
          <View style={styles.overviewTitleGroup}>
            <Text style={styles.eyebrow}>İş özeti</Text>
            <Text numberOfLines={1} style={styles.overviewTitle}>
              {customer?.fullName ?? 'Müşterisiz'}
            </Text>
          </View>
          <View style={styles.detailStatusBadge}>
            <Text style={styles.detailStatusBadgeText}>{jobStatusLabels[job.status]}</Text>
          </View>
        </View>
        <View style={styles.metricGrid}>
          <Metric label="Tasarım" value={String(designs.length)} />
          {showPrices ? <Metric label="Toplam" value={formatCurrency(quoteTotal)} /> : null}
          <Metric label="Teklif" value={quote ? quoteStatusLabel(quote.status) : 'Yok'} />
        </View>
        <View style={styles.actionGrid}>
          <AppButton
            label="Atölyeye Gönder"
            size="medium"
            loading={isSendingWorkshop}
            disabled={!access.has('MANAGE_JOBS') || isSendingWorkshop || designs.length === 0 || job.status === 'approved' || job.status === 'production'}
            onPress={() => (access.has('MANAGE_JOBS') ? void sendJobToWorkshop() : undefined)}
            style={styles.actionGridButton}
          />
          <AppButton
            label="İmalat PDF"
            size="medium"
            loading={isSharingPdf}
            disabled={isSharingPdf || designs.length === 0}
            onPress={() => void shareJobPdf()}
            style={styles.actionGridButton}
          />
          <AppButton
            label="Poz + Kesim PDF"
            size="medium"
            variant="secondary"
            loading={isSharingPdf}
            disabled={isSharingPdf || designs.length === 0}
            onPress={() => void sharePositionsAndProfileCutListPdf()}
            style={styles.actionGridButton}
          />
          <AppButton
            label="Profil Kesim PDF"
            size="medium"
            variant="secondary"
            loading={isSharingPdf}
            disabled={isSharingPdf || designs.length === 0}
            onPress={() => void shareJobCutListPdf()}
            style={styles.actionGridButton}
          />
        </View>
      </AppCard>

      <AppCard style={styles.summaryCard}>
        <View style={styles.compactSectionHeader}>
          <View style={styles.sectionIcon}>
            <Ionicons name="construct-outline" size={18} color={colors.primary} />
          </View>
          <View style={styles.sectionHeaderText}>
            <Text style={styles.sectionTitle}>Üretim emri</Text>
            <Text style={styles.caption}>
              {productionOrders.length === 0
                ? 'Bu iş için henüz emir yok.'
                : `${productionOrders.length} emir hazır`}
            </Text>
          </View>
          <SafetyBadge label={productionOrderSafety.label} blocked={productionOrderSafety.blocked} />
        </View>
        {productionOrderSafety.issues.slice(0, 3).map((issue) => (
          <Text key={issue} style={styles.warningText}>{issue}</Text>
        ))}
        {productionOrders.length === 0 ? null : (
          productionOrders.slice(0, 6).map((order) => {
            const needsRevision = needsNewJobProductionRevision({
              designs,
              currentProductionOrder: order,
            });
            const totals = summarizeProductionOrderPositions(order);

            return (
              <View key={order.id} style={styles.materialRow}>
                <View style={styles.materialInfo}>
                  <Text style={styles.materialTitle}>
                    Uretim R{order.revisionNumber} - {order.positions.length} poz
                  </Text>
                  <Text style={styles.caption}>
                    PVC {totals.profiles} / Cam {totals.glazing} / Sac {totals.reinforcement} / Aksesuar {totals.accessories}
                  </Text>
                  {needsRevision ? <Text style={styles.warningText}>Tasarim degismis; yeni revizyon gerekli.</Text> : null}
                </View>
                <AppButton
                  label="PDF"
                  size="small"
                  variant="secondary"
                  loading={isSharingPdf}
                  disabled={isSharingPdf}
                  onPress={() => void shareProductionOrderPdf(order)}
                  style={styles.rowButton}
                />
              </View>
            );
          })
        )}
        <AppButton
          label="Üretim Emri Oluştur"
          size="medium"
          loading={isCreatingProductionOrder}
          disabled={isCreatingProductionOrder || designs.length === 0}
          onPress={() => void createProductionOrders()}
        />
      </AppCard>

      <AppCard style={styles.summaryCard}>
        <View style={styles.compactSectionHeader}>
          <View style={styles.sectionIcon}>
            <Ionicons name="cube-outline" size={18} color={colors.primary} />
          </View>
          <View style={styles.sectionHeaderText}>
            <Text style={styles.sectionTitle}>Gerçek stok</Text>
            <Text style={styles.caption}>Kontrol, ayırma ve üretime çıkış</Text>
          </View>
          <SafetyBadge label={stockSafetyLabel} blocked={productionSafetyBlocked} />
        </View>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {productionStockMessage ? <Text style={styles.caption}>{productionStockMessage}</Text> : null}
        {productionSafetyIssues.map((issue) => (
          <Text key={issue} style={styles.warningText}>{issue}</Text>
        ))}
        <View style={styles.stockActionRow}>
          <AppButton
            label="Stok Kontrol"
            size="medium"
            variant="secondary"
            loading={isCheckingProductionStock}
            disabled={!access.has('MANAGE_PRODUCTION') || isCheckingProductionStock || designs.length === 0}
            onPress={() => (access.has('MANAGE_PRODUCTION') ? void checkProductionStock() : undefined)}
            style={styles.stockActionButton}
          />
          <AppButton
            label="Ayır"
            size="medium"
            loading={isReservingStock}
            disabled={!access.has('MANAGE_PRODUCTION') || isReservingStock || !canReserveCurrentProductionStock}
            onPress={() => (access.has('MANAGE_PRODUCTION') ? confirmReserveProductionStock() : undefined)}
            style={styles.stockActionButton}
          />
        </View>
        <View style={styles.stockActionRow}>
          <AppButton
            label="Çıkış Yap"
            size="medium"
            variant="secondary"
            loading={isConsumingStock}
            disabled={!access.has('MANAGE_PRODUCTION') || isConsumingStock || trackedProductionRows.length === 0}
            onPress={() => (access.has('MANAGE_PRODUCTION') ? confirmConsumeProductionStock() : undefined)}
            style={styles.stockActionButton}
          />
          <AppButton
            label="Rezervasyonu Kaldır"
            size="medium"
            variant="secondary"
            loading={isReleasingStock}
            disabled={!access.has('MANAGE_PRODUCTION') || isReleasingStock || trackedProductionRows.length === 0}
            onPress={() => (access.has('MANAGE_PRODUCTION') ? confirmReleaseProductionStock() : undefined)}
            style={styles.stockActionButton}
          />
        </View>
        {productionStockRows.length === 0 ? (
          <Text style={styles.caption}>Once stok kontrolu calistirin.</Text>
        ) : (
          productionStockRows.slice(0, 10).map((row) => (
            <View key={`${row.requirement.id}:${row.inventoryItem?.id ?? row.status}`} style={styles.materialRow}>
              <View style={styles.materialInfo}>
                <Text style={styles.materialTitle}>{row.requirement.name}</Text>
                <Text style={styles.caption}>
                  {getStockAvailabilityLabel(row)} - Gerekli {formatInventoryQuantity(row.requiredQuantity, row.requirement.unit)}
                </Text>
                <Text style={styles.caption}>
                  Eldeki {formatInventoryQuantity(row.onHandQuantity ?? 0, row.requirement.unit)} / Rezerve{' '}
                  {formatInventoryQuantity(row.reservedQuantity ?? 0, row.requirement.unit)} / Kullanilabilir{' '}
                  {formatInventoryQuantity(row.availableQuantity ?? 0, row.requirement.unit)}
                </Text>
              </View>
              <Text style={[styles.materialQuantity, row.status === 'AVAILABLE' ? styles.okText : styles.warningText]}>
                {row.status}
              </Text>
            </View>
          ))
        )}
        {productionStockRows.length > 10 ? <Text style={styles.caption}>Ilk 10 stok satiri gosteriliyor.</Text> : null}
        {realStockMovements.length > 0 ? (
          <View style={styles.movementBox}>
            <Text style={styles.materialTitle}>Bu is hareketleri</Text>
            {realStockMovements.slice(0, 6).map((movement) => (
              <Text key={movement.id} style={styles.caption}>
                {movement.movementType} - {formatInventoryQuantity(movement.quantity, movement.unit)} - {movement.createdAt}
              </Text>
            ))}
          </View>
        ) : null}
      </AppCard>

      <AppCard style={styles.summaryCard}>
        <View style={styles.compactSectionHeader}>
          <View style={styles.sectionIcon}>
            <Ionicons name="receipt-outline" size={18} color={colors.primary} />
          </View>
          <View style={styles.sectionHeaderText}>
            <Text style={styles.sectionTitle}>Teklif ve ödeme</Text>
            <Text style={styles.caption}>Tutar, tahsilat ve vade özeti</Text>
          </View>
        </View>
        <Info label="Teklif durumu" value={quote ? quoteStatusLabel(quote.status) : 'Teklif yok'} />
        <Info label="Ödeme planı" value={paymentPlan ? `${paymentPlan.installmentCount} taksit` : 'Yok'} />
        <Info label="Tasarım satırı" value={quote ? String(quote.items.length) : String(designs.length)} />
        {showPrices ? <Info label="Toplam tutar" value={formatCurrency(quoteTotal)} /> : null}
        {showPrices ? <Info label="Odenen" value={formatCurrency(paidAmount)} /> : null}
        {showPrices ? <Info label="Kalan" value={formatCurrency(remainingAmount)} /> : null}
        {showPrices ? <Info
          label="Sonraki vade"
          value={nextDueInstallment ? `${nextDueInstallment.dueDate} - ${formatCurrency(nextDueInstallment.amount)}` : 'Yok'}
        /> : null}
        {access.has('VIEW_QUOTES') ? <AppButton
          label={!quote ? 'Teklif Oluştur' : paymentPlan ? 'Ödeme Planını Aç' : 'Ödeme Planı Ekle'}
          size="medium"
          disabled={designs.length === 0}
          onPress={() => {
            if (designs[0]) {
              router.push(routes.designQuote(designs[0].id));
            }
          }}
        /> : null}
      </AppCard>

      <AppCard style={styles.summaryCard}>
        <View style={styles.compactSectionHeader}>
          <View style={styles.sectionIcon}>
            <Ionicons name="layers-outline" size={18} color={colors.primary} />
          </View>
          <View style={styles.sectionHeaderText}>
            <Text style={styles.sectionTitle}>Toplu malzeme</Text>
            <Text style={styles.caption}>İşin birleşik ihtiyaç hesabı</Text>
          </View>
        </View>
        {materialTotals.length === 0 ? (
          <Text style={styles.caption}>Bu işe bağlı tasarım yok.</Text>
        ) : (
          materialTotals.map((item) => (
            <View key={item.key} style={styles.materialRow}>
              <View style={styles.materialInfo}>
                <Text style={styles.materialTitle}>{item.label}</Text>
                <Text style={styles.caption}>Stok: {formatQuantity(item.availableQuantity, item.unit)}</Text>
              </View>
              <Text style={styles.materialQuantity}>{formatQuantity(item.requiredQuantity, item.unit)}</Text>
            </View>
          ))
        )}
      </AppCard>

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Bağlı tasarımlar</Text>
        <AppButton
          label="Yeni Tasarım"
          size="small"
          variant="secondary"
          disabled={!access.has('MANAGE_DESIGNS')}
          onPress={() => (access.has('MANAGE_DESIGNS') ? router.push(routes.newDesignForJob(job.id, job.customerId)) : undefined)}
          style={styles.smallButton}
        />
      </View>
      {designs.length === 0 ? (
        <EmptyState
          title="Tasarım bağlı değil"
          description="Bir tasarımı editör ekranından bu işe bağlayabilirsiniz."
        />
      ) : (
        designs.map((design) => (
          <AppCard key={design.id} onPress={() => router.push(routes.designDetails(design.id))} style={styles.designCard}>
            <Text style={styles.designTitle}>{design.name}</Text>
            <Text style={styles.caption}>
              {design.width} x {design.height} mm - {design.quantity} adet
            </Text>
            <View style={styles.designFooter}>
              <Text style={styles.caption}>{jobStatusLabels[design.jobStatus]}</Text>
              {showPrices ? (
                <Text style={styles.designPrice}>
                  {formatCurrency(rates ? calculateDesignPriceEstimate(design, rates).total : 0)}
                </Text>
              ) : null}
            </View>
          </AppCard>
        ))
      )}
    </AppScreen>
  );
}

function calculateJobMaterialTotals(
  designs: DesignProject[],
  stockItems: StockItem[],
  rates: PriceEstimateRates,
): MaterialTotal[] {
  const totals = new Map<string, MaterialTotal>();

  designs.forEach((design) => {
    calculateDesignStockNeeds(design, stockItems, rates).forEach((need) => {
      const key = `${need.type}:${need.unit}:${need.stockMatcherKey ?? need.id}`;
      const existing = totals.get(key);

      if (existing) {
        existing.requiredQuantity += need.requiredQuantity;
        return;
      }

      totals.set(key, {
        key,
        label: need.type === 'pvc_profile' ? 'PVC profil' : need.label,
        requiredQuantity: need.requiredQuantity,
        availableQuantity: need.availableQuantity,
        unit: need.unit,
      });
    });
  });

  return Array.from(totals.values()).map((item) => ({
    ...item,
    requiredQuantity: roundQuantity(item.requiredQuantity),
  }));
}

function calculatePaidAmount(
  paymentPlan: PaymentPlan | null,
  installments: PaymentInstallment[],
): number {
  if (!paymentPlan) {
    return 0;
  }

  return (
    paymentPlan.paidNowAmount +
    installments
      .filter((installment) => installment.status === 'paid')
      .reduce((sum, installment) => sum + installment.amount, 0)
  );
}

function quoteStatusLabel(status: Quote['status']): string {
  const labels: Record<Quote['status'], string> = {
    draft: 'Taslak',
    sent: 'Gönderildi',
    accepted: 'Kabul edildi',
    rejected: 'Reddedildi',
  };

  return labels[status];
}

function getWorkshopReadyStatus(status: JobStatus): JobStatus {
  if (status === 'production' || status === 'installation' || status === 'done' || status === 'canceled') {
    return status;
  }

  return 'approved';
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metricBox}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit style={styles.metricValue}>
        {value}
      </Text>
    </View>
  );
}

function SafetyBadge({ label, blocked }: { label: string; blocked: boolean }) {
  return (
    <View style={[styles.safetyBadge, blocked ? styles.safetyBadgeBlocked : styles.safetyBadgeSafe]}>
      <Text style={[styles.safetyBadgeText, blocked ? styles.safetyBadgeTextBlocked : styles.safetyBadgeTextSafe]}>
        {label}
      </Text>
    </View>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.caption}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

function formatCurrency(value: number): string {
  return `${Math.round(value).toLocaleString('tr-TR')} TL`;
}

function formatQuantity(value: number, unit: StockItem['unit']): string {
  return `${value.toLocaleString('tr-TR', { maximumFractionDigits: 2 })} ${stockUnitLabels[unit]}`;
}

function formatInventoryQuantity(value: number, unit: StockAvailabilityResult['requirement']['unit']): string {
  return `${value.toLocaleString('tr-TR', { maximumFractionDigits: 2 })} ${unit}`;
}

function aggregateProductionStockRows(rows: StockAvailabilityResult[]): StockAvailabilityResult[] {
  const grouped = new Map<string, StockAvailabilityResult>();

  rows.forEach((row) => {
    const key = [
      row.inventoryItem?.id ?? row.requirement.itemType,
      row.requirement.source,
      row.requirement.referenceId,
      row.requirement.unit,
      row.requirement.color ?? '',
      row.requirement.variant ?? '',
      row.requirement.stockLengthMm ?? '',
      row.requirement.trackingPolicy ?? '',
    ].join('|');
    const existing = grouped.get(key);

    if (!existing) {
      grouped.set(key, {
        ...row,
        requirement: { ...row.requirement },
      });
      return;
    }

    const requiredQuantity = roundStockQuantity(existing.requiredQuantity + row.requiredQuantity);
    const availableQuantity = existing.availableQuantity ?? row.availableQuantity;
    existing.requiredQuantity = requiredQuantity;
    existing.shortageQuantity =
      typeof availableQuantity === 'number'
        ? Math.max(0, requiredQuantity - availableQuantity)
        : requiredQuantity;
    existing.requirement = {
      ...existing.requirement,
      id: `aggregate:${existing.requirement.id}:${row.requirement.id}`,
      sourceMaterialRowId: `${existing.requirement.sourceMaterialRowId}|${row.requirement.sourceMaterialRowId}`,
      requiredQuantity,
    };
    existing.status = aggregateStockStatus(existing);
  });

  return [...grouped.values()];
}

function aggregateStockStatus(row: StockAvailabilityResult): StockAvailabilityResult['status'] {
  if (row.requirement.trackingPolicy === 'NOT_TRACKED') {
    return 'NOT_TRACKED';
  }

  if (row.requirement.trackingPolicy === 'PURCHASE_TO_ORDER') {
    return 'PURCHASE_TO_ORDER';
  }

  if (!row.inventoryItem) {
    return 'MISSING_INVENTORY_ITEM';
  }

  if (row.inventoryItem.unit !== row.requirement.unit) {
    return 'UNIT_MISMATCH';
  }

  const availableQuantity = row.availableQuantity ?? 0;
  if (availableQuantity >= row.requiredQuantity) {
    return 'AVAILABLE';
  }

  return availableQuantity > 0 ? 'PARTIAL' : 'OUT_OF_STOCK';
}

function roundStockQuantity(value: number): number {
  return Math.round(value * 100) / 100;
}

function buildProductionRemnants(
  companyId: string,
  jobId: string,
  preparedItems: (PreparedPdfData | null)[],
): InventoryRemnant[] {
  const now = new Date().toISOString();

  return preparedItems.flatMap((prepared, preparedIndex) => {
    const data = prepared?.workshopPdfData;
    if (!data) {
      return [];
    }

    return data.stockPlans.flatMap((plan) => {
      if (plan.status !== 'COMPLETE') {
        return [];
      }

      const itemType = stockPlanItemType(data.stockAvailability ?? [], plan.profileId);
      return plan.bars.flatMap((bar) => {
        if (!Number.isFinite(bar.remainingMm) || bar.remainingMm <= 0) {
          return [];
        }

        const remnantId = [
          'remnant',
          jobId,
          preparedIndex + 1,
          plan.profileId,
          plan.stockLengthMm ?? '',
          bar.barIndex,
        ].map(safeRemnantIdPart).join(':');

        return [{
          id: remnantId,
          companyId,
          itemType,
          referenceId: plan.profileId,
          lengthMm: roundStockQuantity(bar.remainingMm),
          color: plan.color ?? null,
          variant: plan.variant ?? null,
          status: 'UNKNOWN' as const,
          sourceProductionId: jobId,
          createdAt: now,
        }];
      });
    });
  });
}

function stockPlanItemType(
  rows: StockAvailabilityResult[],
  profileId: string,
): InventoryRemnant['itemType'] {
  const matchingRequirement = rows.find((row) =>
    row.requirement.referenceId === profileId &&
    (row.requirement.source === 'PROFILE_STOCK_PLAN' || row.requirement.source === 'REINFORCEMENT_STOCK_PLAN'),
  )?.requirement;

  return matchingRequirement?.source === 'REINFORCEMENT_STOCK_PLAN' ? 'REINFORCEMENT' : 'PVC_PROFILE';
}

async function saveProductionRemnants(remnants: InventoryRemnant[]): Promise<void> {
  await Promise.all(remnants.map((remnant) => saveInventoryRemnant(remnant)));
}

function safeRemnantIdPart(value: string | number): string {
  return String(value).replace(/[^a-zA-Z0-9_-]/g, '_');
}

function isJobMovement(movement: StockMovement, jobId: string, orders: ProductionOrder[]): boolean {
  return (
    movement.orderId === jobId
    || movement.productionId === jobId
    || orders.some((order) => order.id === movement.productionOrderId)
  );
}

function summarizeProductionOrderPositions(order: ProductionOrder): {
  profiles: number;
  glazing: number;
  reinforcement: number;
  accessories: number;
} {
  return order.positions.reduce(
    (totals, position) => ({
      profiles: totals.profiles + position.productionOutputs.profiles.length,
      glazing: totals.glazing + position.productionOutputs.glazing.length,
      reinforcement: totals.reinforcement + position.productionOutputs.reinforcement.length,
      accessories: totals.accessories + position.productionOutputs.accessories.length,
    }),
    {
      profiles: 0,
      glazing: 0,
      reinforcement: 0,
      accessories: 0,
    },
  );
}

function roundQuantity(value: number): number {
  return Math.round(value * 100) / 100;
}

function summarizeJobProductionSafety(orders: ProductionOrder[]): { label: string; blocked: boolean; issues: string[] } {
  if (orders.length === 0) {
    return { label: 'Emir yok', blocked: false, issues: [] };
  }

  const issues = uniqueStrings(
    orders.flatMap((order) =>
      order.positions.flatMap((position) =>
        position.productionOutputs.productionSafety.issues.map((issue) => `POZ ${position.positionNo}: ${issue.message}`),
      ),
    ),
  );
  const blocked = orders.some((order) =>
    order.positions.some((position) => !position.productionOutputs.productionSafety.canCreateProductionPdf),
  );

  return {
    label: blocked ? 'UYARI' : 'SAFE',
    blocked,
    issues,
  };
}

function uniqueStrings(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

const styles = StyleSheet.create({
  overviewCard: {
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  overviewHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'space-between',
  },
  overviewTitleGroup: {
    flex: 1,
    minWidth: 0,
  },
  eyebrow: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  overviewTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '800',
    lineHeight: 24,
  },
  detailStatusBadge: {
    backgroundColor: '#E7F1EE',
    borderColor: '#B8D6CD',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
  },
  detailStatusBadgeText: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '900',
  },
  metricGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  metricBox: {
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    flex: 1,
    minWidth: 0,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  metricLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '800',
    lineHeight: 14,
  },
  metricValue: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '900',
    lineHeight: 22,
  },
  actionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  actionGridButton: {
    flexBasis: '48%',
    flexGrow: 1,
  },
  summaryCard: {
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  compactSectionHeader: {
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
  sectionHeaderText: {
    flex: 1,
    minWidth: 0,
  },
  safetyBadge: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
  },
  safetyBadgeSafe: {
    backgroundColor: '#E7F1EE',
    borderColor: '#B8D6CD',
  },
  safetyBadgeBlocked: {
    backgroundColor: '#FFF7E6',
    borderColor: '#F0C36D',
  },
  safetyBadgeText: {
    ...typography.caption,
    fontSize: 11,
    fontWeight: '900',
    lineHeight: 14,
  },
  safetyBadgeTextSafe: {
    color: colors.primary,
  },
  safetyBadgeTextBlocked: {
    color: colors.warning,
  },
  sectionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.md,
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  sectionTitle: {
    ...typography.heading,
    color: colors.textPrimary,
    fontSize: 18,
    lineHeight: 24,
  },
  smallButton: {
    minHeight: controlSizes.small,
    paddingHorizontal: spacing.sm,
  },
  rowButton: {
    minWidth: 68,
  },
  stockActionRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  stockActionButton: {
    flex: 1,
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
  infoValue: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '700',
    textAlign: 'right',
  },
  materialRow: {
    alignItems: 'center',
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    padding: spacing.sm,
  },
  materialInfo: {
    flex: 1,
  },
  materialTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  materialQuantity: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
    textAlign: 'right',
  },
  movementBox: {
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    gap: spacing.xs,
    padding: spacing.sm,
  },
  designCard: {
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  designTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  designFooter: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'space-between',
  },
  designPrice: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
    textAlign: 'right',
  },
  caption: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  error: {
    ...typography.caption,
    color: colors.error,
  },
  okText: {
    color: colors.success,
  },
  warningText: {
    color: colors.warning,
  },
});
