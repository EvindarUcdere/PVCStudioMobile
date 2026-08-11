import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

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
import { JobProject } from '../../../domain/jobs/entities/JobProject';
import { PaymentInstallment, PaymentPlan } from '../../../domain/payments/entities/PaymentPlan';
import { Quote } from '../../../domain/quotes/entities/Quote';
import { recordActivity } from '../../../services/activityLogService';
import { backupDesignToCloud, backupJobToCloud } from '../../../services/firebase/fullSyncService';
import { logger } from '../../../services/logger';
import { colors, spacing, typography } from '../../../theme';
import { shareJobProductionPdf } from '../../quotes/services/pdfService';

type MaterialTotal = {
  key: string;
  label: string;
  requiredQuantity: number;
  availableQuantity: number;
  unit: StockItem['unit'];
};

export function JobDetailsScreen() {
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

          const [loadedDesigns, loadedQuotes, loadedStockItems, loadedRates, loadedCustomer] = await Promise.all([
            designRepository.list({ jobId, limit: 500 }),
            quoteRepository.list({ jobId, limit: 1 }),
            stockRepository.list({ includeInactive: false, limit: 500 }),
            getPricingSettings(),
            loadedJob.customerId ? customerRepository.getById(loadedJob.customerId) : Promise.resolve(null),
          ]);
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

  async function shareJobPdf() {
    if (!job || !rates || designs.length === 0 || isSharingPdf) {
      setError('Toplu imalat PDF için bu işe bağlı en az bir tasarım olmalı.');
      return;
    }

    setIsSharingPdf(true);
    setError(null);
    try {
      await shareJobProductionPdf({
        jobName: job.name,
        customerName: customer?.fullName ?? '',
        customerPhone: customer?.phone ?? '',
        designs,
        rates,
        stockItems,
      });
    } catch (pdfError) {
      logger.error('Job production PDF share failed', pdfError);
      setError('Toplu imalat PDF paylaşılamadı.');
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
      <AppHeader title={job.name} subtitle="Çoklu tasarım işi" rightAction={<AppButton label="Geri" variant="ghost" onPress={() => router.back()} />} />
      <AppCard style={styles.summaryCard}>
        <Info label="Müşteri" value={customer?.fullName ?? 'Müşterisiz'} />
        <Info label="Durum" value={jobStatusLabels[job.status]} />
        <Info label="Tasarım sayısı" value={String(designs.length)} />
        <Info label="Toplam teklif" value={formatCurrency(quoteTotal)} />
        <AppButton
          label="İşi Atölyeye Gönder"
          loading={isSendingWorkshop}
          disabled={isSendingWorkshop || designs.length === 0 || job.status === 'approved' || job.status === 'production'}
          onPress={() => void sendJobToWorkshop()}
        />
        <AppButton
          label="Toplu İmalat PDF"
          loading={isSharingPdf}
          disabled={isSharingPdf || designs.length === 0}
          onPress={() => void shareJobPdf()}
        />
      </AppCard>

      <AppCard style={styles.summaryCard}>
        <Text style={styles.sectionTitle}>Teklif ve ödeme</Text>
        <Info label="Teklif durumu" value={quote ? quoteStatusLabel(quote.status) : 'Teklif yok'} />
        <Info label="Tasarım satırı" value={quote ? String(quote.items.length) : String(designs.length)} />
        <Info label="Toplam tutar" value={formatCurrency(quoteTotal)} />
        <Info label="Ödenen" value={formatCurrency(paidAmount)} />
        <Info label="Kalan" value={formatCurrency(remainingAmount)} />
        <Info
          label="Sonraki vade"
          value={nextDueInstallment ? `${nextDueInstallment.dueDate} - ${formatCurrency(nextDueInstallment.amount)}` : 'Yok'}
        />
        <AppButton
          label={quote ? 'Teklif / Ödeme Aç' : 'Teklif Oluştur'}
          disabled={designs.length === 0}
          onPress={() => {
            if (designs[0]) {
              router.push(routes.designQuote(designs[0].id));
            }
          }}
        />
      </AppCard>

      <AppCard style={styles.summaryCard}>
        <Text style={styles.sectionTitle}>Toplu malzeme ihtiyacı</Text>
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
          variant="secondary"
          onPress={() => router.push(routes.newDesignForJob(job.id, job.customerId))}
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
              <Text style={styles.designPrice}>
                {formatCurrency(rates ? calculateDesignPriceEstimate(design, rates).total : 0)}
              </Text>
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

function roundQuantity(value: number): number {
  return Math.round(value * 100) / 100;
}

const styles = StyleSheet.create({
  summaryCard: {
    gap: spacing.sm,
    marginBottom: spacing.md,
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
    minHeight: 38,
    paddingHorizontal: spacing.sm,
  },
  infoRow: {
    flexDirection: 'row',
    gap: spacing.md,
    justifyContent: 'space-between',
  },
  infoValue: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '700',
    textAlign: 'right',
  },
  materialRow: {
    borderColor: colors.border,
    borderRadius: 8,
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
});
