import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ComponentProps, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  ViewStyle,
} from 'react-native';

import { AppButton } from '../../../components/ui/AppButton';
import { AppScreen } from '../../../components/ui/AppScreen';
import { EmptyState } from '../../../components/ui/EmptyState';
import { routes } from '../../../constants/routes';
import {
  createCustomerRepository,
  createJobRepository,
} from '../../../database/repositories/createRepositories';
import { getPricingSettings } from '../../../database/repositories/PricingSettingsRepository';
import { Customer } from '../../../domain/customers/entities/Customer';
import { DesignProject } from '../../../domain/designs/entities/DesignProject';
import { InsectScreenType } from '../../../domain/designs/entities/PanelNode';
import {
  createCustomColorId,
  getDesignProfileColor,
  isValidHexColor,
  profileColorOptions,
} from '../../../domain/designs/colors/profileColorOptions';
import { OpeningType } from '../../../domain/designs/enums/OpeningType';
import { JobStatus } from '../../../domain/designs/enums/JobStatus';
import { SplitDirection } from '../../../domain/designs/enums/SplitDirection';
import { AddPanelInfillType } from '../../../domain/designs/utils/editDesignTree';
import { calculateDesignMaterialSummary } from '../../../domain/designs/measurement/calculateDesignMaterialSummary';
import {
  defaultPriceEstimateRates,
  PriceEstimateRates,
} from '../../../domain/designs/pricing/calculateDesignPriceEstimate';
import { collectPanels, findNodeById } from '../../../domain/designs/utils/findNodeById';
import { getPanelRealDimensions } from '../../../domain/designs/utils/getPanelDimensions';
import { isArchTopFrame } from '../../../domain/designs/utils/frameShape';
import { isRollerShutterOnlyDesign } from '../../../domain/designs/utils/designProductType';
import {
  rollerShutterColorOptions,
  rollerShutterQualityOptions,
} from '../../../domain/designs/rollerShutterOptions';
import { consumeDesignStock } from '../../../domain/inventory/consumeDesignStock';
import { JobProject } from '../../../domain/jobs/entities/JobProject';
import { logger } from '../../../services/logger';
import { colors, controlSizes, radius, spacing, typography } from '../../../theme';
import {
  maxDesignMeasurementMm,
  maxDesignQuantity,
  sanitizeIntegerInput,
} from '../../../utils/inputValidation';
import { CustomerSelector } from '../../customers/components/CustomerSelector';
import { JobStatusSelector } from '../../designs/components/JobStatusSelector';
import { useCurrentUserAccess } from '../../access/useCurrentUserAccess';
import { DesignCanvas } from '../components/DesignCanvas';
import { DesignMaterialSummaryCard } from '../components/DesignMaterialSummaryCard';
import { DesignPriceEstimateCard } from '../components/DesignPriceEstimateCard';
import { DesignStockNeedsCard } from '../components/DesignStockNeedsCard';
import { DesignSpecificationPicker } from '../components/DesignSpecificationPicker';
import { SelectedPanelSheet } from '../components/SelectedPanelSheet';
import { useDesignEditor } from '../hooks/useDesignEditor';
import { navigateBackOrReplace } from '../../../navigation/safeNavigation';

export function DesignEditorScreen() {
  const access = useCurrentUserAccess();
  const { designId } = useLocalSearchParams<{ designId: string }>();
  const {
    design,
    selectedNodeId,
    isLoading,
    isSaving,
    isDirty,
    canUndo,
    canRedo,
    error,
    saveMessage,
    reload,
    selectPanelById,
    clearEditorSelection,
    splitSelectedPanelByMeasurements,
    removeSelectedPanel,
    updateSelectedOpening,
    updateSelectedInsectScreen,
    updateSelectedPanelInfill,
    toggleDesignRollerShutter,
    addPanelAtEdge,
    mergeSelectedPanel,
    adjustSelectedArchHeight,
    updateSelectedProfileColor,
    updateProfileSystem,
    updateDefaultGlass,
    updateDesignRollerShutterColor,
    updateDesignRollerShutterQuality,
    updateCustomerId,
    updateJobStatus,
    updateJobName,
    updateQuantity,
    updateJobId,
    saveDesign,
    undoLastChange,
    redoLastChange,
  } = useDesignEditor(designId);
  const [customColor, setCustomColor] = useState('#87552F');
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [jobs, setJobs] = useState<JobProject[]>([]);
  const [pricingRates, setPricingRates] = useState<PriceEstimateRates>(defaultPriceEstimateRates);
  const [addPanelSize, setAddPanelSize] = useState('');
  const [addPanelInfillType, setAddPanelInfillType] = useState<AddPanelInfillType>('glass');
  const [splitDirection, setSplitDirection] = useState<SplitDirection>('vertical');
  const [splitPieceCount, setSplitPieceCount] = useState('2');
  const [splitSizesText, setSplitSizesText] = useState('');
  const [jobSectionExpanded, setJobSectionExpanded] = useState(false);
  const [quantityText, setQuantityText] = useState('');
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  const sidePanelRef = useRef<ScrollView>(null);
  const sidePanelScrollYRef = useRef(0);
  const canAdjustArch = design?.rootNode.type === 'frame' && isArchTopFrame(design.rootNode);
  const designIdForQuantity = design?.id ?? null;
  const designQuantity = design?.quantity ?? null;
  const parsedAddPanelSize = parseOptionalPositiveNumber(addPanelSize);

  useFocusEffect(
    useCallback(() => {
      let isActive = true;

      async function loadPricingRates() {
        try {
          const settings = await getPricingSettings();
          const customerRepository = await createCustomerRepository();
          const jobRepository = await createJobRepository();
          const loadedCustomers = await customerRepository.list({ limit: 100 });
          const loadedJobs = await jobRepository.list({ limit: 100 });
          if (isActive) {
            setPricingRates(settings);
            setCustomers(loadedCustomers);
            setJobs(loadedJobs);
          }
        } catch (loadError) {
          logger.error('Editor pricing settings load failed', loadError);
        }
      }

      void loadPricingRates();

      return () => {
        isActive = false;
      };
    }, []),
  );

  useEffect(() => {
    const showSubscription = Keyboard.addListener('keyboardDidShow', () =>
      setKeyboardVisible(true),
    );
    const hideSubscription = Keyboard.addListener('keyboardDidHide', () =>
      setKeyboardVisible(false),
    );

    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  useEffect(() => {
    if (designIdForQuantity === null || designQuantity === null) {
      setQuantityText('');
      return;
    }

    setQuantityText(String(designQuantity));
  }, [designIdForQuantity, designQuantity]);

  async function openQuote() {
    if (!design || isSaving) {
      return;
    }

    if (isDirty) {
      const saved = await saveDesign();
      if (!saved) {
        return;
      }
    }

    router.push(routes.designQuote(design.id));
  }

  async function saveAndLeaveEditor() {
    if (!design || isSaving) {
      return;
    }

    const jobId = design.jobId;
    const saved = await saveDesign();
    if (!saved) {
      return;
    }

    router.replace(jobId ? routes.jobDetails(jobId) : routes.home);
  }

  function enterEditorInputMode(scrollY = 0) {
    setInputFocused(true);
    setTimeout(() => sidePanelRef.current?.scrollTo({ y: scrollY, animated: true }), 80);
  }

  function leaveEditorInputMode() {
    setTimeout(() => setInputFocused(false), 120);
  }

  function exitEditorInputMode(scrollTarget: number | 'keep' = 0) {
    Keyboard.dismiss();
    setKeyboardVisible(false);
    setInputFocused(false);
    if (scrollTarget !== 'keep') {
      setTimeout(() => sidePanelRef.current?.scrollTo({ y: scrollTarget, animated: true }), 80);
    }
  }

  function handleBack() {
    if (!isDirty) {
      navigateBackOrReplace();
      return;
    }

    Alert.alert(
      'Kaydedilmemis degisiklik var',
      'Cikarsaniz degisiklikler taslak olarak korunur. Yine de cikmak istiyor musunuz?',
      [
        { text: 'Vazgec', style: 'cancel' },
        { text: 'Cik', onPress: () => navigateBackOrReplace() },
      ],
    );
  }

  function handleJobStatusChange(jobStatus: JobStatus) {
    updateJobStatus(jobStatus);

    if (!design || !shouldOfferStockConsumption(jobStatus)) {
      return;
    }

    Alert.alert(
      'Stoktan dusulsun mu?',
      'Bu isin tahmini profil, cam ve mekanizma ihtiyaci stoktan dusulecek. Ayni is icin tekrar dusme engellenir.',
      [
        { text: 'Hayir', style: 'cancel' },
        {
          text: 'Evet, dus',
          onPress: () => {
            void consumeStockForDesign();
          },
        },
      ],
    );
  }

  async function consumeStockForDesign() {
    if (!design) {
      return;
    }

    try {
      const result = await consumeDesignStock(design, pricingRates);
      if (result.status === 'already-consumed') {
        Alert.alert('Zaten dusulmus', 'Bu is icin stok daha once dusulmus.');
        return;
      }

      if (result.status === 'missing-stock') {
        Alert.alert('Stok yetersiz', result.message);
        return;
      }

      Alert.alert('Stok dusuldu', `${result.lines.length} stok satiri guncellendi.`);
    } catch (stockError) {
      logger.error('Design stock consumption failed', stockError);
      Alert.alert('Stok dusulemedi', 'Islem tamamlanamadi. Lutfen tekrar deneyin.');
    }
  }

  if (isLoading) {
    return (
      <AppScreen centered scroll={false}>
        <ActivityIndicator color={colors.primary} />
      </AppScreen>
    );
  }

  if (!design) {
    return (
      <AppScreen centered>
        <EmptyState
          title="Tasarim acilamadi"
          description={error ?? 'Tasarim bulunamadi.'}
          action={<AppButton label="Tekrar Dene" onPress={() => void reload()} />}
        />
        <AppButton
          label="Tasarimlara Don"
          variant="ghost"
          onPress={() => router.replace(routes.designs)}
        />
      </AppScreen>
    );
  }

  const selectedNode = selectedNodeId ? findNodeById(design.rootNode, selectedNodeId) : null;
  const selectedOpeningType = selectedNode?.type === 'panel' ? selectedNode.openingType : null;
  const selectedInsectScreen =
    selectedNode?.type === 'panel' ? (selectedNode.insectScreen ?? null) : null;
  const selectedIsPvcPanel =
    selectedNode?.type === 'panel' && selectedNode.glass?.glassTypeId === 'pvc-panel';
  const selectedDimensions = selectedNodeId
    ? getPanelRealDimensions({
        rootNode: design.rootNode,
        panelId: selectedNodeId,
        designWidth: design.width,
        designHeight: design.height,
      })
    : null;
  const selectedSplitSize =
    splitDirection === 'vertical' ? selectedDimensions?.width : selectedDimensions?.height;
  const keyboardMode = keyboardVisible || inputFocused;
  const visibleOpeningOptions = getOpeningOptionsForDesign(design);
  const shutterOnly = isRollerShutterOnlyDesign(design);
  const hasRollerShutter =
    design.rootNode.type === 'frame' && Boolean(design.rootNode.rollerShutter?.enabled);
  const profileInfo = getEditorProfileInfo(design);
  const parsedSplitPieceCount = Number(sanitizeIntegerInput(splitPieceCount));
  const canApplySplit = Boolean(selectedNodeId && selectedSplitSize && parsedSplitPieceCount >= 2);

  function applyEqualMeasuredSplit() {
    if (
      !selectedSplitSize ||
      !Number.isInteger(parsedSplitPieceCount) ||
      parsedSplitPieceCount < 2
    ) {
      return;
    }

    exitEditorInputMode('keep');
    splitSelectedPanelByMeasurements(
      splitDirection,
      buildEqualMeasuredSplitSizes(Math.round(selectedSplitSize), parsedSplitPieceCount),
    );
  }

  function applyCustomMeasuredSplit() {
    const sizes = parseSplitSizes(splitSizesText);
    if (sizes.length < 2) {
      Alert.alert('Olcu eksik', 'En az iki parca olcusu girin. Ornek: 1585,635 veya 733,734,733.');
      return;
    }

    const smartDirection = getMeasuredSplitDirection(sizes, selectedDimensions, splitDirection);
    if (!smartDirection) {
      const width = selectedDimensions ? Math.round(selectedDimensions.width) : 0;
      const height = selectedDimensions ? Math.round(selectedDimensions.height) : 0;
      Alert.alert(
        'Olcu uymuyor',
        `Girilen parcalar toplami secili alanin genisligi (${width} mm) veya yuksekligi (${height} mm) ile ayni olmali.`,
      );
      return;
    }

    exitEditorInputMode('keep');
    setSplitDirection(smartDirection);
    splitSelectedPanelByMeasurements(smartDirection, sizes);
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.keyboard}
    >
      <AppScreen scroll={false} contentStyle={styles.content}>
        <View style={styles.compactHeader}>
          <Pressable
            accessibilityRole="button"
            onPress={handleBack}
            style={styles.headerIconButton}
          >
            <Ionicons name="arrow-back-outline" size={22} color={colors.primary} />
          </Pressable>
          <View style={styles.compactHeaderText}>
            <Text numberOfLines={1} style={styles.compactTitle}>
              {design.name}
            </Text>
            <Text style={styles.compactSubtitle}>
              {isDirty ? 'Degisiklikler kaydedilmedi' : 'Tasarim editoru'}
            </Text>
          </View>
          <Pressable
            accessibilityLabel="Geri al"
            accessibilityRole="button"
            accessibilityState={{ disabled: !canUndo }}
            disabled={!canUndo}
            onPress={undoLastChange}
            style={({ pressed }) => [
              styles.headerIconButton,
              pressed && canUndo ? styles.editorActionPressed : null,
              !canUndo ? styles.editorActionDisabled : null,
            ]}
          >
            <Ionicons name="arrow-undo-outline" size={21} color={colors.primary} />
          </Pressable>
          <AppButton
            label="Kaydet"
            disabled={isSaving}
            loading={isSaving}
            onPress={() => void saveAndLeaveEditor()}
            style={styles.headerSaveButton}
          />
        </View>
        <View style={styles.editorBody}>
          {!keyboardMode ? (
            <View style={styles.previewCard}>
              <View style={styles.previewHeader}>
                <View style={styles.eyebrowRow}>
                  <Ionicons name="scan-outline" size={14} color={colors.primary} />
                  <Text style={styles.eyebrow}>Onizleme ve Olculer</Text>
                </View>
                <View style={styles.dirtyBadge}>
                  <Text style={styles.dirtyBadgeText}>{isDirty ? 'Taslak' : 'Kayitli'}</Text>
                </View>
              </View>
              <View style={styles.canvasWrap}>
                <DesignCanvas
                  design={design}
                  selectedNodeId={selectedNodeId}
                  onPanelPress={selectPanelById}
                  onClearSelection={clearEditorSelection}
                />
              </View>
            </View>
          ) : null}
            <ScrollView
              ref={sidePanelRef}
              automaticallyAdjustKeyboardInsets
              keyboardDismissMode="interactive"
              style={styles.sidePanel}
              contentContainerStyle={styles.sidePanelContent}
              keyboardShouldPersistTaps="always"
              onScroll={(event) => {
                sidePanelScrollYRef.current = event.nativeEvent.contentOffset.y;
              }}
              scrollEventThrottle={16}
              showsVerticalScrollIndicator={false}
            >
            {keyboardMode ? (
              <AppButton label="Cizime Don" variant="secondary" onPress={exitEditorInputMode} />
            ) : null}
            <View style={styles.profileInfoCard}>
              <View style={styles.profileInfoRow}>
                <Text style={styles.profileInfoLabel}>Profil sistemi</Text>
                <Text numberOfLines={1} style={styles.profileInfoValue}>
                  {profileInfo.system}
                </Text>
              </View>
              <View style={styles.profileInfoRow}>
                <Text style={styles.profileInfoLabel}>Ana kasa</Text>
                <Text numberOfLines={1} style={styles.profileInfoValue}>
                  {profileInfo.frame}
                </Text>
              </View>
              <View style={styles.profileInfoRow}>
                <Text style={styles.profileInfoLabel}>Kanat</Text>
                <Text numberOfLines={1} style={styles.profileInfoValue}>
                  {profileInfo.sash}
                </Text>
              </View>
              <View style={styles.profileInfoRow}>
                <Text style={styles.profileInfoLabel}>Orta kayit</Text>
                <Text numberOfLines={1} style={styles.profileInfoValue}>
                  {profileInfo.mullion}
                </Text>
              </View>
              <View style={styles.profileInfoRow}>
                <Text style={styles.profileInfoLabel}>Kapi kanadi</Text>
                <Text numberOfLines={1} style={styles.profileInfoValue}>
                  {profileInfo.doorSash}
                </Text>
              </View>
            </View>
            <View style={styles.tools}>
              <ToolSection
                step="1"
                icon="briefcase-outline"
                title="Is, musteri ve adet"
                collapsedSummary={`${design.jobName ?? 'Is adi yok'} - ${design.quantity} adet`}
                expanded={jobSectionExpanded}
                onToggle={() => setJobSectionExpanded((value) => !value)}
              >
                <CustomerSelector
                  customers={customers}
                  selectedCustomerId={design.customerId}
                  onSelectCustomer={updateCustomerId}
                />
                <TextInput
                  accessibilityLabel="Is adi"
                  onFocus={() => enterEditorInputMode(0)}
                  onBlur={leaveEditorInputMode}
                  onChangeText={(value) => updateJobName(nullableTrim(value))}
                  placeholder="Is adi"
                  placeholderTextColor={colors.textSecondary}
                  style={styles.jobNameInput}
                  value={design.jobName ?? ''}
                />
                <JobSelector
                  jobs={jobs}
                  selectedJobId={design.jobId}
                  onInputBlur={leaveEditorInputMode}
                  onInputFocus={() => enterEditorInputMode(0)}
                  onSelectJob={updateJobId}
                />
                <TextInput
                  accessibilityLabel="Adet"
                  keyboardType="numeric"
                  onFocus={() => enterEditorInputMode(220)}
                  onBlur={() => {
                    leaveEditorInputMode();
                    setQuantityText(String(design.quantity));
                  }}
                  onChangeText={(value) => {
                    const sanitized = sanitizeIntegerInput(value);
                    setQuantityText(sanitized);
                    const parsed = Number(sanitized);
                    if (Number.isInteger(parsed) && parsed > 0 && parsed <= maxDesignQuantity) {
                      updateQuantity(parsed);
                    }
                  }}
                  placeholder="Adet"
                  placeholderTextColor={colors.textSecondary}
                  style={styles.jobNameInput}
                  value={quantityText}
                />
                <Text style={styles.caption}>
                  Ayni tasarimdan kac adet uretilecekse buraya yazin. Ornek: bu pencereden 5 tane
                  varsa adet 5.
                </Text>
                <JobStatusSelector value={design.jobStatus} onChange={handleJobStatusChange} />
                <EditorActionButton
                  label="Ileri al"
                  icon="arrow-redo-outline"
                  disabled={!canRedo}
                  compact
                  onPress={redoLastChange}
                />
                <AppButton
                  label="Teklif / Odeme Olustur"
                  disabled={isSaving}
                  onPress={() => void openQuote()}
                />
              </ToolSection>
              {!shutterOnly ? (
                <ToolSection step="2" icon="open-outline" title="Acilim ve dolgu">
                  <View style={styles.optionGrid}>
                    {visibleOpeningOptions.map((option) => (
                      <EditorActionButton
                        key={option.value}
                        label={option.label}
                        icon={getOpeningIcon(option.value)}
                        active={selectedOpeningType === option.value}
                        disabled={!selectedNodeId}
                        compact
                        onPress={() => updateSelectedOpening(option.value)}
                        style={styles.optionButton}
                      />
                    ))}
                  </View>
                  <View style={styles.segmentPanel}>
                    <Text style={styles.segmentLabel}>Secili alan dolgusu</Text>
                    <View style={styles.row}>
                      <EditorActionButton
                        label="Cam"
                        icon="tablet-portrait-outline"
                        active={Boolean(selectedNodeId) && !selectedIsPvcPanel}
                        disabled={!selectedNodeId}
                        compact
                        onPress={() => updateSelectedPanelInfill('glass')}
                        style={styles.flexButton}
                      />
                      <EditorActionButton
                        label="PVC dolgu"
                        icon="albums-outline"
                        active={selectedIsPvcPanel}
                        disabled={!selectedNodeId}
                        compact
                        onPress={() => updateSelectedPanelInfill('pvc_panel')}
                        style={styles.flexButton}
                      />
                    </View>
                  </View>
                </ToolSection>
              ) : null}
              {!shutterOnly ? (
                <>
              <ToolSection step="3" icon="albums-outline" title="Panjur">
                <Text style={styles.caption}>
                  Panjur pencere/kapinin ustune teknik alan olarak eklenir; is ve musteri bilgisinden bagimsizdir.
                </Text>
                <AppButton
                  label={hasRollerShutter ? 'Panjur alanini kaldir' : 'Panjur alani ekle'}
                  variant="secondary"
                  onPress={toggleDesignRollerShutter}
                />
              </ToolSection>
              <ToolSection step="4" icon="git-branch-outline" title="Bol ve kaldir">
                <View style={styles.row}>
                  <EditorActionButton
                    label="Dikey"
                    icon="resize-outline"
                    active={splitDirection === 'vertical'}
                    disabled={!selectedNodeId}
                    compact
                    onPress={() => setSplitDirection('vertical')}
                    style={styles.flexButton}
                  />
                  <EditorActionButton
                    label="Yatay"
                    icon="swap-vertical-outline"
                    active={splitDirection === 'horizontal'}
                    disabled={!selectedNodeId}
                    compact
                    onPress={() => setSplitDirection('horizontal')}
                    style={styles.flexButton}
                  />
                </View>
                <View style={styles.selectedAreaPill}>
                  <Ionicons name="scan-outline" size={14} color={colors.textSecondary} />
                  <Text style={styles.selectedAreaText}>
                    {selectedDimensions
                      ? `${Math.round(selectedDimensions.width)} x ${Math.round(selectedDimensions.height)} mm`
                      : 'Panel secilmedi'}
                  </Text>
                </View>
                <View style={styles.splitPanel}>
                  <View style={styles.splitInlineRow}>
                    <TextInput
                      accessibilityLabel="Esit bol parca sayisi"
                      keyboardType="numeric"
                      onFocus={() => enterEditorInputMode(40)}
                      onBlur={leaveEditorInputMode}
                      onChangeText={(value) => setSplitPieceCount(sanitizeIntegerInput(value))}
                      placeholder="2"
                      placeholderTextColor={colors.textSecondary}
                      style={styles.splitCountInput}
                      value={splitPieceCount}
                    />
                    <Text style={styles.splitSuffix}>parca</Text>
                    <AppButton
                      label="Esit Bol"
                      variant="secondary"
                      disabled={!canApplySplit}
                      onPress={applyEqualMeasuredSplit}
                      style={styles.inlineButton}
                    />
                  </View>
                  <TextInput
                    accessibilityLabel="Bolme olculeri"
                    keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'}
                    onFocus={() => enterEditorInputMode(80)}
                    onBlur={leaveEditorInputMode}
                    onChangeText={setSplitSizesText}
                    placeholder={splitDirection === 'horizontal' ? '1585,635' : '733,734,733'}
                    placeholderTextColor={colors.textSecondary}
                    style={styles.compactInput}
                    value={splitSizesText}
                  />
                  <View style={styles.row}>
                    <AppButton
                      label="Olcuyle Bol"
                      disabled={!selectedNodeId || splitSizesText.trim().length === 0}
                      onPress={applyCustomMeasuredSplit}
                      style={styles.flexButton}
                    />
                    <EditorActionButton
                      label="Kaldir"
                      icon="trash-outline"
                      variant="danger"
                      disabled={!selectedNodeId}
                      compact
                      onPress={() => {
                        const currentY = sidePanelScrollYRef.current;
                        removeSelectedPanel();
                        setTimeout(() => sidePanelRef.current?.scrollTo({ y: currentY, animated: false }), 60);
                      }}
                      style={styles.flexButton}
                    />
                  </View>
                </View>
              </ToolSection>
              <ToolSection step="5" icon="contract-outline" title="Birlestir">
                <View style={styles.row}>
                  <EditorActionButton
                    label="Solla"
                    icon="arrow-back-outline"
                    disabled={!selectedNodeId}
                    onPress={() => mergeSelectedPanel('left')}
                    style={styles.flexButton}
                  />
                  <EditorActionButton
                    label="Sagla"
                    icon="arrow-forward-outline"
                    disabled={!selectedNodeId}
                    onPress={() => mergeSelectedPanel('right')}
                    style={styles.flexButton}
                  />
                </View>
                <View style={styles.row}>
                  <EditorActionButton
                    label="Ustle"
                    icon="arrow-up-outline"
                    disabled={!selectedNodeId}
                    onPress={() => mergeSelectedPanel('top')}
                    style={styles.flexButton}
                  />
                  <EditorActionButton
                    label="Altla"
                    icon="arrow-down-outline"
                    disabled={!selectedNodeId}
                    onPress={() => mergeSelectedPanel('bottom')}
                    style={styles.flexButton}
                  />
                </View>
              </ToolSection>
              <ToolSection step="6" icon="add-circle-outline" title="Alan ekle">
                <View style={styles.addSizeRow}>
                  <TextInput
                    accessibilityLabel="Eklenecek alan olcusu"
                    keyboardType="numeric"
                    onFocus={() => enterEditorInputMode(160)}
                    onBlur={leaveEditorInputMode}
                    onChangeText={(value) => setAddPanelSize(sanitizeIntegerInput(value))}
                    placeholder="Secili alan kadar"
                    placeholderTextColor={colors.textSecondary}
                    style={styles.addSizeInput}
                    value={addPanelSize}
                  />
                  <Text style={styles.addSizeSuffix}>mm</Text>
                </View>
                <Text style={styles.caption}>
                  Yeni alan dis olcuyu buyutmaz; mevcut toplam olcu icinde pay acilir.
                </Text>
                <View style={styles.row}>
                  <EditorActionButton
                    label="Cam"
                    icon="tablet-portrait-outline"
                    active={addPanelInfillType === 'glass'}
                    onPress={() => setAddPanelInfillType('glass')}
                    style={styles.flexButton}
                  />
                  <EditorActionButton
                    label="PVC dolgu"
                    icon="albums-outline"
                    active={addPanelInfillType === 'pvc_panel'}
                    onPress={() => setAddPanelInfillType('pvc_panel')}
                    style={styles.flexButton}
                  />
                </View>
                <View style={styles.row}>
                  <EditorActionButton
                    label="Sola ekle"
                    icon="arrow-back-circle-outline"
                    disabled={!selectedNodeId}
                    onPress={() => addPanelAtEdge('left', parsedAddPanelSize, addPanelInfillType)}
                    style={styles.flexButton}
                  />
                  <EditorActionButton
                    label="Saga ekle"
                    icon="arrow-forward-circle-outline"
                    disabled={!selectedNodeId}
                    onPress={() => addPanelAtEdge('right', parsedAddPanelSize, addPanelInfillType)}
                    style={styles.flexButton}
                  />
                </View>
                <View style={styles.row}>
                  <EditorActionButton
                    label="Uste ekle"
                    icon="arrow-up-circle-outline"
                    disabled={!selectedNodeId}
                    onPress={() => addPanelAtEdge('top', parsedAddPanelSize, addPanelInfillType)}
                    style={styles.flexButton}
                  />
                  <EditorActionButton
                    label="Alta ekle"
                    icon="arrow-down-circle-outline"
                    disabled={!selectedNodeId}
                    onPress={() => addPanelAtEdge('bottom', parsedAddPanelSize, addPanelInfillType)}
                    style={styles.flexButton}
                  />
                </View>
              </ToolSection>
              {canAdjustArch ? (
                <ToolSection step="7" icon="ellipse-outline" title="Kavis">
                  <View style={styles.row}>
                    <AppButton
                      label="Kavis -150"
                      variant="secondary"
                      onPress={() => adjustSelectedArchHeight(-150)}
                      style={styles.flexButton}
                    />
                    <AppButton
                      label="Kavis +150"
                      variant="secondary"
                      onPress={() => adjustSelectedArchHeight(150)}
                      style={styles.flexButton}
                    />
                  </View>
                </ToolSection>
              ) : null}
              <ToolSection step={canAdjustArch ? '8' : '7'} icon="grid-outline" title="Sineklik">
                <Text style={styles.caption}>
                  {selectedIsPvcPanel
                    ? 'PVC dolgu alanina sineklik takilmaz. Sineklik icin camli/acilir panel secin.'
                    : 'Once cizimden bir panel secin. Sineklik tipi panel uzerinde secilir ve acilim degisse de korunur.'}
                </Text>
                <View style={styles.optionGrid}>
                  {insectScreenOptions.map((option) => (
                    <EditorActionButton
                      key={option.value ?? 'none'}
                      label={option.label}
                      icon={option.value ? 'reorder-four-outline' : 'close-outline'}
                      active={selectedInsectScreen === option.value}
                      disabled={
                        !selectedOpeningType ||
                        !canUseInsectScreenOption(option.value, selectedIsPvcPanel)
                      }
                      onPress={() => updateSelectedInsectScreen(option.value)}
                      style={styles.optionButton}
                    />
                  ))}
                </View>
              </ToolSection>
              </>
              ) : null}
              {saveMessage ? <Text style={styles.success}>{saveMessage}</Text> : null}
              {error ? <Text style={styles.error}>{error}</Text> : null}
            </View>
            {shutterOnly && design.rootNode.type === 'frame' && design.rootNode.rollerShutter?.enabled ? (
              <ToolSection step="2" icon="color-palette-outline" title="Panjur secimi">
                <Text style={styles.caption}>Renk</Text>
                <View style={styles.optionGrid}>
                  {rollerShutterColorOptions.map((option) => (
                    <EditorActionButton
                      key={option.id}
                      label={option.name}
                      icon="ellipse-outline"
                      active={design.rootNode.type === 'frame' && design.rootNode.rollerShutter?.colorId === option.id}
                      onPress={() => updateDesignRollerShutterColor(option.id)}
                      style={styles.optionButton}
                    />
                  ))}
                </View>
                <Text style={styles.caption}>Kalite</Text>
                <View style={styles.optionGrid}>
                  {rollerShutterQualityOptions.map((option) => (
                    <EditorActionButton
                      key={option.id}
                      label={option.name}
                      icon="ribbon-outline"
                      active={design.rootNode.type === 'frame' && design.rootNode.rollerShutter?.qualityId === option.id}
                      onPress={() => updateDesignRollerShutterQuality(option.id)}
                      style={styles.optionButton}
                    />
                  ))}
                </View>
              </ToolSection>
            ) : null}
            {!shutterOnly ? (
              <>
                <DesignSpecificationPicker
                  design={design}
                  rates={pricingRates}
                  showPrices={access.has('VIEW_PRICES')}
                  onSelectProfileSystem={updateProfileSystem}
                  onSelectGlassType={updateDefaultGlass}
                />
                <ProfileColorPicker
                  customColor={customColor}
                  selectedColorId={getDesignProfileColor(design.profileSystem).id}
                  onChangeCustomColor={setCustomColor}
                  onCustomColorBlur={leaveEditorInputMode}
                  onCustomColorFocus={() => {
                    setInputFocused(true);
                    setTimeout(() => sidePanelRef.current?.scrollToEnd({ animated: true }), 120);
                  }}
                  onSelectColor={updateSelectedProfileColor}
                />
              </>
            ) : null}
            <DesignMaterialSummaryCard design={design} />
            {access.has('VIEW_PRICES') ? <DesignPriceEstimateCard design={design} /> : null}
            <DesignStockNeedsCard design={design} rates={pricingRates} />
            {!shutterOnly ? <SelectedPanelSheet design={design} selectedNodeId={selectedNodeId} /> : null}
          </ScrollView>
        </View>
      </AppScreen>
    </KeyboardAvoidingView>
  );
}

function ToolSection({
  step,
  icon,
  title,
  children,
  onLayout,
  collapsedSummary,
  expanded = true,
  onToggle,
}: {
  step: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  title: string;
  children: ReactNode;
  onLayout?: ComponentProps<typeof View>['onLayout'];
  collapsedSummary?: string;
  expanded?: boolean;
  onToggle?: () => void;
}) {
  const header = (
    <View style={styles.toolHeader}>
      <View style={styles.stepBadge}>
        <Text style={styles.stepBadgeText}>{step}</Text>
      </View>
      <Ionicons name={icon} size={15} color={colors.primary} />
      <Text style={styles.toolTitle}>{title}</Text>
      {onToggle ? (
        <Ionicons
          name={expanded ? 'chevron-up-outline' : 'chevron-down-outline'}
          size={18}
          color={colors.primary}
        />
      ) : null}
    </View>
  );

  return (
    <View onLayout={onLayout} style={styles.toolSection}>
      {onToggle ? (
        <Pressable accessibilityRole="button" onPress={onToggle}>
          {header}
        </Pressable>
      ) : (
        header
      )}
      {!expanded && collapsedSummary ? (
        <Text numberOfLines={1} style={styles.collapsedSummary}>
          {collapsedSummary}
        </Text>
      ) : null}
      {expanded ? children : null}
    </View>
  );
}

function EditorActionButton({
  label,
  icon,
  active = false,
  disabled = false,
  compact = false,
  variant = 'default',
  onPress,
  style,
}: {
  label: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  active?: boolean;
  disabled?: boolean;
  compact?: boolean;
  variant?: 'default' | 'danger';
  onPress?: () => void;
  style?: ViewStyle;
}) {
  const color = active ? colors.surface : variant === 'danger' ? colors.error : colors.primary;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled, selected: active }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.editorAction,
        compact ? styles.editorActionCompact : null,
        variant === 'danger' ? styles.editorActionDanger : null,
        active ? styles.editorActionActive : null,
        pressed && !disabled ? styles.editorActionPressed : null,
        disabled ? styles.editorActionDisabled : null,
        style,
      ]}
    >
      <Ionicons name={icon} size={compact ? 15 : 17} color={color} />
      <Text
        numberOfLines={1}
        style={[
          styles.editorActionLabel,
          compact ? styles.editorActionLabelCompact : null,
          variant === 'danger' ? styles.editorActionLabelDanger : null,
          active ? styles.editorActionLabelActive : null,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function JobSelector({
  jobs,
  selectedJobId,
  onInputBlur,
  onInputFocus,
  onSelectJob,
}: {
  jobs: JobProject[];
  selectedJobId: string | null;
  onInputBlur: () => void;
  onInputFocus: () => void;
  onSelectJob: (jobId: string | null) => void;
}) {
  const [search, setSearch] = useState('');
  const normalizedSearch = search.trim().toLocaleLowerCase('tr-TR');
  const selectedJob = jobs.find((job) => job.id === selectedJobId) ?? null;
  const filteredJobs = normalizedSearch
    ? jobs
        .filter((job) => job.name.toLocaleLowerCase('tr-TR').includes(normalizedSearch))
        .slice(0, 5)
    : [];

  if (jobs.length === 0) {
    return (
      <View style={styles.jobSelector}>
        <Text style={styles.toolTitle}>Bagli is</Text>
        <Text style={styles.caption}>
          Is yok. Diger &gt; Isler ekranindan is olusturabilirsiniz.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.jobSelector}>
      <Text style={styles.toolTitle}>Bagli is</Text>
      <TextInput
        accessibilityLabel="Bagli is ara"
        onBlur={onInputBlur}
        onChangeText={setSearch}
        onFocus={onInputFocus}
        placeholder={selectedJob ? selectedJob.name : 'Is ara ve bagla'}
        placeholderTextColor={colors.textSecondary}
        style={styles.jobNameInput}
        value={search}
      />
      {selectedJob ? (
        <View style={styles.selectedJobRow}>
          <Text numberOfLines={1} style={styles.selectedJobText}>
            {selectedJob.name}
          </Text>
          <AppButton label="Kaldir" variant="ghost" onPress={() => onSelectJob(null)} />
        </View>
      ) : null}
      {filteredJobs.length > 0 ? (
        <View style={styles.searchResults}>
          {filteredJobs.map((job) => (
            <Pressable
              accessibilityRole="button"
              key={`job-search-${job.id}`}
              onPress={() => {
                onSelectJob(job.id);
                setSearch('');
              }}
              style={styles.searchResult}
            >
              <Text numberOfLines={1} style={styles.searchResultText}>
                {job.name}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {!normalizedSearch ? null : filteredJobs.length === 0 ? (
        <Text style={styles.caption}>Eslesen is bulunamadi.</Text>
      ) : null}
    </View>
  );
}

function ProfileColorPicker({
  selectedColorId,
  customColor,
  onChangeCustomColor,
  onCustomColorBlur,
  onCustomColorFocus,
  onSelectColor,
}: {
  selectedColorId: string;
  customColor: string;
  onChangeCustomColor: (value: string) => void;
  onCustomColorBlur: () => void;
  onCustomColorFocus: () => void;
  onSelectColor: (colorId: string) => void;
}) {
  const customColorIsValid = isValidHexColor(customColor);
  const selectedPreset = profileColorOptions.find((option) => option.id === selectedColorId);

  return (
    <View style={styles.colorPanel}>
      <Text style={styles.toolTitle}>Cerceve rengi</Text>
      <Text style={styles.caption}>
        Secili renk kodu: {selectedPreset?.hexValue ?? customColor.toUpperCase()}
      </Text>
      <View style={styles.colorGrid}>
        {profileColorOptions.map((option) => (
          <Pressable
            accessibilityLabel={`${option.name} cerceve rengini sec`}
            accessibilityRole="button"
            key={option.id}
            onPress={() => onSelectColor(option.id)}
            style={[
              styles.colorSwatch,
              selectedColorId === option.id ? styles.colorSwatchSelected : null,
            ]}
          >
            <View style={[styles.colorDot, { backgroundColor: option.hexValue }]} />
            <Text numberOfLines={1} style={styles.colorLabel}>
              {option.name}
            </Text>
            <Text numberOfLines={1} style={styles.colorCode}>
              {option.hexValue}
            </Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.customColorRow}>
        <View
          style={[
            styles.customColorPreview,
            { backgroundColor: customColorIsValid ? customColor : '#FFFFFF' },
          ]}
        />
        <TextInput
          accessibilityLabel="Ozel cerceve rengi"
          autoCapitalize="characters"
          maxLength={7}
          onBlur={onCustomColorBlur}
          onFocus={onCustomColorFocus}
          onChangeText={onChangeCustomColor}
          placeholder="#87552F"
          placeholderTextColor={colors.textSecondary}
          style={[styles.customColorInput, !customColorIsValid ? styles.inputError : null]}
          value={customColor}
        />
        <AppButton
          label="Ekle"
          variant="secondary"
          disabled={!customColorIsValid}
          onPress={() => onSelectColor(createCustomColorId(customColor))}
          style={styles.customColorButton}
        />
      </View>
    </View>
  );
}

const openingOptions: { label: string; value: OpeningType }[] = [
  { label: 'Sabit', value: 'fixed' },
  { label: 'Sol', value: 'open-left' },
  { label: 'Sag', value: 'open-right' },
  { label: 'Kapi sol', value: 'door-left' },
  { label: 'Kapi sag', value: 'door-right' },
  { label: 'Vasistas alt', value: 'tilt-top' },
  { label: 'Vasistas ust', value: 'tilt-bottom' },
  { label: 'Sol cift', value: 'tilt-turn-left' },
  { label: 'Sag cift', value: 'tilt-turn-right' },
  { label: 'Surme sol', value: 'sliding-left' },
  { label: 'Surme sag', value: 'sliding-right' },
];

const doorOpeningOptions: { label: string; value: OpeningType }[] = [
  { label: 'Kapi sol', value: 'door-left' },
  { label: 'Kapi sag', value: 'door-right' },
  { label: 'Surme sol', value: 'sliding-left' },
  { label: 'Surme sag', value: 'sliding-right' },
];

const insectScreenOptions: { label: string; value: InsectScreenType | null }[] = [
  { label: 'Yok', value: null },
  { label: 'Sabit', value: 'fixed' },
  { label: 'Surme sag/sol', value: 'sliding-horizontal' },
  { label: 'Surme yukari', value: 'sliding-vertical' },
];

function getOpeningIcon(openingType: OpeningType): ComponentProps<typeof Ionicons>['name'] {
  if (openingType === 'fixed') {
    return 'square-outline';
  }

  if (openingType.includes('tilt')) {
    return 'triangle-outline';
  }

  if (openingType.includes('sliding')) {
    return 'swap-horizontal-outline';
  }

  if (openingType.includes('door')) {
    return 'enter-outline';
  }

  return openingType.includes('left') ? 'arrow-back-outline' : 'arrow-forward-outline';
}

function canUseInsectScreenOption(
  insectScreen: InsectScreenType | null,
  isPvcPanel: boolean,
): boolean {
  return !isPvcPanel || insectScreen === null;
}

function getOpeningOptionsForDesign(design: DesignProject) {
  if (isDoorDesign(design)) {
    return doorOpeningOptions;
  }

  return openingOptions.filter(
    (option) =>
      option.value !== 'door-left' &&
      option.value !== 'door-right',
  );
}

function isDoorDesign(design: DesignProject): boolean {
  const normalizedName = design.name.toLocaleLowerCase('tr-TR');
  const nameLooksLikeDoor = normalizedName.includes('kapi') || normalizedName.includes('kapı');
  const hasDoorOpening = collectPanels(design.rootNode).some(
    (panel) => panel.openingType === 'door-left' || panel.openingType === 'door-right',
  );

  return (
    nameLooksLikeDoor ||
    normalizedName.includes('door') ||
    normalizedName.includes('kapı') ||
    hasDoorOpening
  );
}

function parseOptionalPositiveNumber(value: string): number | undefined {
  const normalized = value.replace(',', '.').trim();

  if (!normalized) {
    return undefined;
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed > 0 && parsed <= maxDesignMeasurementMm
    ? parsed
    : undefined;
}

function parseSplitSizes(value: string): number[] {
  return value
    .split(/[^0-9]+/)
    .map((entry) => Number(sanitizeIntegerInput(entry)))
    .filter((entry) => Number.isFinite(entry) && entry > 0 && entry <= maxDesignMeasurementMm);
}

function getMeasuredSplitDirection(
  sizes: number[],
  selectedDimensions: { width: number; height: number } | null,
  preferredDirection: SplitDirection,
): SplitDirection | null {
  if (!selectedDimensions) {
    return null;
  }

  const total = sizes.reduce((sum, size) => sum + Math.round(size), 0);
  const selectedWidth = Math.round(selectedDimensions.width);
  const selectedHeight = Math.round(selectedDimensions.height);

  if (preferredDirection === 'vertical' && total === selectedWidth) {
    return 'vertical';
  }

  if (preferredDirection === 'horizontal' && total === selectedHeight) {
    return 'horizontal';
  }

  if (total === selectedWidth) {
    return 'vertical';
  }

  if (total === selectedHeight) {
    return 'horizontal';
  }

  return null;
}

function buildEqualMeasuredSplitSizes(totalSizeMm: number, pieceCount: number): number[] {
  if (
    !Number.isInteger(totalSizeMm) ||
    totalSizeMm <= 0 ||
    !Number.isInteger(pieceCount) ||
    pieceCount < 2
  ) {
    return [];
  }

  const base = Math.floor(totalSizeMm / pieceCount);
  const sizes = Array.from({ length: pieceCount }, () => base);
  let remainder = totalSizeMm - base * pieceCount;
  let cursor = Math.floor(pieceCount / 2);

  while (remainder > 0) {
    sizes[cursor] = (sizes[cursor] ?? base) + 1;
    remainder -= 1;
    cursor = (cursor + 1) % pieceCount;
  }

  return sizes;
}

function nullableTrim(value: string): string | null {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function shouldOfferStockConsumption(jobStatus: JobStatus): boolean {
  return jobStatus === 'production' || jobStatus === 'installation' || jobStatus === 'done';
}

function getEditorProfileInfo(design: NonNullable<ReturnType<typeof useDesignEditor>['design']>) {
  const summary = calculateDesignMaterialSummary(design);
  const profileSystem = design.profileSystem;
  const system = profileSystem?.productionProfileSystemId
    ? `${profileSystem.productionProfileSystemName ?? profileSystem.productionProfileSystemId} v${
        profileSystem.productionProfileSystemVersion ?? '-'
      }`
    : `${summary.profileName} (yaklasik)`;
  const frameCode = profileSystem?.productionFrameProfileCode?.trim();
  const sashCode = profileSystem?.productionSashProfileCode?.trim();
  const doorSashCode = profileSystem?.productionDoorSashProfileCode?.trim();
  const mullionCode = profileSystem?.productionMullionProfileCode?.trim();

  return {
    system,
    frame: frameCode
      ? `${frameCode} / ${summary.frameWidth} mm`
      : `Kasa ${summary.frameWidth} mm; kod secilmedi`,
    sash: sashCode ? `${sashCode}` : 'Kanat kodu secilmedi',
    mullion: mullionCode ? `${mullionCode}` : 'Orta kayit kodu secilmedi',
    doorSash: doorSashCode ? `${doorSashCode}` : 'Kapi kanadi kodu secilmedi',
  };
}

const styles = StyleSheet.create({
  keyboard: {
    flex: 1,
  },
  content: {
    backgroundColor: '#F3F7F5',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  editorBody: {
    flex: 1,
    gap: spacing.sm,
  },
  compactHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
    paddingBottom: spacing.xs,
  },
  headerIconButton: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: '#D5E5DF',
    borderRadius: radius.sm,
    borderWidth: 1,
    height: controlSizes.medium,
    justifyContent: 'center',
    width: controlSizes.medium,
  },
  compactHeaderText: {
    flex: 1,
  },
  compactTitle: {
    ...typography.heading,
    color: colors.textPrimary,
    fontSize: 22,
    lineHeight: 27,
  },
  compactSubtitle: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  headerSaveButton: {
    borderRadius: radius.sm,
    minHeight: controlSizes.medium,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  canvasWrap: {
    height: 235,
    position: 'relative',
  },
  previewCard: {
    backgroundColor: colors.surface,
    borderColor: '#D5E5DF',
    borderRadius: radius.md,
    borderWidth: 1,
    gap: spacing.sm,
    padding: spacing.sm,
  },
  previewHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  eyebrowRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.xs,
  },
  eyebrow: {
    ...typography.caption,
    color: colors.primary,
    fontSize: 12,
    fontWeight: '800',
  },
  dirtyBadge: {
    backgroundColor: '#E9F6F0',
    borderColor: '#CDE7DC',
    borderRadius: radius.full,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  dirtyBadgeText: {
    ...typography.caption,
    color: colors.primary,
    fontSize: 11,
    fontWeight: '800',
  },
  sidePanel: {
    flex: 1,
  },
  sidePanelContent: {
    gap: spacing.sm,
    paddingBottom: 180,
  },
  tools: {
    gap: spacing.sm,
  },
  toolSection: {
    backgroundColor: colors.surface,
    borderColor: '#E0EBE6',
    borderRadius: radius.md,
    borderWidth: 1,
    gap: spacing.sm,
    padding: spacing.sm,
  },
  toolHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.xs,
  },
  collapsedSummary: {
    ...typography.caption,
    color: colors.textSecondary,
    paddingLeft: 30,
  },
  stepBadge: {
    alignItems: 'center',
    backgroundColor: '#E9F6F0',
    borderRadius: radius.full,
    height: 22,
    justifyContent: 'center',
    width: 22,
  },
  stepBadgeText: {
    ...typography.caption,
    color: colors.primary,
    fontSize: 11,
    fontWeight: '800',
  },
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  flexButton: {
    flex: 1,
  },
  optionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  optionButton: {
    minHeight: controlSizes.small,
    paddingHorizontal: spacing.sm,
    width: '31.5%',
  },
  addSizeRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
  },
  addSizeInput: {
    ...typography.body,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    color: colors.textPrimary,
    flex: 1,
    minHeight: controlSizes.medium,
    paddingHorizontal: spacing.sm,
  },
  jobNameInput: {
    ...typography.body,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    color: colors.textPrimary,
    minHeight: controlSizes.large,
    paddingHorizontal: spacing.sm,
  },
  addSizeSuffix: {
    ...typography.caption,
    color: colors.textSecondary,
    width: 28,
  },
  toolTitle: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  editorAction: {
    alignItems: 'center',
    backgroundColor: '#FBFDFC',
    borderColor: '#DCEAE4',
    borderRadius: radius.sm,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.xs,
    justifyContent: 'center',
    minHeight: controlSizes.medium,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  editorActionCompact: {
    minHeight: controlSizes.small,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xs,
  },
  editorActionDanger: {
    borderColor: '#F0D6D3',
  },
  editorActionActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  editorActionPressed: {
    opacity: 0.84,
  },
  editorActionDisabled: {
    opacity: 0.45,
  },
  editorActionLabel: {
    ...typography.caption,
    color: colors.primary,
    flexShrink: 1,
    fontWeight: '800',
    textAlign: 'center',
  },
  editorActionLabelCompact: {
    fontSize: 12,
  },
  editorActionLabelDanger: {
    color: colors.error,
  },
  editorActionLabelActive: {
    color: colors.surface,
  },
  segmentPanel: {
    backgroundColor: '#FBFDFC',
    borderColor: '#DCEAE4',
    borderRadius: radius.sm,
    borderWidth: 1,
    gap: spacing.xs,
    padding: spacing.sm,
  },
  segmentLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '700',
  },
  selectedAreaPill: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#FBFDFC',
    borderColor: '#DCEAE4',
    borderRadius: radius.full,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  selectedAreaText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '700',
  },
  splitPanel: {
    backgroundColor: '#FBFDFC',
    borderColor: '#DCEAE4',
    borderRadius: radius.sm,
    borderWidth: 1,
    gap: spacing.sm,
    padding: spacing.sm,
  },
  splitInlineRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
  },
  splitCountInput: {
    ...typography.body,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    color: colors.textPrimary,
    minHeight: controlSizes.medium,
    paddingHorizontal: spacing.sm,
    width: 70,
  },
  splitSuffix: {
    ...typography.caption,
    color: colors.textSecondary,
    width: 44,
  },
  compactInput: {
    ...typography.body,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    color: colors.textPrimary,
    minHeight: controlSizes.medium,
    paddingHorizontal: spacing.sm,
  },
  inlineButton: {
    flex: 1,
    minHeight: controlSizes.medium,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  colorPanel: {
    gap: spacing.sm,
  },
  colorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  colorSwatch: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    gap: 4,
    minHeight: 72,
    padding: spacing.xs,
    width: '30.5%',
  },
  colorSwatchSelected: {
    borderColor: colors.primary,
    borderWidth: 2,
  },
  colorDot: {
    borderColor: colors.border,
    borderRadius: 14,
    borderWidth: 1,
    height: 28,
    width: 28,
  },
  colorLabel: {
    ...typography.caption,
    color: colors.textPrimary,
    fontSize: 11,
    textAlign: 'center',
  },
  colorCode: {
    ...typography.caption,
    color: colors.textSecondary,
    fontSize: 10,
    textAlign: 'center',
  },
  customColorRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
  },
  customColorPreview: {
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    height: controlSizes.medium,
    width: controlSizes.medium,
  },
  customColorInput: {
    ...typography.body,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    color: colors.textPrimary,
    flex: 1,
    minHeight: controlSizes.medium,
    paddingHorizontal: spacing.sm,
  },
  customColorButton: {
    minWidth: 78,
  },
  inputError: {
    borderColor: colors.error,
  },
  meta: {
    ...typography.caption,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  profileInfoCard: {
    backgroundColor: '#FBFDFC',
    borderColor: '#DCEAE4',
    borderRadius: radius.md,
    borderWidth: 1,
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  profileInfoRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  profileInfoLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  profileInfoValue: {
    ...typography.caption,
    color: colors.textPrimary,
    flex: 1,
    fontWeight: '800',
    textAlign: 'right',
  },
  canvasProfileBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    bottom: spacing.sm,
    left: spacing.sm,
    maxWidth: '82%',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    position: 'absolute',
  },
  canvasProfileTitle: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  canvasProfileSubtitle: {
    ...typography.caption,
    color: colors.textSecondary,
    fontSize: 11,
  },
  success: {
    ...typography.caption,
    color: colors.success,
  },
  error: {
    ...typography.caption,
    color: colors.error,
  },
  caption: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  jobSelector: {
    gap: spacing.xs,
  },
  selectedJobRow: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'space-between',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  selectedJobText: {
    ...typography.body,
    color: colors.textPrimary,
    flex: 1,
    fontWeight: '700',
  },
  searchResults: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    overflow: 'hidden',
  },
  searchResult: {
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  searchResultText: {
    ...typography.body,
    color: colors.textPrimary,
  },
});
