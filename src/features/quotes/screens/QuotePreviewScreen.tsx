import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Share, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppButton } from '../../../components/ui/AppButton';
import { AppCard } from '../../../components/ui/AppCard';
import { AppHeader } from '../../../components/ui/AppHeader';
import { AppScreen } from '../../../components/ui/AppScreen';
import { EmptyState } from '../../../components/ui/EmptyState';
import { routes } from '../../../constants/routes';
import { getPricingSettings } from '../../../database/repositories/PricingSettingsRepository';
import {
  createCashTransactionRepository,
  createCustomerRepository,
  createDesignRepository,
  createPaymentRepository,
  createJobRepository,
  createQuoteRepository,
} from '../../../database/repositories/createRepositories';
import { DesignProject } from '../../../domain/designs/entities/DesignProject';
import { createId } from '../../../domain/designs/utils/id';
import {
  calculateDesignPriceEstimate,
  DesignPriceEstimate,
} from '../../../domain/designs/pricing/calculateDesignPriceEstimate';
import { isGlasslessProductionDesign } from '../../../domain/designs/utils/designProductType';
import { Quote, QuoteItem } from '../../../domain/quotes/entities/Quote';
import { PaymentInstallment, PaymentPlan } from '../../../domain/payments/entities/PaymentPlan';
import {
  backupCashTransactionToCloud,
  backupDesignToCloud,
  backupJobToCloud,
  backupQuoteToCloud,
} from '../../../services/firebase/fullSyncService';
import { recordActivity } from '../../../services/activityLogService';
import { logger } from '../../../services/logger';
import { controlSizes, colors, radius, spacing, typography } from '../../../theme';
import { navigateBackOrReplace } from '../../../navigation/safeNavigation';
import {
  normalizePhone,
  normalizeTurkishPhone,
  normalizeTurkishWhatsAppPhone,
  sanitizePhoneInput,
} from '../../../utils/phone';
import {
  isValidDateInput,
  maxMoneyAmount,
  sanitizeDateInput,
  sanitizeDecimalInput,
  sanitizeIntegerInput,
} from '../../../utils/inputValidation';

export function QuotePreviewScreen() {
  const { designId } = useLocalSearchParams<{ designId: string }>();
  const [design, setDesign] = useState<DesignProject | null>(null);
  const [estimate, setEstimate] = useState<DesignPriceEstimate | null>(null);
  const [jobDesigns, setJobDesigns] = useState<DesignProject[]>([]);
  const [jobEstimates, setJobEstimates] = useState<DesignPriceEstimate[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [note, setNote] = useState('');
  const [quoteId, setQuoteId] = useState<string | null>(null);
  const [quoteItems, setQuoteItems] = useState<QuoteItem[]>([]);
  const [quoteTotal, setQuoteTotal] = useState<number | null>(null);
  const [paymentPlan, setPaymentPlan] = useState<PaymentPlan | null>(null);
  const [paymentInstallments, setPaymentInstallments] = useState<PaymentInstallment[]>([]);
  const [paidNowAmount, setPaidNowAmount] = useState('');
  const [installmentCount, setInstallmentCount] = useState('0');
  const [firstDueDate, setFirstDueDate] = useState(getLocalDateString());
  const [isEditingPaymentPlan, setIsEditingPaymentPlan] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const saveInFlightRef = useRef(false);
  const shareInFlightRef = useRef(false);
  const paymentInFlightRef = useRef(false);
  const paidAmount = calculatePaidAmount(paymentPlan, paymentInstallments);
  const activeTotal = Math.round(
    estimate ? getCurrentQuoteTotal(estimate, quoteTotal, jobDesigns, jobEstimates) : quoteTotal ?? 0,
  );
  const isFullyPaid = Boolean(paymentPlan && paidAmount >= activeTotal && activeTotal > 0);

  useFocusEffect(
    useCallback(() => {
      let isActive = true;

      async function loadQuote() {
        if (!designId) {
          setIsLoading(false);
          return;
        }

        setIsLoading(true);
        setError(null);
        try {
          const repository = await createDesignRepository();
          const loadedDesign = await repository.getById(designId);
          const pricingSettings = await getPricingSettings();

          if (!isActive) {
            return;
          }

          const loadedEstimate = loadedDesign ? calculateDesignPriceEstimate(loadedDesign, pricingSettings) : null;
          const loadedJobDesigns =
            loadedDesign?.jobId
              ? await repository.list({ jobId: loadedDesign.jobId, limit: 500 })
              : loadedDesign
                ? [loadedDesign]
                : [];
          const loadedJobEstimates = loadedJobDesigns.map((item) => calculateDesignPriceEstimate(item, pricingSettings));
          const currentQuoteItems = buildQuoteItems(loadedJobDesigns, loadedJobEstimates);
          const currentQuoteTotal = sumQuoteItems(currentQuoteItems);
          setDesign(loadedDesign);
          setEstimate(loadedEstimate);
          setJobDesigns(loadedJobDesigns);
          setJobEstimates(loadedJobEstimates);

          const quoteCustomerId = loadedDesign?.customerId ?? (await getDesignJobCustomerId(loadedDesign));
          if (quoteCustomerId) {
            const customerRepository = await createCustomerRepository();
            const customer = await customerRepository.getById(quoteCustomerId);
            setCustomerName(customer?.fullName ?? '');
            setCustomerPhone(customer?.phone ?? '');
          }

          const quoteRepository = await createQuoteRepository();
          const paymentRepository = await createPaymentRepository();
          const existingQuotes = await quoteRepository.list(
            loadedDesign?.jobId ? { jobId: loadedDesign.jobId, limit: 1 } : { designId, limit: 1 },
          );
          const existingQuote = existingQuotes[0];
          if (existingQuote) {
            const existingQuoteMatchesDesign = currentQuoteItems.length > 0
              ? quoteMatchesCurrentItems(existingQuote, currentQuoteItems)
              : false;
            setQuoteId(existingQuote.id);
            setQuoteItems(existingQuoteMatchesDesign ? existingQuote.items : currentQuoteItems);
            setQuoteTotal(existingQuoteMatchesDesign ? existingQuote.total : currentQuoteTotal);
            const plan = await paymentRepository.getPlanByQuoteId(existingQuote.id);
            setPaymentPlan(plan);
            setIsEditingPaymentPlan(false);
            if (plan) {
              setPaidNowAmount(String(plan.paidNowAmount));
              setInstallmentCount(String(plan.installmentCount));
              setFirstDueDate(plan.firstDueDate);
              setPaymentInstallments(await paymentRepository.listInstallmentsByPlan(plan.id));
            } else if (currentQuoteTotal > 0) {
              setPaidNowAmount(String(Math.round(existingQuoteMatchesDesign ? existingQuote.total : currentQuoteTotal)));
              setInstallmentCount('0');
            }
          } else if (currentQuoteTotal > 0) {
            setQuoteItems(currentQuoteItems);
            setQuoteTotal(currentQuoteTotal);
            setPaidNowAmount(String(Math.round(currentQuoteTotal)));
            setInstallmentCount('0');
          }
        } catch (loadError) {
          logger.error('Quote preview load failed', loadError);
          if (isActive) {
            setError('Teklif bilgileri yuklenemedi.');
          }
        } finally {
          if (isActive) {
            setIsLoading(false);
          }
        }
      }

      void loadQuote();

      return () => {
        isActive = false;
      };
    }, [designId]),
  );

  async function shareQuote() {
    if (!design || !estimate || isSharing || shareInFlightRef.current) {
      return;
    }

    shareInFlightRef.current = true;
    setIsSharing(true);
    try {
      await saveCurrentQuote('sent');
      await Share.share({
        message: buildQuoteMessageFromItems({
          items: getCurrentQuoteItems(design, estimate, jobDesigns, jobEstimates),
          total: getCurrentQuoteTotal(estimate, quoteTotal, jobDesigns, jobEstimates),
          customerName,
          customerPhone,
          note,
        }),
      });
    } catch (shareError) {
      logger.error('Quote share failed', shareError);
      setError('Teklif paylasilamadi.');
    } finally {
      shareInFlightRef.current = false;
      setIsSharing(false);
    }
  }

  async function sendSmsQuote() {
    if (!design || !estimate || isSharing || shareInFlightRef.current) {
      return;
    }

    const phone = normalizePhone(customerPhone);
    if (!phone) {
      setError('SMS icin musteri telefonu girilmeli.');
      return;
    }

    const body = encodeURIComponent(
      buildQuoteMessageFromItems({
        items: getCurrentQuoteItems(design, estimate, jobDesigns, jobEstimates),
        total: getCurrentQuoteTotal(estimate, quoteTotal, jobDesigns, jobEstimates),
        customerName,
        customerPhone,
        note,
      }),
    );
    const separator = Platform.OS === 'ios' ? '&' : '?';

    shareInFlightRef.current = true;
    setIsSharing(true);
    try {
      await saveCurrentQuote('sent');
      await Linking.openURL(`sms:${phone}${separator}body=${body}`);
    } catch (smsError) {
      logger.error('Quote SMS failed', smsError);
      setError('SMS uygulamasi acilamadi.');
    } finally {
      shareInFlightRef.current = false;
      setIsSharing(false);
    }
  }

  async function sendWhatsAppQuote() {
    if (!design || !estimate || isSharing || shareInFlightRef.current) {
      return;
    }

    const phone = normalizeTurkishWhatsAppPhone(customerPhone);
    if (!phone) {
      setError('WhatsApp icin musteri telefonu girilmeli.');
      return;
    }

    const text = encodeURIComponent(
      buildQuoteMessageFromItems({
        items: getCurrentQuoteItems(design, estimate, jobDesigns, jobEstimates),
        total: getCurrentQuoteTotal(estimate, quoteTotal, jobDesigns, jobEstimates),
        customerName,
        customerPhone,
        note,
      }),
    );

    shareInFlightRef.current = true;
    setIsSharing(true);
    try {
      await saveCurrentQuote('sent');
      await Linking.openURL(`https://wa.me/${phone}?text=${text}`);
    } catch (whatsAppError) {
      logger.error('Quote WhatsApp failed', whatsAppError);
      setError('WhatsApp acilamadi.');
    } finally {
      shareInFlightRef.current = false;
      setIsSharing(false);
    }
  }

  async function saveDraftQuote() {
    if (saveInFlightRef.current || isSaving) {
      return;
    }

    if (customerPhone.trim() && !normalizeTurkishPhone(customerPhone)) {
      setError('Telefon 05xxxxxxxxx formatinda olmali.');
      return;
    }

    saveInFlightRef.current = true;
    setIsSaving(true);
    try {
      await saveCurrentQuote('draft');
      setSaveMessage('Teklif kaydedildi.');
      setError(null);
    } catch (saveError) {
      logger.error('Quote draft save failed', saveError);
      setError('Teklif kaydedilemedi.');
    } finally {
      saveInFlightRef.current = false;
      setIsSaving(false);
    }
  }

  async function savePaymentPlan() {
    if (!design || !estimate || paymentInFlightRef.current || isSaving) {
      return;
    }

    const paidNow = parsePositiveAmount(paidNowAmount) ?? 0;
    const count = Number(installmentCount.trim());
    const displayedTotal = Math.round(getCurrentQuoteTotal(estimate, quoteTotal, jobDesigns, jobEstimates));

    if (
      paidNow < 0 ||
      paidNow > displayedTotal ||
      !Number.isInteger(count) ||
      count < 0 ||
      paidNow > maxMoneyAmount ||
      (count > 0 && !isValidDateInput(firstDueDate))
    ) {
      setError('Odeme plani icin pesinat, taksit sayisi ve tarih dogru girilmeli.');
      return;
    }

    if (count === 0 && paidNow < displayedTotal) {
      setError('Taksit yoksa alinan odeme toplam tutara esit olmali.');
      return;
    }

    if (count > 0 && paidNow >= displayedTotal) {
      setError('Taksit varsa pesinat toplam ucretten kucuk olmali.');
      return;
    }

    paymentInFlightRef.current = true;
    setIsSaving(true);
    try {
      const quote = await saveCurrentQuote('draft');
      if (!quote) {
        return;
      }

      const planFirstDueDate = count > 0 ? firstDueDate : getLocalDateString();
      let approvalFailed = false;

      if (count === 0) {
        const paymentRepository = await createPaymentRepository();
        const savedPlan = await paymentRepository.savePlan({
          quoteId: quote.id,
          designId: design.id,
          customerName: nullableTrim(customerName),
          totalAmount: displayedTotal,
          paidNowAmount: paidNow,
          installmentCount: 0,
          firstDueDate: planFirstDueDate,
          notes: nullableTrim(note) ?? 'Tamami pesin odendi.',
        });
        try {
          const transactionRepository = await createCashTransactionRepository();
          const savedTransaction = await transactionRepository.save({
            id: `cash-payment-${quote.id}`,
            type: 'income',
            category: 'job_payment',
            title: `${customerName || 'Musteri'} pesin odeme`,
            amount: paidNow,
            transactionDate: getLocalDateString(),
            customerId: quote.customerId,
            designId: design.id,
            notes: nullableTrim(note) ?? 'Teklif pesin odendi.',
          });
          void backupCashTransactionToCloud(savedTransaction);
        } catch (transactionError) {
          logger.error('Cash payment transaction save failed after plan save', transactionError);
        }
        void recordActivity({
          type: 'payment_saved',
          title: `${customerName || 'Musteri'} pesin odeme kaydedildi`,
          description: `${Math.round(paidNow).toLocaleString('tr-TR')} TL kasa gelirine eklendi.`,
          entityType: 'design',
          entityId: design.id,
          customerName: nullableTrim(customerName),
        });
        try {
          await approvePaidQuote(quote);
        } catch (approvalError) {
          approvalFailed = true;
          logger.error('Paid quote approval after cash payment failed', approvalError);
        }
        setPaymentPlan(savedPlan);
        setIsEditingPaymentPlan(false);
        setPaymentInstallments([]);
        setSaveMessage(
          approvalFailed
            ? 'Pesin odeme kaydedildi. Is durumunu Atolye onay adimina alirken sorun olustu.'
            : 'Pesin odeme kaydedildi ve is Atolye onay adimina alindi.',
        );
        setError(null);
        return;
      }

      const paymentRepository = await createPaymentRepository();
      const savedPlan = await paymentRepository.savePlan({
        quoteId: quote.id,
        designId: design.id,
        customerName: nullableTrim(customerName),
        totalAmount: displayedTotal,
        paidNowAmount: paidNow,
        installmentCount: count,
        firstDueDate: planFirstDueDate,
        notes: nullableTrim(note),
      });
      if (paidNow > 0) {
        try {
          const transactionRepository = await createCashTransactionRepository();
          const savedTransaction = await transactionRepository.save({
            id: `cash-down-payment-${quote.id}`,
            type: 'income',
            category: 'job_payment',
            title: `${customerName || 'Musteri'} pesinat odemesi`,
            amount: paidNow,
            transactionDate: getLocalDateString(),
            customerId: quote.customerId,
            designId: design.id,
            notes: nullableTrim(note) ?? 'Taksitli teklif pesinati.',
          });
          void backupCashTransactionToCloud(savedTransaction);
        } catch (transactionError) {
          logger.error('Down payment transaction save failed after plan save', transactionError);
        }
      }
      void recordActivity({
        type: 'payment_saved',
        title: `${customerName || 'Musteri'} odeme plani kaydedildi`,
        description: `${Math.round(paidNow).toLocaleString('tr-TR')} TL pesinat, ${count} taksit.`,
        entityType: 'design',
        entityId: design.id,
        customerName: nullableTrim(customerName),
      });
      try {
        await approvePaidQuote(quote);
      } catch (approvalError) {
        approvalFailed = true;
        logger.error('Paid quote approval after payment plan save failed', approvalError);
      }
      setPaymentPlan(savedPlan);
      setIsEditingPaymentPlan(false);
      setPaymentInstallments(await paymentRepository.listInstallmentsByPlan(savedPlan.id));
      setSaveMessage(
        approvalFailed
          ? 'Odeme plani kaydedildi. Is durumunu Atolye onay adimina alirken sorun olustu.'
          : 'Odeme plani kaydedildi ve is Atolye onay adimina alindi.',
      );
      setError(null);
    } catch (planError) {
      logger.error('Payment plan save failed', planError);
      setError('Odeme plani kaydedilemedi.');
    } finally {
      paymentInFlightRef.current = false;
      setIsSaving(false);
    }
  }

  async function saveInstallmentDates() {
    if (!paymentPlan || paymentInFlightRef.current || isSaving) {
      return;
    }

    if (paymentInstallments.some((installment) => !isValidDate(installment.dueDate))) {
      setError('Taksit tarihlerinin formati YYYY-AA-GG olmali.');
      return;
    }

    paymentInFlightRef.current = true;
    setIsSaving(true);
    try {
      const paymentRepository = await createPaymentRepository();
      const updatedInstallments: PaymentInstallment[] = [];
      for (const installment of paymentInstallments) {
        updatedInstallments.push(
          await paymentRepository.updateInstallmentDueDate(installment.id, installment.dueDate),
        );
      }
      setPaymentInstallments(updatedInstallments);
      setSaveMessage('Taksit tarihleri kaydedildi.');
      setError(null);
    } catch (dateError) {
      logger.error('Payment installment dates save failed', dateError);
      setError('Taksit tarihleri kaydedilemedi.');
    } finally {
      paymentInFlightRef.current = false;
      setIsSaving(false);
    }
  }

  function updateInstallmentDate(id: string, dueDate: string) {
    setPaymentInstallments((current) =>
      current.map((installment) =>
        installment.id === id ? { ...installment, dueDate } : installment,
      ),
    );
    setError(null);
    setSaveMessage(null);
  }

  function openPdfPreview(type: 'quote' | 'production') {
    if (!design) {
      return;
    }

    router.push(
      routes.designPdfPreview(design.id, type, customerName, customerPhone, note, {
        quoteId,
        jobId: design.jobId,
      }),
    );
  }

  async function saveCurrentQuote(status: Quote['status']): Promise<Quote | null> {
    if (!design || !estimate) {
      return null;
    }

    const normalizedCustomerPhone = customerPhone.trim() ? normalizeTurkishPhone(customerPhone) : null;
    if (customerPhone.trim() && !normalizedCustomerPhone) {
      setError('Telefon 05xxxxxxxxx formatinda olmali.');
      return null;
    }

    const repository = await createQuoteRepository();
    const id = quoteId ?? createId();
    const items = getCurrentQuoteItems(design, estimate, jobDesigns, jobEstimates);
    const total = getCurrentQuoteTotal(estimate, quoteTotal, jobDesigns, jobEstimates);
    const primaryItem = items[0] ?? createQuoteItem(design, estimate);
    const message = buildQuoteMessageFromItems({
      items,
      total,
      customerName,
      customerPhone: normalizedCustomerPhone ?? '',
      note,
    });
    const saved = await repository.save({
      id,
      designId: primaryItem.designId,
      jobId: design.jobId,
      customerId: design.customerId ?? (await getDesignJobCustomerId(design)),
      designName: items.length > 1 ? `${items.length} tasarımlı teklif` : primaryItem.designName,
      customerName: nullableTrim(customerName),
      customerPhone: normalizedCustomerPhone,
      note: nullableTrim(note),
      status,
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
      message,
    });

    setQuoteId(saved.id);
    setQuoteItems(saved.items);
    setQuoteTotal(saved.total);
    setSaveMessage(status === 'sent' ? 'Teklif gonderildi olarak kaydedildi.' : 'Teklif kaydedildi.');
    void backupQuoteToCloud(saved);

    if (status === 'sent' && design.jobStatus === 'draft') {
      const designRepository = await createDesignRepository();
      const updatedDesign = await designRepository.update({ ...design, jobStatus: 'quoted' });
      setDesign(updatedDesign);
      void backupDesignToCloud(updatedDesign);
    }

    return saved;
  }

  if (isLoading) {
    return (
      <AppScreen centered>
        <ActivityIndicator color={colors.primary} />
      </AppScreen>
    );
  }

  if (!design || !estimate) {
    return (
      <AppScreen centered>
        <EmptyState
          title="Teklif olusturulamadi"
          description={error ?? 'Tasarim kaydi bulunamadi.'}
          action={<AppButton label="Tasarimlara Don" onPress={() => router.replace(routes.designs)} />}
        />
      </AppScreen>
    );
  }

  const glasslessProduction = isGlasslessProductionDesign(design);
  const isJobQuote = jobDesigns.length > 1;
  const displayedQuoteItems = quoteItems.length > 0 ? quoteItems : getCurrentQuoteItems(design, estimate, jobDesigns, jobEstimates);
  const displayedTotal = quoteTotal ?? (sumQuoteItems(displayedQuoteItems) || estimate.total);
  const paymentInputsLocked = Boolean(paymentPlan && isFullyPaid && !isEditingPaymentPlan);

  return (
    <AppScreen>
      <AppHeader
        title="Teklif"
        subtitle={isJobQuote ? `${jobDesigns.length} tasarımlı iş teklifi` : design.name}
        rightAction={<AppButton label="Geri" variant="ghost" size="small" onPress={() => navigateBackOrReplace()} />}
      />

      <AppCard style={styles.formCard}>
        <SectionHeader icon="person-outline" title="Musteri bilgisi" />
        <TextInput
          accessibilityLabel="Musteri adi"
          onChangeText={setCustomerName}
          placeholder="Musteri adi"
          placeholderTextColor={colors.textSecondary}
          style={styles.input}
          value={customerName}
        />
        <TextInput
          accessibilityLabel="Telefon"
          keyboardType="phone-pad"
          onChangeText={(value) => setCustomerPhone(sanitizePhoneInput(value))}
          placeholder="Telefon"
          placeholderTextColor={colors.textSecondary}
          style={styles.input}
          value={customerPhone}
        />
        <TextInput
          accessibilityLabel="Teklif notu"
          multiline
          onChangeText={setNote}
          placeholder="Not"
          placeholderTextColor={colors.textSecondary}
          style={[styles.input, styles.noteInput]}
          textAlignVertical="top"
          value={note}
        />
      </AppCard>

      <AppCard style={styles.summaryCard}>
        <View style={styles.totalBox}>
          <View style={styles.totalTextGroup}>
            <Text style={styles.totalLabel}>{isJobQuote ? 'İş teklif toplamı' : 'Tahmini toplam'}</Text>
            <Text style={styles.totalValue}>{formatCurrency(displayedTotal)}</Text>
          </View>
          <View style={styles.totalBadge}>
            <Text style={styles.totalBadgeText}>{displayedQuoteItems.length} satir</Text>
          </View>
        </View>
        <View style={styles.metricGrid}>
          <Metric label="Tasarim" value={String(displayedQuoteItems.length)} />
          <Metric label="Adet" value={String(displayedQuoteItems.reduce((sum, item) => sum + item.quantity, 0))} />
          <Metric label="Birim" value={formatCurrency(estimate.unitTotal)} />
        </View>
        {isJobQuote ? (
          <>
            {displayedQuoteItems.slice(0, 6).map((item, index) => (
              <QuoteItemRow
                key={item.id}
                index={index + 1}
                item={item}
              />
            ))}
          </>
        ) : (
          <>
            <Info label="Tasarim" value={design.name} />
            <Info label="Olcu" value={`${design.width} x ${design.height} mm`} />
            <Info label="Adet" value={String(design.quantity)} />
          </>
        )}
        {displayedQuoteItems.length > 6 ? (
          <Info label="Diğer satırlar" value={String(displayedQuoteItems.length - 6)} />
        ) : null}
        <Info label="Profil kalitesi" value={estimate.selectedProfileSystem.name} />
        <Info label="Renk" value={estimate.selectedColor.name} />
        <Info label="Profil" value={`${estimate.profileLengthMeters} m`} />
        {!glasslessProduction ? (
          <>
            <Info label="Cam tipi" value={estimate.selectedGlassType.name} />
            <Info label="Cam alani" value={`${estimate.glassAreaSquareMeters} m2`} />
          </>
        ) : null}
        <Info label="Birim fiyat" value={formatCurrency(estimate.unitTotal)} />
      </AppCard>

      <AppCard style={styles.actionsCard}>
        <SectionHeader icon="document-text-outline" title="PDF ön izleme" />
        <View style={styles.actionRow}>
          <AppButton
            label="Teklif PDF"
            variant="secondary"
            size="medium"
            onPress={() => openPdfPreview('quote')}
            style={styles.actionButton}
          />
          <AppButton
            label="Imalat PDF"
            variant="secondary"
            size="medium"
            onPress={() => openPdfPreview('production')}
            style={styles.actionButton}
          />
        </View>
      </AppCard>

      <AppCard style={styles.breakdownCard}>
        <SectionHeader icon="calculator-outline" title="Fiyat dokumu" />
        <Info label="Profil tutari" value={formatCurrency(estimate.profileSubtotal)} />
        {!glasslessProduction ? <Info label="Cam tutari" value={formatCurrency(estimate.glassSubtotal)} /> : null}
        <Info label="Aksam/kayit" value={formatCurrency(estimate.hardwareSubtotal)} />
        {estimate.archSubtotal > 0 ? <Info label="Kemer farki" value={formatCurrency(estimate.archSubtotal)} /> : null}
        <Info label="Malzeme karsiligi" value={formatCurrency(estimate.materialSubtotal)} />
        <Info label={`Hizmet payi (%${estimate.rates.serviceLaborRate})`} value={formatCurrency(estimate.serviceLaborSubtotal)} />
        <Info label="Renk katsayisi" value={`x${estimate.colorMultiplier}`} />
      </AppCard>

      <AppCard style={styles.breakdownCard}>
        <SectionHeader icon="card-outline" title="Odeme plani" />
        <Info label="Toplam ucret" value={formatCurrency(displayedTotal)} />
        {paymentPlan ? <Info label="Odenen" value={formatCurrency(paidAmount)} /> : null}
        {paymentPlan ? <Info label="Kalan" value={formatCurrency(Math.max(0, activeTotal - paidAmount))} /> : null}
        <View style={styles.actionRow}>
          <TextInput
            accessibilityLabel="Pesinat"
            keyboardType="numeric"
            onChangeText={(value) => setPaidNowAmount(sanitizeDecimalInput(value))}
            placeholder="Simdi alinacak"
            placeholderTextColor={colors.textSecondary}
            style={[styles.input, styles.actionButton, styles.compactInput]}
            editable={!paymentInputsLocked}
            value={paidNowAmount}
          />
          <TextInput
            accessibilityLabel="Taksit sayisi"
            keyboardType="numeric"
            onChangeText={(value) => setInstallmentCount(sanitizeIntegerInput(value))}
            placeholder="Taksit (0 pesin)"
            placeholderTextColor={colors.textSecondary}
            style={[styles.input, styles.actionButton, styles.compactInput]}
            editable={!paymentInputsLocked}
            value={installmentCount}
          />
        </View>
        <Text style={styles.helperText}>
          Tamami pesin alindiyse simdi alinacak tutari toplam ucret yapip taksit sayisini 0 girin.
        </Text>
        <TextInput
          accessibilityLabel="Ilk odeme tarihi"
          onChangeText={(value) => setFirstDueDate(sanitizeDateInput(value))}
          placeholder="YYYY-AA-GG"
          placeholderTextColor={colors.textSecondary}
          style={[styles.input, styles.compactInput]}
          editable={!paymentInputsLocked}
          value={firstDueDate}
        />
        <AppButton
          label={paymentInputsLocked ? 'Odeme Planini Duzenle' : paymentPlan ? 'Odeme Planini Guncelle' : 'Odemeyi Kaydet'}
          size="medium"
          loading={isSaving}
          disabled={isSaving}
          onPress={() => {
            if (paymentInputsLocked) {
              setIsEditingPaymentPlan(true);
              setSaveMessage('Odeme plani duzenlemeye acildi.');
              setError(null);
              return;
            }
            void savePaymentPlan();
          }}
        />
        {paymentPlan ? (
          <View style={styles.installments}>
            {paymentInstallments.map((installment) => (
              <View key={installment.id} style={styles.installmentRow}>
                <View style={styles.installmentInfo}>
                  <Text style={styles.infoLabel}>{installment.sequence}. taksit</Text>
                  <Text style={styles.infoValue}>{formatCurrency(installment.amount)}</Text>
                </View>
                <TextInput
                  accessibilityLabel={`${installment.sequence}. taksit tarihi`}
                  onChangeText={(value) => updateInstallmentDate(installment.id, sanitizeDateInput(value))}
                  placeholder="YYYY-AA-GG"
                  placeholderTextColor={colors.textSecondary}
                  style={styles.input}
                  value={installment.dueDate}
                />
              </View>
            ))}
            <AppButton
              label="Taksit Tarihlerini Kaydet"
              variant="secondary"
              size="medium"
              loading={isSaving}
              disabled={isSaving}
              onPress={() => void saveInstallmentDates()}
            />
          </View>
        ) : null}
      </AppCard>

      {saveMessage ? <Text style={styles.success}>{saveMessage}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <AppCard style={styles.actionsCard}>
        <SectionHeader icon="send-outline" title="Teklif islemleri" />
        <View style={styles.actionRow}>
          <AppButton
            label="Teklifi Kaydet"
            size="medium"
            loading={isSaving}
            disabled={isSaving}
            onPress={() => void saveDraftQuote()}
            style={styles.actionButton}
          />
          <AppButton
            label="Teklifi Paylas"
            variant="secondary"
            size="medium"
            loading={isSharing}
            disabled={isSharing}
            onPress={() => void shareQuote()}
            style={styles.actionButton}
          />
        </View>
      </AppCard>

      <AppCard style={styles.actionsCard}>
        <SectionHeader icon="chatbubble-ellipses-outline" title="Musteriye gonder" />
        <View style={styles.actionRow}>
          <AppButton
            label="WhatsApp"
            variant="secondary"
            size="small"
            disabled={isSharing}
            onPress={() => void sendWhatsAppQuote()}
            style={styles.actionButton}
          />
          <AppButton
            label="SMS"
            variant="secondary"
            size="small"
            disabled={isSharing}
            onPress={() => void sendSmsQuote()}
            style={styles.actionButton}
          />
        </View>
      </AppCard>

      <AppCard style={styles.actionsCard}>
        <SectionHeader icon="create-outline" title="Tasarım" />
        <AppButton
          label="Tasarimi Duzenle"
          variant="secondary"
          size="medium"
          onPress={() => router.push(routes.designEditor(design.id))}
        />
      </AppCard>
    </AppScreen>
  );
}

async function getDesignJobCustomerId(design: DesignProject | null): Promise<string | null> {
  if (!design?.jobId) {
    return null;
  }

  const jobRepository = await createJobRepository();
  const job = await jobRepository.getById(design.jobId);
  return job?.customerId ?? null;
}

async function approvePaidQuote(quote: Quote): Promise<void> {
  const quoteRepository = await createQuoteRepository();
  const designRepository = await createDesignRepository();
  const jobRepository = await createJobRepository();

  const acceptedQuote = await quoteRepository.updateStatus(quote.id, 'accepted');
  void backupQuoteToCloud(acceptedQuote);
  void recordActivity({
    type: 'quote_accepted',
    title: `${quote.customerName ?? quote.designName} teklifi onaylandi`,
    description: 'Teklif kabul edildi ve is Atolye onay adimina alindi.',
    entityType: 'quote',
    entityId: acceptedQuote.id,
    customerName: quote.customerName,
  });

  const quoteDesignIds = quote.items.length > 0 ? quote.items.map((item) => item.designId) : [quote.designId];
  let approvedJobId: string | null = null;

  for (const quoteDesignId of quoteDesignIds) {
    const currentDesign = await designRepository.getById(quoteDesignId);
    if (!currentDesign) {
      continue;
    }

    approvedJobId = approvedJobId ?? currentDesign.jobId;
    if (!['production', 'installation', 'done'].includes(currentDesign.jobStatus)) {
      const updatedDesign = await designRepository.update({ ...currentDesign, jobStatus: 'approved' });
      void backupDesignToCloud(updatedDesign);
    }
  }

  if (approvedJobId) {
    const updatedJob = await jobRepository.updateStatus(approvedJobId, 'approved');
    void backupJobToCloud(updatedJob);
  }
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

function QuoteItemRow({ index, item }: { index: number; item: QuoteItem }) {
  return (
    <View style={styles.quoteItemRow}>
      <View style={styles.quoteItemIndex}>
        <Text style={styles.quoteItemIndexText}>{index}</Text>
      </View>
      <View style={styles.quoteItemBody}>
        <Text numberOfLines={1} style={styles.quoteItemTitle}>{item.designName}</Text>
        <Text style={styles.quoteItemMeta}>
          {item.width} x {item.height} mm - {item.quantity} adet
        </Text>
      </View>
      <Text style={styles.quoteItemTotal}>{formatCurrency(item.lineTotal)}</Text>
    </View>
  );
}

function calculatePaidAmount(
  paymentPlan: PaymentPlan | null,
  installments: PaymentInstallment[],
): number {
  if (!paymentPlan) {
    return 0;
  }

  return Math.min(
    paymentPlan.totalAmount,
    paymentPlan.paidNowAmount +
      installments
        .filter((installment) => installment.status === 'paid')
        .reduce((sum, installment) => sum + installment.amount, 0),
  );
}

function quoteMatchesCurrentItems(
  quote: Quote,
  currentItems: QuoteItem[],
): boolean {
  const items = quote.items.length > 0 ? quote.items : [{
    id: `legacy-${quote.designId}`,
    designId: quote.designId,
    designName: quote.designName,
    width: quote.width,
    height: quote.height,
    quantity: quote.quantity,
    profileSystemName: quote.profileSystemName,
    colorName: quote.colorName,
    glassTypeName: quote.glassTypeName,
    unitTotal: quote.unitTotal,
    lineTotal: quote.total,
  }];

  if (items.length !== currentItems.length) {
    return false;
  }

  return currentItems.every((currentItem) => {
    const quoteItem = items.find((item) => item.designId === currentItem.designId);

    return (
      quoteItem?.width === currentItem.width &&
      quoteItem.height === currentItem.height &&
      quoteItem.quantity === currentItem.quantity &&
      Math.round(quoteItem.lineTotal) === Math.round(currentItem.lineTotal)
    );
  });
}

function getCurrentQuoteItems(
  design: DesignProject,
  estimate: DesignPriceEstimate,
  jobDesigns: DesignProject[],
  jobEstimates: DesignPriceEstimate[],
): QuoteItem[] {
  const items = buildQuoteItems(jobDesigns, jobEstimates);
  return items.length > 0 ? items : [createQuoteItem(design, estimate)];
}

function getCurrentQuoteTotal(
  estimate: DesignPriceEstimate,
  quoteTotal: number | null,
  jobDesigns: DesignProject[],
  jobEstimates: DesignPriceEstimate[],
): number {
  if (typeof quoteTotal === 'number') {
    return quoteTotal;
  }

  const total = sumQuoteItems(buildQuoteItems(jobDesigns, jobEstimates));
  return total > 0 ? total : estimate.total;
}

function buildQuoteItems(designs: DesignProject[], estimates: DesignPriceEstimate[]): QuoteItem[] {
  return designs.flatMap((item, index) => {
    const estimate = estimates[index];
    return estimate ? [createQuoteItem(item, estimate)] : [];
  });
}

function createQuoteItem(design: DesignProject, estimate: DesignPriceEstimate): QuoteItem {
  const glasslessProduction = isGlasslessProductionDesign(design);
  return {
    id: `quote-item-${design.id}`,
    designId: design.id,
    designName: design.name,
    width: design.width,
    height: design.height,
    quantity: design.quantity,
    profileSystemName: estimate.selectedProfileSystem.name,
    colorName: estimate.selectedColor.name,
    glassTypeName: glasslessProduction ? '-' : estimate.selectedGlassType.name,
    unitTotal: estimate.unitTotal,
    lineTotal: estimate.total,
  };
}

function sumQuoteItems(items: QuoteItem[]): number {
  return items.reduce((sum, item) => sum + item.lineTotal, 0);
}

function buildQuoteMessageFromItems({
  items,
  total,
  customerName,
  customerPhone,
  note,
}: {
  items: QuoteItem[];
  total: number;
  customerName: string;
  customerPhone: string;
  note: string;
}): string {
  const primaryItem = items[0];
  const lines: (string | null)[] = [
    'PVC Teklif',
    customerName.trim() ? `Musteri: ${customerName.trim()}` : null,
    customerPhone.trim() ? `Telefon: ${customerPhone.trim()}` : null,
  ];

  if (items.length > 1) {
    lines.push(`Tasarim sayisi: ${items.length}`);
    lines.push(`Toplam adet: ${items.reduce((sum, item) => sum + item.quantity, 0)}`);
    items.forEach((item, index) => {
      lines.push(
        `${index + 1}. ${item.designName}: ${item.width} x ${item.height} mm, ${item.quantity} adet, ${formatCurrency(item.lineTotal)}`,
      );
    });
  } else if (primaryItem) {
    lines.push(`Tasarim: ${primaryItem.designName}`);
    lines.push(`Olcu: ${primaryItem.width} x ${primaryItem.height} mm`);
    lines.push(`Adet: ${primaryItem.quantity}`);
  }

  lines.push(primaryItem ? `Profil: ${primaryItem.profileSystemName}` : null);
  lines.push(primaryItem ? `Renk: ${primaryItem.colorName}` : null);
  lines.push(primaryItem && primaryItem.glassTypeName !== '-' ? `Cam: ${primaryItem.glassTypeName}` : null);
  lines.push(primaryItem ? `Birim fiyat: ${formatCurrency(primaryItem.unitTotal)}` : null);
  lines.push(`Toplam: ${formatCurrency(total)}`);
  lines.push(note.trim() ? `Not: ${note.trim()}` : null);

  return lines.filter(Boolean).join('\n');
}

function formatCurrency(value: number): string {
  return `${Math.round(value).toLocaleString('tr-TR')} TL`;
}

function nullableTrim(value: string): string | null {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function getLocalDateString(): string {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parsePositiveAmount(value: string): number | null {
  if (!value.trim()) {
    return null;
  }

  const parsed = Number(value.replace(',', '.').trim());
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function isValidDate(value: string): boolean {
  return isValidDateInput(value);
}

const styles = StyleSheet.create({
  formCard: {
    gap: spacing.sm,
  },
  summaryCard: {
    gap: spacing.md,
  },
  breakdownCard: {
    gap: spacing.sm,
  },
  actionsCard: {
    gap: spacing.sm,
  },
  installments: {
    gap: spacing.xs,
  },
  installmentRow: {
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    gap: spacing.xs,
    padding: spacing.sm,
  },
  installmentInfo: {
    flexDirection: 'row',
    gap: spacing.md,
    justifyContent: 'space-between',
  },
  actionRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  actionButton: {
    flex: 1,
  },
  inputGrid: {
    gap: spacing.sm,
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
  sectionTitle: {
    ...typography.heading,
    color: colors.textPrimary,
    fontSize: 18,
    lineHeight: 24,
  },
  input: {
    ...typography.body,
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    color: colors.textPrimary,
    minHeight: controlSizes.medium,
    paddingHorizontal: spacing.sm,
  },
  compactInput: {
    minHeight: controlSizes.medium,
  },
  noteInput: {
    minHeight: 76,
    paddingTop: spacing.sm,
  },
  totalBox: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    flexDirection: 'row',
    gap: spacing.md,
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
    padding: spacing.md,
  },
  totalTextGroup: {
    flex: 1,
    minWidth: 0,
  },
  totalLabel: {
    ...typography.caption,
    color: colors.surface,
  },
  totalValue: {
    ...typography.heading,
    color: colors.surface,
    fontSize: 24,
    lineHeight: 38,
  },
  totalBadge: {
    backgroundColor: '#E7F1EE',
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
  },
  totalBadgeText: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '900',
    lineHeight: 14,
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
  quoteItemRow: {
    alignItems: 'center',
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    padding: spacing.sm,
  },
  quoteItemIndex: {
    alignItems: 'center',
    backgroundColor: colors.background,
    borderRadius: radius.full,
    height: controlSizes.small,
    justifyContent: 'center',
    width: controlSizes.small,
  },
  quoteItemIndexText: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '900',
  },
  quoteItemBody: {
    flex: 1,
    minWidth: 0,
  },
  quoteItemTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  quoteItemMeta: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  quoteItemTotal: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '900',
    textAlign: 'right',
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
    ...typography.body,
    color: colors.textSecondary,
    flex: 1,
  },
  infoValue: {
    ...typography.body,
    color: colors.textPrimary,
    flex: 1,
    fontWeight: '700',
    textAlign: 'right',
  },
  error: {
    ...typography.caption,
    color: colors.error,
  },
  success: {
    ...typography.caption,
    color: colors.success,
  },
  helperText: {
    ...typography.caption,
    color: colors.textSecondary,
  },
});
