import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { AppButton } from '../../../components/ui/AppButton';
import { AppCard } from '../../../components/ui/AppCard';
import { AppScreen } from '../../../components/ui/AppScreen';
import { APP_NAME } from '../../../constants/app';
import { routes } from '../../../constants/routes';
import {
  createDesignRepository,
  createJobRepository,
  createPaymentRepository,
  createQuoteRepository,
  createStockRepository,
} from '../../../database/repositories/createRepositories';
import { RepositoryError } from '../../../domain/designs/errors';
import { logger } from '../../../services/logger';
import { controlSizes, colors, spacing, typography } from '../../../theme';
import { useCurrentUserAccess } from '../../access/useCurrentUserAccess';

type HomeStats = {
  openJobs: number;
  pendingQuotes: number;
  duePayments: number;
  workshopDesigns: number;
  lowStockItems: number;
};

const initialStats: HomeStats = {
  openJobs: 0,
  pendingQuotes: 0,
  duePayments: 0,
  workshopDesigns: 0,
  lowStockItems: 0,
};

export function HomeScreen() {
  const access = useCurrentUserAccess();
  const [stats, setStats] = useState<HomeStats>(initialStats);
  const [isLoadingStats, setIsLoadingStats] = useState(true);
  const [statsError, setStatsError] = useState<string | null>(null);

  const loadStats = useCallback(async () => {
    if (access.isLoading) {
      return;
    }

    setIsLoadingStats(true);
    setStatsError(null);

    try {
      const jobRepository = await createJobRepository();
      const quoteRepository = await createQuoteRepository();
      const stockRepository = await createStockRepository();
      const paymentRepository = await createPaymentRepository();
      const designRepository = await createDesignRepository();
      const [jobsResult, quotesResult, lowStockResult, dueInstallmentsResult, designsResult] = await Promise.all([
        safeLoadHomePart('jobs', () => jobRepository.list({ limit: 500 })),
        safeLoadHomePart('quotes', () => quoteRepository.list({ limit: 500 })),
        safeLoadHomePart('stock', () => stockRepository.list({ includeInactive: false, lowStockOnly: true, limit: 500 })),
        safeLoadHomePart('payments', () =>
          paymentRepository.listInstallments({ status: 'pending', dueTo: getLocalDateString(), limit: 500 }),
        ),
        safeLoadHomePart('designs', () => designRepository.list({ limit: 500 })),
      ]);
      const jobs = jobsResult.data;
      const quotes = quotesResult.data;
      const lowStockItems = lowStockResult.data;
      const dueInstallments = dueInstallmentsResult.data;
      const designs = designsResult.data;
      const failedParts = [jobsResult, quotesResult, lowStockResult, dueInstallmentsResult, designsResult].filter(
        (result) => !result.ok,
      );

      const designById = new Map(designs.map((design) => [design.id, design]));
      const workshopStatuses = ['approved', 'production', 'installation'];

      setStats({
        openJobs: jobs.filter((job) => job.status !== 'done' && job.status !== 'canceled').length,
        pendingQuotes: quotes.filter((quote) => {
          const design = designById.get(quote.designId);
          const isStillBeforeWorkshop = !design || design.jobStatus === 'draft' || design.jobStatus === 'quoted';
          return (quote.status === 'draft' || quote.status === 'sent') && isStillBeforeWorkshop;
        }).length,
        duePayments: dueInstallments.length,
        workshopDesigns: designs.filter((design) => workshopStatuses.includes(design.jobStatus)).length,
        lowStockItems: lowStockItems.length,
      });
      if (failedParts.length > 0) {
        setStatsError('Bazı özet bilgiler yüklenemedi. Firma kodu ve internet bağlantısını kontrol edin.');
      }
    } catch (error) {
      logger.error('Home stats load failed', error);
      setStatsError('Özet bilgileri yüklenemedi.');
    } finally {
      setIsLoadingStats(false);
    }
  }, [access.isLoading]);

  useFocusEffect(
    useCallback(() => {
      void loadStats();
    }, [loadStats]),
  );

  const summaryItems = [
    access.has('VIEW_JOBS')
      ? {
          label: 'Açık iş',
          value: stats.openJobs,
          icon: 'briefcase-outline' as const,
          onPress: () => router.push(routes.jobs),
        }
      : null,
    access.has('VIEW_QUOTES')
      ? {
          label: 'Teklif bekliyor',
          value: stats.pendingQuotes,
          icon: 'document-text-outline' as const,
          onPress: () => router.push(routes.quotes),
        }
      : null,
    access.has('VIEW_FINANCE')
      ? {
          label: 'Ödeme bekliyor',
          value: stats.duePayments,
          icon: 'cash-outline' as const,
          warning: true,
          onPress: () => router.push(routes.finance),
        }
      : null,
    access.has('VIEW_WORKSHOP')
      ? {
          label: 'Atölyede',
          value: stats.workshopDesigns,
          icon: 'construct-outline' as const,
          onPress: () => router.push(routes.workshop),
        }
      : null,
    access.has('VIEW_STOCK')
      ? {
          label: 'Düşük stok',
          value: stats.lowStockItems,
          icon: 'alert-circle-outline' as const,
          warning: true,
          onPress: () => router.push(routes.stock),
        }
      : null,
  ].filter((item): item is NonNullable<typeof item> => item !== null);

  return (
    <AppScreen contentStyle={styles.screenContent}>
      <View style={styles.hero}>
        <View style={styles.brandRow}>
          <View style={styles.heroIcon}>
            <Ionicons name="cube-outline" size={18} color={colors.primary} />
          </View>
          <View style={styles.brandCopy}>
            <Text style={styles.title}>{APP_NAME}</Text>
            <Text style={styles.subtitle}>İşleri, teklifleri ve üretimi tek akışta takip edin.</Text>
          </View>
        </View>

        <AppButton
          label="+ Yeni İş"
          onPress={() => router.push({ pathname: routes.jobs, params: { create: '1' } })}
          style={styles.primaryAction}
        />
      </View>

      <AppCard style={styles.summaryCard}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>İş takibi</Text>
          {isLoadingStats ? <ActivityIndicator color={colors.primary} size="small" /> : null}
        </View>
        {statsError ? <Text style={styles.errorText}>{statsError}</Text> : null}
        <View style={styles.summaryGrid}>
          {summaryItems.map((item) => (
            <SummaryItem
              key={item.label}
              label={item.label}
              value={item.value}
              icon={item.icon}
              warning={item.warning ?? false}
              onPress={item.onPress}
            />
          ))}
        </View>
      </AppCard>

      <AppCard style={styles.flowCard}>
        <Text style={styles.sectionTitle}>Hızlı akış</Text>
        <View style={styles.flowRow}>
          <View style={styles.flowStep}>
            <Ionicons name="person-add-outline" size={20} color={colors.primary} />
            <Text style={styles.flowText}>Müşteri ve iş aç</Text>
          </View>
          <View style={styles.flowLine} />
          <View style={styles.flowStep}>
            <Ionicons name="grid-outline" size={20} color={colors.primary} />
            <Text style={styles.flowText}>Tasarımları ekle</Text>
          </View>
          <View style={styles.flowLine} />
          <View style={styles.flowStep}>
            <Ionicons name="checkmark-done-outline" size={20} color={colors.primary} />
            <Text style={styles.flowText}>Teklif ve atölye</Text>
          </View>
        </View>
      </AppCard>
    </AppScreen>
  );
}

async function safeLoadHomePart<T>(
  part: string,
  loader: () => Promise<T[]>,
): Promise<{ ok: true; data: T[] } | { ok: false; data: T[] }> {
  try {
    return { ok: true, data: await loader() };
  } catch (error) {
    if (isExpectedWorkspaceError(error) || isPermissionDeniedError(error)) {
      logger.info('Home stats skipped until workspace or role is ready', { part });
    } else {
      logger.error('Home stats part load failed', error, {
        screen: 'home',
        action: `load_${part}`,
      });
    }

    return { ok: false, data: [] };
  }
}

function isExpectedWorkspaceError(error: unknown): boolean {
  return error instanceof RepositoryError && error.message.includes('Firebase company workspace is required');
}

function isPermissionDeniedError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }

  const code = 'code' in error ? String(error.code) : '';
  const message = 'message' in error ? String(error.message) : '';
  return code === 'permission-denied' || message.includes('Missing or insufficient permissions');
}

function getLocalDateString(): string {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function SummaryItem({
  label,
  value,
  icon,
  onPress,
  warning = false,
}: {
  label: string;
  value: number;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  warning?: boolean;
}) {
  return (
    <AppCard onPress={onPress} style={styles.summaryItem}>
      <View style={[styles.summaryIcon, warning && value > 0 ? styles.summaryIconWarning : null]}>
        <Ionicons name={icon} size={18} color={warning && value > 0 ? colors.warning : colors.primary} />
      </View>
      <Text style={styles.summaryValue}>{value}</Text>
      <Text style={styles.summaryLabel}>{label}</Text>
    </AppCard>
  );
}

const styles = StyleSheet.create({
  screenContent: {
    paddingHorizontal: 0,
    paddingTop: spacing.sm,
  },
  hero: {
    backgroundColor: colors.background,
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    gap: spacing.md,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  brandRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
  },
  heroIcon: {
    alignItems: 'center',
    backgroundColor: '#E7F1EE',
    borderRadius: 15,
    height: controlSizes.small,
    justifyContent: 'center',
    width: 30,
  },
  brandCopy: {
    flex: 1,
  },
  title: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '800',
    marginBottom: 2,
  },
  subtitle: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  primaryAction: {
    alignSelf: 'stretch',
    minHeight: controlSizes.medium,
    paddingVertical: spacing.sm,
  },
  summaryCard: {
    marginBottom: spacing.md,
    marginHorizontal: spacing.md,
  },
  sectionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  sectionTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  errorText: {
    ...typography.caption,
    color: colors.error,
    marginBottom: spacing.sm,
  },
  summaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  summaryItem: {
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: 10,
    borderWidth: 1,
    minHeight: 94,
    padding: spacing.sm,
    width: '48%',
  },
  summaryIcon: {
    alignItems: 'center',
    backgroundColor: '#E7F1EE',
    borderRadius: 14,
    height: 28,
    justifyContent: 'center',
    marginBottom: spacing.sm,
    width: 28,
  },
  summaryIconWarning: {
    backgroundColor: '#FFF4E1',
  },
  summaryValue: {
    ...typography.heading,
    color: colors.textPrimary,
  },
  summaryLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  flowCard: {
    marginBottom: spacing.lg,
    marginHorizontal: spacing.md,
  },
  flowRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
  },
  flowStep: {
    alignItems: 'center',
    flex: 1,
    gap: spacing.xs,
  },
  flowLine: {
    backgroundColor: colors.border,
    height: 1,
    marginTop: 10,
    width: spacing.lg,
  },
  flowText: {
    ...typography.caption,
    color: colors.textSecondary,
    textAlign: 'center',
  },
});
