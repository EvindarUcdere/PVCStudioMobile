import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppButton } from '../../../components/ui/AppButton';
import { AppCard } from '../../../components/ui/AppCard';
import { AppHeader } from '../../../components/ui/AppHeader';
import { AppScreen } from '../../../components/ui/AppScreen';
import { EmptyState } from '../../../components/ui/EmptyState';
import { routes } from '../../../constants/routes';
import {
  createDesignRepository,
  createJobRepository,
  createPaymentRepository,
  createQuoteRepository,
} from '../../../database/repositories/createRepositories';
import { PaymentPlan } from '../../../domain/payments/entities/PaymentPlan';
import { Quote, QuoteStatus } from '../../../domain/quotes/entities/Quote';
import {
  backupDesignToCloud,
  backupJobToCloud,
  backupQuoteToCloud,
} from '../../../services/firebase/fullSyncService';
import { recordActivity } from '../../../services/activityLogService';
import { logger } from '../../../services/logger';
import { controlSizes, colors, radius, spacing, typography } from '../../../theme';
import { shareCustomerQuotePdf } from '../services/pdfService';
import { navigateBackOrReplace } from '../../../navigation/safeNavigation';

const statusLabels: Record<QuoteStatus, string> = {
  draft: 'Taslak',
  sent: 'Gönderildi',
  accepted: 'Kabul edildi',
  rejected: 'Reddedildi',
};

export function QuotesScreen() {
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [paymentPlansByQuoteId, setPaymentPlansByQuoteId] = useState<Record<string, PaymentPlan>>({});
  const [statusFilter, setStatusFilter] = useState<QuoteStatus | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const filteredQuotes = useMemo(() => {
    const normalizedQuery = normalizeSearch(searchQuery);
    return quotes.filter((quote) => {
      const statusMatches = statusFilter === 'all' || quote.status === statusFilter;
      if (!statusMatches) {
        return false;
      }

      if (!normalizedQuery) {
        return true;
      }

      return normalizeSearch(
        [
          quote.customerName,
          quote.customerPhone,
          quote.designName,
          quote.profileSystemName,
          quote.glassTypeName,
          quote.status,
          quote.total,
        ]
          .filter(Boolean)
          .join(' '),
      ).includes(normalizedQuery);
    });
  }, [quotes, searchQuery, statusFilter]);
  const quoteStats = useMemo(
    () => ({
      total: quotes.length,
      accepted: quotes.filter((quote) => quote.status === 'accepted').length,
      openAmount: quotes
        .filter((quote) => quote.status !== 'rejected')
        .reduce((sum, quote) => sum + quote.total, 0),
    }),
    [quotes],
  );

  const loadQuotes = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const repository = await createQuoteRepository();
      const paymentRepository = await createPaymentRepository();
      const [loadedQuotes, loadedPaymentPlans] = await Promise.all([
        repository.list({ limit: 5000 }),
        paymentRepository.listPlans({ limit: 5000 }),
      ]);
      setQuotes(loadedQuotes);
      setPaymentPlansByQuoteId(
        Object.fromEntries(loadedPaymentPlans.map((plan) => [plan.quoteId, plan])),
      );
    } catch (loadError) {
      logger.error('Quote list load failed', loadError);
      setError('Teklifler yüklenemedi.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadQuotes();
    }, [loadQuotes]),
  );

  async function updateStatus(quote: Quote, status: QuoteStatus) {
    try {
      const repository = await createQuoteRepository();
      const updated = await repository.updateStatus(quote.id, status);
      void backupQuoteToCloud(updated);
      if (status === 'accepted') {
        await markQuoteDesignsApproved(quote);
        void recordActivity({
          type: 'quote_accepted',
          title: `${quote.customerName ?? quote.designName} teklifi onaylandı`,
          description: 'Müşteri onayladı ve iş Atölye onay adımına alındı.',
          entityType: 'quote',
          entityId: updated.id,
          customerName: quote.customerName,
        });
      }
      setQuotes((current) => current.map((item) => (item.id === updated.id ? updated : item)));
    } catch (statusError) {
      logger.error('Quote status update failed', statusError);
      setError('Teklif durumu güncellenemedi.');
    }
  }

  async function markQuoteDesignsApproved(quote: Quote) {
    const designRepository = await createDesignRepository();
    const jobRepository = await createJobRepository();
    const designIds = quote.items.length > 0 ? quote.items.map((item) => item.designId) : [quote.designId];
    let approvedJobId: string | null = quote.jobId;

    for (const designId of designIds) {
      const design = await designRepository.getById(designId);

      if (
        !design ||
        design.jobStatus === 'production' ||
        design.jobStatus === 'installation' ||
        design.jobStatus === 'done'
      ) {
        continue;
      }

      approvedJobId = approvedJobId ?? design.jobId;
      const updatedDesign = await designRepository.update({ ...design, jobStatus: 'approved' });
      void backupDesignToCloud(updatedDesign);
    }

    if (approvedJobId) {
      const updatedJob = await jobRepository.updateStatus(approvedJobId, 'approved');
      void backupJobToCloud(updatedJob);
    }
  }

  async function shareQuote(quote: Quote) {
    try {
      await Share.share({ message: quote.message });
      await updateStatus(quote, 'sent');
    } catch (shareError) {
      logger.error('Saved quote share failed', shareError);
      setError('Teklif paylaşılamadı.');
    }
  }

  async function shareQuotePdf(quote: Quote) {
    try {
      await shareCustomerQuotePdf({ quote });
      await updateStatus(quote, 'sent');
    } catch (shareError) {
      logger.error('Saved quote PDF share failed', shareError);
      setError('Teklif PDF paylaşılamadı.');
    }
  }

  return (
    <AppScreen scroll={false}>
      <AppHeader
        title="Teklifler"
        subtitle="Kaydedilen ve gönderilen teklifler"
        rightAction={<AppButton label="Geri" variant="ghost" size="small" onPress={() => navigateBackOrReplace()} />}
      />
      <View style={styles.toolbar}>
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={20} color={colors.textSecondary} />
          <TextInput
            placeholder="Müşteri, telefon, tasarım veya profil ara"
            placeholderTextColor={colors.textSecondary}
            value={searchQuery}
            onChangeText={setSearchQuery}
            style={styles.searchInput}
          />
        </View>
        <View style={styles.metrics}>
          <Metric label="Toplam" value={String(quoteStats.total)} />
          <Metric label="Onaylı" value={String(quoteStats.accepted)} />
          <Metric label="Açık tutar" value={formatCurrency(quoteStats.openAmount)} />
        </View>
      </View>
      <View style={styles.filters}>
        <FilterChip label="Tümü" selected={statusFilter === 'all'} onPress={() => setStatusFilter('all')} />
        {(Object.keys(statusLabels) as QuoteStatus[]).map((status) => (
          <FilterChip
            key={status}
            label={statusLabels[status]}
            selected={statusFilter === status}
            onPress={() => setStatusFilter(status)}
          />
        ))}
      </View>
      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : error ? (
        <EmptyState
          title="Teklifler yüklenemedi"
          description={error}
          action={<AppButton label="Tekrar Dene" onPress={() => void loadQuotes()} />}
        />
      ) : (
        <FlatList
          data={filteredQuotes}
          keyExtractor={(item) => item.id}
          contentContainerStyle={filteredQuotes.length === 0 ? styles.emptyList : styles.list}
          initialNumToRender={12}
          maxToRenderPerBatch={18}
          removeClippedSubviews
          windowSize={8}
          renderItem={({ item }) => (
            <QuoteCard
              quote={item}
              paymentPlan={paymentPlansByQuoteId[item.id] ?? null}
              onOpenDesign={() => router.push(routes.designDetails(item.designId))}
              onOpenPayment={() => router.push(routes.designQuote(item.designId))}
              onShare={() => void shareQuote(item)}
              onSharePdf={() => void shareQuotePdf(item)}
              onAccept={() => {
                Alert.alert(
                  'Müşteri onayladı mı?',
                  'Bu işlem teklifi kabul edildi yapar ve tasarımı Atölye > Onay adımına taşır. Ödeme alındı anlamına gelmez; ödeme için Ödeme Al butonunu kullanın.',
                  [
                    { text: 'Vazgeç', style: 'cancel' },
                    { text: 'Evet, onayladı', onPress: () => void updateStatus(item, 'accepted') },
                  ],
                );
              }}
              onReject={() => void updateStatus(item, 'rejected')}
            />
          )}
          ListEmptyComponent={
            <EmptyState
              title="Henüz teklif yok"
              description="Bir tasarımdan teklif oluşturup kaydederek başlayın."
              action={<AppButton label="Tasarımlara Git" onPress={() => router.push(routes.designs)} />}
            />
          }
        />
      )}
    </AppScreen>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{value}</Text>
    </View>
  );
}

function FilterChip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.filterChip,
        selected ? styles.filterChipSelected : null,
        pressed ? styles.pressed : null,
      ]}
    >
      <Text style={[styles.filterChipText, selected ? styles.filterChipTextSelected : null]}>{label}</Text>
    </Pressable>
  );
}

function QuoteCard({
  quote,
  paymentPlan,
  onOpenDesign,
  onOpenPayment,
  onShare,
  onSharePdf,
  onAccept,
  onReject,
}: {
  quote: Quote;
  paymentPlan: PaymentPlan | null;
  onOpenDesign: () => void;
  onOpenPayment: () => void;
  onShare: () => void;
  onSharePdf: () => void;
  onAccept: () => void;
  onReject: () => void;
}) {
  const isFullyPaid = Boolean(paymentPlan && paymentPlan.remainingAmount <= 0);
  const paymentLabel = paymentPlan
    ? isFullyPaid
    ? 'Ödendi'
    : `${formatCurrency(paymentPlan.paidNowAmount)} alındı, ${formatCurrency(paymentPlan.remainingAmount)} kaldı`
    : 'Ödeme kaydı yok';
  const totalQuantity = quote.items.reduce((sum, item) => sum + item.quantity, 0);
  const updatedAt = new Date(quote.updatedAt).toLocaleDateString('tr-TR');

  return (
    <AppCard style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={styles.titleColumn}>
          <Text style={styles.title}>{quote.customerName ?? quote.designName}</Text>
          <Text style={styles.caption}>{quote.customerPhone ?? quote.designName} · {updatedAt}</Text>
        </View>
        <Text style={styles.total}>{formatCurrency(quote.total)}</Text>
      </View>
      <View style={styles.metaRow}>
        <View style={[styles.badge, getStatusStyle(quote.status)]}>
          <Text style={styles.badgeText}>{statusLabels[quote.status]}</Text>
        </View>
        <Text style={styles.metaText}>{quote.items.length} satır · {totalQuantity} adet</Text>
        <Text style={styles.metaText}>{paymentLabel}</Text>
      </View>
      <Text style={styles.detailLine}>
        {quote.width} x {quote.height} mm · {quote.profileSystemName} · {quote.glassTypeName}
      </Text>
      <View style={styles.actions}>
        <AppButton label="Tasarım" variant="secondary" size="small" onPress={onOpenDesign} style={styles.actionButton} />
        <AppButton label="PDF" variant="secondary" size="small" onPress={onSharePdf} style={styles.actionButton} />
        <AppButton label="Paylaş" size="small" onPress={onShare} style={styles.actionButton} />
      </View>
      <View style={styles.actions}>
        <AppButton
          label="Onayla"
          variant="secondary"
          size="small"
          disabled={quote.status === 'accepted'}
          onPress={onAccept}
          style={styles.actionButton}
        />
        <AppButton
          label={isFullyPaid ? 'Ödendi' : paymentPlan ? 'Ödeme Planı' : 'Ödeme Al'}
          size="small"
          disabled={isFullyPaid}
          onPress={onOpenPayment}
          style={styles.actionButton}
        />
        <AppButton
          label="Red"
          variant="secondary"
          size="small"
          disabled={quote.status === 'rejected'}
          onPress={onReject}
          style={styles.actionButton}
        />
      </View>
    </AppCard>
  );
}

function getStatusStyle(status: QuoteStatus) {
  if (status === 'accepted') {
    return styles.badgeAccepted;
  }

  if (status === 'rejected') {
    return styles.badgeRejected;
  }

  if (status === 'sent') {
    return styles.badgeSent;
  }

  return styles.badgeDraft;
}

function formatCurrency(value: number): string {
  return `${Math.round(value).toLocaleString('tr-TR')} TL`;
}

function normalizeSearch(value: unknown): string {
  return String(value ?? '')
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

const styles = StyleSheet.create({
  center: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
  emptyList: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  list: {
    gap: spacing.sm,
    paddingBottom: spacing.xxl,
  },
  toolbar: {
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  searchBox: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    minHeight: controlSizes.large,
    paddingHorizontal: spacing.md,
  },
  searchInput: {
    ...typography.body,
    color: colors.textPrimary,
    flex: 1,
    paddingVertical: spacing.sm,
  },
  metrics: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  metric: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    flex: 1,
    minHeight: 58,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  metricLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  metricValue: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  filters: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  filterChip: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.full,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  filterChipSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterChipText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  filterChipTextSelected: {
    color: colors.surface,
  },
  pressed: {
    opacity: 0.86,
  },
  card: {
    gap: spacing.sm,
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
  caption: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  total: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '800',
    textAlign: 'right',
  },
  metaRow: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  metaText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '700',
  },
  detailLine: {
    ...typography.caption,
    color: colors.textPrimary,
  },
  badge: {
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  badgeText: {
    ...typography.caption,
    color: colors.surface,
    fontWeight: '700',
  },
  badgeDraft: {
    backgroundColor: colors.textSecondary,
  },
  badgeSent: {
    backgroundColor: colors.primary,
  },
  badgeAccepted: {
    backgroundColor: colors.success,
  },
  badgeRejected: {
    backgroundColor: colors.error,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  actionButton: {
    flex: 1,
    minHeight: controlSizes.small,
  },
});
