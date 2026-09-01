import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { AppButton } from '../../../components/ui/AppButton';
import { AppHeader } from '../../../components/ui/AppHeader';
import { AppScreen } from '../../../components/ui/AppScreen';
import { EmptyState } from '../../../components/ui/EmptyState';
import { getPricingSettings } from '../../../database/repositories/PricingSettingsRepository';
import {
  createDesignRepository,
  createJobRepository,
  createQuoteRepository,
  createStockRepository,
} from '../../../database/repositories/createRepositories';
import { DesignProject } from '../../../domain/designs/entities/DesignProject';
import {
  calculateDesignPriceEstimate,
  DesignPriceEstimate,
} from '../../../domain/designs/pricing/calculateDesignPriceEstimate';
import { Quote, QuoteItem } from '../../../domain/quotes/entities/Quote';
import { navigateBackOrReplace } from '../../../navigation/safeNavigation';
import { logger } from '../../../services/logger';
import { colors, spacing, typography } from '../../../theme';
import { AccessDeniedScreen } from '../../access/AccessDeniedScreen';
import { useCurrentUserAccess } from '../../access/useCurrentUserAccess';
import { preparePdfDataForDesign } from '../services/pdfDataPreparationService';
import {
  buildCustomerQuotePdfHtml,
  buildJobProductionPdfHtml,
  buildProductionPdfHtml,
  sharePdfHtml,
} from '../services/pdfService';

type PdfPreviewType = 'quote' | 'production';

export function PdfPreviewScreen() {
  const access = useCurrentUserAccess();
  const { designId, type, customerName, customerPhone, note, quoteId, jobId } = useLocalSearchParams<{
    designId: string;
    type?: PdfPreviewType;
    customerName?: string;
    customerPhone?: string;
    note?: string;
    quoteId?: string;
    jobId?: string;
  }>();
  const [html, setHtml] = useState('');
  const [title, setTitle] = useState('PDF Onizle');
  const [isLoading, setIsLoading] = useState(true);
  const [isSharing, setIsSharing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const previewType: PdfPreviewType = type === 'production' ? 'production' : 'quote';
  const canOpenPreview = previewType === 'production' ? access.has('VIEW_WORKSHOP') : access.has('VIEW_QUOTES');
  const showPrices = !access.isLoading && access.has('VIEW_PRICES');

  useEffect(() => {
    let isActive = true;

    async function loadPreview() {
      if (!canOpenPreview) {
        setIsLoading(false);
        return;
      }

      if (!designId) {
        setError('Tasarim kaydi bulunamadi.');
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      setError(null);
      try {
        const designRepository = await createDesignRepository();
        const design = await designRepository.getById(designId);
        const pricingSettings = await getPricingSettings();

        if (!design) {
          setError('Tasarim kaydi bulunamadi.');
          return;
        }

        const resolvedJobId = jobId ?? design.jobId;
        if (previewType === 'quote' && resolvedJobId) {
          const jobDesigns = await designRepository.list({ jobId: resolvedJobId, limit: 500 });

          if (jobDesigns.length > 1) {
            const estimates = jobDesigns.map((item) => calculateDesignPriceEstimate(item, pricingSettings));
            const quote = buildPreviewJobQuote({
              design,
              designs: jobDesigns,
              estimates,
              customerName: customerName ?? '',
              customerPhone: customerPhone ?? '',
              note: note ?? '',
            });
            const nextHtml = await buildCustomerQuotePdfHtml({ quote });

            if (isActive) {
              setHtml(nextHtml);
              setTitle('Teklif PDF Onizle');
            }
            return;
          }
        }

        if (previewType === 'production' && resolvedJobId) {
          const jobDesigns = await designRepository.list({ jobId: resolvedJobId, limit: 500 });

          if (jobDesigns.length > 1) {
            const jobRepository = await createJobRepository();
            const stockRepository = await createStockRepository();
            const estimates = jobDesigns.map((item) => calculateDesignPriceEstimate(item, pricingSettings));
            const [job, stockItems] = await Promise.all([
              jobRepository.getById(resolvedJobId),
              stockRepository.list({ includeInactive: false, limit: 500 }),
            ]);
            const nextHtml = await buildJobProductionPdfHtml({
              jobName: job?.name ?? design.name,
              customerName: customerName ?? '',
              customerPhone: customerPhone ?? '',
              quoteTotal: showPrices ? estimates.reduce((sum, item) => sum + item.total, 0) : null,
              designs: jobDesigns,
              rates: pricingSettings,
              stockItems,
              showPrices,
            });

            if (isActive) {
              setHtml(nextHtml);
              setTitle('Toplu Imalat PDF Onizle');
            }
            return;
          }
        }

        if (previewType === 'quote' && quoteId) {
          const quoteRepository = await createQuoteRepository();
          const quote = await quoteRepository.getById(quoteId);

          if (!quote) {
            setError('Teklif kaydi bulunamadi.');
            return;
          }

          const nextHtml = await buildCustomerQuotePdfHtml({ quote });
          if (isActive) {
            setHtml(nextHtml);
            setTitle('Teklif PDF Onizle');
          }
          return;
        }

        const estimate = calculateDesignPriceEstimate(design, pricingSettings);
        const preparedPdfData = await preparePdfDataForDesign(design);
        const input = {
          design,
          estimate,
          customerName: customerName ?? '',
          customerPhone: customerPhone ?? '',
          note: note ?? '',
          quotePdfData: preparedPdfData?.quotePdfData,
          workshopPdfData: preparedPdfData?.workshopPdfData,
          showPrices,
        };
        const nextHtml =
          previewType === 'production'
            ? await buildProductionPdfHtml(input)
            : await buildCustomerQuotePdfHtml(input);

        if (isActive) {
          setHtml(nextHtml);
          setTitle(previewType === 'production' ? 'Imalat PDF Onizle' : 'Teklif PDF Onizle');
        }
      } catch (previewError) {
        logger.error('PDF preview load failed', previewError);
        if (isActive) {
          setError('PDF onizleme hazirlanamadi.');
        }
      } finally {
        if (isActive) {
          setIsLoading(false);
        }
      }
    }

    void loadPreview();

    return () => {
      isActive = false;
    };
  }, [canOpenPreview, customerName, customerPhone, designId, jobId, note, previewType, quoteId, showPrices]);

  async function sharePreviewPdf() {
    if (!html || isSharing) {
      return;
    }

    setIsSharing(true);
    try {
      await sharePdfHtml(html, previewType === 'production' ? 'PVC imalat formu.pdf' : 'PVC teklif.pdf');
    } catch (shareError) {
      logger.error('PDF preview share failed', shareError);
      setError('PDF paylasilamadi.');
    } finally {
      setIsSharing(false);
    }
  }

  if (access.isLoading || isLoading) {
    return (
      <AppScreen centered scroll={false}>
        <ActivityIndicator color={colors.primary} />
      </AppScreen>
    );
  }

  if (!canOpenPreview) {
    return <AccessDeniedScreen />;
  }

  if (error || !html) {
    return (
      <AppScreen centered>
        <EmptyState
          title="PDF acilamadi"
          description={error ?? 'Onizleme olusturulamadi.'}
          action={<AppButton label="Geri Don" onPress={() => navigateBackOrReplace()} />}
        />
      </AppScreen>
    );
  }

  return (
    <AppScreen scroll={false} contentStyle={styles.screen}>
      <AppHeader
        title={title}
        subtitle="Gondermeden once kontrol edin"
        rightAction={<AppButton label="Geri" variant="ghost" size="small" onPress={() => navigateBackOrReplace()} />}
      />
      {previewType === 'production' ? (
        <Text style={styles.warning}>
          Imalat olculeri tasarimdan hesaplanir. Uretimden once saha olcusu ve profil sistem kartlariyla son kontrol yapin.
        </Text>
      ) : null}
      <View style={styles.viewer}>
        <WebView
          originWhitelist={['*']}
          source={{ html }}
          style={styles.webView}
        />
      </View>
      <AppButton
        label="PDF Paylas"
        loading={isSharing}
        disabled={isSharing}
        onPress={() => void sharePreviewPdf()}
      />
    </AppScreen>
  );
}

function buildPreviewJobQuote({
  design,
  designs,
  estimates,
  customerName,
  customerPhone,
  note,
}: {
  design: DesignProject;
  designs: DesignProject[];
  estimates: DesignPriceEstimate[];
  customerName: string;
  customerPhone: string;
  note: string;
}): Quote {
  const items = designs.flatMap((item, index) => {
    const estimate = estimates[index];
    return estimate ? [createPreviewQuoteItem(item, estimate)] : [];
  });
  const firstEstimate = estimates[0];
  const primaryItem =
    items[0] ??
    (firstEstimate
      ? createPreviewQuoteItem(design, firstEstimate)
      : {
          id: `quote-item-${design.id}`,
          designId: design.id,
          designName: design.name,
          width: design.width,
          height: design.height,
          quantity: design.quantity,
          profileSystemName: '-',
          colorName: '-',
          glassTypeName: '-',
          unitTotal: 0,
          lineTotal: 0,
        });
  const now = new Date().toISOString();
  const total = items.reduce((sum, item) => sum + item.lineTotal, 0);

  return {
    id: `preview-${design.jobId ?? design.id}`,
    designId: primaryItem.designId,
    jobId: design.jobId,
    customerId: design.customerId,
    designName: `${items.length} tasarimli teklif`,
    customerName: customerName.trim() || null,
    customerPhone: customerPhone.trim() || null,
    note: note.trim() || null,
    status: 'draft',
    items,
    subtotal: total,
    discountTotal: 0,
    width: primaryItem.width,
    height: primaryItem.height,
    quantity: items.reduce((sum, item) => sum + item.quantity, 0),
    profileSystemName: primaryItem.profileSystemName,
    colorName: primaryItem.colorName,
    glassTypeName: primaryItem.glassTypeName,
    unitTotal: primaryItem.unitTotal,
    total,
    message: '',
    createdAt: now,
    updatedAt: now,
  };
}

function createPreviewQuoteItem(design: DesignProject, estimate: DesignPriceEstimate): QuoteItem {
  return {
    id: `quote-item-${design.id}`,
    designId: design.id,
    designName: design.name,
    width: design.width,
    height: design.height,
    quantity: design.quantity,
    profileSystemName: estimate.selectedProfileSystem.name,
    colorName: estimate.selectedColor.name,
    glassTypeName: estimate.selectedGlassType.name,
    unitTotal: estimate.unitTotal,
    lineTotal: estimate.total,
  };
}

const styles = StyleSheet.create({
  screen: {
    gap: spacing.md,
  },
  warning: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  viewer: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: 8,
    borderWidth: 1,
    flex: 1,
    overflow: 'hidden',
  },
  webView: {
    flex: 1,
  },
});
