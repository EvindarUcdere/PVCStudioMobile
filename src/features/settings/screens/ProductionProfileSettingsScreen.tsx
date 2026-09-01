/* eslint-disable react/no-unescaped-entities */
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ReactNode, useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import { AppButton } from '../../../components/ui/AppButton';
import { AppCard } from '../../../components/ui/AppCard';
import { AppScreen } from '../../../components/ui/AppScreen';
import { getCompanyProfile } from '../../../database/repositories/CompanyProfileRepository';
import { InventoryItemType } from '../../../domain/inventory/realInventory';
import type {
  ProductionProfilePrice,
  ProductionProfilePricingUnit,
} from '../../../domain/designs/pricing/productionProfilePricing';
import { calculateFixedGlassProduction } from '../../../domain/production-calculation/productionFrameCalculator';
import { getProductionReadiness } from '../../../domain/production-calculation/productionReadiness';
import { getTechnicalCompleteness } from '../../../domain/production-calculation/technicalCompleteness';
import {
  CalculationTraceItem,
  AccessoryCategory,
  AccessoryQuantityCalculationType,
  AccessoryTargetContext,
  AccessoryUnit,
  CompanyProfileCompatibility,
  CompanyProductionRule,
  CompanyProductionRuleOperation,
  CompanyProductionRuleSourceType,
  CutReferenceContext,
  FixedGlassPiece,
  FrameCutPiece,
  GlazingContext,
  KerfStrategy,
  ProfileCatalogItem,
  ProfileCategory,
  ProductionCuttingRule,
  ProductionCalculationResult,
  ProductionRecipeReadiness,
  ProductionProfileSystem,
  ProductionProfileType,
  ProfileSystemTechnicalValues,
  WeldingAllowanceScope,
} from '../../../domain/production-calculation/types';
import { buildCompanyProductionRuleSummary } from '../../../domain/production-calculation/ruleResolution';
import {
  applyRuleVerificationTransition,
  removeCompanyProductionRuleVerification,
  verificationStatusLabel,
  verifyCompanyProductionRule,
} from '../../../domain/production-calculation/productionRuleVerification';
import {
  archiveCompanyProductionRule,
  listCompanyProductionRulesBySystem,
  updateCompanyProductionRule,
} from '../../../services/firebase/companyProductionRuleCloudService';
import {
  listInventoryItems,
  saveInventoryItem,
  SaveInventoryItemInput,
} from '../../../services/firebase/inventoryCloudService';
import {
  listProductionProfileSystemsFromCloud,
  saveProductionProfileSystemToCloud,
} from '../../../services/firebase/productionProfileSystemCloudService';
import {
  listProductionProfilePrices,
  saveProductionProfilePrice,
} from '../../../services/firebase/productionProfilePriceCloudService';
import { normalizeCompanyId } from '../../../services/firebase/companyWorkspaceService';
import { ensureFirebaseUser } from '../../../services/firebase/firebaseAuthService';
import { getCurrentCloudUserRole } from '../../../services/firebase/licenseService';
import { logger } from '../../../services/logger';
import { controlSizes, colors, radius, spacing, typography } from '../../../theme';
import { navigateBackOrReplace } from '../../../navigation/safeNavigation';
import {
  AdjustmentOperation,
  canVerifyProfileSystem,
  emptyProductionProfileFormValues,
  getCompletionSummary,
  parseDecimal,
  ProductionProfileFormValues,
  shouldDowngradeVerifiedEdit,
  shouldShowWeldingAllowance,
  toProductionProfileFormValues,
  toProductionProfileSystem,
} from '../utils/productionProfileForm';

const newProfileSystemId = () => `profile-system-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const newProfileCatalogItemId = () => `profile-item-${Date.now()}-${Math.round(Math.random() * 1000)}`;
const newCuttingRuleId = () => `cutting-rule-${Date.now()}-${Math.round(Math.random() * 1000)}`;

const profileCategoryOptions: { value: ProfileCategory; label: string }[] = [
  { value: 'frame', label: 'Kasa' },
  { value: 'sash', label: 'Kanat' },
  { value: 'mullion', label: 'Orta kayit' },
  { value: 't_frame', label: 'T kasa' },
  { value: 'glazing_bead', label: 'Cam citasi' },
  { value: 'steel', label: 'Destek saci' },
  { value: 'gasket', label: 'Conta' },
  { value: 'accessory', label: 'Aksesuar' },
  { value: 'other', label: 'Diger' },
];

const cuttingRuleComponentOptions: { value: ProductionCuttingRule['component']; label: string }[] = [
  { value: 'GLAZING_BEAD_HORIZONTAL', label: 'Cam citasi yatay' },
  { value: 'GLAZING_BEAD_VERTICAL', label: 'Cam citasi dikey' },
  { value: 'STEEL_FRAME_HORIZONTAL', label: 'Kasa saci yatay' },
  { value: 'STEEL_FRAME_VERTICAL', label: 'Kasa saci dikey' },
  { value: 'STEEL_SASH_HORIZONTAL', label: 'Kanat saci yatay' },
  { value: 'STEEL_SASH_VERTICAL', label: 'Kanat saci dikey' },
  { value: 'MULLION', label: 'Dikey orta kayit' },
  { value: 'TRANSOM', label: 'Yatay kayit' },
  { value: 'SCREW', label: 'Vida' },
];

const cuttingRuleBaseOptions: { value: ProductionCuttingRule['baseDimension']; label: string }[] = [
  { value: 'OUTER_WIDTH', label: 'Dis genislik' },
  { value: 'OUTER_HEIGHT', label: 'Dis yukseklik' },
  { value: 'GLASS_WIDTH', label: 'Cam eni' },
  { value: 'GLASS_HEIGHT', label: 'Cam boyu' },
  { value: 'NONE', label: 'Olcu yok' },
];

const cuttingRuleOperationOptions: { value: ProductionCuttingRule['operation']; label: string }[] = [
  { value: 'SUBTRACT_TECHNICAL_VALUE', label: 'Teknik degeri dus' },
  { value: 'ADD_TECHNICAL_VALUE', label: 'Teknik degeri ekle' },
  { value: 'NONE', label: 'Islem yok' },
];

const cuttingRuleTechnicalValueOptions: {
  value: keyof ProfileSystemTechnicalValues;
  label: string;
}[] = [
  { value: 'glazingBeadHorizontalDeductionMm', label: 'Cam citasi yatay dusum' },
  { value: 'glazingBeadVerticalDeductionMm', label: 'Cam citasi dikey dusum' },
  { value: 'steelFrameDeductionMm', label: 'Kasa destek saci dusumu' },
  { value: 'steelSashDeductionMm', label: 'Kanat destek saci dusumu' },
  { value: 'mullionDeductionMm', label: 'Dikey orta kayit dusumu' },
  { value: 'transomDeductionMm', label: 'Yatay kayit dusumu' },
  { value: 'cuttingWastePercent', label: 'Kesim fire orani' },
  { value: 'screwCountPerWindow', label: 'Pencere basi vida adedi' },
];

const productionRuleSaveFailedMessage =
  'Uretim kurali Firebase uzerine kaydedilemedi. Internet, firma kodu ve bu hesabin Tam Yetkili/Atolye rolunu kontrol edin.';

export function ProductionProfileSettingsScreen() {
  const { profileId } = useLocalSearchParams<{ profileId?: string }>();
  const [profiles, setProfiles] = useState<ProductionProfileSystem[]>([]);
  const [profilePrices, setProfilePrices] = useState<ProductionProfilePrice[]>([]);
  const [selectedProfile, setSelectedProfile] = useState<ProductionProfileSystem | null>(null);
  const [values, setValues] = useState<ProductionProfileFormValues>(emptyProductionProfileFormValues);
  const [companyId, setCompanyId] = useState('local-company');
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);
  const [showExpertFields, setShowExpertFields] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isSeedingDemo, setIsSeedingDemo] = useState(false);
  const [isProfileGuideVisible, setIsProfileGuideVisible] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [calculationWidthMm, setCalculationWidthMm] = useState('1200');
  const [calculationHeightMm, setCalculationHeightMm] = useState('1500');
  const [calculationResult, setCalculationResult] = useState<ProductionCalculationResult | null>(null);

  const completion = useMemo(() => getCompletionSummary(values), [values]);
  const isVerified = values.markVerified && completion.missingLabels.length === 0;

  useFocusEffect(
    useCallback(() => {
      let isActive = true;

      async function load() {
        setIsLoading(true);
        setError(null);
        try {
          const profile = await getCompanyProfile();
          const normalizedCompanyId = normalizeCompanyId(profile.companyId) || 'local-company';
          const [savedProfiles, savedPrices] = await Promise.all([
            listProductionProfileSystemsFromCloud(normalizedCompanyId),
            listProductionProfilePrices(normalizedCompanyId),
          ]);
          const requestedProfileId = Array.isArray(profileId) ? profileId[0] : profileId;
          const routeProfile = requestedProfileId
            ? savedProfiles.find((savedProfile) => savedProfile.id === requestedProfileId)
            : null;
          if (isActive) {
            setCompanyId(normalizedCompanyId);
            setProfiles(savedProfiles);
            setProfilePrices(savedPrices);
            setSelectedProfile(routeProfile ?? null);
            setValues(
              routeProfile
                ? withProfilePriceValues(toProductionProfileFormValues(routeProfile), findActiveProfilePrice(savedPrices, routeProfile.id))
                : emptyProductionProfileFormValues,
            );
            setIsDirty(false);
          }
        } catch (loadError) {
          logger.error('Production profile settings load failed', loadError);
          if (isActive) {
            setError('Profil sistemi ayarları yüklenemedi.');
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
    }, [profileId]),
  );

  function selectProfile(profile: ProductionProfileSystem) {
    setSelectedProfile(profile);
    setValues(withProfilePriceValues(toProductionProfileFormValues(profile), findActiveProfilePrice(profilePrices, profile.id)));
    setIsDirty(false);
    setCalculationResult(null);
    setMessage(null);
    setError(null);
  }

  function startNewProfile() {
    setSelectedProfile(null);
    setValues(emptyProductionProfileFormValues);
    setIsDirty(false);
    setCalculationResult(null);
    setMessage('Boş profil taslağı açıldı. Gerçek profil değerlerini girip kaydedebilirsiniz.');
    setError(null);
  }

  function updateValue<K extends keyof ProductionProfileFormValues>(
    key: K,
    value: ProductionProfileFormValues[K],
  ) {
    setValues((current) => ({
      ...current,
      [key]: value,
      markVerified: current.markVerified && key !== 'markVerified' ? false : current.markVerified,
    }));
    setIsDirty(true);
    setMessage(null);
    setError(null);
    setCalculationResult(null);
  }

  function updateAdjustment(
    key: 'horizontalFrameAdjustment' | 'verticalFrameAdjustment',
    value: ProductionProfileFormValues['horizontalFrameAdjustment'],
  ) {
    updateValue(key, value);
  }

  function addProfileCatalogItem() {
    const nextItem: ProfileCatalogItem = {
      id: newProfileCatalogItemId(),
      code: '',
      name: '',
      category: 'frame',
      verificationStatus: 'draft',
    };
    updateValue('profileCatalog', [...values.profileCatalog, nextItem]);
  }

  function updateProfileCatalogItem<K extends keyof ProfileCatalogItem>(
    id: string,
    key: K,
    value: ProfileCatalogItem[K],
  ) {
    updateValue(
      'profileCatalog',
      values.profileCatalog.map((item) => (item.id === id ? { ...item, [key]: value } : item)),
    );
  }

  function removeProfileCatalogItem(id: string) {
    updateValue(
      'profileCatalog',
      values.profileCatalog.filter((item) => item.id !== id),
    );
  }

  function addCuttingRule() {
    const nextRule: ProductionCuttingRule = {
      id: newCuttingRuleId(),
      label: 'Yeni kesim hesabi',
      component: 'GLAZING_BEAD_HORIZONTAL',
      status: 'DRAFT',
      baseDimension: 'GLASS_WIDTH',
      operation: 'SUBTRACT_TECHNICAL_VALUE',
      technicalValueField: 'glazingBeadHorizontalDeductionMm',
      quantity: 2,
    };
    updateValue('cuttingRules', [...values.cuttingRules, nextRule]);
  }

  function updateCuttingRule<K extends keyof ProductionCuttingRule>(
    id: string,
    key: K,
    value: ProductionCuttingRule[K],
  ) {
    updateValue(
      'cuttingRules',
      values.cuttingRules.map((rule) => (rule.id === id ? { ...rule, [key]: value } : rule)),
    );
  }

  function removeCuttingRule(id: string) {
    updateValue(
      'cuttingRules',
      values.cuttingRules.filter((rule) => rule.id !== id),
    );
  }

  function toggleVerified(nextValue: boolean) {
    if (!nextValue) {
      updateValue('markVerified', false);
      return;
    }

    const verification = canVerifyProfileSystem(values);
    if (!verification.canVerify) {
      setError(`Doğrulama için eksik alanlar: ${verification.missingLabels.join(', ')}`);
      setMessage(null);
      return;
    }

    updateValue('markVerified', true);
  }

  async function save() {
    if (isSaving) {
      return;
    }

    const now = new Date().toISOString();
    const id = selectedProfile?.id ?? newProfileSystemId();
    const parsed = toProductionProfileSystem(values, companyId, id, selectedProfile, now);

    if (!parsed) {
      setError(getFormValidationMessage(values));
      return;
    }

    const profilePriceDraft = parseProfilePriceDraft(values);
    if (profilePriceDraft === 'INVALID') {
      setError('Profil fiyatı için alış veya satış fiyatını doğru girin.');
      return;
    }

    const downgradeWarning = shouldDowngradeVerifiedEdit(selectedProfile, values);

    setIsSaving(true);
    setMessage(null);
    setError(null);
    try {
      const saved = await saveProductionProfileSystemToCloud(parsed);
      if (!saved) {
        setError('Profil sistemi Firebase uzerine kaydedilemedi. Firma lisansi ve internet baglantisini kontrol edin.');
        return;
      }

      for (const rule of parsed.companyProductionRules ?? []) {
        if (rule.status !== 'ARCHIVED') {
          await updateCompanyProductionRule({
            ...rule,
            companyId,
            productionProfileSystemId: saved.id,
          });
        }
      }

      await ensureInventoryItemForProfile(saved);
      const existingPrice = findActiveProfilePrice(profilePrices, saved.id);
      const savedPrice = profilePriceDraft
        ? await saveProductionProfilePrice({
            ...profilePriceDraft,
            id: existingPrice?.id,
            companyId,
            productionProfileSystemId: saved.id,
            profileId: saved.stockCode ?? saved.frameProfileCode,
            color: saved.color ?? null,
            variant: saved.version ?? null,
            currency: 'TRY',
            validFrom: existingPrice?.validFrom ?? now,
            validTo: null,
            status: 'ACTIVE',
          })
        : null;

      const [nextProfiles, nextPrices] = await Promise.all([
        listProductionProfileSystemsFromCloud(companyId),
        listProductionProfilePrices(companyId),
      ]);
      setProfiles(nextProfiles);
      setProfilePrices(nextPrices);
      const reloadedProfile = nextProfiles.find((profile) => profile.id === saved.id) ?? saved;
      const reloadedPrice = findActiveProfilePrice(nextPrices, reloadedProfile.id) ?? savedPrice;
      setSelectedProfile(reloadedProfile);
      setValues(withProfilePriceValues(toProductionProfileFormValues(reloadedProfile), reloadedPrice));
      setIsDirty(false);
      setMessage(
        downgradeWarning
          ? 'Doğrulanmış teknik verileri değiştirdiniz. Yeni sürümleme hazır olmadığı için profil tekrar taslak durumuna alındı.'
          : saved.status === 'VERIFIED'
            ? 'Profil sistemi doğrulanmış olarak kaydedildi.'
            : 'Profil sistemi taslak olarak kaydedildi.',
      );
      if (profilePriceDraft && !savedPrice) {
        setError('Profil sistemi kaydedildi ama fiyat kaydı buluta yazılamadı. Firma yetkisini kontrol edin.');
      }
    } catch (saveError) {
      logger.error('Production profile settings save failed', saveError);
      setError('Profil sistemi kaydedilemedi.');
    } finally {
      setIsSaving(false);
    }
  }

  async function syncInventoryItemsForProfiles() {
    if (isSaving || profiles.length === 0) {
      return;
    }

    setIsSaving(true);
    setMessage(null);
    setError(null);
    try {
      for (const profile of profiles.filter((item) => item.status !== 'ARCHIVED')) {
        await ensureInventoryItemForProfile(profile);
      }
      setMessage('Profil stok kartları Ürünler ekranıyla eşitlendi.');
    } catch (syncError) {
      logger.error('Production profile inventory sync failed', syncError);
      setError('Profil stok kartları eşitlenemedi.');
    } finally {
      setIsSaving(false);
    }
  }

  async function ensureInventoryItemForProfile(profile: ProductionProfileSystem): Promise<void> {
    const referenceId = getInventoryReferenceIdForProfile(profile);
    if (!referenceId) {
      return;
    }

    const stockLengthMm = getInventoryStockLengthForProfile(profile);
    const itemType = getInventoryItemTypeForProfile(profile);
    const inventoryItems = await listInventoryItems(profile.companyId);
    const existing = inventoryItems.find((item) =>
      item.itemType === itemType &&
      item.referenceId === referenceId &&
      item.stockLengthMm === stockLengthMm &&
      (item.color ?? null) === (profile.color ?? null) &&
      (item.variant ?? null) === (profile.seriesName || null),
    );

    if (existing) {
      return;
    }

    const input: SaveInventoryItemInput = {
      companyId: profile.companyId,
      itemType,
      referenceId,
      stockCode: profile.stockCode ?? profile.frameProfileCode,
      name: profile.displayName,
      unit: 'BAR',
      onHandQuantity: 0,
      reservedQuantity: 0,
      minimumQuantity: 0,
      location: null,
      color: profile.color ?? null,
      variant: profile.seriesName || null,
      stockLengthMm,
      trackingPolicy: 'TRACKED',
      status: 'ACTIVE',
    };

    await saveInventoryItem(input);
  }

  async function archiveSelectedProfile() {
    if (!selectedProfile || selectedProfile.status === 'ARCHIVED') {
      return;
    }

    setIsSaving(true);
    setMessage(null);
    setError(null);
    try {
      const archived = await saveProductionProfileSystemToCloud({
        ...selectedProfile,
        status: 'ARCHIVED',
        updatedAt: new Date().toISOString(),
      });
      if (!archived) {
        setError('Profil sistemi Firebase uzerinde pasife alinamadi.');
        return;
      }

      const nextProfiles = await listProductionProfileSystemsFromCloud(companyId);
      setProfiles(nextProfiles);
      setSelectedProfile(archived);
      setValues(toProductionProfileFormValues(archived));
      setIsDirty(false);
      setMessage('Profil sistemi pasife alındı. Eski sipariş kayıtları korunur.');
    } catch (archiveError) {
      logger.error('Production profile archive failed', archiveError);
      setError('Profil sistemi pasife alınamadı.');
    } finally {
      setIsSaving(false);
    }
  }

  function calculateFrame() {
    const widthMm = parseDecimal(calculationWidthMm);
    const heightMm = parseDecimal(calculationHeightMm);

    if (!selectedProfile) {
      setCalculationResult(
        calculateFixedGlassProduction(
          {
            calculationMode: 'PRODUCTION',
            designId: 'manual-fixed-frame-preview',
            widthMm: widthMm ?? 0,
            heightMm: heightMm ?? 0,
            profileSystemId: 'missing',
            profileSystemVersion: values.version,
          },
          null,
        ),
      );
      return;
    }

    setCalculationResult(
      calculateFixedGlassProduction(
        {
          calculationMode: 'PRODUCTION',
          designId: 'manual-fixed-frame-preview',
          widthMm: widthMm ?? 0,
          heightMm: heightMm ?? 0,
          profileSystemId: selectedProfile.id,
          profileSystemVersion: selectedProfile.version,
        },
        selectedProfile,
      ),
    );
  }

  function confirmBack() {
    if (!isDirty) {
      navigateBackOrReplace();
      return;
    }

    Alert.alert('Kaydedilmemiş değişiklikler var', 'Çıkarsanız profil üzerindeki değişiklikler kaybolur.', [
      { text: 'Kal', style: 'cancel' },
      { text: 'Çık', style: 'destructive', onPress: () => navigateBackOrReplace() },
    ]);
  }

  function addCompatibility(targetProfile: ProductionProfileSystem, compatibilityType: ProductionProfileType) {
    const sourceProfileId = selectedProfile?.id ?? 'draft';
    const now = new Date().toISOString();
    const exists = values.companyCompatibilities.some(
      (compatibility) =>
        compatibility.targetProfileId === targetProfile.id &&
        compatibility.compatibilityType === compatibilityType &&
        compatibility.status !== 'ARCHIVED',
    );

    if (exists || targetProfile.id === selectedProfile?.id) {
      return;
    }

    updateValue('companyCompatibilities', [
      ...values.companyCompatibilities,
      {
        id: `${sourceProfileId}__${targetProfile.id}__${compatibilityType}`,
        companyId,
        productionProfileSystemId: sourceProfileId,
        sourceProfileId,
        targetProfileId: targetProfile.id,
        compatibilityType,
        sourceType: 'MANUAL',
        verificationStatus: 'DRAFT',
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      },
    ]);
  }

  function removeCompatibility(id: string) {
    const now = new Date().toISOString();
    updateValue(
      'companyCompatibilities',
      values.companyCompatibilities.map((compatibility) =>
        compatibility.id === id ? { ...compatibility, status: 'ARCHIVED', updatedAt: now } : compatibility,
      ),
    );
  }

  async function saveCompanyCutRule(rule: CompanyProductionRule) {
    const now = new Date().toISOString();
    const previousRule = values.companyProductionRules.find((item) => item.id === rule.id) ?? null;
    const nextRule = applyRuleVerificationTransition({
      previous: previousRule,
      next: {
      ...rule,
      companyId,
      productionProfileSystemId: selectedProfile?.id ?? rule.productionProfileSystemId,
      updatedAt: now,
      },
    });

    if (selectedProfile) {
      if (!(await canCurrentUserWriteProductionRules())) {
        return;
      }

      const savedRule = await updateCompanyProductionRule(nextRule);
      if (!savedRule) {
        setError(productionRuleSaveFailedMessage);
        return;
      }
      const rules = await listCompanyProductionRulesBySystem(companyId, selectedProfile.id);
      updateValue('companyProductionRules', rules);
      setMessage('Kesim kurali kaydedildi.');
      return;
    }

    updateValue('companyProductionRules', upsertRuleByScope(values.companyProductionRules, nextRule));
    setMessage('Kesim kurali taslaga eklendi. Profil kaydedilince buluta yazilacak.');
  }

  function confirmVerifyCompanyCutRule(rule: CompanyProductionRule) {
    Alert.alert(
      'Kesim hesabini dogrula',
      'Bu kesim hesabinin gercek uretimde kullandiginiz deger oldugunu dogruluyor musunuz?',
      [
        { text: 'Vazgec', style: 'cancel' },
        {
          text: 'Dogrula',
          onPress: () => {
            void verifyCompanyCutRule(rule);
          },
        },
      ],
    );
  }

  async function verifyCompanyCutRule(rule: CompanyProductionRule) {
    const user = await ensureFirebaseUser();
    await saveCompanyCutRule(verifyCompanyProductionRule({
      next: rule,
      userId: user?.uid ?? null,
      verificationNote: rule.verificationNote ?? rule.note ?? null,
    }));
  }

  async function unverifyCompanyCutRule(rule: CompanyProductionRule) {
    await saveCompanyCutRule(removeCompanyProductionRuleVerification(rule));
  }

  async function archiveCompanyCutRule(rule: CompanyProductionRule) {
    if (selectedProfile && !rule.id.startsWith('draft-rule-')) {
      const archived = await archiveCompanyProductionRule(companyId, rule.id);
      if (!archived) {
        setError('Kesim kurali kaldirilamadi.');
        return;
      }
      const rules = await listCompanyProductionRulesBySystem(companyId, selectedProfile.id);
      updateValue('companyProductionRules', rules);
      setMessage('Kesim kurali kaldirildi.');
      return;
    }

    updateValue(
      'companyProductionRules',
      values.companyProductionRules.map((item) =>
        item.id === rule.id ? { ...item, status: 'ARCHIVED', updatedAt: new Date().toISOString() } : item,
      ),
    );
  }

  async function saveCompanyGlazingRule(rule: CompanyProductionRule) {
    const now = new Date().toISOString();
    const previousRule = values.companyProductionRules.find((item) => item.id === rule.id) ?? null;
    const nextRule = applyRuleVerificationTransition({
      previous: previousRule,
      next: {
        ...rule,
        companyId,
        productionProfileSystemId: selectedProfile?.id ?? rule.productionProfileSystemId,
        ruleType: 'GLAZING',
        updatedAt: now,
      },
    });

    if (selectedProfile) {
      if (!(await canCurrentUserWriteProductionRules())) {
        return;
      }

      const savedRule = await updateCompanyProductionRule(nextRule);
      if (!savedRule) {
        setError(productionRuleSaveFailedMessage);
        return;
      }
      const rules = await listCompanyProductionRulesBySystem(companyId, selectedProfile.id);
      updateValue('companyProductionRules', rules);
      setMessage('Cam hesabi kaydedildi.');
      return;
    }

    updateValue('companyProductionRules', upsertRuleByScope(values.companyProductionRules, nextRule));
    setMessage('Cam hesabi taslaga eklendi. Profil kaydedilince buluta yazilacak.');
  }

  function confirmVerifyCompanyGlazingRule(rule: CompanyProductionRule) {
    Alert.alert(
      'Cam hesabini dogrula',
      'Bu cam hesabinin gercek uretimde kullandiginiz olcu kurali oldugunu dogruluyor musunuz?',
      [
        { text: 'Vazgec', style: 'cancel' },
        {
          text: 'Dogrula',
          onPress: () => {
            void verifyCompanyGlazingRule(rule);
          },
        },
      ],
    );
  }

  async function verifyCompanyGlazingRule(rule: CompanyProductionRule) {
    const user = await ensureFirebaseUser();
    await saveCompanyGlazingRule(verifyCompanyProductionRule({
      next: rule,
      userId: user?.uid ?? null,
      verificationNote: rule.verificationNote ?? rule.note ?? null,
    }));
  }

  async function unverifyCompanyGlazingRule(rule: CompanyProductionRule) {
    await saveCompanyGlazingRule(removeCompanyProductionRuleVerification(rule));
  }

  async function archiveCompanyGlazingRule(rule: CompanyProductionRule) {
    if (selectedProfile && !rule.id.startsWith('draft-rule-')) {
      const archived = await archiveCompanyProductionRule(companyId, rule.id);
      if (!archived) {
        setError('Cam hesabi kaldirilamadi.');
        return;
      }
      const rules = await listCompanyProductionRulesBySystem(companyId, selectedProfile.id);
      updateValue('companyProductionRules', rules);
      setMessage('Cam hesabi kaldirildi.');
      return;
    }

    updateValue(
      'companyProductionRules',
      values.companyProductionRules.map((item) =>
        item.id === rule.id ? { ...item, status: 'ARCHIVED', updatedAt: new Date().toISOString() } : item,
      ),
    );
  }

  async function saveCompanyAccessoryRule(rule: CompanyProductionRule) {
    const now = new Date().toISOString();
    const previousRule = values.companyProductionRules.find((item) => item.id === rule.id) ?? null;
    const nextRule = applyRuleVerificationTransition({
      previous: previousRule,
      next: {
        ...rule,
        companyId,
        productionProfileSystemId: selectedProfile?.id ?? rule.productionProfileSystemId,
        ruleType: 'ACCESSORY',
        updatedAt: now,
      },
    });

    if (selectedProfile) {
      if (!(await canCurrentUserWriteProductionRules())) {
        return;
      }

      const savedRule = await updateCompanyProductionRule(nextRule);
      if (!savedRule) {
        setError(productionRuleSaveFailedMessage);
        return;
      }
      const rules = await listCompanyProductionRulesBySystem(companyId, selectedProfile.id);
      updateValue('companyProductionRules', rules);
      setMessage('Aksesuar kurali kaydedildi.');
      return;
    }

    updateValue('companyProductionRules', upsertRuleByScope(values.companyProductionRules, nextRule));
    setMessage('Aksesuar kurali taslaga eklendi. Profil kaydedilince buluta yazilacak.');
  }

  function confirmVerifyCompanyAccessoryRule(rule: CompanyProductionRule) {
    Alert.alert(
      'Aksesuar kuralini dogrula',
      'Bu aksesuar adedi ve hedef eslesmesinin gercek uretimde kullandiginiz kural oldugunu dogruluyor musunuz?',
      [
        { text: 'Vazgec', style: 'cancel' },
        {
          text: 'Dogrula',
          onPress: () => {
            void verifyCompanyAccessoryRule(rule);
          },
        },
      ],
    );
  }

  async function verifyCompanyAccessoryRule(rule: CompanyProductionRule) {
    const user = await ensureFirebaseUser();
    await saveCompanyAccessoryRule(verifyCompanyProductionRule({
      next: rule,
      userId: user?.uid ?? null,
      verificationNote: rule.verificationNote ?? rule.note ?? null,
    }));
  }

  async function unverifyCompanyAccessoryRule(rule: CompanyProductionRule) {
    await saveCompanyAccessoryRule(removeCompanyProductionRuleVerification(rule));
  }

  async function archiveCompanyAccessoryRule(rule: CompanyProductionRule) {
    if (selectedProfile && !rule.id.startsWith('draft-rule-')) {
      const archived = await archiveCompanyProductionRule(companyId, rule.id);
      if (!archived) {
        setError('Aksesuar kurali kaldirilamadi.');
        return;
      }
      const rules = await listCompanyProductionRulesBySystem(companyId, selectedProfile.id);
      updateValue('companyProductionRules', rules);
      setMessage('Aksesuar kurali kaldirildi.');
      return;
    }

    updateValue(
      'companyProductionRules',
      values.companyProductionRules.map((item) =>
        item.id === rule.id ? { ...item, status: 'ARCHIVED', updatedAt: new Date().toISOString() } : item,
      ),
    );
  }

  async function saveCompanyProcessingRule(rule: CompanyProductionRule) {
    const now = new Date().toISOString();
    const previousRule = values.companyProductionRules.find((item) => item.id === rule.id) ?? null;
    const nextRule = applyRuleVerificationTransition({
      previous: previousRule,
      next: {
        ...rule,
        companyId,
        productionProfileSystemId: selectedProfile?.id ?? rule.productionProfileSystemId,
        ruleType: 'PROCESSING',
        updatedAt: now,
      },
    });

    if (selectedProfile) {
      if (!(await canCurrentUserWriteProductionRules())) {
        return;
      }

      const savedRule = await updateCompanyProductionRule(nextRule);
      if (!savedRule) {
        setError(productionRuleSaveFailedMessage);
        return;
      }
      const rules = await listCompanyProductionRulesBySystem(companyId, selectedProfile.id);
      updateValue('companyProductionRules', rules);
      setMessage('Sarf kurali kaydedildi.');
      return;
    }

    updateValue('companyProductionRules', upsertRuleByScope(values.companyProductionRules, nextRule));
    setMessage('Sarf kurali taslaga eklendi. Profil kaydedilince buluta yazilacak.');
  }

  function confirmVerifyCompanyProcessingRule(rule: CompanyProductionRule) {
    Alert.alert(
      'Sarf kuralini dogrula',
      'Bu sarf miktari ve hesap seklinin gercek uretimde kullandiginiz kural oldugunu dogruluyor musunuz?',
      [
        { text: 'Vazgec', style: 'cancel' },
        {
          text: 'Dogrula',
          onPress: () => {
            void verifyCompanyProcessingRule(rule);
          },
        },
      ],
    );
  }

  async function verifyCompanyProcessingRule(rule: CompanyProductionRule) {
    const user = await ensureFirebaseUser();
    await saveCompanyProcessingRule(verifyCompanyProductionRule({
      next: rule,
      userId: user?.uid ?? null,
      verificationNote: rule.verificationNote ?? rule.note ?? null,
    }));
  }

  async function unverifyCompanyProcessingRule(rule: CompanyProductionRule) {
    await saveCompanyProcessingRule(removeCompanyProductionRuleVerification(rule));
  }

  async function canCurrentUserWriteProductionRules(): Promise<boolean> {
    const role = await getCurrentCloudUserRole(companyId);
    if (role === 'ADMIN' || role === 'WORKSHOP') {
      return true;
    }

    setError('Bu hesap üretim kuralı kaydedemez. Firma ekranında Tam Yetkili veya Atölye rolüyle giriş yapın; rol başka cihazdaysa önce o rol koltuğunu boşaltın.');
    setMessage(null);
    return false;
  }

  async function archiveCompanyProcessingRule(rule: CompanyProductionRule) {
    if (selectedProfile && !rule.id.startsWith('draft-rule-')) {
      const archived = await archiveCompanyProductionRule(companyId, rule.id);
      if (!archived) {
        setError('Sarf kurali kaldirilamadi.');
        return;
      }
      const rules = await listCompanyProductionRulesBySystem(companyId, selectedProfile.id);
      updateValue('companyProductionRules', rules);
      setMessage('Sarf kurali kaldirildi.');
      return;
    }

    updateValue(
      'companyProductionRules',
      values.companyProductionRules.map((item) =>
        item.id === rule.id ? { ...item, status: 'ARCHIVED', updatedAt: new Date().toISOString() } : item,
      ),
    );
  }

  async function seedDemoProductionProfiles() {
    if (isSeedingDemo) {
      return;
    }

    setIsSeedingDemo(true);
    setError(null);
    setMessage(null);
    try {
      await ensureFirebaseUser();
      const demoProfiles = createDemoProductionProfiles(companyId);

      for (const profile of demoProfiles) {
        const saved = await saveProductionProfileSystemToCloud(profile);
        if (!saved) {
          throw new Error('DEMO_PROFILE_SAVE_FAILED');
        }
      }
      await Promise.all(demoProfiles.map((profile) => ensureInventoryItemForProfile(profile)));

      const nextProfiles = await listProductionProfileSystemsFromCloud(companyId);
      const demoCase = nextProfiles.find((profile) => profile.id === 'demo-case-70') ?? demoProfiles[0] ?? null;
      setProfiles(nextProfiles);
      setSelectedProfile(demoCase);
      setValues(demoCase ? toProductionProfileFormValues(demoCase) : emptyProductionProfileFormValues);
      setIsDirty(false);
      setMessage('Demo uretim profil verisi yuklendi. Tasarimda "Demo 70 Kasa Sistemi" profilini secip PDF alabilirsiniz.');
    } catch (demoError) {
      logger.error('Demo production profile seed failed', demoError);
      setError('Demo profil verisi yuklenemedi. Firma/lisans ve internet baglantisini kontrol edin.');
    } finally {
      setIsSeedingDemo(false);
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
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.keyboard}>
      <AppScreen scroll={false}>
        <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
          <ProfileListPanel
            profiles={profiles}
            selectedId={selectedProfile?.id ?? null}
            onCreate={startNewProfile}
            onSelect={selectProfile}
          />
          <AppButton
            label="Demo Uretim Verisi Yukle"
            variant="secondary"
            loading={isSeedingDemo}
            disabled={isSeedingDemo || isSaving}
            onPress={() => void seedDemoProductionProfiles()}
          />
          <View style={styles.profileHelpRow}>
            <Text style={styles.profileHelpLabel}>Profil bilgisi girerken yardım</Text>
            <Pressable
              accessibilityLabel="Profil bilgisi yardımı"
              accessibilityRole="button"
              onPress={() => setIsProfileGuideVisible(true)}
              style={styles.profileHelpIcon}
            >
              <Ionicons name="alert-circle-outline" size={22} color={colors.primary} />
            </Pressable>
          </View>
          <Modal
            animationType="fade"
            transparent
            visible={isProfileGuideVisible}
            onRequestClose={() => setIsProfileGuideVisible(false)}
          >
            <View style={styles.modalBackdrop}>
              <View style={styles.profileGuideSheet}>
                <View style={styles.profilePickerHeader}>
                  <Text style={styles.sectionTitle}>Profil Bilgisi Yardımı</Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setIsProfileGuideVisible(false)}
                    style={styles.headerIconButton}
                  >
                    <Ionicons name="close" size={20} color={colors.textPrimary} />
                  </Pressable>
                </View>
                <ProfileEntryGuide />
              </View>
            </View>
          </Modal>
          {selectedProfile?.id.startsWith('demo-') && selectedProfile.status !== 'ARCHIVED' ? (
            <AppButton
              label="Secili Demo Profili Kaldir"
              variant="secondary"
              loading={isSaving}
              disabled={isSaving}
              onPress={() => void archiveSelectedProfile()}
            />
          ) : null}
          {profiles.length === 0 ? <EmptyProfileState onCreate={startNewProfile} /> : null}
          {message ? <Text style={styles.success}>{message}</Text> : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <ProfileAddFormCardV2
            values={values}
            profiles={profiles}
            selectedProfile={selectedProfile}
            isSaving={isSaving}
            isDirty={isDirty}
            onChange={updateValue}
            onBack={confirmBack}
            onSave={() => void save()}
            onAddCompatibility={addCompatibility}
            onRemoveCompatibility={removeCompatibility}
            onSaveCutRule={(rule) => void saveCompanyCutRule(rule)}
            onArchiveCutRule={(rule) => void archiveCompanyCutRule(rule)}
            onVerifyCutRule={confirmVerifyCompanyCutRule}
            onUnverifyCutRule={(rule) => void unverifyCompanyCutRule(rule)}
            onSaveGlazingRule={(rule) => void saveCompanyGlazingRule(rule)}
            onArchiveGlazingRule={(rule) => void archiveCompanyGlazingRule(rule)}
            onVerifyGlazingRule={confirmVerifyCompanyGlazingRule}
            onUnverifyGlazingRule={(rule) => void unverifyCompanyGlazingRule(rule)}
            onSaveAccessoryRule={(rule) => void saveCompanyAccessoryRule(rule)}
            onArchiveAccessoryRule={(rule) => void archiveCompanyAccessoryRule(rule)}
            onVerifyAccessoryRule={confirmVerifyCompanyAccessoryRule}
            onUnverifyAccessoryRule={(rule) => void unverifyCompanyAccessoryRule(rule)}
            onSaveProcessingRule={(rule) => void saveCompanyProcessingRule(rule)}
            onArchiveProcessingRule={(rule) => void archiveCompanyProcessingRule(rule)}
            onVerifyProcessingRule={confirmVerifyCompanyProcessingRule}
            onUnverifyProcessingRule={(rule) => void unverifyCompanyProcessingRule(rule)}
          />
          {profiles.length > 0 ? (
            <AppButton
              label="Profil Stok Kartlarını Eşitle"
              variant="secondary"
              loading={isSaving}
              disabled={isSaving}
              onPress={() => void syncInventoryItemsForProfiles()}
            />
          ) : null}
          <AppButton
            label={showExpertFields ? 'Uzman Ayarlarını Gizle' : 'Uzman Ayarlarını Göster'}
            variant="secondary"
            onPress={() => setShowExpertFields((current) => !current)}
          />

          {showExpertFields ? (
            <>
              <StatusCard completion={completion} isVerified={isVerified} archived={selectedProfile?.status === 'ARCHIVED'} />

          <View style={styles.verifyRow}>
            <View style={styles.verifyText}>
              <Text style={styles.label}>Teknik verileri doğruladım</Text>
              <Text style={styles.caption}>
                Bu verilerin üretici belgesi, mevcut üretim föyü veya atölye makine ayarıyla
                doğrulandığını onaylıyorum.
              </Text>
            </View>
            <Switch
              value={values.markVerified}
              onValueChange={toggleVerified}
              trackColor={{ false: colors.border, true: colors.primaryPressed }}
              thumbColor={values.markVerified ? colors.primary : colors.surface}
            />
          </View>

          <Section title="Genel">
            <Field label="Profil sistemi adı" value={values.displayName} onChangeText={(value) => updateValue('displayName', value)} />
            <Field label="Marka" value={values.brand} onChangeText={(value) => updateValue('brand', value)} />
            <Field label="Seri adı" value={values.seriesName} onChangeText={(value) => updateValue('seriesName', value)} />
            <Field label="Sürüm" value={values.version} onChangeText={(value) => updateValue('version', value)} />
          </Section>

          <Section title="Kaynak ve Doğrulama">
            <View style={styles.modeGrid}>
              <ModeButton
                label="Resmi katalog"
                description="Ureticinin resmi katalog veya teknik dokumanindan dogrulandi."
                selected={values.verificationStatus === 'verified_official'}
                onPress={() => updateValue('verificationStatus', 'verified_official')}
              />
              <ModeButton
                label="Teknik katalog"
                description="Teknik katalog veya kesim listesi dokumanindan dogrulandi."
                selected={values.verificationStatus === 'verified_catalog'}
                onPress={() => updateValue('verificationStatus', 'verified_catalog')}
              />
              <ModeButton
                label="Bayi katalogu"
                description="Yetkili bayi veya tedarikci katalogundan dogrulandi."
                selected={values.verificationStatus === 'verified_distributor'}
                onPress={() => updateValue('verificationStatus', 'verified_distributor')}
              />
              <ModeButton
                label="Olculdu"
                description="Fiziksel profil olculerek atolyede dogrulandi."
                selected={values.verificationStatus === 'measured'}
                onPress={() => updateValue('verificationStatus', 'measured')}
              />
              <ModeButton
                label="Taslak"
                description="Dogrulanmadi. Kesin uretim hesabinda kullanilmaz."
                selected={values.verificationStatus === 'draft'}
                onPress={() => updateValue('verificationStatus', 'draft')}
              />
            </View>
            <Field
              label="Kaynak uretici"
              value={values.sourceManufacturer}
              onChangeText={(value) => updateValue('sourceManufacturer', value)}
            />
            <Field
              label="Katalog / teknik foy adi"
              value={values.sourceCatalogName}
              onChangeText={(value) => updateValue('sourceCatalogName', value)}
            />
            <Field
              label="Yayin tarihi"
              value={values.sourcePublicationDate}
              onChangeText={(value) => updateValue('sourcePublicationDate', value)}
            />
            <Field
              label="Sayfa no"
              value={values.sourcePageNumber}
              onChangeText={(value) => updateValue('sourcePageNumber', value)}
            />
            <Field
              label="PDF linki"
              value={values.sourcePdfUrl}
              onChangeText={(value) => updateValue('sourcePdfUrl', value)}
            />
            <Field
              label="Resmi web sitesi"
              value={values.sourceOfficialWebsite}
              onChangeText={(value) => updateValue('sourceOfficialWebsite', value)}
            />
          </Section>

          <Section title="Profil Parcalari">
            <Field label="Ana kasa profil kodu" value={values.frameProfileCode} onChangeText={(value) => updateValue('frameProfileCode', value)} />
            <Field label="Kanat profil kodu" value={values.sashProfileCode} onChangeText={(value) => updateValue('sashProfileCode', value)} />
            <Field label="Orta kayit profil kodu" value={values.mullionProfileCode} onChangeText={(value) => updateValue('mullionProfileCode', value)} />
            <Field label="Yatay / T kayit profil kodu" value={values.transomProfileCode} onChangeText={(value) => updateValue('transomProfileCode', value)} />
            <Field label="Cam citasi profil kodu" value={values.glazingBeadProfileCode} onChangeText={(value) => updateValue('glazingBeadProfileCode', value)} />
            <Field label="Conta kodu" value={values.gasketCode} onChangeText={(value) => updateValue('gasketCode', value)} />
            <Field label="Aksesuar / donanim seti kodu" value={values.hardwareSetCode} onChangeText={(value) => updateValue('hardwareSetCode', value)} />
            <NumberField label="Profil stok boyu" suffix="mm" value={values.stockLengthMm} onChangeText={(value) => updateValue('stockLengthMm', value)} />
          </Section>

          <ProfileCatalogSection
            items={values.profileCatalog}
            onAdd={addProfileCatalogItem}
            onRemove={removeProfileCatalogItem}
            onUpdate={updateProfileCatalogItem}
          />

          <Section title="Kaynak Pay?">
            <View style={styles.modeGrid}>
              <ModeButton
                label="Kesime ekle"
                description="Kaynak payı uygulama tarafından profil kesim ölçüsüne eklenir."
                selected={values.weldingAllowanceMode === 'ADD_TO_CUT_LENGTH'}
                onPress={() => updateValue('weldingAllowanceMode', 'ADD_TO_CUT_LENGTH')}
              />
              <ModeButton
                label="Makine ekliyor"
                description="Kaynak payını üretim makinesi otomatik uygular."
                selected={values.weldingAllowanceMode === 'INCLUDED_BY_MACHINE'}
                onPress={() => updateValue('weldingAllowanceMode', 'INCLUDED_BY_MACHINE')}
              />
              <ModeButton
                label="Uygulanmaz"
                description="Bu sistemde kaynak payı kullanılmaz."
                selected={values.weldingAllowanceMode === 'NOT_APPLICABLE'}
                onPress={() => updateValue('weldingAllowanceMode', 'NOT_APPLICABLE')}
              />
            </View>
            {shouldShowWeldingAllowance(values.weldingAllowanceMode) ? (
              <NumberField
                label="Her uç için kaynak payı"
                suffix="mm"
                value={values.weldingAllowanceMmPerEnd}
                onChangeText={(value) => updateValue('weldingAllowanceMmPerEnd', value)}
              />
            ) : null}
          </Section>

          <Pressable style={styles.accordionHeader} onPress={() => setIsAdvancedOpen((current) => !current)}>
            <Text style={styles.sectionTitle}>Gelişmiş Teknik Ayarlar</Text>
            <Ionicons
              name={isAdvancedOpen ? 'chevron-up-outline' : 'chevron-down-outline'}
              size={22}
              color={colors.primary}
            />
          </Pressable>

          {isAdvancedOpen ? (
            <Section>
              <AdjustmentField
                label="Yatay kasa ekleme/düşüm"
                value={values.horizontalFrameAdjustment}
                onChange={(value) => updateAdjustment('horizontalFrameAdjustment', value)}
              />
              <AdjustmentField
                label="Dikey kasa ekleme/düşüm"
                value={values.verticalFrameAdjustment}
                onChange={(value) => updateAdjustment('verticalFrameAdjustment', value)}
              />
              <NumberField label="Yatay kesim açısı" suffix="derece" value={values.horizontalCutAngleDeg} onChangeText={(value) => updateValue('horizontalCutAngleDeg', value)} />
              <NumberField label="Dikey kesim açısı" suffix="derece" value={values.verticalCutAngleDeg} onChangeText={(value) => updateValue('verticalCutAngleDeg', value)} />
              <NumberField label="Testere bıçak payı" suffix="mm" value={values.sawKerfMm} onChangeText={(value) => updateValue('sawKerfMm', value)} />
              <NumberField label="Başlangıç kırpma payı" suffix="mm" value={values.startTrimMm} onChangeText={(value) => updateValue('startTrimMm', value)} />
              <NumberField label="Bitiş kırpma payı" suffix="mm" value={values.endTrimMm} onChangeText={(value) => updateValue('endTrimMm', value)} />
              <Text style={styles.subsectionTitle}>Cam Kuralları</Text>
              <NumberField label="Sabit cam sol düşüm" suffix="mm" value={values.fixedGlassDeductionLeftMm} onChangeText={(value) => updateValue('fixedGlassDeductionLeftMm', value)} />
              <NumberField label="Sabit cam sağ düşüm" suffix="mm" value={values.fixedGlassDeductionRightMm} onChangeText={(value) => updateValue('fixedGlassDeductionRightMm', value)} />
              <NumberField label="Sabit cam üst düşüm" suffix="mm" value={values.fixedGlassDeductionTopMm} onChangeText={(value) => updateValue('fixedGlassDeductionTopMm', value)} />
              <NumberField label="Sabit cam alt düşüm" suffix="mm" value={values.fixedGlassDeductionBottomMm} onChangeText={(value) => updateValue('fixedGlassDeductionBottomMm', value)} />
              <Text style={styles.subsectionTitle}>Malzeme Recetesi</Text>
              <Text style={styles.caption}>
                Cam citasi, destek saci, orta kayit, vida ve fire hesabi icin saklanir. Bos kalan degerlerde
                kesin uretim hesabi yapilmaz.
              </Text>
              <NumberField label="Cam citasi yatay dusum" suffix="mm" value={values.glazingBeadHorizontalDeductionMm} onChangeText={(value) => updateValue('glazingBeadHorizontalDeductionMm', value)} />
              <NumberField label="Cam citasi dikey dusum" suffix="mm" value={values.glazingBeadVerticalDeductionMm} onChangeText={(value) => updateValue('glazingBeadVerticalDeductionMm', value)} />
              <NumberField label="Kasa destek saci dusumu" suffix="mm" value={values.steelFrameDeductionMm} onChangeText={(value) => updateValue('steelFrameDeductionMm', value)} />
              <NumberField label="Kanat destek saci dusumu" suffix="mm" value={values.steelSashDeductionMm} onChangeText={(value) => updateValue('steelSashDeductionMm', value)} />
              <NumberField label="Dikey orta kayit dusumu" suffix="mm" value={values.mullionDeductionMm} onChangeText={(value) => updateValue('mullionDeductionMm', value)} />
              <NumberField label="Yatay kayit dusumu" suffix="mm" value={values.transomDeductionMm} onChangeText={(value) => updateValue('transomDeductionMm', value)} />
              <NumberField label="Kesim fire orani" suffix="%" value={values.cuttingWastePercent} onChangeText={(value) => updateValue('cuttingWastePercent', value)} />
              <NumberField label="Pencere basi vida adedi" suffix="adet" value={values.screwCountPerWindow} onChangeText={(value) => updateValue('screwCountPerWindow', value)} />
              <CuttingRulesSection
                rules={values.cuttingRules}
                onAdd={addCuttingRule}
                onRemove={removeCuttingRule}
                onUpdate={updateCuttingRule}
              />
              <Field label="Kaynak belge" value={values.source} onChangeText={(value) => updateValue('source', value)} />
              <Field label="Not" value={values.note} onChangeText={(value) => updateValue('note', value)} multiline />
            </Section>
          ) : null}

          <ProductionCalculationCard
            widthMm={calculationWidthMm}
            heightMm={calculationHeightMm}
            result={calculationResult}
            onChangeWidth={setCalculationWidthMm}
            onChangeHeight={setCalculationHeightMm}
            onCalculate={calculateFrame}
          />

          {message ? <Text style={styles.success}>{message}</Text> : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <AppButton label="Kaydet" loading={isSaving} disabled={isSaving} onPress={() => void save()} />
          {selectedProfile ? (
            <AppButton
              label="Pasife Al"
              variant="secondary"
              disabled={isSaving || selectedProfile.status === 'ARCHIVED'}
              onPress={() => void archiveSelectedProfile()}
            />
          ) : null}
            </>
          ) : null}
        </ScrollView>
      </AppScreen>
    </KeyboardAvoidingView>
  );
}

function ProductionCalculationCard({
  widthMm,
  heightMm,
  result,
  onChangeWidth,
  onChangeHeight,
  onCalculate,
}: {
  widthMm: string;
  heightMm: string;
  result: ProductionCalculationResult | null;
  onChangeWidth: (value: string) => void;
  onChangeHeight: (value: string) => void;
  onCalculate: () => void;
}) {
  return (
    <View style={styles.calculationCard}>
      <View style={styles.calculationHeader}>
        <View style={styles.calculationTitleWrap}>
          <Text style={styles.sectionTitle}>Sabit Tek Göz Kasa ve Cam Hesabı</Text>
          <Text style={styles.caption}>
            Seçili profil sistemindeki doğrulanmış teknik verilerle sadece dış kasa kesim listesi oluşur.
          </Text>
        </View>
        <Ionicons name="cut-outline" size={22} color={colors.primary} />
      </View>
      <View style={styles.dimensionGrid}>
        <NumberField label="Genişlik" suffix="mm" value={widthMm} onChangeText={onChangeWidth} />
        <NumberField label="Yükseklik" suffix="mm" value={heightMm} onChangeText={onChangeHeight} />
      </View>
      <AppButton label="Kasa Hesabını Oluştur" onPress={onCalculate} />
      {result ? <ProductionCalculationResultView result={result} /> : null}
    </View>
  );
}

function ProductionCalculationResultView({ result }: { result: ProductionCalculationResult }) {
  if (!result.ok) {
    return (
      <View style={styles.calculationError}>
        <Text style={styles.errorTitle}>Kesin üretim hesabı oluşturulamadı.</Text>
        <Text style={styles.caption}>
          Bu profil sistemi için doğrulanmış üretim verileri eksik. Yaklaşık teklif hazırlanabilir
          ancak kesin kesim listesi oluşturulamaz.
        </Text>
        {result.issues.map((issue) => (
          <Text key={`${issue.code}-${issue.field ?? 'general'}`} style={styles.error}>
            - {issue.message}
          </Text>
        ))}
      </View>
    );
  }

  return (
    <View style={styles.calculationResult}>
      <Text style={styles.resultTitle}>Kesim Parçaları</Text>
      {result.frameCuts.map((piece) => (
        <FrameCutView key={piece.orientation} piece={piece} />
      ))}
      {result.fixedGlass ? <FixedGlassView glass={result.fixedGlass} /> : null}
      {result.materialRecipeReadiness ? (
        <MaterialRecipeReadinessView readiness={result.materialRecipeReadiness} />
      ) : null}
      <Text style={styles.snapshotText}>
        Snapshot: {result.profileSystemSnapshot.displayName} v{result.profileSystemSnapshot.version} -
        motor {result.engineVersion}
      </Text>
    </View>
  );
}

function MaterialRecipeReadinessView({ readiness }: { readiness: ProductionRecipeReadiness }) {
  return (
    <View style={[styles.cutPiece, readiness.ok ? styles.recipeReady : styles.recipeBlocked]}>
      <View style={styles.cutPieceHeader}>
        <Text style={styles.cutPieceTitle}>Malzeme recetesi</Text>
        <Text style={readiness.ok ? styles.readyText : styles.blockedText}>
          {readiness.ok ? 'Hazir' : 'Eksik'}
        </Text>
      </View>
      <Text style={styles.caption}>{readiness.message}</Text>
      <Text style={styles.caption}>
        Kesim kurali: {readiness.rules.length} adet -{' '}
        {readiness.rules.length > 0 && readiness.rules.every((rule) => rule.status === 'VERIFIED')
          ? 'dogrulanmis'
          : 'eksik veya taslak'}
      </Text>
      <View style={styles.traceList}>
        {readiness.items.map((item) => (
          <View key={item.field} style={styles.traceRow}>
            <Text style={styles.traceLabel}>{item.label}</Text>
            <Text style={item.status === 'READY' ? styles.readyText : styles.blockedText}>
              {item.status === 'READY'
                ? `${item.value} ${item.unit?.toLowerCase()}`
                : item.status === 'DRAFT'
                  ? 'Taslak'
                  : 'Eksik'}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function FixedGlassView({ glass }: { glass: FixedGlassPiece }) {
  return (
    <View style={styles.cutPiece}>
      <View style={styles.cutPieceHeader}>
        <Text style={styles.cutPieceTitle}>Sabit cam</Text>
        <Text style={styles.cutPieceValue}>
          {glass.quantity} adet x {glass.widthMm} x {glass.heightMm} mm
        </Text>
      </View>
      <Text style={styles.caption}>Cam alanı: {glass.areaSquareMeters} m2</Text>
      <View style={styles.traceList}>
        {glass.calculationTrace.map((trace, index) => (
          <TraceRow key={`${trace.label}-${index}`} trace={trace} />
        ))}
      </View>
    </View>
  );
}

function FrameCutView({ piece }: { piece: FrameCutPiece }) {
  return (
    <View style={styles.cutPiece}>
      <View style={styles.cutPieceHeader}>
        <Text style={styles.cutPieceTitle}>{piece.orientation === 'HORIZONTAL' ? 'Yatay kasa' : 'Dikey kasa'}</Text>
        <Text style={styles.cutPieceValue}>
          {piece.quantity} adet x {piece.cutLengthMm} mm
        </Text>
      </View>
      { }
      <Text style={styles.caption}>
        Profil {piece.profileCode} - {piece.angleStartDeg}° / {piece.angleEndDeg}°
      </Text>
      <View style={styles.traceList}>
        {piece.calculationTrace.map((trace, index) => (
          <TraceRow key={`${trace.label}-${index}`} trace={trace} />
        ))}
      </View>
    </View>
  );
}

function TraceRow({ trace }: { trace: CalculationTraceItem }) {
  return (
    <View style={styles.traceRow}>
      <Text style={styles.traceLabel}>{trace.label}</Text>
      <Text style={styles.traceValue}>
        {trace.operation}: {trace.value}
        {trace.unit && trace.unit !== 'TEXT' ? ` ${trace.unit.toLowerCase()}` : ''}
      </Text>
    </View>
  );
}

function ProfileList({
  profiles,
  selectedId,
  onSelect,
}: {
  profiles: ProductionProfileSystem[];
  selectedId: string | null;
  onSelect: (profile: ProductionProfileSystem) => void;
}) {
  if (profiles.length === 0) {
    return null;
  }

  return (
    <View style={styles.profileList}>
      <Text style={styles.sectionTitle}>Kayıtlı Profil Sistemleri</Text>
      {profiles.map((profile) => (
        <AppCard
          key={profile.id}
          onPress={() => onSelect(profile)}
          {...(selectedId === profile.id ? { style: styles.selectedCard } : {})}
        >
          <View style={styles.profileRow}>
            <View style={styles.profileInfo}>
              <Text style={styles.profileTitle}>{profile.displayName}</Text>
              <Text style={styles.caption}>
                {profile.brand} / {profile.seriesName} - v{profile.version}
              </Text>
            </View>
            <Text style={[styles.badge, profile.status === 'VERIFIED' ? styles.verifiedBadge : styles.draftBadge]}>
              {profile.status === 'ARCHIVED' ? 'PASİF' : profile.status}
            </Text>
          </View>
        </AppCard>
      ))}
    </View>
  );
}

function ProfileListPanel({
  profiles,
  selectedId,
  onCreate,
  onSelect,
}: {
  profiles: ProductionProfileSystem[];
  selectedId: string | null;
  onCreate: () => void;
  onSelect: (profile: ProductionProfileSystem) => void;
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const normalizedSearch = searchTerm.trim().toLocaleLowerCase('tr-TR');
  const visibleProfiles = normalizedSearch
    ? profiles.filter((profile) =>
        [profile.displayName, profile.brand, profile.seriesName, profile.frameProfileCode]
          .join(' ')
          .toLocaleLowerCase('tr-TR')
          .includes(normalizedSearch),
      )
    : profiles;

  return (
    <View style={styles.profileListCard}>
      <View style={styles.profileListHeader}>
        <Pressable accessibilityRole="button" onPress={() => navigateBackOrReplace()} style={styles.headerIconButton}>
          <Ionicons name="arrow-back" size={20} color={colors.textPrimary} />
        </Pressable>
        <Text style={styles.profileListTitle}>Profil Listesi</Text>
        <Pressable accessibilityRole="button" onPress={onCreate} style={styles.listAddButton}>
          <Ionicons name="add" size={22} color={colors.primary} />
        </Pressable>
      </View>
      <View style={styles.profileSearchRow}>
        <View style={styles.profileSearchBox}>
          <Ionicons name="search" size={18} color={colors.textSecondary} />
          <TextInput
            accessibilityLabel="Profil ara"
            onChangeText={setSearchTerm}
            placeholder="Ara..."
            placeholderTextColor={colors.textSecondary}
            style={styles.profileSearchInput}
            value={searchTerm}
          />
        </View>
        <Pressable accessibilityRole="button" style={styles.filterButton}>
          <Ionicons name="filter-outline" size={20} color={colors.primary} />
        </Pressable>
      </View>
      <View style={styles.profileRowsCard}>
        {visibleProfiles.length === 0 ? (
          <Text style={styles.emptyListText}>Profil bulunamadı.</Text>
        ) : (
          visibleProfiles.map((profile, index) => (
            <Pressable
              key={profile.id}
              accessibilityRole="button"
              onPress={() => onSelect(profile)}
              style={[
                styles.profileListRow,
                selectedId === profile.id ? styles.profileListRowSelected : null,
                index === visibleProfiles.length - 1 ? styles.profileListRowLast : null,
              ]}
            >
              <SmallCrossSectionIcon />
              <View style={styles.profileListInfo}>
                <Text style={styles.profileCodeText}>{profile.frameProfileCode || profile.id}</Text>
                <Text numberOfLines={2} style={styles.profileListName}>
                  {profile.displayName}
                </Text>
                <Text style={styles.profileMetaText}>
                  {profile.seriesName} ? v{profile.version}
                </Text>
                <Text style={styles.profileMetaText}>
                  {profile.technicalValues.stockLengthMm.value || 0} mm stok boyu
                </Text>
              </View>
              <View style={styles.profileRowRight}>
                <Ionicons name="ellipsis-horizontal" size={18} color={colors.textSecondary} />
                <Text style={[styles.statusPill, profile.status === 'ARCHIVED' ? styles.passivePill : styles.activePill]}>
                  {profile.status === 'ARCHIVED' ? 'Pasif' : 'Aktif'}
                </Text>
              </View>
            </Pressable>
          ))
        )}
      </View>
    </View>
  );
}

function SmallCrossSectionIcon() {
  return (
    <View style={styles.crossSectionThumb}>
      <Svg width="54" height="54" viewBox="0 0 74 74">
        <Path d="M12 8 H28 V20 H36 V8 H62 V62 H48 V48 H36 V62 H12 Z" fill="#F8FAFC" stroke="#777" strokeWidth="2" />
        <Rect x="16" y="14" width="10" height="12" fill="#FFFFFF" stroke="#999" strokeWidth="1" />
        <Rect x="42" y="14" width="14" height="24" fill="#FFFFFF" stroke="#999" strokeWidth="1" />
        <Rect x="16" y="34" width="14" height="22" fill="#FFFFFF" stroke="#999" strokeWidth="1" />
        <Rect x="42" y="44" width="14" height="12" fill="#FFFFFF" stroke="#999" strokeWidth="1" />
        <Path d="M30 21 C34 26 36 29 37 36 C38 29 40 26 44 21" fill="none" stroke="#777" strokeWidth="2" />
      </Svg>
    </View>
  );
}

function CrossSectionPreview() {
  return (
    <View style={styles.crossSectionPreview}>
      <Svg width="210" height="150" viewBox="0 0 210 150">
        <Line x1="50" y1="18" x2="162" y2="18" stroke="#5B6470" strokeWidth="1" />
        <Line x1="50" y1="14" x2="50" y2="22" stroke="#5B6470" strokeWidth="1" />
        <Line x1="162" y1="14" x2="162" y2="22" stroke="#5B6470" strokeWidth="1" />
        <SvgText x="106" y="13" fontSize="13" textAnchor="middle" fill={colors.textPrimary}>
          73
        </SvgText>
        <Line x1="24" y1="32" x2="24" y2="118" stroke="#5B6470" strokeWidth="1" />
        <Line x1="20" y1="32" x2="28" y2="32" stroke="#5B6470" strokeWidth="1" />
        <Line x1="20" y1="118" x2="28" y2="118" stroke="#5B6470" strokeWidth="1" />
        <SvgText x="16" y="78" fontSize="13" textAnchor="middle" fill={colors.textPrimary} rotation="-90" origin="16,78">
          73
        </SvgText>
        <Path
          d="M54 30 H84 V48 H98 V30 H162 V120 H132 V96 H98 V120 H54 Z"
          fill="#F7F8FA"
          stroke="#6D6D6D"
          strokeWidth="3"
        />
        <Rect x="62" y="40" width="16" height="24" fill="#FFFFFF" stroke="#9A9A9A" strokeWidth="1.5" />
        <Rect x="108" y="40" width="42" height="42" fill="#FFFFFF" stroke="#9A9A9A" strokeWidth="1.5" />
        <Rect x="62" y="76" width="26" height="34" fill="#FFFFFF" stroke="#9A9A9A" strokeWidth="1.5" />
        <Rect x="108" y="92" width="42" height="18" fill="#FFFFFF" stroke="#9A9A9A" strokeWidth="1.5" />
        <Path d="M92 50 C98 58 102 66 104 76 C108 65 112 58 120 50" fill="none" stroke="#6D6D6D" strokeWidth="3" />
        <Circle cx="104" cy="134" r="4" fill={colors.primary} />
        <Circle cx="120" cy="134" r="4" fill={colors.border} />
        <Circle cx="136" cy="134" r="4" fill={colors.border} />
      </Svg>
    </View>
  );
}

function UploadPlaceholder() {
  return (
    <View style={styles.uploadBox}>
      <Ionicons name="cloud-upload-outline" size={28} color={colors.primary} />
      <Text style={styles.uploadText}>Kesit resmi yükleyin</Text>
      <Text style={styles.uploadCaption}>PNG, JPG maks. 2MB</Text>
    </View>
  );
}

function SelectLikeField({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.selectFieldWrap}>
      <Text style={styles.compactLabel}>{label}</Text>
      <View style={styles.selectLikeField}>
        <Text numberOfLines={1} style={styles.selectLikeText}>
          {value}
        </Text>
        <Ionicons name="chevron-down" size={16} color={colors.textSecondary} />
      </View>
    </View>
  );
}

function ProductionModeButton({
  label,
  description,
  selected,
  onPress,
}: {
  label: string;
  description: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.productionModeButton, selected ? styles.productionModeButtonSelected : null]}
    >
      <Text style={[styles.productionModeButtonText, selected ? styles.productionModeButtonTextSelected : null]}>
        {label}
      </Text>
      <Text style={styles.productionModeButtonDescription}>{description}</Text>
    </Pressable>
  );
}

const profileTypeOptions: { value: ProductionProfileType; label: string }[] = [
  { value: 'CASE', label: 'Kasa' },
  { value: 'SASH', label: 'Kanat' },
  { value: 'DOOR_SASH', label: 'Kapı Kanadı' },
  { value: 'MULLION', label: 'Orta Kayıt / T Profil' },
  { value: 'GLAZING_BEAD', label: 'Cam Çıtası' },
  { value: 'TRIM', label: 'Pervaz' },
  { value: 'REINFORCEMENT', label: 'Destek Sacı' },
  { value: 'ADAPTER', label: 'Adaptör' },
  { value: 'CONNECTOR', label: 'Bağlantı Profili' },
  { value: 'OTHER', label: 'Diğer' },
];

const materialTypeOptions: NonNullable<ProductionProfileFormValues['materialType']>[] = [
  'PVC',
  'STEEL',
  'ALUMINUM',
  'OTHER',
];

const cutRuleResultOptions: { value: ProductionProfileType; label: string }[] = [
  { value: 'CASE', label: 'Kasa' },
  { value: 'SASH', label: 'Kanat' },
  { value: 'DOOR_SASH', label: 'Kapi kanadi' },
  { value: 'MULLION', label: 'Orta kayit' },
  { value: 'GLAZING_BEAD', label: 'Cam citasi' },
  { value: 'REINFORCEMENT', label: 'Destek saci' },
  { value: 'OTHER', label: 'Diger' },
];

const cutRuleReferenceOptions: { value: CutReferenceContext; label: string }[] = [
  { value: 'OUTER_DIMENSION', label: 'Dis olcu' },
  { value: 'INNER_OPENING', label: 'Ic aciklik' },
  { value: 'FRAME', label: 'Kasa' },
  { value: 'SASH', label: 'Kanat' },
  { value: 'DOOR_SASH', label: 'Kapi kanadi' },
  { value: 'MULLION', label: 'Orta kayit' },
  { value: 'GLASS_OPENING', label: 'Cam boslugu' },
  { value: 'PROFILE_LENGTH', label: 'Profil boyu' },
  { value: 'OTHER', label: 'Diger' },
];

const cutRuleOperationOptions: { value: CompanyProductionRuleOperation; label: string }[] = [
  { value: 'SUBTRACT', label: 'Cikar' },
  { value: 'ADD', label: 'Ekle' },
];

const cutRuleSourceOptions: { value: CompanyProductionRuleSourceType; label: string }[] = [
  { value: 'MANUAL', label: 'Manuel' },
  { value: 'WORKSHOP_VERIFIED', label: 'Atolye dogruladi' },
];

const glazingScenarioOptions: { value: GlazingContext; label: string; referenceLabel: string }[] = [
  { value: 'FIXED_GLAZING_OPENING', label: 'Sabit Cam', referenceLabel: 'Sabit Cam Acikligi' },
  { value: 'SASH_INNER_OPENING', label: 'Kanat Cami', referenceLabel: 'Kanat Ic Acikligi' },
  { value: 'DOOR_GLAZING_OPENING', label: 'Kapi Cami', referenceLabel: 'Kapi Cam Acikligi' },
  { value: 'MULLION_OPENING', label: 'Orta Kayit Bolmesi', referenceLabel: 'Orta Kayit Acikligi' },
  { value: 'FRAME_OPENING', label: 'Kasa Acikligi', referenceLabel: 'Kasa Acikligi' },
  { value: 'OTHER', label: 'Diger', referenceLabel: 'Diger' },
];

const accessoryTargetContextOptions: { value: AccessoryTargetContext; label: string }[] = [
  { value: 'WINDOW', label: 'Pencere geneli' },
  { value: 'FIXED_WINDOW', label: 'Sabit pencere' },
  { value: 'SASH', label: 'Kanat' },
  { value: 'DOOR', label: 'Kapi' },
  { value: 'DOOR_SASH', label: 'Kapi kanadi' },
  { value: 'TILT_SASH', label: 'Vasistas kanat' },
  { value: 'TURN_SASH', label: 'Tek acilim kanat' },
  { value: 'TILT_AND_TURN_SASH', label: 'Cift acilim kanat' },
  { value: 'SLIDING_SASH', label: 'Surme kanat' },
  { value: 'MULLION', label: 'Orta kayit' },
  { value: 'OTHER', label: 'Diger' },
];

const accessoryOpeningTypeOptions: { value: string; label: string }[] = [
  { value: 'any', label: 'Tum acilimlar' },
  { value: 'fixed', label: 'Sabit' },
  { value: 'open-left', label: 'Sol acilim' },
  { value: 'open-right', label: 'Sag acilim' },
  { value: 'tilt-top', label: 'Vasistas' },
  { value: 'tilt-turn-left', label: 'Sol cift acilim' },
  { value: 'tilt-turn-right', label: 'Sag cift acilim' },
  { value: 'door-left', label: 'Sol kapi' },
  { value: 'door-right', label: 'Sag kapi' },
  { value: 'sliding-left', label: 'Surme sol' },
  { value: 'sliding-right', label: 'Surme sag' },
];

const accessoryCategoryOptions: { value: AccessoryCategory; label: string }[] = [
  { value: 'HANDLE', label: 'Kol' },
  { value: 'HINGE', label: 'Mentese' },
  { value: 'ESPAGNOLETTE', label: 'Ispanyolet' },
  { value: 'LOCK', label: 'Kilit' },
  { value: 'STRIKER', label: 'Karsilik' },
  { value: 'SCREW', label: 'Vida' },
  { value: 'CORNER', label: 'Kose' },
  { value: 'GASKET', label: 'Conta' },
  { value: 'SEAL', label: 'Sizdirmazlik' },
  { value: 'ROLLER', label: 'Rulman' },
  { value: 'MECHANISM', label: 'Mekanizma' },
  { value: 'OTHER', label: 'Diger' },
];

const accessoryUnitOptions: { value: AccessoryUnit; label: string }[] = [
  { value: 'PIECE', label: 'Adet' },
  { value: 'METER', label: 'Metre' },
  { value: 'SET', label: 'Set' },
];

const accessoryQuantityTypeOptions: { value: AccessoryQuantityCalculationType; label: string }[] = [
  { value: 'FIXED_PER_TARGET', label: 'Hedef basina sabit' },
  { value: 'PER_SASH', label: 'Kanat basina' },
  { value: 'PER_DOOR', label: 'Kapi basina' },
  { value: 'PER_METER', label: 'Metre basina' },
  { value: 'CUSTOM', label: 'Ozel / henuz yok' },
];

const weldingAllowanceScopeOptions: { value: WeldingAllowanceScope; label: string }[] = [
  { value: 'PER_CUT_END', label: 'Her kesim ucu' },
  { value: 'PER_PIECE_TOTAL', label: 'Parca toplam' },
];

const kerfStrategyOptions: { value: KerfStrategy; label: string }[] = [
  { value: 'PER_PIECE_CUT', label: 'Her parca kesimi' },
  { value: 'BETWEEN_PIECES_ONLY', label: 'Parcalar arasi' },
];

const compatibilityGroupsByProfileType: Partial<
  Record<ProductionProfileType, { title: string; targetType: ProductionProfileType }[]>
> = {
  CASE: [
    { title: 'Uyumlu Kanatlar', targetType: 'SASH' },
    { title: 'Uyumlu Orta Kayıtlar', targetType: 'MULLION' },
    { title: 'Uyumlu Cam Çıtaları', targetType: 'GLAZING_BEAD' },
    { title: 'Uyumlu Destek Sacları', targetType: 'REINFORCEMENT' },
    { title: 'Uyumlu Pervaz / Adaptörler', targetType: 'TRIM' },
  ],
  SASH: [
    { title: 'Uyumlu Kasalar', targetType: 'CASE' },
    { title: 'Uyumlu Cam Çıtaları', targetType: 'GLAZING_BEAD' },
    { title: 'Uyumlu Destek Sacları', targetType: 'REINFORCEMENT' },
  ],
  DOOR_SASH: [
    { title: 'Uyumlu Kasalar', targetType: 'CASE' },
    { title: 'Uyumlu Orta Kayıtlar', targetType: 'MULLION' },
    { title: 'Uyumlu Cam Çıtaları', targetType: 'GLAZING_BEAD' },
    { title: 'Uyumlu Destek Sacları', targetType: 'REINFORCEMENT' },
  ],
  MULLION: [
    { title: 'Uyumlu Kasalar', targetType: 'CASE' },
    { title: 'Uyumlu Kanatlar', targetType: 'SASH' },
    { title: 'Uyumlu Destek Sacları', targetType: 'REINFORCEMENT' },
  ],
  GLAZING_BEAD: [
    { title: 'Uyumlu Kasalar', targetType: 'CASE' },
    { title: 'Uyumlu Kanatlar', targetType: 'SASH' },
  ],
  REINFORCEMENT: [
    { title: 'Uyumlu PVC Profilleri', targetType: 'CASE' },
    { title: 'Uyumlu Kanatlar', targetType: 'SASH' },
    { title: 'Uyumlu Orta Kayıtlar', targetType: 'MULLION' },
  ],
};

type ProfileEditorStep = 'profile' | 'cut' | 'glass' | 'accessory' | 'consumable' | 'verify';

const profileEditorSteps: { value: ProfileEditorStep; label: string }[] = [
  { value: 'profile', label: 'Profil karti' },
  { value: 'cut', label: 'Kesim' },
  { value: 'glass', label: 'Cam/dolgu' },
  { value: 'accessory', label: 'Aksesuar' },
  { value: 'consumable', label: 'Sarf' },
  { value: 'verify', label: 'Dogrula' },
];

function findActiveProfilePrice(
  prices: ProductionProfilePrice[],
  productionProfileSystemId: string,
): ProductionProfilePrice | null {
  return (
    prices.find(
      (price) => price.productionProfileSystemId === productionProfileSystemId && price.status === 'ACTIVE',
    ) ?? null
  );
}

function withProfilePriceValues(
  values: ProductionProfileFormValues,
  price: ProductionProfilePrice | null,
): ProductionProfileFormValues {
  return {
    ...values,
    profilePurchasePrice: price?.purchasePrice === null || price?.purchasePrice === undefined ? '' : String(price.purchasePrice),
    profileSalePrice: price?.salePrice === null || price?.salePrice === undefined ? '' : String(price.salePrice),
    profilePricingUnit: price?.pricingUnit ?? 'PER_METER',
  };
}

function parseProfilePriceDraft(
  values: ProductionProfileFormValues,
):
  | {
      purchasePrice: number | null;
      salePrice: number | null;
      pricingUnit: ProductionProfilePricingUnit;
    }
  | 'INVALID'
  | null {
  const purchasePrice = parseOptionalMoney(values.profilePurchasePrice);
  const salePrice = parseOptionalMoney(values.profileSalePrice);

  if (purchasePrice === 'INVALID' || salePrice === 'INVALID') {
    return 'INVALID';
  }

  if (purchasePrice === null && salePrice === null) {
    return null;
  }

  return {
    purchasePrice,
    salePrice,
    pricingUnit: values.profilePricingUnit,
  };
}

function parseOptionalMoney(value: string): number | 'INVALID' | null {
  if (!value.trim()) {
    return null;
  }

  const parsed = parseDecimal(value);
  return parsed === null || parsed < 0 ? 'INVALID' : parsed;
}

function MobileProfileEditor({
  values,
  profiles,
  selectedProfile,
  isSaving,
  isDirty,
  onChange,
  onBack,
  onSave,
  onAddCompatibility,
  onRemoveCompatibility,
  onSaveCutRule,
  onArchiveCutRule,
  onVerifyCutRule,
  onUnverifyCutRule,
  onSaveGlazingRule,
  onArchiveGlazingRule,
  onVerifyGlazingRule,
  onUnverifyGlazingRule,
  onSaveAccessoryRule,
  onArchiveAccessoryRule,
  onVerifyAccessoryRule,
  onUnverifyAccessoryRule,
  onSaveProcessingRule,
  onArchiveProcessingRule,
  onVerifyProcessingRule,
  onUnverifyProcessingRule,
}: {
  values: ProductionProfileFormValues;
  profiles: ProductionProfileSystem[];
  selectedProfile: ProductionProfileSystem | null;
  isSaving: boolean;
  isDirty: boolean;
  onChange: <K extends keyof ProductionProfileFormValues>(key: K, value: ProductionProfileFormValues[K]) => void;
  onBack: () => void;
  onSave: () => void;
  onAddCompatibility: (profile: ProductionProfileSystem, compatibilityType: ProductionProfileType) => void;
  onRemoveCompatibility: (id: string) => void;
  onSaveCutRule: (rule: CompanyProductionRule) => void;
  onArchiveCutRule: (rule: CompanyProductionRule) => void;
  onVerifyCutRule: (rule: CompanyProductionRule) => void;
  onUnverifyCutRule: (rule: CompanyProductionRule) => void;
  onSaveGlazingRule: (rule: CompanyProductionRule) => void;
  onArchiveGlazingRule: (rule: CompanyProductionRule) => void;
  onVerifyGlazingRule: (rule: CompanyProductionRule) => void;
  onUnverifyGlazingRule: (rule: CompanyProductionRule) => void;
  onSaveAccessoryRule: (rule: CompanyProductionRule) => void;
  onArchiveAccessoryRule: (rule: CompanyProductionRule) => void;
  onVerifyAccessoryRule: (rule: CompanyProductionRule) => void;
  onUnverifyAccessoryRule: (rule: CompanyProductionRule) => void;
  onSaveProcessingRule: (rule: CompanyProductionRule) => void;
  onArchiveProcessingRule: (rule: CompanyProductionRule) => void;
  onVerifyProcessingRule: (rule: CompanyProductionRule) => void;
  onUnverifyProcessingRule: (rule: CompanyProductionRule) => void;
}) {
  const [openSections, setOpenSections] = useState({
    profile: true,
    production: true,
    cutRules: false,
    glazingRules: false,
    accessoryRules: false,
    processingRules: false,
    reinforcement: false,
    compatibility: false,
    technical: false,
  });
  const [activeStep, setActiveStep] = useState<ProfileEditorStep>('profile');
  const [pickerType, setPickerType] = useState<ProductionProfileType | null>(null);
  const [pickerSearch, setPickerSearch] = useState('');
  const [editingCutRule, setEditingCutRule] = useState<CompanyProductionRule | null>(null);
  const [cutRuleModalVisible, setCutRuleModalVisible] = useState(false);
  const [editingGlazingRule, setEditingGlazingRule] = useState<CompanyProductionRule | null>(null);
  const [glazingRuleModalVisible, setGlazingRuleModalVisible] = useState(false);
  const [editingAccessoryRule, setEditingAccessoryRule] = useState<CompanyProductionRule | null>(null);
  const [accessoryRuleModalVisible, setAccessoryRuleModalVisible] = useState(false);
  const [editingProcessingRule, setEditingProcessingRule] = useState<CompanyProductionRule | null>(null);
  const [processingRuleModalVisible, setProcessingRuleModalVisible] = useState(false);
  const previewProfile = toProductionProfileSystem(
    values,
    selectedProfile?.companyId ?? 'preview-company',
    selectedProfile?.id ?? 'preview-profile',
    selectedProfile,
    new Date().toISOString(),
  );
  const readiness = previewProfile ? getProductionReadiness(previewProfile) : null;
  const technicalCompleteness = previewProfile ? getTechnicalCompleteness(previewProfile) : null;
  const compatibilityGroups = compatibilityGroupsByProfileType[values.profileType] ?? [];
  const activeCompatibilities = values.companyCompatibilities.filter(
    (compatibility) => compatibility.status !== 'ARCHIVED',
  );
  const activeReinforcementCompatibilities = activeCompatibilities.filter(
    (compatibility) => compatibility.compatibilityType === 'REINFORCEMENT',
  );
  const visibleCompatibilityGroups = compatibilityGroups.filter((group) => group.targetType !== 'REINFORCEMENT');
  const activeCutRules = values.companyProductionRules.filter(
    (rule) => rule.ruleType === 'CUT' && rule.status !== 'ARCHIVED',
  );
  const activeGlazingRules = values.companyProductionRules.filter(
    (rule) => rule.ruleType === 'GLAZING' && rule.status !== 'ARCHIVED',
  );
  const activeAccessoryRules = values.companyProductionRules.filter(
    (rule) => rule.ruleType === 'ACCESSORY' && rule.status !== 'ARCHIVED',
  );
  const activeProcessingRules = values.companyProductionRules.filter(
    (rule) => rule.ruleType === 'PROCESSING' && rule.status !== 'ARCHIVED',
  );
  const isReinforcement = values.profileType === 'REINFORCEMENT';
  const canSelectReinforcement = !isReinforcement && values.profileType !== 'GLAZING_BEAD';
  const shouldShowGlassFields = values.profileType === 'GLAZING_BEAD' || values.profileType === 'SASH' || values.profileType === 'DOOR_SASH';

  function toggle(section: keyof typeof openSections) {
    setOpenSections((current) => ({ ...current, [section]: !current[section] }));
  }

  function selectedCompatibilities(type: ProductionProfileType) {
    return activeCompatibilities.filter((compatibility) => compatibility.compatibilityType === type);
  }

  function openNewCutRule() {
    const resultProfileType = getDefaultCutRuleProfileType(values.profileType);
    setEditingCutRule(createDraftCutRule({
      companyId: selectedProfile?.companyId ?? 'draft-company',
      productionProfileSystemId: selectedProfile?.id ?? 'draft-profile',
      resultProfileType,
    }));
    setCutRuleModalVisible(true);
  }

  function closeCutRuleModal() {
    setCutRuleModalVisible(false);
    setEditingCutRule(null);
  }

  function saveCutRuleFromModal(rule: CompanyProductionRule) {
    onSaveCutRule(normalizeCutRuleForProductionEngine(rule));
    closeCutRuleModal();
  }

  function openNewGlazingRule() {
    setEditingGlazingRule(createDraftGlazingRule({
      companyId: selectedProfile?.companyId ?? 'draft-company',
      productionProfileSystemId: selectedProfile?.id ?? 'draft-profile',
    }));
    setGlazingRuleModalVisible(true);
  }

  function closeGlazingRuleModal() {
    setGlazingRuleModalVisible(false);
    setEditingGlazingRule(null);
  }

  function saveGlazingRuleFromModal(rule: CompanyProductionRule) {
    onSaveGlazingRule(rule);
    closeGlazingRuleModal();
  }

  function openNewAccessoryRule() {
    setEditingAccessoryRule(createDraftAccessoryRule({
      companyId: selectedProfile?.companyId ?? 'draft-company',
      productionProfileSystemId: selectedProfile?.id ?? 'draft-profile',
    }));
    setAccessoryRuleModalVisible(true);
  }

  function closeAccessoryRuleModal() {
    setAccessoryRuleModalVisible(false);
    setEditingAccessoryRule(null);
  }

  function saveAccessoryRuleFromModal(rule: CompanyProductionRule) {
    onSaveAccessoryRule(rule);
    closeAccessoryRuleModal();
  }

  function openNewProcessingRule() {
    setEditingProcessingRule(createDraftProcessingRule({
      companyId: selectedProfile?.companyId ?? 'draft-company',
      productionProfileSystemId: selectedProfile?.id ?? 'draft-profile',
    }));
    setProcessingRuleModalVisible(true);
  }

  function closeProcessingRuleModal() {
    setProcessingRuleModalVisible(false);
    setEditingProcessingRule(null);
  }

  function saveProcessingRuleFromModal(rule: CompanyProductionRule) {
    onSaveProcessingRule(rule);
    closeProcessingRuleModal();
  }

  const glazingBeadProfiles = profiles
    .filter((profile) => profile.status !== 'ARCHIVED')
    .filter((profile) => (profile.profileType ?? 'OTHER') === 'GLAZING_BEAD')
    .sort((first, second) => first.displayName.localeCompare(second.displayName, 'tr'));

  const pickerProfiles = profiles
    .filter((profile) => profile.status !== 'ARCHIVED')
    .filter((profile) => profile.id !== selectedProfile?.id)
    .filter((profile) => !pickerType || (profile.profileType ?? 'OTHER') === pickerType)
    .filter((profile) => {
      const search = pickerSearch.trim().toLocaleLowerCase('tr-TR');
      if (!search) {
        return true;
      }
      return [profile.stockCode, profile.frameProfileCode, profile.displayName, profile.brand, profile.seriesName]
        .join(' ')
        .toLocaleLowerCase('tr-TR')
        .includes(search);
    })
    .sort((first, second) => {
      const firstSameSeries = first.seriesName && first.seriesName === values.seriesName ? 0 : 1;
      const secondSameSeries = second.seriesName && second.seriesName === values.seriesName ? 0 : 1;
      return firstSameSeries - secondSameSeries || first.displayName.localeCompare(second.displayName, 'tr');
    });

  return (
    <View style={styles.mobileEditor}>
      <View style={styles.mobileEditorHeader}>
        <Pressable accessibilityRole="button" onPress={onBack} style={styles.headerIconButton}>
          <Ionicons name="arrow-back" size={20} color={colors.textPrimary} />
        </Pressable>
        <View style={styles.mobileEditorTitleWrap}>
          <Text style={styles.profileAddTitle}>{selectedProfile ? 'Profili Düzenle' : 'Profil Ekle'}</Text>
          <Text style={styles.profileAddSubtitle}>{isDirty ? 'Kaydedilmemiş değişiklik var' : 'PVC Studio'}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          disabled={isSaving}
          onPress={onSave}
          style={[styles.headerSaveButton, isSaving ? styles.disabledButton : null]}
        >
          <Ionicons name="checkmark-circle-outline" size={18} color={colors.primary} />
          <Text style={styles.headerSaveText}>{isSaving ? 'Kaydediliyor...' : 'Kaydet'}</Text>
        </Pressable>
      </View>

      <ProfileEditorStepTabs
        steps={profileEditorSteps}
        value={activeStep}
        onSelect={setActiveStep}
      />

      <AccordionSection
        title="Profil Bilgileri"
        subtitle="Kod, ad, tip ve stok boyu"
        visible={activeStep === 'profile'}
        open={openSections.profile}
        onToggle={() => toggle('profile')}
      >
        <SegmentedToggle
          label="Profil ekleme yöntemi"
          options={[{ label: 'Manuel', value: 'manual' }]}
          value="manual"
          onSelect={() => undefined}
        />
        <MiniField
          label="Profil Kodu *"
          placeholder="125673072"
          value={values.stockCode}
          onChangeText={(value) => {
            onChange('stockCode', value);
            onChange('frameProfileCode', value);
          }}
        />
        <MiniField
          label="Profil Adı *"
          placeholder="Leg.Art Pervaz Kasa 73 Ant.Gri"
          value={values.displayName}
          onChangeText={(value) => onChange('displayName', value)}
        />
        <ChoiceGrid
          label="Profil Tipi *"
          options={profileTypeOptions}
          value={values.profileType}
          onSelect={(value) => onChange('profileType', value)}
        />
        <View style={styles.twoColumnGrid}>
          <MiniField label="Marka" placeholder="Legend Art" value={values.brand} onChangeText={(value) => onChange('brand', value)} />
          <MiniField label="Seri / Sistem" placeholder="Pervaz Kasa 73" value={values.seriesName} onChangeText={(value) => onChange('seriesName', value)} />
        </View>
        <View style={styles.twoColumnGrid}>
          <MiniField label="Renk" placeholder="Antrasit Gri" value={values.color} onChangeText={(value) => onChange('color', value)} />
          <MiniField label="Üretici Profil Kodu" placeholder="Varsa katalogdaki kod" value={values.manufacturerCode} onChangeText={(value) => onChange('manufacturerCode', value)} />
        </View>
        <Text style={styles.compactLabel}>Profil Çubuk Boyu</Text>
        <View style={styles.quickOptionRow}>
          <QuickOption label="6.00 m" selected={values.stockLengthMm === '6000'} onPress={() => onChange('stockLengthMm', '6000')} />
          <QuickOption label="6.50 m" selected={values.stockLengthMm === '6500'} onPress={() => onChange('stockLengthMm', '6500')} />
          <MiniField label="Özel" placeholder="mm" value={values.stockLengthMm} onChangeText={(value) => onChange('stockLengthMm', value)} suffix="mm" />
        </View>
        <ChoiceGrid
          label="Malzeme Tipi"
          options={materialTypeOptions.map((value) => ({ label: value, value }))}
          value={values.materialType || 'PVC'}
          onSelect={(value) => onChange('materialType', value)}
        />
        <ChoiceGrid
          label="Fiyat Birimi"
          options={[
            { label: 'Metre fiyatı', value: 'PER_METER' as const },
            { label: 'Çubuk fiyatı', value: 'PER_BAR' as const },
          ]}
          value={values.profilePricingUnit}
          onSelect={(value) => onChange('profilePricingUnit', value)}
        />
        <View style={styles.twoColumnGrid}>
          <MiniField
            label="Alış Fiyatı"
            placeholder="85.00"
            value={values.profilePurchasePrice}
            onChangeText={(value) => onChange('profilePurchasePrice', value)}
            suffix={values.profilePricingUnit === 'PER_BAR' ? 'TL/çubuk' : 'TL/m'}
          />
          <MiniField
            label="Satış Fiyatı"
            placeholder="120.00"
            value={values.profileSalePrice}
            onChangeText={(value) => onChange('profileSalePrice', value)}
            suffix={values.profilePricingUnit === 'PER_BAR' ? 'TL/çubuk' : 'TL/m'}
          />
        </View>
      </AccordionSection>

      <AccordionSection
        title="Üretim Ayarları"
        subtitle={readiness?.status === 'READY' ? 'Üretim bilgileri yeterli' : 'Üretim bilgisi eksik'}
        visible={activeStep === 'profile'}
        open={openSections.production}
        onToggle={() => toggle('production')}
        tone={readiness?.status === 'READY' ? 'success' : 'warning'}
      >
        <ReadinessSummary readiness={readiness} />
        <Text style={styles.subsectionTitle}>Profil Çubuk Boyu</Text>
        <InfoLine text="Stokta duran tam profil cubugunun boyudur. Kesim dusumu degildir; bilmiyorsaniz bos birakin." />
        <MiniField label="Profil Çubuk Boyu" suffix="mm" placeholder="6000" value={values.productionStockLengthMm} onChangeText={(value) => onChange('productionStockLengthMm', value)} />
        <Text style={styles.subsectionTitle}>Kaynak Ayari</Text>
        <Text style={styles.compactLabel}>Kaynak sırasında profile pay ekleniyor mu?</Text>
        <View style={styles.productionModeGrid}>
          <ProductionModeButton
            label="Kesim olcusune ekle"
            description="Kaynak sonrasi dogru olcuyu elde etmek icin kesime eklenir."
            selected={values.weldingAllowanceMethod === 'ADD_TO_CUT'}
            onPress={() => onChange('weldingAllowanceMethod', 'ADD_TO_CUT')}
          />
          <ProductionModeButton
            label="Makine otomatik"
            description="Kaynak payini uretim makinesi uygular."
            selected={values.weldingAllowanceMethod === 'MACHINE_HANDLES'}
            onPress={() => onChange('weldingAllowanceMethod', 'MACHINE_HANDLES')}
          />
          <ProductionModeButton
            label="Uygulanmaz"
            description="Bu profilde kaynak payi kullanilmaz."
            selected={values.weldingAllowanceMethod === 'NONE'}
            onPress={() => onChange('weldingAllowanceMethod', 'NONE')}
          />
        </View>
        {values.weldingAllowanceMethod === 'ADD_TO_CUT' ? (
          <>
            <InfoLine text="Kaynak payi kesim olcusune eklenen uretim payidir. Her uca mi, parca toplamina mi uygulanacagini secin." />
            <MiniField label="Kaynak Payi" suffix="mm" placeholder="3" value={values.productionWeldingAllowanceMm} onChangeText={(value) => onChange('productionWeldingAllowanceMm', value)} />
            <ChoiceGrid
              label="Kaynak Payi Uygulama Sekli"
              options={weldingAllowanceScopeOptions}
              value={values.weldingAllowanceScope}
              onSelect={(value) => onChange('weldingAllowanceScope', value)}
            />
            {values.productionWeldingAllowanceMm.trim() && !values.weldingAllowanceScope ? (
              <Text style={styles.blockedText}>Kaynak payinin nasil uygulanacagini secin.</Text>
            ) : null}
          </>
        ) : null}
        <Text style={styles.subsectionTitle}>Kesim Acilari</Text>
        <InfoLine text="Aciyi bilmiyorsaniz bos birakin. Yeni profiller icin otomatik 45 derece varsayilmaz." />
        <View style={styles.twoColumnGrid}>
          <MiniField label="Yatay Kesim Acisi" suffix="deg" placeholder="" value={values.productionHorizontalCutAngleDeg} onChangeText={(value) => onChange('productionHorizontalCutAngleDeg', value)} />
          <MiniField label="Dikey Kesim Acisi" suffix="deg" placeholder="" value={values.productionVerticalCutAngleDeg} onChangeText={(value) => onChange('productionVerticalCutAngleDeg', value)} />
        </View>
        <Text style={styles.subsectionTitle}>Stok / Testere Ayarlari</Text>
        <InfoLine text="Testere bicak payi her kesimde malzemeden eksilen miktardir. Kesim formulu veya dusum degeri degildir." />
        <View style={styles.twoColumnGrid}>
          <MiniField label="Testere Bicak Payi" suffix="mm" placeholder="3" value={values.productionSawKerfMm} onChangeText={(value) => onChange('productionSawKerfMm', value)} />
        </View>
        <ChoiceGrid
          label="Kerf Uygulama Sekli"
          options={kerfStrategyOptions}
          value={values.kerfStrategy}
          onSelect={(value) => onChange('kerfStrategy', value)}
        />
        {values.productionSawKerfMm.trim() && !values.kerfStrategy ? (
          <Text style={styles.blockedText}>Testere payinin nasil uygulanacagini secin.</Text>
        ) : null}
        <Text style={styles.subsectionTitle}>Gelismis</Text>
        <InfoLine text="Kirpma / temizleme ayari dogrulanmamis yardimci bilgidir. Bu fazda kesim motorunda kullanilmaz." />
        <View style={styles.twoColumnGrid}>
          <MiniField label="Kirpma / Temizleme Ayari" suffix="mm" placeholder="" value={values.trimmingAllowanceMm} onChangeText={(value) => onChange('trimmingAllowanceMm', value)} />
        </View>
      </AccordionSection>

      <AccordionSection
        title="Kesim Hesaplari"
        subtitle={`${activeCutRules.length} aktif hesap`}
        visible={activeStep === 'cut'}
        open={openSections.cutRules}
        onToggle={() => toggle('cutRules')}
      >
        <Text style={styles.profileHelpText}>
          Firma tarafindan girilen kesim hesaplari ana uretim verisidir. Deger yoksa sistem tahmin uretmez.
        </Text>
        {activeCutRules.length === 0 ? (
          <Text style={styles.emptyListText}>Bu profil sistemi icin kesim hesabi yok.</Text>
        ) : (
          <View style={styles.ruleList}>
            {activeCutRules.map((rule) => (
              <Pressable
                key={rule.id}
                accessibilityRole="button"
                onPress={() => {
                  setEditingCutRule(rule);
                  setCutRuleModalVisible(true);
                }}
                style={styles.ruleRow}
              >
                <View style={styles.ruleInfo}>
                  <Text style={styles.ruleTitle}>{buildCompanyProductionRuleSummary(rule)}</Text>
                  <Text style={styles.profileMetaText}>
                    {rule.sourceType === 'WORKSHOP_VERIFIED' ? 'Atolye dogruladi' : 'Manuel'} - {verificationStatusLabel(rule.verificationStatus)}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => (rule.verificationStatus === 'VERIFIED' ? onUnverifyCutRule(rule) : onVerifyCutRule(rule))}
                  style={styles.ruleActionButton}
                >
                  <Text style={styles.ruleActionText}>
                    {rule.verificationStatus === 'VERIFIED' ? 'Taslak yap' : 'Dogrula'}
                  </Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => onArchiveCutRule(rule)} style={styles.headerIconButton}>
                  <Ionicons name="trash-outline" size={18} color={colors.error} />
                </Pressable>
              </Pressable>
            ))}
          </View>
        )}
        <Pressable accessibilityRole="button" onPress={openNewCutRule} style={styles.addRuleButton}>
          <Ionicons name="add" size={18} color={colors.surface} />
          <Text style={styles.addRuleButtonText}>Kesim Hesabi Ekle</Text>
        </Pressable>
      </AccordionSection>

      <AccordionSection
        title="Cam Hesaplari"
        subtitle={`${activeGlazingRules.length} aktif hesap`}
        visible={activeStep === 'glass'}
        open={openSections.glazingRules}
        onToggle={() => toggle('glazingRules')}
        tone={activeGlazingRules.some((rule) => rule.verificationStatus === 'DRAFT') ? 'warning' : undefined}
      >
        <Text style={styles.profileHelpText}>
          Camin hangi aciklik olcusune gore ve kac mm dusulerek hesaplanacagini tanimlayin. Deger yoksa sistem cam olcusu uretmez.
        </Text>
        {activeGlazingRules.length === 0 ? (
          <Text style={styles.emptyListText}>Bu cam tipi icin cam hesabi tanimlanmamis.</Text>
        ) : (
          <View style={styles.ruleList}>
            {activeGlazingRules.map((rule) => (
              <Pressable
                key={rule.id}
                accessibilityRole="button"
                onPress={() => {
                  setEditingGlazingRule(rule);
                  setGlazingRuleModalVisible(true);
                }}
                style={styles.ruleRow}
              >
                <View style={styles.ruleInfo}>
                  <Text style={styles.ruleTitle}>{buildGlazingRuleSummary(rule)}</Text>
                  <Text style={styles.profileMetaText}>{getGlazingBeadProfileLabel(rule.glazingBeadProfileId, profiles)}</Text>
                  <Text style={styles.profileMetaText}>
                    {rule.verificationStatus === 'DRAFT'
                      ? 'Cam hesabi henuz dogrulanmadi.'
                      : verificationStatusLabel(rule.verificationStatus)}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => (rule.verificationStatus === 'VERIFIED' ? onUnverifyGlazingRule(rule) : onVerifyGlazingRule(rule))}
                  style={styles.ruleActionButton}
                >
                  <Text style={styles.ruleActionText}>
                    {rule.verificationStatus === 'VERIFIED' ? 'Taslak yap' : 'Dogrula'}
                  </Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => onArchiveGlazingRule(rule)} style={styles.headerIconButton}>
                  <Ionicons name="trash-outline" size={18} color={colors.error} />
                </Pressable>
              </Pressable>
            ))}
          </View>
        )}
        <Pressable accessibilityRole="button" onPress={openNewGlazingRule} style={styles.addRuleButton}>
          <Ionicons name="add" size={18} color={colors.surface} />
          <Text style={styles.addRuleButtonText}>Cam Hesabi Ekle</Text>
        </Pressable>
      </AccordionSection>

      <AccordionSection
        title="Aksesuar BOM Kurallari"
        subtitle={`${activeAccessoryRules.length} aktif kural`}
        visible={activeStep === 'accessory'}
        open={openSections.accessoryRules}
        onToggle={() => toggle('accessoryRules')}
        tone={activeAccessoryRules.some((rule) => rule.verificationStatus === 'DRAFT') ? 'warning' : undefined}
      >
        <Text style={styles.profileHelpText}>
          Hangi acilim, kapi veya kanat icin hangi aksesuarin kac adet kullanilacagini tanimlayin. Kural yoksa PDF aksesuar adedi uretmez.
        </Text>
        {activeAccessoryRules.length === 0 ? (
          <Text style={styles.emptyListText}>Bu profil sistemi icin aksesuar BOM kurali yok.</Text>
        ) : (
          <View style={styles.ruleList}>
            {activeAccessoryRules.map((rule) => (
              <Pressable
                key={rule.id}
                accessibilityRole="button"
                onPress={() => {
                  setEditingAccessoryRule(rule);
                  setAccessoryRuleModalVisible(true);
                }}
                style={styles.ruleRow}
              >
                <View style={styles.ruleInfo}>
                  <Text style={styles.ruleTitle}>{buildAccessoryRuleSummary(rule)}</Text>
                  <Text style={styles.profileMetaText}>
                    {rule.accessoryId ?? 'Aksesuar kodu yok'} - {verificationStatusLabel(rule.verificationStatus)}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => (rule.verificationStatus === 'VERIFIED' ? onUnverifyAccessoryRule(rule) : onVerifyAccessoryRule(rule))}
                  style={styles.ruleActionButton}
                >
                  <Text style={styles.ruleActionText}>
                    {rule.verificationStatus === 'VERIFIED' ? 'Taslak yap' : 'Dogrula'}
                  </Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => onArchiveAccessoryRule(rule)} style={styles.headerIconButton}>
                  <Ionicons name="trash-outline" size={18} color={colors.error} />
                </Pressable>
              </Pressable>
            ))}
          </View>
        )}
        <Pressable accessibilityRole="button" onPress={openNewAccessoryRule} style={styles.addRuleButton}>
          <Ionicons name="add" size={18} color={colors.surface} />
          <Text style={styles.addRuleButtonText}>Aksesuar Kurali Ekle</Text>
        </Pressable>
      </AccordionSection>

      <AccordionSection
        title="Sarf Kurallari"
        subtitle={`${activeProcessingRules.length} aktif kural`}
        visible={activeStep === 'consumable'}
        open={openSections.processingRules}
        onToggle={() => toggle('processingRules')}
        tone={activeProcessingRules.some((rule) => rule.verificationStatus === 'DRAFT') ? 'warning' : undefined}
      >
        <Text style={styles.profileHelpText}>
          Silikon, takoz, kopuk ve dubel gibi firma tarafindan belirlenen sarflari tanimlayin. Kaydedilen kurallar imalat recetesinde CONSUMABLE stok ihtiyacina donusur.
        </Text>
        {activeProcessingRules.length === 0 ? (
          <Text style={styles.emptyListText}>Bu profil sistemi icin sarf kurali yok.</Text>
        ) : (
          <View style={styles.ruleList}>
            {activeProcessingRules.map((rule) => (
              <Pressable
                key={rule.id}
                accessibilityRole="button"
                onPress={() => {
                  setEditingProcessingRule(rule);
                  setProcessingRuleModalVisible(true);
                }}
                style={styles.ruleRow}
              >
                <View style={styles.ruleInfo}>
                  <Text style={styles.ruleTitle}>{buildProcessingRuleSummary(rule)}</Text>
                  <Text style={styles.profileMetaText}>
                    {rule.accessoryId ?? 'Sarf kodu yok'} - {verificationStatusLabel(rule.verificationStatus)}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => (rule.verificationStatus === 'VERIFIED' ? onUnverifyProcessingRule(rule) : onVerifyProcessingRule(rule))}
                  style={styles.ruleActionButton}
                >
                  <Text style={styles.ruleActionText}>
                    {rule.verificationStatus === 'VERIFIED' ? 'Taslak yap' : 'Dogrula'}
                  </Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => onArchiveProcessingRule(rule)} style={styles.headerIconButton}>
                  <Ionicons name="trash-outline" size={18} color={colors.error} />
                </Pressable>
              </Pressable>
            ))}
          </View>
        )}
        <Pressable accessibilityRole="button" onPress={openNewProcessingRule} style={styles.addRuleButton}>
          <Ionicons name="add" size={18} color={colors.surface} />
          <Text style={styles.addRuleButtonText}>Sarf Kurali Ekle</Text>
        </Pressable>
      </AccordionSection>

      <AccordionSection
        title="Destek Saci / Takviye"
        subtitle={
          isReinforcement
            ? 'Bu kayit destek saci profilidir'
            : activeReinforcementCompatibilities.length > 0
              ? `${activeReinforcementCompatibilities.length} destek saci secili`
              : 'Destek saci secilmedi'
        }
        visible={activeStep === 'verify'}
        open={openSections.reinforcement}
        onToggle={() => toggle('reinforcement')}
        tone={!isReinforcement && activeReinforcementCompatibilities.length === 0 ? 'warning' : undefined}
      >
        {isReinforcement ? (
          <View style={styles.readOnlyPreviewBox}>
            <Text style={styles.compactLabel}>Destek Saci Profili</Text>
            <Text style={styles.profileHelpText}>
              Bu kayit PVC ic kanalina takilan sac profilidir. Kasa, kanat veya orta kayit profillerinden bu kaydi destek saci olarak secebilirsiniz.
            </Text>
          </View>
        ) : (
          <>
            <Text style={styles.profileHelpText}>
              Her PVC profilin ic kanali farkli oldugu icin kasa, kanat veya orta kayit icin hangi destek sacinin kullanildigini burada secin.
            </Text>
            <View style={styles.reinforcementStatusBox}>
              <Text style={styles.compactLabel}>
                {activeReinforcementCompatibilities.length > 0 ? 'Destek saci gerekli' : 'Henuz belirlenmedi'}
              </Text>
              <Text style={styles.profileHelpText}>
                Gerekli degilse destek saci secmeyin. Gerekliyse yalnizca REINFORCEMENT tipindeki sac profilini secin.
              </Text>
            </View>
            <SelectedCompatibilityChips
              compatibilities={activeReinforcementCompatibilities}
              profiles={profiles}
              onRemove={onRemoveCompatibility}
            />
            {canSelectReinforcement ? (
              <Pressable accessibilityRole="button" onPress={() => setPickerType('REINFORCEMENT')} style={styles.addRuleButton}>
                <Ionicons name="add" size={18} color={colors.surface} />
                <Text style={styles.addRuleButtonText}>Destek Saci Sec</Text>
              </Pressable>
            ) : null}
          </>
        )}
      </AccordionSection>

      <AccordionSection
        title="Sistemde Kullanılan Parçalar"
        subtitle={`${activeCompatibilities.length - activeReinforcementCompatibilities.length} parça seçili`}
        visible={activeStep === 'verify'}
        open={openSections.compatibility}
        onToggle={() => toggle('compatibility')}
      >
        <Text style={styles.profileHelpText}>
          Bu alan gerçek stok listesi değildir; profil sisteminin teknik reçetesidir. Burada kasa, kanat, orta kayıt,
          cam çıtası ve destek sacı gibi profil parçalarını birbirine bağlarsın.
        </Text>
        <Text style={styles.profileHelpText}>
          Stok düşümü Ürünler ekranındaki gerçek stok kartıyla eşleşince yapılır. Profil stok kartında referenceId,
          buradaki profil id/stok kodu ile aynı olmalıdır.
        </Text>
        {visibleCompatibilityGroups.length === 0 ? (
          <Text style={styles.profileHelpText}>Bu profil tipi için şimdilik özel uyumluluk alanı yok.</Text>
        ) : (
          visibleCompatibilityGroups.map((group) => (
            <View key={`${group.title}-${group.targetType}`} style={styles.compatibilityBlock}>
              <View style={styles.compatibilityBlockHeader}>
                <Text style={styles.compactLabel}>{group.title}</Text>
                <Pressable accessibilityRole="button" onPress={() => setPickerType(group.targetType)} style={styles.addSmallButton}>
                  <Ionicons name="add" size={18} color={colors.primary} />
                  <Text style={styles.addSmallButtonText}>Parça Seç</Text>
                </Pressable>
              </View>
              <SelectedCompatibilityChips
                compatibilities={selectedCompatibilities(group.targetType)}
                profiles={profiles}
                onRemove={onRemoveCompatibility}
              />
            </View>
          ))
        )}
      </AccordionSection>

      <AccordionSection
        title="Teknik Bilgiler"
        subtitle={
          technicalCompleteness
            ? `${technicalCompleteness.available.length} / ${
                technicalCompleteness.available.length + technicalCompleteness.missing.length
              } alan mevcut`
            : 'Bilmiyorsanız boş bırakabilirsiniz'
        }
        visible={activeStep === 'verify'}
        open={openSections.technical}
        onToggle={() => toggle('technical')}
      >
        <Text style={styles.profileHelpText}>Bilmiyorsanız boş bırakabilirsiniz. Bu bilgiler üretim hazırlığı yerine geçmez.</Text>
        <View style={styles.twoColumnGrid}>
          <MiniField label="Kesit A" placeholder="73" value={values.sectionWidthMm} onChangeText={(value) => onChange('sectionWidthMm', value)} suffix="mm" />
          <MiniField label="Kesit B" placeholder="73" value={values.sectionHeightMm} onChangeText={(value) => onChange('sectionHeightMm', value)} suffix="mm" />
        </View>
        {isReinforcement ? (
          <MiniField label="Malzeme / Sac Kalınlığı" placeholder="1.5" value={values.materialThicknessMm} onChangeText={(value) => onChange('materialThicknessMm', value)} suffix="mm" />
        ) : (
          <MiniField label="Et Kalınlığı" placeholder="2.0" value={values.wallThicknessMm} onChangeText={(value) => onChange('wallThicknessMm', value)} suffix="mm" />
        )}
        <MiniField label="Profil Ağırlığı" placeholder="1.586" value={values.weightKgPerMeter} onChangeText={(value) => onChange('weightKgPerMeter', value)} suffix="kg/m" />
        {shouldShowGlassFields ? (
          <View style={styles.twoColumnGrid}>
            <MiniField label="Cam Kalınlığı Min" placeholder="24" value={values.glassMinMm} onChangeText={(value) => onChange('glassMinMm', value)} suffix="mm" />
            <MiniField label="Cam Kalınlığı Max" placeholder="32" value={values.glassMaxMm} onChangeText={(value) => onChange('glassMaxMm', value)} suffix="mm" />
          </View>
        ) : null}
        {values.sectionImageUrl ? (
          <View style={styles.readOnlyPreviewBox}>
            <Text style={styles.compactLabel}>Profil Kesit Görseli</Text>
            <Text numberOfLines={2} style={styles.profileHelpText}>{values.sectionImageUrl}</Text>
          </View>
        ) : (
          <Text style={styles.profileHelpText}>Kesit görseli için şu an çalışan upload altyapısı yok; boş bırakıldı.</Text>
        )}
        <Text style={styles.subsectionTitle}>Gelişmiş Teknik Bilgiler</Text>
        <ChoiceGrid
          label="Bilgi Kaynağı"
          options={[
            { label: 'Resmi Katalog', value: 'OFFICIAL_CATALOG' },
            { label: 'Atölye Bilgisi', value: 'WORKSHOP_VERIFIED' },
            { label: 'Manuel', value: 'MANUAL' },
            { label: 'Eski Katalog', value: 'LEGACY_CATALOG' },
          ]}
          value={values.technicalSourceType || 'MANUAL'}
          onSelect={(value) => onChange('technicalSourceType', value as ProductionProfileFormValues['technicalSourceType'])}
        />
        <MiniField label="Kaynak URL" placeholder="Opsiyonel teknik katalog linki" value={values.technicalSourceUrl} onChangeText={(value) => onChange('technicalSourceUrl', value)} />
        <MiniField label="Sayfa" placeholder="12" value={values.technicalSourcePage} onChangeText={(value) => onChange('technicalSourcePage', value)} />
        <MiniField label="Not" placeholder="Ölçü kaynağı veya atölye notu" value={values.technicalSourceNote} onChangeText={(value) => onChange('technicalSourceNote', value)} />
      </AccordionSection>

      <AppButton label={isSaving ? 'Kaydediliyor...' : 'Kaydet'} loading={isSaving} disabled={isSaving} onPress={onSave} />

      <ProfilePickerModal
        visible={pickerType !== null}
        targetType={pickerType}
        profiles={pickerProfiles}
        search={pickerSearch}
        onChangeSearch={setPickerSearch}
        onClose={() => {
          setPickerType(null);
          setPickerSearch('');
        }}
        onSelect={(profile) => {
          if (pickerType) {
            onAddCompatibility(profile, pickerType);
          }
        }}
      />
      <CutRuleEditorModal
        visible={cutRuleModalVisible}
        rule={editingCutRule}
        onClose={closeCutRuleModal}
        onSave={saveCutRuleFromModal}
      />
      <GlazingRuleEditorModal
        visible={glazingRuleModalVisible}
        rule={editingGlazingRule}
        glazingBeadProfiles={glazingBeadProfiles}
        onClose={closeGlazingRuleModal}
        onSave={saveGlazingRuleFromModal}
      />
      <AccessoryRuleEditorModal
        visible={accessoryRuleModalVisible}
        rule={editingAccessoryRule}
        mode="ACCESSORY"
        onClose={closeAccessoryRuleModal}
        onSave={saveAccessoryRuleFromModal}
      />
      <AccessoryRuleEditorModal
        visible={processingRuleModalVisible}
        rule={editingProcessingRule}
        mode="PROCESSING"
        onClose={closeProcessingRuleModal}
        onSave={saveProcessingRuleFromModal}
      />
    </View>
  );
}

function AccordionSection({
  title,
  subtitle,
  open,
  tone,
  visible = true,
  children,
  onToggle,
}: {
  title: string;
  subtitle?: string;
  open: boolean;
  tone?: 'success' | 'warning' | undefined;
  visible?: boolean;
  children: ReactNode;
  onToggle: () => void;
}) {
  if (!visible) {
    return null;
  }

  return (
    <View style={styles.mobileAccordion}>
      <Pressable accessibilityRole="button" onPress={onToggle} style={styles.mobileAccordionHeader}>
        <View style={styles.mobileAccordionTitleWrap}>
          <Text style={styles.mobileAccordionTitle}>{title}</Text>
          {subtitle ? (
            <Text style={[styles.caption, tone === 'success' ? styles.readyText : tone === 'warning' ? styles.blockedText : null]}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.primary} />
      </Pressable>
      {open ? <View style={styles.mobileAccordionBody}>{children}</View> : null}
    </View>
  );
}

function ProfileEditorStepTabs({
  steps,
  value,
  onSelect,
}: {
  steps: { value: ProfileEditorStep; label: string }[];
  value: ProfileEditorStep;
  onSelect: (value: ProfileEditorStep) => void;
}) {
  return (
    <View style={styles.profileStepTabs}>
      {steps.map((step) => {
        const selected = step.value === value;
        return (
          <Pressable
            key={step.value}
            accessibilityRole="button"
            onPress={() => onSelect(step.value)}
            style={({ pressed }) => [
              styles.profileStepTab,
              selected ? styles.profileStepTabSelected : null,
              pressed ? styles.pressed : null,
            ]}
          >
            <Text style={[styles.profileStepTabText, selected ? styles.profileStepTabTextSelected : null]}>
              {step.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function ChoiceGrid<T extends string>({
  label,
  options,
  value,
  onSelect,
}: {
  label: string;
  options: { label: string; value: T }[];
  value: T;
  onSelect: (value: T) => void;
}) {
  return (
    <View style={styles.optionBlock}>
      <Text style={styles.compactLabel}>{label}</Text>
      <View style={styles.optionGrid}>
        {options.map((option) => (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            onPress={() => onSelect(option.value)}
            style={[styles.optionPill, value === option.value ? styles.optionPillSelected : null]}
          >
            <Text style={[styles.optionPillText, value === option.value ? styles.optionPillTextSelected : null]}>
              {option.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function SegmentedToggle<T extends string>({
  label,
  options,
  value,
  onSelect,
}: {
  label: string;
  options: { label: string; value: T }[];
  value: T;
  onSelect: (value: T) => void;
}) {
  return <ChoiceGrid label={label} options={options} value={value} onSelect={onSelect} />;
}

function QuickOption({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.quickOption, selected ? styles.quickOptionSelected : null]}
    >
      <Text style={[styles.quickOptionText, selected ? styles.quickOptionTextSelected : null]}>{label}</Text>
    </Pressable>
  );
}

function InfoLine({ text }: { text: string }) {
  return (
    <View style={styles.infoLine}>
      <Ionicons name="information-circle-outline" size={16} color={colors.primary} />
      <Text style={styles.profileHelpText}>{text}</Text>
    </View>
  );
}

function ReadinessSummary({ readiness }: { readiness: ReturnType<typeof getProductionReadiness> | null }) {
  if (!readiness) {
    return <Text style={styles.blockedText}>Üretim bilgisi eksik</Text>;
  }

  if (readiness.status === 'READY') {
    return <Text style={styles.readyText}>Üretim bilgileri yeterli</Text>;
  }

  const labels: Record<string, string> = {
    WELDING_ALLOWANCE_MISSING: 'Kaynak payı tanımlanmamış',
    WELDING_ALLOWANCE_SCOPE_MISSING: 'Kaynak payinin uygulanma sekli secilmemis',
    SAW_KERF_INVALID: 'Testere ayarı geçersiz',
    STOCK_LENGTH_INVALID: 'Profil çubuk boyu geçersiz',
    TRIMMING_ALLOWANCE_INVALID: 'Kırpma payı geçersiz',
    CUT_ANGLE_INVALID: 'Kesim açısı geçersiz',
  };

  return (
    <View style={styles.readinessBox}>
      <Text style={styles.blockedText}>Üretim bilgisi eksik</Text>
      {readiness.missing.map((reason) => (
        <Text key={reason} style={styles.profileHelpText}>- {labels[reason] ?? reason}</Text>
      ))}
    </View>
  );
}

function SelectedCompatibilityChips({
  compatibilities,
  profiles,
  onRemove,
}: {
  compatibilities: CompanyProfileCompatibility[];
  profiles: ProductionProfileSystem[];
  onRemove: (id: string) => void;
}) {
  if (compatibilities.length === 0) {
    return <Text style={styles.profileHelpText}>Seçilmiş profil yok.</Text>;
  }

  return (
    <View style={styles.compatibilityChipList}>
      {compatibilities.map((compatibility) => {
        const profile = profiles.find((item) => item.id === compatibility.targetProfileId);
        return (
          <Pressable
            key={compatibility.id}
            accessibilityRole="button"
            onPress={() => onRemove(compatibility.id)}
            style={styles.selectedCompatibilityChip}
          >
            <Text style={styles.selectedCompatibilityText}>
              {profile ? `${profile.stockCode ?? profile.frameProfileCode} - ${profile.displayName}` : compatibility.targetProfileId}
            </Text>
            <Ionicons name="close" size={16} color={colors.primary} />
          </Pressable>
        );
      })}
    </View>
  );
}

function ProfilePickerModal({
  visible,
  targetType,
  profiles,
  search,
  onChangeSearch,
  onClose,
  onSelect,
}: {
  visible: boolean;
  targetType: ProductionProfileType | null;
  profiles: ProductionProfileSystem[];
  search: string;
  onChangeSearch: (value: string) => void;
  onClose: () => void;
  onSelect: (profile: ProductionProfileSystem) => void;
}) {
  return (
    <Modal animationType="slide" transparent visible={visible} onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={styles.profilePickerSheet}>
          <View style={styles.profilePickerHeader}>
            <Text style={styles.sectionTitle}>Parça Seç</Text>
            <Pressable accessibilityRole="button" onPress={onClose} style={styles.headerIconButton}>
              <Ionicons name="close" size={20} color={colors.textPrimary} />
            </Pressable>
          </View>
          <Text style={styles.caption}>{targetType ? getProfileTypeLabel(targetType) : ''}</Text>
          <View style={styles.profileSearchBox}>
            <Ionicons name="search" size={18} color={colors.textSecondary} />
            <TextInput
              placeholder="Stok kodu / isim ara"
              placeholderTextColor={colors.textSecondary}
              value={search}
              onChangeText={onChangeSearch}
              style={styles.profileSearchInput}
            />
          </View>
          <ScrollView style={styles.profilePickerList} keyboardShouldPersistTaps="handled">
            {profiles.length === 0 ? (
              <Text style={styles.emptyListText}>Bu tipte aktif profil parçası bulunamadı.</Text>
            ) : (
              profiles.map((profile) => (
                <Pressable
                  key={profile.id}
                  accessibilityRole="button"
                  onPress={() => {
                    onSelect(profile);
                    onClose();
                  }}
                  style={styles.profilePickerRow}
                >
                  <View style={styles.profilePickerInfo}>
                    <Text style={styles.profileCodeText}>{profile.stockCode ?? profile.frameProfileCode}</Text>
                    <Text style={styles.profileListName}>{profile.displayName}</Text>
                    <Text style={styles.profileMetaText}>
                      {getProfileTypeLabel(profile.profileType ?? 'OTHER')} â€¢ {profile.brand || 'Marka yok'} â€¢ {profile.seriesName || 'Seri yok'}
                    </Text>
                  </View>
                  <Ionicons name="checkbox-outline" size={20} color={colors.primary} />
                </Pressable>
              ))
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function getProfileTypeLabel(type: ProductionProfileType): string {
  return profileTypeOptions.find((option) => option.value === type)?.label ?? 'Diğer';
}

function getInventoryReferenceIdForProfile(profile: ProductionProfileSystem): string {
  return (
    profile.stockCode?.trim() ||
    profile.frameProfileCode.trim() ||
    profile.catalogProfileId?.trim() ||
    profile.id
  );
}

function getInventoryItemTypeForProfile(profile: ProductionProfileSystem): InventoryItemType {
  return profile.profileType === 'REINFORCEMENT' ? 'REINFORCEMENT' : 'PVC_PROFILE';
}

function getInventoryStockLengthForProfile(profile: ProductionProfileSystem): number | null {
  const stockLength = profile.productionOverrides?.stockLengthMm ?? profile.technicalValues.stockLengthMm.value;
  return Number.isFinite(stockLength) && stockLength > 0 ? stockLength : null;
}

function getFormValidationMessage(values: ProductionProfileFormValues): string {
  if (!values.stockCode.trim() && !values.frameProfileCode.trim()) {
    return 'Profil kodu gerekli.';
  }

  if (!values.displayName.trim()) {
    return 'Profil adı gerekli.';
  }

  if (!values.profileType) {
    return 'Profil tipi seçin.';
  }

  const positiveFields = [
    values.sectionWidthMm,
    values.sectionHeightMm,
    values.wallThicknessMm,
    values.materialThicknessMm,
    values.weightKgPerMeter,
    values.productionStockLengthMm,
  ];
  if (positiveFields.some((value) => value.trim() && ((parseDecimal(value) ?? 0) <= 0))) {
    return "0'dan büyük bir değer girin.";
  }

  const nonNegativeFields = [
    values.glassMinMm,
    values.glassMaxMm,
    values.productionWeldingAllowanceMm,
    values.productionSawKerfMm,
    values.trimmingAllowanceMm,
  ];
  if (nonNegativeFields.some((value) => value.trim() && ((parseDecimal(value) ?? -1) < 0))) {
    return 'Negatif değer girilemez.';
  }

  if (
    values.weldingAllowanceMethod === 'ADD_TO_CUT' &&
    values.productionWeldingAllowanceMm.trim() &&
    !values.weldingAllowanceScope
  ) {
    return 'Kaynak payinin nasil uygulanacagini secin.';
  }

  const glassMin = values.glassMinMm.trim() ? parseDecimal(values.glassMinMm) : undefined;
  const glassMax = values.glassMaxMm.trim() ? parseDecimal(values.glassMaxMm) : undefined;
  if (glassMin === null || glassMax === null) {
    return 'Cam kalınlığı için geçerli bir sayı girin.';
  }

  if (glassMin !== undefined && glassMax !== undefined && glassMax < glassMin) {
    return 'Minimum cam kalınlığı maksimum değerden büyük olamaz.';
  }

  return 'Profil kaydedilemedi. Alanları kontrol edip tekrar deneyin.';
}

function MiniField({
  label,
  value,
  onChangeText,
  placeholder,
  suffix,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  suffix?: string;
}) {
  return (
    <View style={styles.miniField}>
      <Text style={styles.compactLabel}>{label}</Text>
      <View style={styles.miniInputWrap}>
        <TextInput
          accessibilityLabel={label}
          keyboardType={suffix ? 'numeric' : 'default'}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.textSecondary}
          style={styles.miniInput}
          value={value}
        />
        {suffix ? <Text style={styles.miniSuffix}>{suffix}</Text> : null}
      </View>
    </View>
  );
}

function EmptyProfileState({ onCreate }: { onCreate: () => void }) {
  return (
    <View style={styles.emptyProfileCard}>
      <Ionicons name="albums-outline" size={26} color={colors.primary} />
      <View style={styles.emptyProfileText}>
        <Text style={styles.statusTitle}>Henüz profil sistemi yok</Text>
        <Text style={styles.caption}>
          Kesin üretim hesabı için önce ustanın gerçek profil listesinden bir taslak oluşturun. Doğrulanmamış
          değerler üretim kesim listesinde kullanılmaz.
        </Text>
      </View>
      <AppButton label="Boş Taslak Başlat" variant="secondary" onPress={onCreate} />
    </View>
  );
}

function ProfileEntryGuide() {
  return (
    <View style={styles.guideCard}>
      <View style={styles.guideHeader}>
        <Ionicons name="information-circle-outline" size={22} color={colors.primary} />
        <Text style={styles.guideTitle}>Nereye ne yazacaksın?</Text>
      </View>
      <Text style={styles.caption}>
        Kesim listesindeki "Stok Kodu" ana kasa koduna yazılır. "Açıklama" kısmındaki ürün adı ise profil
        katalog satırına not/ürün adı olarak girilir.
      </Text>
      <View style={styles.guideRows}>
        <GuideRow label="Profil sistemi adı" value="Legend Art 73 Ant.Gri gibi kendi anlayacağın ad" />
        <GuideRow label="Marka" value="Legend Art, Fıratpen, Winsa vb." />
        <GuideRow label="Seri adı" value="Pervaz Kasa 73 gibi liste/katalogdaki seri" />
        <GuideRow label="Ana kasa profil kodu" value="Kesim listesindeki Stok Kodu, örn 125673072" />
        <GuideRow label="Profil stok boyu" value="Profil çubuğunun ham boyu, emin değilsen ustadan sor" />
      </View>
    </View>
  );
}

function CutRuleEditorModal({
  visible,
  rule,
  onClose,
  onSave,
}: {
  visible: boolean;
  rule: CompanyProductionRule | null;
  onClose: () => void;
  onSave: (rule: CompanyProductionRule) => void;
}) {
  const [draft, setDraft] = useState<CompanyProductionRule | null>(rule);
  const [valueText, setValueText] = useState(rule ? String(rule.valueMm) : '');
  const [error, setError] = useState<string | null>(null);

  if (visible && rule && draft?.id !== rule.id) {
    setDraft(rule);
    setValueText(String(rule.valueMm));
    setError(null);
  }

  if (!draft) {
    return null;
  }

  function update<K extends keyof CompanyProductionRule>(key: K, value: CompanyProductionRule[K]) {
    setDraft((current) => (current ? { ...current, [key]: value } : current));
    setError(null);
  }

  function submit() {
    if (!draft) {
      return;
    }

    const valueMm = parseDecimal(valueText);
    if (valueMm === null || valueMm < 0 || !Number.isFinite(valueMm)) {
      setError('0 veya daha buyuk gecerli bir mm degeri girin.');
      return;
    }

    onSave({
      ...draft,
      valueMm,
      updatedAt: new Date().toISOString(),
    });
  }

  return (
    <Modal animationType="slide" transparent visible={visible} onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={styles.profilePickerSheet}>
          <View style={styles.profilePickerHeader}>
            <Text style={styles.sectionTitle}>Kesim Hesabi</Text>
            <Pressable accessibilityRole="button" onPress={onClose} style={styles.headerIconButton}>
              <Ionicons name="close" size={20} color={colors.textPrimary} />
            </Pressable>
          </View>
          <ChoiceGrid
            label="Hesaplanan Parca"
            options={cutRuleResultOptions}
            value={draft.resultProfileType ?? 'SASH'}
            onSelect={(value) => update('resultProfileType', value)}
          />
          <ChoiceGrid
            label="Referans Olcu"
            options={cutRuleReferenceOptions}
            value={draft.referenceContext}
            onSelect={(value) => update('referenceContext', value)}
          />
          <ChoiceGrid
            label="Islem"
            options={cutRuleOperationOptions}
            value={draft.operation}
            onSelect={(value) => update('operation', value)}
          />
          <MiniField
            label="Deger"
            placeholder="64"
            suffix="mm"
            value={valueText}
            onChangeText={(value) => {
              setValueText(value);
              setError(null);
            }}
          />
          <ChoiceGrid
            label="Kaynak"
            options={cutRuleSourceOptions}
            value={draft.sourceType}
            onSelect={(value) => update('sourceType', value)}
          />
          <MiniField
            label="Not"
            placeholder="Opsiyonel"
            value={draft.note ?? ''}
            onChangeText={(value) => update('note', value)}
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <AppButton label="Kaydet" onPress={submit} />
        </View>
      </View>
    </Modal>
  );
}

function GlazingRuleEditorModal({
  visible,
  rule,
  glazingBeadProfiles,
  onClose,
  onSave,
}: {
  visible: boolean;
  rule: CompanyProductionRule | null;
  glazingBeadProfiles: ProductionProfileSystem[];
  onClose: () => void;
  onSave: (rule: CompanyProductionRule) => void;
}) {
  const [draft, setDraft] = useState<CompanyProductionRule | null>(rule);
  const [widthValueText, setWidthValueText] = useState(rule?.widthValueMm === null || rule?.widthValueMm === undefined ? '' : String(rule.widthValueMm));
  const [heightValueText, setHeightValueText] = useState(rule?.heightValueMm === null || rule?.heightValueMm === undefined ? '' : String(rule.heightValueMm));
  const [error, setError] = useState<string | null>(null);

  if (visible && rule && draft?.id !== rule.id) {
    setDraft(rule);
    setWidthValueText(rule.widthValueMm === null || rule.widthValueMm === undefined ? '' : String(rule.widthValueMm));
    setHeightValueText(rule.heightValueMm === null || rule.heightValueMm === undefined ? '' : String(rule.heightValueMm));
    setError(null);
  }

  if (!draft) {
    return null;
  }

  const targetContext = draft.targetContext ?? 'FIXED_GLAZING_OPENING';
  const referenceLabel = getGlazingReferenceLabel(targetContext);
  const glazingBeadOptions = [
    { value: 'none', label: 'Cam citasi secilmedi' },
    ...glazingBeadProfiles.map((profile) => ({
      value: profile.id,
      label: [profile.stockCode ?? profile.frameProfileCode, profile.displayName, profile.color, profile.seriesName]
        .filter(Boolean)
        .join(' - '),
    })),
  ];

  function update<K extends keyof CompanyProductionRule>(key: K, value: CompanyProductionRule[K]) {
    setDraft((current) => (current ? { ...current, [key]: value } : current));
    setError(null);
  }

  function submit() {
    if (!draft) {
      return;
    }

    const widthValueMm = parseDecimal(widthValueText);
    const heightValueMm = parseDecimal(heightValueText);
    if (
      widthValueMm === null ||
      heightValueMm === null ||
      widthValueMm < 0 ||
      heightValueMm < 0 ||
      !Number.isFinite(widthValueMm) ||
      !Number.isFinite(heightValueMm)
    ) {
      setError('En ve boy icin 0 veya daha buyuk gecerli mm degeri girin. Negatif deger kullanmayin.');
      return;
    }

    onSave({
      ...draft,
      ruleType: 'GLAZING',
      resultProfileType: 'GLAZING_BEAD',
      referenceContext: 'GLASS_OPENING',
      operation: draft.widthOperation ?? 'SUBTRACT',
      valueMm: widthValueMm,
      targetContext,
      widthOperation: draft.widthOperation ?? 'SUBTRACT',
      widthValueMm,
      heightOperation: draft.heightOperation ?? 'SUBTRACT',
      heightValueMm,
      glazingBeadProfileId: draft.glazingBeadProfileId ?? null,
      updatedAt: new Date().toISOString(),
    });
  }

  return (
    <Modal animationType="slide" transparent visible={visible} onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalBackdrop}>
        <View style={styles.profilePickerSheet}>
          <View style={styles.profilePickerHeader}>
            <Text style={styles.sectionTitle}>Cam Hesabi</Text>
            <Pressable accessibilityRole="button" onPress={onClose} style={styles.headerIconButton}>
              <Ionicons name="close" size={20} color={colors.textPrimary} />
            </Pressable>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            nestedScrollEnabled
            showsVerticalScrollIndicator={false}
            style={styles.modalFormScroll}
            contentContainerStyle={styles.modalFormContent}
          >
            <Text style={styles.profileHelpText}>
              Camin hangi aciklik olcusune gore ve kac mm dusulerek hesaplanacagini tanimlayin.
            </Text>
            <ChoiceGrid
              label="Camin Kullanildigi Yer"
              options={glazingScenarioOptions.map((option) => ({ label: option.label, value: option.value }))}
              value={targetContext}
              onSelect={(value) => update('targetContext', value)}
            />
            <View style={styles.readOnlyPreviewBox}>
              <Text style={styles.compactLabel}>Referans Olcu</Text>
              <Text style={styles.profileHelpText}>{referenceLabel}</Text>
            </View>
            <Text style={styles.subsectionTitle}>En Hesabi</Text>
            <ChoiceGrid
              label="Islem"
              options={cutRuleOperationOptions}
              value={draft.widthOperation ?? 'SUBTRACT'}
              onSelect={(value) => update('widthOperation', value)}
            />
            <MiniField
              label="Deger"
              placeholder="mm"
              suffix="mm"
              value={widthValueText}
              onChangeText={(value) => {
                setWidthValueText(value);
                setError(null);
              }}
            />
            <Text style={styles.subsectionTitle}>Boy Hesabi</Text>
            <ChoiceGrid
              label="Islem"
              options={cutRuleOperationOptions}
              value={draft.heightOperation ?? 'SUBTRACT'}
              onSelect={(value) => update('heightOperation', value)}
            />
            <MiniField
              label="Deger"
              placeholder="mm"
              suffix="mm"
              value={heightValueText}
              onChangeText={(value) => {
                setHeightValueText(value);
                setError(null);
              }}
            />
            <ChoiceGrid
              label="Cam Citasi"
              options={glazingBeadOptions}
              value={draft.glazingBeadProfileId ?? 'none'}
              onSelect={(value) => update('glazingBeadProfileId', value === 'none' ? null : value)}
            />
            <MiniField
              label="Not"
              placeholder="Opsiyonel"
              value={draft.note ?? ''}
              onChangeText={(value) => update('note', value)}
            />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <View style={styles.readOnlyPreviewBox}>
              <Text style={styles.compactLabel}>Ornek Hesap</Text>
              <Text style={styles.profileHelpText}>Uretim dogrulamasi yerine gecmez; sadece girdiginiz kuralin nasil okunacagini gosterir.</Text>
            </View>
          </ScrollView>
          <AppButton label="Kaydet" onPress={submit} />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function AccessoryRuleEditorModal({
  visible,
  rule,
  mode,
  onClose,
  onSave,
}: {
  visible: boolean;
  rule: CompanyProductionRule | null;
  mode: 'ACCESSORY' | 'PROCESSING';
  onClose: () => void;
  onSave: (rule: CompanyProductionRule) => void;
}) {
  const [draft, setDraft] = useState<CompanyProductionRule | null>(rule);
  const [quantityText, setQuantityText] = useState(rule?.quantity === null || rule?.quantity === undefined ? '' : String(rule.quantity));
  const [minWidthText, setMinWidthText] = useState(rule?.minWidthMm === null || rule?.minWidthMm === undefined ? '' : String(rule.minWidthMm));
  const [maxWidthText, setMaxWidthText] = useState(rule?.maxWidthMm === null || rule?.maxWidthMm === undefined ? '' : String(rule.maxWidthMm));
  const [minHeightText, setMinHeightText] = useState(rule?.minHeightMm === null || rule?.minHeightMm === undefined ? '' : String(rule.minHeightMm));
  const [maxHeightText, setMaxHeightText] = useState(rule?.maxHeightMm === null || rule?.maxHeightMm === undefined ? '' : String(rule.maxHeightMm));
  const [error, setError] = useState<string | null>(null);

  if (visible && rule && draft?.id !== rule.id) {
    setDraft(rule);
    setQuantityText(rule.quantity === null || rule.quantity === undefined ? '' : String(rule.quantity));
    setMinWidthText(rule.minWidthMm === null || rule.minWidthMm === undefined ? '' : String(rule.minWidthMm));
    setMaxWidthText(rule.maxWidthMm === null || rule.maxWidthMm === undefined ? '' : String(rule.maxWidthMm));
    setMinHeightText(rule.minHeightMm === null || rule.minHeightMm === undefined ? '' : String(rule.minHeightMm));
    setMaxHeightText(rule.maxHeightMm === null || rule.maxHeightMm === undefined ? '' : String(rule.maxHeightMm));
    setError(null);
  }

  if (!draft) {
    return null;
  }

  function update<K extends keyof CompanyProductionRule>(key: K, value: CompanyProductionRule[K]) {
    setDraft((current) => (current ? { ...current, [key]: value } : current));
    setError(null);
  }

  function parseOptionalMm(value: string): number | null {
    if (!value.trim()) {
      return null;
    }

    return parseDecimal(value);
  }

  function submit() {
    if (!draft) {
      return;
    }

    const quantity = draft.quantityCalculationType === 'CUSTOM' ? null : parseDecimal(quantityText);
    const minWidthMm = parseOptionalMm(minWidthText);
    const maxWidthMm = parseOptionalMm(maxWidthText);
    const minHeightMm = parseOptionalMm(minHeightText);
    const maxHeightMm = parseOptionalMm(maxHeightText);
    const accessoryId = draft.accessoryId?.trim();

    if (!accessoryId) {
      setError(mode === 'PROCESSING' ? 'Sarf stok referans kodunu girin.' : 'Aksesuar stok/katalog kodunu girin.');
      return;
    }

    if (
      draft.quantityCalculationType !== 'CUSTOM' &&
      (quantity === null || quantity < 0 || !Number.isFinite(quantity))
    ) {
      setError('Miktar icin 0 veya daha buyuk gecerli bir deger girin.');
      return;
    }

    if (
      [minWidthMm, maxWidthMm, minHeightMm, maxHeightMm].some((value) => value !== null && (!Number.isFinite(value) || value < 0))
    ) {
      setError('Olcu kosullari 0 veya daha buyuk mm degeri olmali.');
      return;
    }

    if (minWidthMm !== null && maxWidthMm !== null && maxWidthMm < minWidthMm) {
      setError('Maksimum genislik minimum genislikten kucuk olamaz.');
      return;
    }

    if (minHeightMm !== null && maxHeightMm !== null && maxHeightMm < minHeightMm) {
      setError('Maksimum yukseklik minimum yukseklikten kucuk olamaz.');
      return;
    }

    onSave({
      ...draft,
      ruleType: mode,
      resultProfileType: null,
      referenceContext: 'OTHER',
      operation: 'SUBTRACT',
      valueMm: 0,
      accessoryTargetContext: mode === 'PROCESSING' ? 'WINDOW' : draft.accessoryTargetContext ?? 'TURN_SASH',
      accessoryOpeningType: mode === 'PROCESSING' ? null : draft.accessoryOpeningType ?? null,
      accessoryId,
      accessoryCategory: mode === 'PROCESSING' ? 'OTHER' : draft.accessoryCategory ?? 'HANDLE',
      accessoryUnit: draft.accessoryUnit ?? 'PIECE',
      quantityCalculationType: draft.quantityCalculationType ?? 'FIXED_PER_TARGET',
      quantity,
      minWidthMm,
      maxWidthMm,
      minHeightMm,
      maxHeightMm,
      updatedAt: new Date().toISOString(),
    });
  }

  const isProcessing = mode === 'PROCESSING';
  const modalTitle = isProcessing ? 'Sarf Kurali' : 'Aksesuar BOM Kurali';
  const introText = isProcessing
    ? 'Silikon, takoz, kopuk, dubel gibi sarflarin imalat basina, kanat basina, kapi basina veya metre basina tuketimini tanimlayin.'
    : 'Secilen profil sisteminde hangi acilim veya kapi icin hangi aksesuarin kac adet kullanilacagini tanimlayin.';
  const codeLabel = isProcessing ? 'Sarf Referans Kodu' : 'Aksesuar / Stok Kodu';
  const codePlaceholder = isProcessing ? 'silicone / wedge / foam / dowel' : 'HND-001';

  return (
    <Modal animationType="slide" transparent visible={visible} onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalBackdrop}>
        <View style={styles.profilePickerSheet}>
          <View style={styles.profilePickerHeader}>
            <Text style={styles.sectionTitle}>{modalTitle}</Text>
            <Pressable accessibilityRole="button" onPress={onClose} style={styles.headerIconButton}>
              <Ionicons name="close" size={20} color={colors.textPrimary} />
            </Pressable>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            nestedScrollEnabled
            showsVerticalScrollIndicator={false}
            style={styles.modalFormScroll}
            contentContainerStyle={styles.modalFormContent}
          >
            <Text style={styles.profileHelpText}>
              {introText}
            </Text>
            {isProcessing ? (
              <View style={styles.readOnlyPreviewBox}>
                <Text style={styles.compactLabel}>Stok Etkisi</Text>
                <Text style={styles.profileHelpText}>
                  Bu kural imalat PDF hazirliginda CONSUMABLE stok ihtiyaci olusturur ve is uretime alininca stoktan dusulur.
                </Text>
              </View>
            ) : (
              <>
                <ChoiceGrid
                  label="Hedef"
                  options={accessoryTargetContextOptions}
                  value={draft.accessoryTargetContext ?? 'TURN_SASH'}
                  onSelect={(value) => update('accessoryTargetContext', value)}
                />
                <ChoiceGrid
                  label="Acilim Tipi"
                  options={accessoryOpeningTypeOptions}
                  value={draft.accessoryOpeningType ?? 'any'}
                  onSelect={(value) => update('accessoryOpeningType', value === 'any' ? null : value)}
                />
              </>
            )}
            <MiniField
              label={codeLabel}
              placeholder={codePlaceholder}
              value={draft.accessoryId ?? ''}
              onChangeText={(value) => update('accessoryId', value)}
            />
            {isProcessing ? (
              <Text style={styles.profileHelpText}>
                Stok kartinda itemType CONSUMABLE ve referenceId bu kodla ayni olmalidir.
              </Text>
            ) : (
              <ChoiceGrid
                label="Kategori"
                options={accessoryCategoryOptions}
                value={draft.accessoryCategory ?? 'HANDLE'}
                onSelect={(value) => update('accessoryCategory', value)}
              />
            )}
            <ChoiceGrid
              label="Birim"
              options={accessoryUnitOptions}
              value={draft.accessoryUnit ?? 'PIECE'}
              onSelect={(value) => update('accessoryUnit', value)}
            />
            <ChoiceGrid
              label="Miktar Hesabi"
              options={accessoryQuantityTypeOptions}
              value={draft.quantityCalculationType ?? 'FIXED_PER_TARGET'}
              onSelect={(value) => update('quantityCalculationType', value)}
            />
            {draft.quantityCalculationType !== 'CUSTOM' ? (
              <MiniField
                label="Miktar"
                placeholder="1"
                value={quantityText}
                onChangeText={(value) => {
                  setQuantityText(value);
                  setError(null);
                }}
              />
            ) : (
              <Text style={styles.blockedText}>CUSTOM seciliyse sistem otomatik miktar uretmez; bu kural uretim PDF'i icin tamamlanmis sayilmaz.</Text>
            )}
            {isProcessing ? null : (
              <>
                <Text style={styles.subsectionTitle}>Olcu Kosullari</Text>
                <Text style={styles.profileHelpText}>Bos birakilan kosul uygulanmaz. Ornek: 1000-1900 arasi ispanyolet secimi.</Text>
                <View style={styles.twoColumnGrid}>
                  <MiniField label="Min Genislik" placeholder="mm" value={minWidthText} onChangeText={setMinWidthText} suffix="mm" />
                  <MiniField label="Max Genislik" placeholder="mm" value={maxWidthText} onChangeText={setMaxWidthText} suffix="mm" />
                </View>
                <View style={styles.twoColumnGrid}>
                  <MiniField label="Min Yukseklik" placeholder="mm" value={minHeightText} onChangeText={setMinHeightText} suffix="mm" />
                  <MiniField label="Max Yukseklik" placeholder="mm" value={maxHeightText} onChangeText={setMaxHeightText} suffix="mm" />
                </View>
              </>
            )}
            <MiniField
              label="Not"
              placeholder="Opsiyonel"
              value={draft.note ?? ''}
              onChangeText={(value) => update('note', value)}
            />
            {error ? <Text style={styles.error}>{error}</Text> : null}
          </ScrollView>
          <AppButton label="Kaydet" onPress={submit} />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function createDraftCutRule(input: {
  companyId: string;
  productionProfileSystemId: string;
  resultProfileType?: ProductionProfileType | undefined;
}): CompanyProductionRule {
  const now = new Date().toISOString();
  const resultProfileType = input.resultProfileType ?? 'SASH';
  return {
    id: `draft-rule-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    companyId: input.companyId,
    productionProfileSystemId: input.productionProfileSystemId,
    ruleType: 'CUT',
    resultProfileType,
    resultProfileId: null,
    sourceProfileId: null,
    targetProfileId: null,
    referenceContext: getDefaultCutRuleReferenceContext(resultProfileType),
    operation: 'SUBTRACT',
    valueMm: 0,
    sourceType: 'MANUAL',
    verificationStatus: 'DRAFT',
    status: 'ACTIVE',
    note: null,
    createdAt: now,
    updatedAt: now,
  };
}

function getDefaultCutRuleProfileType(profileType: ProductionProfileType): ProductionProfileType {
  if (profileType === 'CASE' || profileType === 'SASH' || profileType === 'DOOR_SASH' || profileType === 'MULLION') {
    return profileType;
  }

  return 'SASH';
}

function normalizeCutRuleForProductionEngine(rule: CompanyProductionRule): CompanyProductionRule {
  const resultProfileType = rule.resultProfileType ?? 'SASH';
  return {
    ...rule,
    ruleType: 'CUT',
    resultProfileType,
    resultProfileId: null,
    referenceContext: getDefaultCutRuleReferenceContext(resultProfileType),
    status: rule.status === 'ARCHIVED' ? 'ARCHIVED' : 'ACTIVE',
  };
}

function getDefaultCutRuleReferenceContext(profileType: ProductionProfileType): CutReferenceContext {
  const references: Partial<Record<ProductionProfileType, CutReferenceContext>> = {
    CASE: 'OUTER_DIMENSION',
    SASH: 'SASH',
    DOOR_SASH: 'DOOR_SASH',
    MULLION: 'MULLION',
  };

  return references[profileType] ?? 'OUTER_DIMENSION';
}

function createDemoProductionProfiles(companyId: string): ProductionProfileSystem[] {
  const now = new Date().toISOString();
  const ids = {
    case: 'demo-case-70',
    sash: 'demo-sash-70',
    doorSash: 'demo-door-sash-70',
    mullion: 'demo-mullion-70',
    glazingBead: 'demo-glazing-bead-24',
    reinforcement: 'demo-reinforcement-40',
  };
  const caseProfile = demoProfile({
    id: ids.case,
    companyId,
    now,
    stockCode: 'DEMO-KASA-70',
    displayName: 'Demo 70 Kasa Sistemi',
    profileType: 'CASE',
    compatibilities: [
      demoCompatibility({ companyId, now, sourceProfileId: ids.case, targetProfileId: ids.sash, compatibilityType: 'SASH' }),
      demoCompatibility({ companyId, now, sourceProfileId: ids.case, targetProfileId: ids.doorSash, compatibilityType: 'DOOR_SASH' }),
      demoCompatibility({ companyId, now, sourceProfileId: ids.case, targetProfileId: ids.mullion, compatibilityType: 'MULLION' }),
      demoCompatibility({ companyId, now, sourceProfileId: ids.case, targetProfileId: ids.glazingBead, compatibilityType: 'GLAZING_BEAD' }),
      demoCompatibility({ companyId, now, sourceProfileId: ids.case, targetProfileId: ids.reinforcement, compatibilityType: 'REINFORCEMENT' }),
    ],
    rules: [
      demoCutRule({ companyId, now, productionProfileSystemId: ids.case, resultProfileType: 'CASE', referenceContext: 'OUTER_DIMENSION', valueMm: 60 }),
      demoCutRule({ companyId, now, productionProfileSystemId: ids.case, resultProfileType: 'SASH', referenceContext: 'SASH', valueMm: 120 }),
      demoCutRule({ companyId, now, productionProfileSystemId: ids.case, resultProfileType: 'DOOR_SASH', referenceContext: 'DOOR_SASH', valueMm: 140 }),
      demoCutRule({ companyId, now, productionProfileSystemId: ids.case, resultProfileType: 'MULLION', referenceContext: 'MULLION', valueMm: 80 }),
      demoGlazingRule({ companyId, now, productionProfileSystemId: ids.case, targetContext: 'FIXED_GLAZING_OPENING', valueMm: 100 }),
      demoGlazingRule({ companyId, now, productionProfileSystemId: ids.case, targetContext: 'SASH_INNER_OPENING', valueMm: 150 }),
      demoGlazingRule({ companyId, now, productionProfileSystemId: ids.case, targetContext: 'DOOR_GLAZING_OPENING', valueMm: 170 }),
      demoGlazingRule({ companyId, now, productionProfileSystemId: ids.case, targetContext: 'MULLION_OPENING', valueMm: 120 }),
      demoReinforcementRule({ companyId, now, productionProfileSystemId: ids.case, reinforcementProfileId: ids.reinforcement }),
    ],
  });

  return [
    caseProfile,
    demoProfile({ id: ids.sash, companyId, now, stockCode: 'DEMO-KANAT-70', displayName: 'Demo 70 Kanat', profileType: 'SASH' }),
    demoProfile({ id: ids.doorSash, companyId, now, stockCode: 'DEMO-KAPI-KANAT-70', displayName: 'Demo 70 Kapi Kanadi', profileType: 'DOOR_SASH' }),
    demoProfile({ id: ids.mullion, companyId, now, stockCode: 'DEMO-ORTA-70', displayName: 'Demo 70 Orta Kayit', profileType: 'MULLION' }),
    demoProfile({ id: ids.glazingBead, companyId, now, stockCode: 'DEMO-CITA-24', displayName: 'Demo 24 Cam Citasi', profileType: 'GLAZING_BEAD' }),
    demoProfile({ id: ids.reinforcement, companyId, now, stockCode: 'DEMO-SAC-40', displayName: 'Demo Destek Saci', profileType: 'REINFORCEMENT', materialType: 'STEEL' }),
  ];
}

function demoProfile({
  id,
  companyId,
  now,
  stockCode,
  displayName,
  profileType,
  materialType = 'PVC',
  compatibilities = [],
  rules = [],
}: {
  id: string;
  companyId: string;
  now: string;
  stockCode: string;
  displayName: string;
  profileType: ProductionProfileType;
  materialType?: ProductionProfileSystem['materialType'];
  compatibilities?: CompanyProfileCompatibility[] | undefined;
  rules?: CompanyProductionRule[] | undefined;
}): ProductionProfileSystem {
  return {
    id,
    companyId,
    catalogProfileId: id,
    stockCode,
    manufacturerCode: null,
    displayName,
    brand: 'Demo Marka',
    seriesName: 'Demo 70',
    version: '1.0.0',
    profileType,
    materialType,
    color: 'white',
    status: 'VERIFIED',
    verificationStatus: 'measured',
    sourceReferences: [{ manufacturer: 'Demo', catalogName: 'Atolye test verisi', note: 'Gercek katalog verisi degildir.' }],
    profileCatalog: [],
    frameProfileCode: stockCode,
    sectionImageUrl: null,
    technicalSourceType: 'MANUAL',
    technicalSourceUrl: null,
    technicalSourcePage: null,
    technicalSourceNote: 'Demo/test uretim verisi',
    productionOverrides: {
      weldingAllowanceMethod: 'ADD_TO_CUT',
      weldingAllowanceMm: 4,
      weldingAllowanceScope: 'PER_PIECE_TOTAL',
      sawKerfMm: 3,
      kerfStrategy: 'PER_PIECE_CUT',
      stockLengthMm: 6000,
      trimmingAllowanceMm: 0,
      horizontalCutAngleDeg: 45,
      verticalCutAngleDeg: 45,
    },
    companyProductionRules: rules,
    companyCompatibilities: compatibilities,
    weldingAllowanceMode: 'ADD_TO_CUT_LENGTH',
    technicalValues: demoTechnicalValues(now),
    cuttingRules: [],
    createdAt: now,
    updatedAt: now,
  };
}

function demoTechnicalValues(now: string): ProfileSystemTechnicalValues {
  return {
    stockLengthMm: demoTechnicalValue(6000, 'MM', now),
    horizontalFrameAdjustmentMm: demoTechnicalValue(0, 'MM', now),
    verticalFrameAdjustmentMm: demoTechnicalValue(0, 'MM', now),
    horizontalCutAngleDeg: demoTechnicalValue(45, 'DEGREE', now),
    verticalCutAngleDeg: demoTechnicalValue(45, 'DEGREE', now),
    sawKerfMm: demoTechnicalValue(3, 'MM', now),
    startTrimMm: demoTechnicalValue(0, 'MM', now),
    endTrimMm: demoTechnicalValue(0, 'MM', now),
    weldingAllowanceMmPerEnd: demoTechnicalValue(2, 'MM', now),
    fixedGlassDeductionLeftMm: demoTechnicalValue(50, 'MM', now),
    fixedGlassDeductionRightMm: demoTechnicalValue(50, 'MM', now),
    fixedGlassDeductionTopMm: demoTechnicalValue(50, 'MM', now),
    fixedGlassDeductionBottomMm: demoTechnicalValue(50, 'MM', now),
    glazingBeadHorizontalDeductionMm: demoTechnicalValue(30, 'MM', now),
    glazingBeadVerticalDeductionMm: demoTechnicalValue(30, 'MM', now),
    steelFrameDeductionMm: demoTechnicalValue(100, 'MM', now),
    steelSashDeductionMm: demoTechnicalValue(120, 'MM', now),
    mullionDeductionMm: demoTechnicalValue(80, 'MM', now),
    transomDeductionMm: demoTechnicalValue(80, 'MM', now),
    sectionWidthMm: demoTechnicalValue(70, 'MM', now),
    sectionHeightMm: demoTechnicalValue(70, 'MM', now),
    wallThicknessMm: demoTechnicalValue(2, 'MM', now),
    weightKgPerMeter: demoTechnicalValue(1.6, 'KG_PER_METER', now),
  };
}

function demoTechnicalValue(
  value: number,
  unit: ProfileSystemTechnicalValues['stockLengthMm']['unit'],
  now: string,
): ProfileSystemTechnicalValues['stockLengthMm'] {
  return {
    value,
    unit,
    status: 'VERIFIED',
    source: 'Demo/test verisi',
    note: 'Gercek katalog verisi degildir.',
    verifiedAt: now,
  };
}

function demoCompatibility({
  companyId,
  now,
  sourceProfileId,
  targetProfileId,
  compatibilityType,
}: {
  companyId: string;
  now: string;
  sourceProfileId: string;
  targetProfileId: string;
  compatibilityType: ProductionProfileType;
}): CompanyProfileCompatibility {
  return {
    id: `${sourceProfileId}__${targetProfileId}__${compatibilityType}`,
    companyId,
    productionProfileSystemId: sourceProfileId,
    sourceProfileId,
    targetProfileId,
    compatibilityType,
    sourceType: 'WORKSHOP_VERIFIED',
    verificationStatus: 'VERIFIED',
    status: 'ACTIVE',
    createdAt: now,
    updatedAt: now,
  };
}

function demoCutRule({
  companyId,
  now,
  productionProfileSystemId,
  resultProfileType,
  referenceContext,
  valueMm,
}: {
  companyId: string;
  now: string;
  productionProfileSystemId: string;
  resultProfileType: ProductionProfileType;
  referenceContext: CutReferenceContext;
  valueMm: number;
}): CompanyProductionRule {
  return {
    id: `${productionProfileSystemId}-cut-${resultProfileType}`,
    companyId,
    productionProfileSystemId,
    ruleType: 'CUT',
    resultProfileType,
    resultProfileId: null,
    sourceProfileId: null,
    targetProfileId: null,
    referenceContext,
    operation: 'SUBTRACT',
    valueMm,
    sourceType: 'WORKSHOP_VERIFIED',
    verificationStatus: 'VERIFIED',
    verifiedAt: now,
    status: 'ACTIVE',
    note: 'Demo/test kesim hesabi',
    createdAt: now,
    updatedAt: now,
  };
}

function demoGlazingRule({
  companyId,
  now,
  productionProfileSystemId,
  targetContext,
  valueMm,
}: {
  companyId: string;
  now: string;
  productionProfileSystemId: string;
  targetContext: GlazingContext;
  valueMm: number;
}): CompanyProductionRule {
  return {
    id: `${productionProfileSystemId}-glass-${targetContext}`,
    companyId,
    productionProfileSystemId,
    ruleType: 'GLAZING',
    resultProfileType: 'GLAZING_BEAD',
    resultProfileId: null,
    sourceProfileId: null,
    targetProfileId: null,
    referenceContext: 'GLASS_OPENING',
    operation: 'SUBTRACT',
    valueMm,
    targetContext,
    widthOperation: 'SUBTRACT',
    widthValueMm: valueMm,
    heightOperation: 'SUBTRACT',
    heightValueMm: valueMm,
    glazingBeadProfileId: null,
    sourceType: 'WORKSHOP_VERIFIED',
    verificationStatus: 'VERIFIED',
    verifiedAt: now,
    status: 'ACTIVE',
    note: 'Demo/test cam hesabi',
    createdAt: now,
    updatedAt: now,
  };
}

function demoReinforcementRule({
  companyId,
  now,
  productionProfileSystemId,
  reinforcementProfileId,
}: {
  companyId: string;
  now: string;
  productionProfileSystemId: string;
  reinforcementProfileId: string;
}): CompanyProductionRule {
  return {
    id: `${productionProfileSystemId}-reinforcement`,
    companyId,
    productionProfileSystemId,
    ruleType: 'REINFORCEMENT',
    resultProfileType: null,
    resultProfileId: null,
    sourceProfileId: null,
    targetProfileId: null,
    sourceProfileType: null,
    reinforcementProfileId,
    reinforcementReferenceContext: 'PVC_FINAL_CUT_LENGTH',
    quantityRule: 'ONE_PER_SOURCE_PIECE',
    referenceContext: 'PROFILE_LENGTH',
    operation: 'SUBTRACT',
    valueMm: 40,
    sourceType: 'WORKSHOP_VERIFIED',
    verificationStatus: 'VERIFIED',
    verifiedAt: now,
    status: 'ACTIVE',
    note: 'Demo/test destek saci hesabi',
    createdAt: now,
    updatedAt: now,
  };
}

function createDraftGlazingRule(input: { companyId: string; productionProfileSystemId: string }): CompanyProductionRule {
  const now = new Date().toISOString();
  return {
    id: `draft-rule-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    companyId: input.companyId,
    productionProfileSystemId: input.productionProfileSystemId,
    ruleType: 'GLAZING',
    resultProfileType: 'GLAZING_BEAD',
    resultProfileId: null,
    sourceProfileId: null,
    targetProfileId: null,
    referenceContext: 'GLASS_OPENING',
    operation: 'SUBTRACT',
    valueMm: 0,
    targetContext: 'FIXED_GLAZING_OPENING',
    widthOperation: 'SUBTRACT',
    widthValueMm: null,
    heightOperation: 'SUBTRACT',
    heightValueMm: null,
    glazingBeadProfileId: null,
    sourceType: 'MANUAL',
    verificationStatus: 'DRAFT',
    status: 'ACTIVE',
    note: null,
    createdAt: now,
    updatedAt: now,
  };
}

function createDraftAccessoryRule(input: { companyId: string; productionProfileSystemId: string }): CompanyProductionRule {
  const now = new Date().toISOString();
  return {
    id: `draft-rule-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    companyId: input.companyId,
    productionProfileSystemId: input.productionProfileSystemId,
    ruleType: 'ACCESSORY',
    resultProfileType: null,
    resultProfileId: null,
    sourceProfileId: null,
    targetProfileId: null,
    referenceContext: 'OTHER',
    operation: 'SUBTRACT',
    valueMm: 0,
    accessoryTargetContext: 'TURN_SASH',
    accessoryOpeningType: null,
    accessoryId: '',
    accessoryCategory: 'HANDLE',
    accessoryUnit: 'PIECE',
    quantityCalculationType: 'FIXED_PER_TARGET',
    quantity: 1,
    minWidthMm: null,
    maxWidthMm: null,
    minHeightMm: null,
    maxHeightMm: null,
    sourceType: 'MANUAL',
    verificationStatus: 'DRAFT',
    status: 'ACTIVE',
    note: null,
    createdAt: now,
    updatedAt: now,
  };
}

function createDraftProcessingRule(input: { companyId: string; productionProfileSystemId: string }): CompanyProductionRule {
  const now = new Date().toISOString();
  return {
    id: `draft-rule-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    companyId: input.companyId,
    productionProfileSystemId: input.productionProfileSystemId,
    ruleType: 'PROCESSING',
    resultProfileType: null,
    resultProfileId: null,
    sourceProfileId: null,
    targetProfileId: null,
    referenceContext: 'OTHER',
    operation: 'SUBTRACT',
    valueMm: 0,
    accessoryTargetContext: 'WINDOW',
    accessoryOpeningType: null,
    accessoryId: '',
    accessoryCategory: 'OTHER',
    accessoryUnit: 'PIECE',
    quantityCalculationType: 'FIXED_PER_TARGET',
    quantity: 1,
    minWidthMm: null,
    maxWidthMm: null,
    minHeightMm: null,
    maxHeightMm: null,
    sourceType: 'MANUAL',
    verificationStatus: 'DRAFT',
    status: 'ACTIVE',
    note: null,
    createdAt: now,
    updatedAt: now,
  };
}

function upsertRuleByScope(rules: CompanyProductionRule[], nextRule: CompanyProductionRule): CompanyProductionRule[] {
  const activeDuplicate = rules.find(
    (rule) =>
      rule.status === 'ACTIVE' &&
      rule.ruleType === nextRule.ruleType &&
      getLocalCompanyProductionRuleScope(rule) === getLocalCompanyProductionRuleScope(nextRule),
  );

  if (!activeDuplicate) {
    return [...rules, nextRule];
  }

  return rules.map((rule) =>
    rule.id === activeDuplicate.id
      ? {
          ...nextRule,
          id: activeDuplicate.id,
          createdAt: activeDuplicate.createdAt,
        }
      : rule,
  );
}

function getLocalCompanyProductionRuleScope(rule: CompanyProductionRule): string {
  if (rule.ruleType === 'GLAZING') {
    return [
      rule.companyId,
      rule.productionProfileSystemId,
      rule.ruleType,
      rule.targetContext ?? '',
      rule.resultProfileId ?? '',
      rule.glazingBeadProfileId ?? '',
    ].join('|');
  }

  if (rule.ruleType === 'ACCESSORY') {
    return [
      rule.companyId,
      rule.productionProfileSystemId,
      rule.ruleType,
      rule.accessoryTargetContext ?? '',
      rule.accessoryOpeningType ?? '',
      rule.accessoryId ?? '',
      rule.minWidthMm ?? '',
      rule.maxWidthMm ?? '',
      rule.minHeightMm ?? '',
      rule.maxHeightMm ?? '',
    ].join('|');
  }

  if (rule.ruleType === 'PROCESSING') {
    return [
      rule.companyId,
      rule.productionProfileSystemId,
      rule.ruleType,
      rule.accessoryId ?? '',
      rule.accessoryUnit ?? '',
      rule.quantityCalculationType ?? '',
    ].join('|');
  }

  return [
    rule.companyId,
    rule.productionProfileSystemId,
    rule.ruleType,
    rule.resultProfileType ?? '',
    rule.resultProfileId ?? '',
    rule.referenceContext,
    rule.sourceProfileId ?? '',
    rule.targetProfileId ?? '',
  ].join('|');
}

function buildAccessoryRuleSummary(rule: CompanyProductionRule): string {
  const target = getAccessoryTargetContextLabel(rule.accessoryTargetContext ?? 'OTHER');
  const opening = rule.accessoryOpeningType ? getAccessoryOpeningTypeLabel(rule.accessoryOpeningType) : 'Tum acilimlar';
  const category = getAccessoryCategoryLabel(rule.accessoryCategory ?? 'OTHER');
  const quantityType = getAccessoryQuantityTypeLabel(rule.quantityCalculationType ?? 'CUSTOM');
  const quantity = rule.quantityCalculationType === 'CUSTOM' ? 'ozel' : `${rule.quantity ?? 0} ${getAccessoryUnitLabel(rule.accessoryUnit ?? 'PIECE')}`;
  return `${target} / ${opening} - ${category}: ${quantity} (${quantityType})`;
}

function buildProcessingRuleSummary(rule: CompanyProductionRule): string {
  const quantityType = getAccessoryQuantityTypeLabel(rule.quantityCalculationType ?? 'CUSTOM');
  const quantity = rule.quantityCalculationType === 'CUSTOM'
    ? 'ozel'
    : `${rule.quantity ?? 0} ${getAccessoryUnitLabel(rule.accessoryUnit ?? 'PIECE')}`;
  const name = rule.note?.trim() || rule.accessoryId || 'Sarf';
  return `${name}: ${quantity} (${quantityType})`;
}

function getAccessoryTargetContextLabel(context: AccessoryTargetContext): string {
  return accessoryTargetContextOptions.find((option) => option.value === context)?.label ?? 'Diger';
}

function getAccessoryOpeningTypeLabel(openingType: string): string {
  return accessoryOpeningTypeOptions.find((option) => option.value === openingType)?.label ?? openingType;
}

function getAccessoryCategoryLabel(category: AccessoryCategory): string {
  return accessoryCategoryOptions.find((option) => option.value === category)?.label ?? 'Diger';
}

function getAccessoryUnitLabel(unit: AccessoryUnit): string {
  return accessoryUnitOptions.find((option) => option.value === unit)?.label.toLocaleLowerCase('tr-TR') ?? unit;
}

function getAccessoryQuantityTypeLabel(type: AccessoryQuantityCalculationType): string {
  return accessoryQuantityTypeOptions.find((option) => option.value === type)?.label ?? 'Ozel';
}

function buildGlazingRuleSummary(rule: CompanyProductionRule): string {
  const context = getGlazingScenarioLabel(rule.targetContext ?? 'OTHER');
  const reference = getGlazingReferenceLabel(rule.targetContext ?? 'OTHER');
  const widthOperation = getOperationVerb(rule.widthOperation ?? 'SUBTRACT');
  const heightOperation = getOperationVerb(rule.heightOperation ?? 'SUBTRACT');
  const widthValue = rule.widthValueMm ?? 0;
  const heightValue = rule.heightValueMm ?? 0;

  return `${context} - ${reference} eninden ${widthValue} mm ${widthOperation}, boyundan ${heightValue} mm ${heightOperation}`;
}

function getGlazingScenarioLabel(context: GlazingContext): string {
  return glazingScenarioOptions.find((option) => option.value === context)?.label ?? 'Diger';
}

function getGlazingReferenceLabel(context: GlazingContext): string {
  return glazingScenarioOptions.find((option) => option.value === context)?.referenceLabel ?? 'Diger';
}

function getOperationVerb(operation: CompanyProductionRuleOperation): string {
  return operation === 'ADD' ? 'ekle' : 'cikar';
}

function getGlazingBeadProfileLabel(
  glazingBeadProfileId: string | null | undefined,
  profiles: ProductionProfileSystem[],
): string {
  if (!glazingBeadProfileId) {
    return 'Cam citasi secilmedi';
  }

  const profile = profiles.find((item) => item.id === glazingBeadProfileId);
  if (!profile) {
    return 'Cam citasi: kayit bulunamadi';
  }

  return `Cam citasi: ${[profile.stockCode ?? profile.frameProfileCode, profile.displayName].filter(Boolean).join(' - ')}`;
}

function ProfileAddFormCardV2({
  values,
  profiles,
  selectedProfile,
  isSaving,
  isDirty,
  onChange,
  onBack,
  onSave,
  onAddCompatibility,
  onRemoveCompatibility,
  onSaveCutRule,
  onArchiveCutRule,
  onVerifyCutRule,
  onUnverifyCutRule,
  onSaveGlazingRule,
  onArchiveGlazingRule,
  onVerifyGlazingRule,
  onUnverifyGlazingRule,
  onSaveAccessoryRule,
  onArchiveAccessoryRule,
  onVerifyAccessoryRule,
  onUnverifyAccessoryRule,
  onSaveProcessingRule,
  onArchiveProcessingRule,
  onVerifyProcessingRule,
  onUnverifyProcessingRule,
}: {
  values: ProductionProfileFormValues;
  profiles: ProductionProfileSystem[];
  selectedProfile: ProductionProfileSystem | null;
  isSaving: boolean;
  isDirty: boolean;
  onChange: <K extends keyof ProductionProfileFormValues>(key: K, value: ProductionProfileFormValues[K]) => void;
  onBack: () => void;
  onSave: () => void;
  onAddCompatibility: (profile: ProductionProfileSystem, compatibilityType: ProductionProfileType) => void;
  onRemoveCompatibility: (id: string) => void;
  onSaveCutRule: (rule: CompanyProductionRule) => void;
  onArchiveCutRule: (rule: CompanyProductionRule) => void;
  onVerifyCutRule: (rule: CompanyProductionRule) => void;
  onUnverifyCutRule: (rule: CompanyProductionRule) => void;
  onSaveGlazingRule: (rule: CompanyProductionRule) => void;
  onArchiveGlazingRule: (rule: CompanyProductionRule) => void;
  onVerifyGlazingRule: (rule: CompanyProductionRule) => void;
  onUnverifyGlazingRule: (rule: CompanyProductionRule) => void;
  onSaveAccessoryRule: (rule: CompanyProductionRule) => void;
  onArchiveAccessoryRule: (rule: CompanyProductionRule) => void;
  onVerifyAccessoryRule: (rule: CompanyProductionRule) => void;
  onUnverifyAccessoryRule: (rule: CompanyProductionRule) => void;
  onSaveProcessingRule: (rule: CompanyProductionRule) => void;
  onArchiveProcessingRule: (rule: CompanyProductionRule) => void;
  onVerifyProcessingRule: (rule: CompanyProductionRule) => void;
  onUnverifyProcessingRule: (rule: CompanyProductionRule) => void;
}) {
  return (
    <MobileProfileEditor
      values={values}
      profiles={profiles}
      selectedProfile={selectedProfile}
      isSaving={isSaving}
      isDirty={isDirty}
      onChange={onChange}
      onBack={onBack}
      onSave={onSave}
      onAddCompatibility={onAddCompatibility}
      onRemoveCompatibility={onRemoveCompatibility}
      onSaveCutRule={onSaveCutRule}
      onArchiveCutRule={onArchiveCutRule}
      onVerifyCutRule={onVerifyCutRule}
      onUnverifyCutRule={onUnverifyCutRule}
      onSaveGlazingRule={onSaveGlazingRule}
      onArchiveGlazingRule={onArchiveGlazingRule}
      onVerifyGlazingRule={onVerifyGlazingRule}
      onUnverifyGlazingRule={onUnverifyGlazingRule}
      onSaveAccessoryRule={onSaveAccessoryRule}
      onArchiveAccessoryRule={onArchiveAccessoryRule}
      onVerifyAccessoryRule={onVerifyAccessoryRule}
      onUnverifyAccessoryRule={onUnverifyAccessoryRule}
      onSaveProcessingRule={onSaveProcessingRule}
      onArchiveProcessingRule={onArchiveProcessingRule}
      onVerifyProcessingRule={onVerifyProcessingRule}
      onUnverifyProcessingRule={onUnverifyProcessingRule}
    />
  );

  return (
    <View style={styles.profileAddCard}>
      <View style={styles.profileAddHeader}>
        <Pressable accessibilityRole="button" onPress={() => navigateBackOrReplace()} style={styles.headerIconButton}>
          <Ionicons name="arrow-back" size={20} color={colors.textPrimary} />
        </Pressable>
        <View style={styles.profileAddTitleWrap}>
          <Text style={styles.profileAddTitle}>Profil Ekle</Text>
          <Text style={styles.profileAddSubtitle}>PVC Studio</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          disabled={isSaving}
          onPress={onSave}
          style={[styles.headerSaveButton, isSaving ? styles.disabledButton : null]}
        >
          <Ionicons name="checkmark-circle-outline" size={18} color={colors.primary} />
          <Text style={styles.headerSaveText}>Kaydet</Text>
        </Pressable>
      </View>

      <StepChips
        steps={['Temel Bilgiler', 'Boyut ve Kesit', 'Kesim ve Isleme', 'Uyumluluk', 'Fiyat ve Stok', 'Diger']}
      />

      <ProfileFormSection number={1} title="Temel Bilgiler">
        <MiniField
          label="Stok Kodu"
          placeholder="125673072"
          value={values.stockCode}
          onChangeText={(value) => {
            onChange('stockCode', value);
            onChange('frameProfileCode', value);
          }}
        />
        <MiniField
          label="Profil Adi"
          placeholder="Leg.Art Pervaz Kasa 73 Ant.Gri Cift 1m."
          value={values.displayName}
          onChangeText={(value) => onChange('displayName', value)}
        />
        <MiniField
          label="Üretici Profil Kodu"
          placeholder="Varsa katalogdaki kod"
          value={values.manufacturerCode}
          onChangeText={(value) => onChange('manufacturerCode', value)}
        />
        <View style={styles.threeColumnGrid}>
          <SelectLikeField label="Profil Grubu" value="Kasa Profilleri" />
          <MiniField label="Marka / Sistem" placeholder="Legend Art" value={values.brand} onChangeText={(value) => onChange('brand', value)} />
          <MiniField label="Seri / Sistem Adi" placeholder="Pervaz Kasa 73" value={values.seriesName} onChangeText={(value) => onChange('seriesName', value)} />
        </View>
        <MiniField label="Renk" placeholder="Antrasit Gri" value={values.color} onChangeText={(value) => onChange('color', value)} />
      </ProfileFormSection>

      <ProfileFormSection number={2} title="Teknik Bilgiler">
        <Text style={styles.profileHelpText}>Profilin kesitindeki dis olculer. Bilmiyorsan bos birakabilirsin.</Text>
        <View style={styles.threeColumnGrid}>
          <MiniField label="Kesit A (mm)" placeholder="73" value={values.sectionWidthMm} onChangeText={(value) => onChange('sectionWidthMm', value)} suffix="mm" />
          <MiniField label="Kesit B (mm)" placeholder="73" value={values.sectionHeightMm} onChangeText={(value) => onChange('sectionHeightMm', value)} suffix="mm" />
          <MiniField label="Et Kalinligi (mm)" placeholder="2.0" value={values.wallThicknessMm} onChangeText={(value) => onChange('wallThicknessMm', value)} suffix="mm" />
        </View>
        <Text style={styles.profileHelpText}>Et kalinligi dis duvar icindir. Destek saci icin ayri malzeme kalinligi kullan.</Text>
        <View style={styles.twoColumnGrid}>
          <MiniField label="Profil Agirligi" placeholder="1.586" value={values.weightKgPerMeter} onChangeText={(value) => onChange('weightKgPerMeter', value)} suffix="kg/m" />
          <MiniField label="Malzeme Kalinligi" placeholder="Destek saci icin" value={values.materialThicknessMm} onChangeText={(value) => onChange('materialThicknessMm', value)} suffix="mm" />
        </View>
        <View style={styles.previewRow}>
          <UploadPlaceholder />
          <CrossSectionPreview />
        </View>
      </ProfileFormSection>

      <ProfileFormSection number={3} title="Üretim Ayarları">
        <View style={styles.threeColumnGrid}>
          <MiniField label="Profil Çubuk Boyu" suffix="mm" placeholder="6000" value={values.productionStockLengthMm} onChangeText={(value) => onChange('productionStockLengthMm', value)} />
          <MiniField label="Yatay Kesim Acisi" suffix="derece" placeholder="45" value={values.productionHorizontalCutAngleDeg} onChangeText={(value) => onChange('productionHorizontalCutAngleDeg', value)} />
          <MiniField label="Dikey Kesim Acisi" suffix="derece" placeholder="45" value={values.productionVerticalCutAngleDeg} onChangeText={(value) => onChange('productionVerticalCutAngleDeg', value)} />
        </View>
        <View style={styles.productionModeGrid}>
          <ProductionModeButton
            label="Kesime ekle"
            description="Kaynak payi kesim olcusune eklenir."
            selected={values.weldingAllowanceMethod === 'ADD_TO_CUT'}
            onPress={() => onChange('weldingAllowanceMethod', 'ADD_TO_CUT')}
          />
          <ProductionModeButton
            label="Makine uyguluyor"
            description="Kaynak payini makine uygular."
            selected={values.weldingAllowanceMethod === 'MACHINE_HANDLES'}
            onPress={() => onChange('weldingAllowanceMethod', 'MACHINE_HANDLES')}
          />
          <ProductionModeButton
            label="Uygulanmaz"
            description="Kaynak payi kullanilmaz."
            selected={values.weldingAllowanceMethod === 'NONE'}
            onPress={() => onChange('weldingAllowanceMethod', 'NONE')}
          />
        </View>
        <View style={styles.threeColumnGrid}>
          <MiniField label="Kaynak Payi" suffix="mm" placeholder="3" value={values.productionWeldingAllowanceMm} onChangeText={(value) => onChange('productionWeldingAllowanceMm', value)} />
          <MiniField label="Testerenin Aldigi Pay" suffix="mm" placeholder="3" value={values.productionSawKerfMm} onChangeText={(value) => onChange('productionSawKerfMm', value)} />
          <MiniField label="Kirpma / Temizleme Payi" suffix="mm" placeholder="0.5" value={values.trimmingAllowanceMm} onChangeText={(value) => onChange('trimmingAllowanceMm', value)} />
        </View>
        <Text style={styles.profileHelpText}>
          Bos alanlar bilinmiyor kabul edilir; otomatik 0 yazilmaz. Katalog degerleri firma makine ayarina kopyalanmaz.
        </Text>
      </ProfileFormSection>

      <ProfileFormSection number={4} title="Kullanim ve Uyumluluk">
        <SelectLikeField label="Kullanim Yeri" value="Dis Kasa" />
        <View style={styles.compatibilityRow}>
          <Text style={styles.compatibilityChip}>T-Kasa 73mm</Text>
          <Text style={styles.compatibilityChip}>Kanat 73mm</Text>
          <Text style={styles.addChip}>+ Ekle</Text>
        </View>
        {values.profileType !== 'REINFORCEMENT' ? (
          <View style={styles.twoColumnGrid}>
            <MiniField label="Cam Kalinligi Min" placeholder="24" value={values.glassMinMm} onChangeText={(value) => onChange('glassMinMm', value)} suffix="mm" />
            <MiniField label="Cam Kalinligi Max" placeholder="32" value={values.glassMaxMm} onChangeText={(value) => onChange('glassMaxMm', value)} suffix="mm" />
          </View>
        ) : (
          <Text style={styles.profileHelpText}>Destek saci profillerinde cam kalinligi bilgisi kullanilmaz.</Text>
        )}
      </ProfileFormSection>

      <ProfileFormSection number={5} title="Stok ve Fiyat Bilgileri">
        <View style={styles.twoColumnGrid}>
          <MiniField
            label="Alış Fiyatı"
            placeholder="85.00"
            value={values.profilePurchasePrice}
            onChangeText={(value) => onChange('profilePurchasePrice', value)}
            suffix={values.profilePricingUnit === 'PER_BAR' ? 'TL/çubuk' : 'TL/m'}
          />
          <MiniField
            label="Satış Fiyatı"
            placeholder="120.00"
            value={values.profileSalePrice}
            onChangeText={(value) => onChange('profileSalePrice', value)}
            suffix={values.profilePricingUnit === 'PER_BAR' ? 'TL/çubuk' : 'TL/m'}
          />
        </View>
        <View style={styles.twoColumnGrid}>
          <ModeButton
            label="Metre fiyatı"
            description="TL/m olarak hesaplanır"
            selected={values.profilePricingUnit === 'PER_METER'}
            onPress={() => onChange('profilePricingUnit', 'PER_METER')}
          />
          <ModeButton
            label="Çubuk fiyatı"
            description="Tam boy profil fiyatı"
            selected={values.profilePricingUnit === 'PER_BAR'}
            onPress={() => onChange('profilePricingUnit', 'PER_BAR')}
          />
        </View>
        <View style={styles.twoColumnGrid}>
          <MiniField label="Malzeme Tipi" placeholder="PVC / STEEL / ALUMINUM" value={values.materialType} onChangeText={(value) => onChange('materialType', value.toUpperCase() as ProductionProfileFormValues['materialType'])} />
          <MiniField label="Stok Boyu" placeholder="6000" value={values.stockLengthMm} onChangeText={(value) => onChange('stockLengthMm', value)} suffix="mm" />
        </View>
        <View style={styles.twoColumnGrid}>
          <SelectLikeField label="Stok Durumu" value="Stokta Var" />
        </View>
      </ProfileFormSection>

      <ProfileFormSection number={6} title="Diger Bilgiler">
        <View style={styles.twoColumnGrid}>
          <MiniField label="Renk Secenekleri" placeholder="Antrasit Gri, Beyaz" value={values.color} onChangeText={(value) => onChange('color', value)} />
          <MiniField label="Notlar" placeholder="45/45 kesim. Cift conta uyumlu." value={values.note} onChangeText={(value) => onChange('note', value)} />
        </View>
        <View style={styles.twoColumnGrid}>
          <MiniField label="Kaynak Tipi" placeholder="MANUAL / OFFICIAL_CATALOG" value={values.technicalSourceType} onChangeText={(value) => onChange('technicalSourceType', value.toUpperCase() as ProductionProfileFormValues['technicalSourceType'])} />
          <MiniField label="Kaynak Sayfa" placeholder="12" value={values.technicalSourcePage} onChangeText={(value) => onChange('technicalSourcePage', value)} />
        </View>
        <MiniField label="Kaynak URL" placeholder="Opsiyonel teknik katalog linki" value={values.technicalSourceUrl} onChangeText={(value) => onChange('technicalSourceUrl', value)} />
        <MiniField label="Teknik Not" placeholder="Ölçü kaynağı veya atölye notu" value={values.technicalSourceNote} onChangeText={(value) => onChange('technicalSourceNote', value)} />
        <View style={styles.formStatusRow}>
          <Text style={styles.caption}>Aktif</Text>
          <Text style={styles.draftPill}>Taslak</Text>
        </View>
      </ProfileFormSection>

      <AppButton label="Taslak Profili Kaydet" loading={isSaving} disabled={isSaving} onPress={onSave} />
    </View>
  );
}

function ProfileAddFormCard({
  values,
  isSaving,
  onChange,
  onSave,
}: {
  values: ProductionProfileFormValues;
  isSaving: boolean;
  onChange: <K extends keyof ProductionProfileFormValues>(key: K, value: ProductionProfileFormValues[K]) => void;
  onSave: () => void;
}) {
  return (
    <View style={styles.profileAddCard}>
      <View style={styles.profileAddHeader}>
        <Pressable accessibilityRole="button" onPress={() => navigateBackOrReplace()} style={styles.headerIconButton}>
          <Ionicons name="arrow-back" size={20} color={colors.textPrimary} />
        </Pressable>
        <View style={styles.profileAddTitleWrap}>
          <Text style={styles.profileAddTitle}>Profil Ekle</Text>
          <Text style={styles.profileAddSubtitle}>PVC Studio</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          disabled={isSaving}
          onPress={onSave}
          style={[styles.headerSaveButton, isSaving ? styles.disabledButton : null]}
        >
          <Ionicons name="checkmark-circle-outline" size={18} color={colors.primary} />
          <Text style={styles.headerSaveText}>Kaydet</Text>
        </Pressable>
      </View>

      <StepChips
        steps={[
          'Temel Bilgiler',
          'Boyut ve Kesit',
          'Kesim ve Isleme',
          'Stok',
        ]}
      />

      <ProfileFormSection number={1} title="Temel Bilgiler">
        <Field
          label="Stok Kodu"
          placeholder="125673072"
          value={values.frameProfileCode}
          onChangeText={(value) => onChange('frameProfileCode', value)}
        />
        <Field
          label="Profil Adi"
          placeholder="Leg.Art Pervaz Kasa 73 Ant.Gri Cift 1m."
          value={values.displayName}
          onChangeText={(value) => onChange('displayName', value)}
        />
        <View style={styles.compactGrid}>
          <Field
            label="Marka / Sistem"
            placeholder="Legend Art"
            value={values.brand}
            onChangeText={(value) => onChange('brand', value)}
          />
          <Field
            label="Seri / Sistem Adi"
            placeholder="Pervaz Kasa 73"
            value={values.seriesName}
            onChangeText={(value) => onChange('seriesName', value)}
          />
        </View>
      </ProfileFormSection>

      <ProfileFormSection number={2} title="Boyut ve Kesit Bilgileri">
        <NumberField
          label="Profil stok boyu"
          suffix="mm"
          placeholder="6000"
          value={values.stockLengthMm}
          onChangeText={(value) => onChange('stockLengthMm', value)}
        />
        <Text style={styles.profileHelpText}>
          Kesit genişliği, yüksekliği ve resmi ürün katalog satırlarında tutulacak. Bu ekran önce en hızlı profil
          taslağını oluşturmaya odaklanır.
        </Text>
      </ProfileFormSection>

      <ProfileFormSection number={3} title="Kesim ve Isleme Bilgileri">
        <View style={styles.compactGrid}>
          <NumberField
            label="Yatay Kesim Acisi"
            suffix="derece"
            placeholder="45"
            value={values.horizontalCutAngleDeg}
            onChangeText={(value) => onChange('horizontalCutAngleDeg', value)}
          />
          <NumberField
            label="Dikey Kesim Acisi"
            suffix="derece"
            placeholder="45"
            value={values.verticalCutAngleDeg}
            onChangeText={(value) => onChange('verticalCutAngleDeg', value)}
          />
        </View>
        <View style={styles.compactGrid}>
          <NumberField
            label="Kaynak Payi"
            suffix="mm"
            placeholder="2"
            value={values.weldingAllowanceMmPerEnd}
            onChangeText={(value) => onChange('weldingAllowanceMmPerEnd', value)}
          />
          <NumberField
            label="Testere Payi"
            suffix="mm"
            placeholder="1"
            value={values.sawKerfMm}
            onChangeText={(value) => onChange('sawKerfMm', value)}
          />
        </View>
      </ProfileFormSection>

      <ProfileFormSection number={4} title="Stok ve Not">
        <Field
          label="Not"
          placeholder="45/45 kesim. Cift conta uyumlu."
          value={values.note}
          onChangeText={(value) => onChange('note', value)}
          multiline
        />
        <View style={styles.formStatusRow}>
          <Text style={styles.caption}>Durum</Text>
          <Text style={styles.draftPill}>Taslak</Text>
        </View>
      </ProfileFormSection>

      <AppButton label="Taslak Profili Kaydet" loading={isSaving} disabled={isSaving} onPress={onSave} />
    </View>
  );
}

function StepChips({ steps }: { steps: string[] }) {
  return (
    <View style={styles.stepRow}>
      {steps.map((step, index) => (
        <View key={step} style={styles.stepItem}>
          <View style={[styles.stepCircle, index === 0 ? styles.stepCircleActive : null]}>
            <Text style={[styles.stepNumber, index === 0 ? styles.stepNumberActive : null]}>{index + 1}</Text>
          </View>
          <Text style={styles.stepLabel}>{step}</Text>
        </View>
      ))}
    </View>
  );
}

function ProfileFormSection({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  return (
    <View style={styles.profileFormSection}>
      <View style={styles.profileSectionHeader}>
        <View style={styles.profileSectionNumber}>
          <Text style={styles.profileSectionNumberText}>{number}</Text>
        </View>
        <Text style={styles.profileSectionTitle}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

function SimpleProfileDraftCard({
  values,
  isSaving,
  onChange,
  onSave,
}: {
  values: ProductionProfileFormValues;
  isSaving: boolean;
  onChange: <K extends keyof ProductionProfileFormValues>(key: K, value: ProductionProfileFormValues[K]) => void;
  onSave: () => void;
}) {
  return (
    <View style={styles.simpleDraftCard}>
      <View style={styles.guideHeader}>
        <Ionicons name="create-outline" size={22} color={colors.primary} />
        <Text style={styles.guideTitle}>Basit profil taslağı</Text>
      </View>
      <Text style={styles.caption}>
        Şimdilik sadece bu alanları doldurup kaydet. Teknik kesim değerlerini daha sonra usta ile birlikte
        tamamlayabiliriz.
      </Text>
      <Field
        label="Profil sistemi adı"
        placeholder="Orn: Legend Art 73 Ant.Gri"
        value={values.displayName}
        onChangeText={(value) => onChange('displayName', value)}
      />
      <Field
        label="Marka"
        placeholder="Orn: Legend Art"
        value={values.brand}
        onChangeText={(value) => onChange('brand', value)}
      />
      <Field
        label="Seri ad?"
        placeholder="Orn: Pervaz Kasa 73"
        value={values.seriesName}
        onChangeText={(value) => onChange('seriesName', value)}
      />
      <Field
        label="Ana kasa profil kodu"
        placeholder="Orn: 125673072"
        value={values.frameProfileCode}
        onChangeText={(value) => onChange('frameProfileCode', value)}
      />
      <AppButton label="Taslak Profili Kaydet" loading={isSaving} disabled={isSaving} onPress={onSave} />
    </View>
  );
}

function GuideRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.guideRow}>
      <Text style={styles.guideRowLabel}>{label}</Text>
      <Text style={styles.guideRowValue}>{value}</Text>
    </View>
  );
}

function ProfileCatalogSection({
  items,
  onAdd,
  onRemove,
  onUpdate,
}: {
  items: ProfileCatalogItem[];
  onAdd: () => void;
  onRemove: (id: string) => void;
  onUpdate: <K extends keyof ProfileCatalogItem>(id: string, key: K, value: ProfileCatalogItem[K]) => void;
}) {
  return (
    <Section title="Profil Katalogu">
      <Text style={styles.caption}>
        Ustanin verdigi malzeme listelerini burada taslak olarak girebilirsin. Taslak satirlar kesin uretim
        hesabinda kullanilmaz.
      </Text>
      {items.map((item, index) => (
        <View key={item.id} style={styles.catalogItem}>
          <View style={styles.catalogHeader}>
            <Text style={styles.cutPieceTitle}>Profil satiri {index + 1}</Text>
            <Pressable accessibilityRole="button" onPress={() => onRemove(item.id)} style={styles.removeButton}>
              <Text style={styles.removeButtonText}>Kaldir</Text>
            </Pressable>
          </View>
          <Field label="Profil kodu" value={item.code} onChangeText={(value) => onUpdate(item.id, 'code', value)} />
          <Field label="Profil adi" value={item.name} onChangeText={(value) => onUpdate(item.id, 'name', value)} />
          <Text style={styles.label}>Kategori</Text>
          <View style={styles.categoryGrid}>
            {profileCategoryOptions.map((option) => (
              <Pressable
                key={option.value}
                accessibilityRole="button"
                onPress={() => onUpdate(item.id, 'category', option.value)}
                style={[styles.categoryButton, item.category === option.value ? styles.categoryButtonSelected : null]}
              >
                <Text
                  style={[
                    styles.categoryButtonText,
                    item.category === option.value ? styles.categoryButtonTextSelected : null,
                  ]}
                >
                  {option.label}
                </Text>
              </Pressable>
            ))}
          </View>
          <Field
            label="Not"
            value={item.notes ?? ''}
            onChangeText={(value) => onUpdate(item.id, 'notes', value)}
            multiline
          />
          <Text style={styles.caption}>Durum: Taslak. Dogrulanmadikca uretimde kullanilmaz.</Text>
        </View>
      ))}
      <AppButton label="+ Profil satiri ekle" variant="secondary" onPress={onAdd} />
    </Section>
  );
}

function CuttingRulesSection({
  rules,
  onAdd,
  onRemove,
  onUpdate,
}: {
  rules: ProductionCuttingRule[];
  onAdd: () => void;
  onRemove: (id: string) => void;
  onUpdate: <K extends keyof ProductionCuttingRule>(id: string, key: K, value: ProductionCuttingRule[K]) => void;
}) {
  return (
    <View style={styles.ruleSection}>
      <Text style={styles.subsectionTitle}>Kesim Hesaplari</Text>
      <Text style={styles.caption}>
        Formul serbest yazilmaz. Parca, baz olcu, islem ve teknik deger secilir; boylece hesap izi
        sonradan kontrol edilebilir.
      </Text>
      {rules.map((rule, index) => (
        <View key={rule.id} style={styles.catalogItem}>
          <View style={styles.catalogHeader}>
            <Text style={styles.cutPieceTitle}>Hesap {index + 1}</Text>
            <Pressable accessibilityRole="button" onPress={() => onRemove(rule.id)} style={styles.removeButton}>
              <Text style={styles.removeButtonText}>Kaldir</Text>
            </Pressable>
          </View>
          <Field label="Hesap adi" value={rule.label} onChangeText={(value) => onUpdate(rule.id, 'label', value)} />
          <Text style={styles.label}>Parca</Text>
          <OptionGrid
            selected={rule.component}
            options={cuttingRuleComponentOptions}
            onSelect={(value) => onUpdate(rule.id, 'component', value)}
          />
          <Text style={styles.label}>Baz olcu</Text>
          <OptionGrid
            selected={rule.baseDimension}
            options={cuttingRuleBaseOptions}
            onSelect={(value) => onUpdate(rule.id, 'baseDimension', value)}
          />
          <Text style={styles.label}>Islem</Text>
          <OptionGrid
            selected={rule.operation}
            options={cuttingRuleOperationOptions}
            onSelect={(value) => onUpdate(rule.id, 'operation', value)}
          />
          {rule.operation !== 'NONE' ? (
            <>
              <Text style={styles.label}>Teknik deger</Text>
              <OptionGrid
                selected={rule.technicalValueField ?? ''}
                options={cuttingRuleTechnicalValueOptions}
                onSelect={(value) => onUpdate(rule.id, 'technicalValueField', value)}
              />
            </>
          ) : null}
          <NumberField
            label="Adet"
            suffix="adet"
            value={String(rule.quantity)}
            onChangeText={(value) => {
              const parsed = parseDecimal(value);
              onUpdate(rule.id, 'quantity', parsed && parsed > 0 ? parsed : 1);
            }}
          />
          <Text style={styles.label}>Durum</Text>
          <OptionGrid
            selected={rule.status}
            options={[
              { value: 'DRAFT' as const, label: 'Taslak' },
              { value: 'VERIFIED' as const, label: 'Dogrulanmis' },
            ]}
            onSelect={(value) => onUpdate(rule.id, 'status', value)}
          />
          <Field
            label="Not"
            value={rule.note ?? ''}
            onChangeText={(value) => onUpdate(rule.id, 'note', value)}
            multiline
          />
        </View>
      ))}
      <AppButton label="+ Kesim kurali ekle" variant="secondary" onPress={onAdd} />
    </View>
  );
}

function OptionGrid<T extends string>({
  options,
  selected,
  onSelect,
}: {
  options: { value: T; label: string }[];
  selected: string;
  onSelect: (value: T) => void;
}) {
  return (
    <View style={styles.categoryGrid}>
      {options.map((option) => (
        <Pressable
          key={option.value}
          accessibilityRole="button"
          onPress={() => onSelect(option.value)}
          style={[styles.categoryButton, selected === option.value ? styles.categoryButtonSelected : null]}
        >
          <Text
            style={[
              styles.categoryButtonText,
              selected === option.value ? styles.categoryButtonTextSelected : null,
            ]}
          >
            {option.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

function StatusCard({
  completion,
  isVerified,
  archived,
}: {
  completion: { completed: number; total: number; missingLabels: string[] };
  isVerified: boolean;
  archived: boolean;
}) {
  const title = archived
    ? 'Pasif Profil Sistemi'
    : isVerified
      ? 'Doğrulanmış Profil Sistemi'
      : 'Taslak Profil Sistemi';
  const description = archived
    ? 'Bu profil sistemi yeni üretim hesaplarında kullanılmamalı.'
    : isVerified
      ? 'Bu profil sistemi kesin üretim hesabında kullanılabilir.'
      : 'Bu teknik veriler henüz doğrulanmadı. Kesin üretim hesabında kullanılamaz.';

  return (
    <View style={styles.statusCard}>
      <View style={styles.statusHeader}>
        <Ionicons
          name={isVerified ? 'checkmark-circle-outline' : 'alert-circle-outline'}
          size={24}
          color={isVerified ? colors.success : colors.warning}
        />
        <View style={styles.statusText}>
          <Text style={styles.statusTitle}>{title}</Text>
          <Text style={styles.caption}>{description}</Text>
        </View>
      </View>
      <Text style={styles.completion}>
        Temel kasa verileri: {completion.completed}/{completion.total} tamamland?
      </Text>
      {completion.missingLabels.length > 0 ? (
        <View style={styles.missingList}>
          {completion.missingLabels.slice(0, 4).map((label) => (
            <Text key={label} style={styles.caption}>
              - {label}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      {title ? <Text style={styles.sectionTitle}>{title}</Text> : null}
      {children}
    </View>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  helperText,
  multiline = false,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  helperText?: string;
  multiline?: boolean;
}) {
  const resolvedPlaceholder = placeholder ?? getFieldPlaceholder(label);
  const resolvedHelperText = helperText ?? getFieldHelperText(label);

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {resolvedHelperText ? <Text style={styles.caption}>{resolvedHelperText}</Text> : null}
      <TextInput
        accessibilityLabel={label}
        multiline={multiline}
        onChangeText={onChangeText}
        placeholder={resolvedPlaceholder}
        placeholderTextColor={colors.textSecondary}
        style={[styles.input, multiline ? styles.multilineInput : null]}
        value={value}
      />
    </View>
  );
}

function NumberField({
  label,
  suffix,
  value,
  onChangeText,
  placeholder,
  helperText,
}: {
  label: string;
  suffix: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  helperText?: string;
}) {
  const resolvedPlaceholder = placeholder ?? getFieldPlaceholder(label);
  const resolvedHelperText = helperText ?? getFieldHelperText(label);

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {resolvedHelperText ? <Text style={styles.caption}>{resolvedHelperText}</Text> : null}
      <View style={styles.numberRow}>
        <TextInput
          accessibilityLabel={label}
          keyboardType="numeric"
          onChangeText={onChangeText}
          placeholder={resolvedPlaceholder}
          placeholderTextColor={colors.textSecondary}
          style={[styles.input, styles.numberInput]}
          value={value}
        />
        <Text style={styles.suffix}>{suffix}</Text>
      </View>
    </View>
  );
}

function AdjustmentField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: { operation: AdjustmentOperation; valueMm: string };
  onChange: (value: { operation: AdjustmentOperation; valueMm: string }) => void;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.segmented}>
        {(['ADD', 'SUBTRACT', 'NONE'] as const).map((operation) => (
          <Pressable
            key={operation}
            accessibilityRole="button"
            onPress={() => onChange({ operation, valueMm: operation === 'NONE' ? '' : value.valueMm })}
            style={[styles.segment, value.operation === operation ? styles.segmentSelected : null]}
          >
            <Text style={[styles.segmentText, value.operation === operation ? styles.segmentTextSelected : null]}>
              {operationLabel(operation)}
            </Text>
          </Pressable>
        ))}
      </View>
      {value.operation !== 'NONE' ? (
        <View style={styles.numberRow}>
          <TextInput
            accessibilityLabel={label}
            keyboardType="numeric"
            onChangeText={(text) => onChange({ ...value, valueMm: text })}
            style={[styles.input, styles.numberInput]}
            value={value.valueMm}
          />
          <Text style={styles.suffix}>mm</Text>
        </View>
      ) : null}
    </View>
  );
}

function ModeButton({
  label,
  description,
  selected,
  onPress,
}: {
  label: string;
  description: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.modeButton, selected ? styles.modeButtonSelected : null]}
    >
      <Text style={[styles.modeTitle, selected ? styles.modeTitleSelected : null]}>{label}</Text>
      <Text style={[styles.caption, selected ? styles.modeCaptionSelected : null]}>{description}</Text>
    </Pressable>
  );
}

function operationLabel(operation: AdjustmentOperation): string {
  if (operation === 'ADD') {
    return 'Ekle';
  }

  if (operation === 'SUBTRACT') {
    return 'D??';
  }

  return 'Yok';
}

function getFieldPlaceholder(label: string): string | undefined {
  if (label.includes('Profil sistemi')) {
    return 'Orn: Legend Art 73 Ant.Gri';
  }

  if (label === 'Marka') {
    return 'Orn: Legend Art';
  }

  if (label.includes('Seri')) {
    return 'Orn: Pervaz Kasa 73';
  }

  if (label.includes('Ana kasa')) {
    return 'Orn: 125673072';
  }

  if (label.includes('Kanat')) {
    return 'Varsa kanat stok kodu';
  }

  if (label.includes('Orta')) {
    return 'Varsa orta kayit kodu';
  }

  if (label.includes('Cam citasi') || label.includes('Cam Çıtası')) {
    return 'Varsa cam citasi kodu/degeri';
  }

  if (label.includes('Profil stok boyu')) {
    return 'Orn: 6000';
  }

  if (label.includes('Kaynak uretici')) {
    return 'Orn: Legend Art / uretici adi';
  }

  if (label.includes('Katalog')) {
    return 'Orn: ustanin verdigi kesim listesi';
  }

  if (label.includes('Sayfa')) {
    return 'Orn: 1';
  }

  return undefined;
}

function getFieldHelperText(label: string): string | undefined {
  if (label.includes('Profil sistemi')) {
    return 'Bu sadece uygulamada gorunecek ad. Hesap formulu degil.';
  }

  if (label.includes('Ana kasa')) {
    return 'Kesim listesindeki Stok Kodu kolonunu buraya yaz.';
  }

  if (label.includes('Profil stok boyu')) {
    return 'Profil cubugunun ham boyu. Emin degilsen ustadan netlestir.';
  }

  return undefined;
}

const styles = StyleSheet.create({
  keyboard: {
    flex: 1,
  },
  form: {
    gap: spacing.md,
    paddingBottom: 160,
  },
  calculationCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: spacing.md,
    padding: spacing.md,
  },
  calculationHeader: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: spacing.md,
    justifyContent: 'space-between',
  },
  calculationTitleWrap: {
    flex: 1,
    gap: 2,
  },
  dimensionGrid: {
    gap: spacing.sm,
  },
  calculationError: {
    backgroundColor: '#FFF4F2',
    borderColor: '#F3C9C3',
    borderRadius: radius.sm,
    borderWidth: 1,
    gap: spacing.xs,
    padding: spacing.md,
  },
  errorTitle: {
    ...typography.body,
    color: colors.error,
    fontWeight: '800',
  },
  calculationResult: {
    gap: spacing.sm,
  },
  resultTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  cutPiece: {
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    gap: spacing.xs,
    padding: spacing.md,
  },
  recipeReady: {
    borderColor: colors.success,
  },
  recipeBlocked: {
    borderColor: colors.warning,
  },
  cutPieceHeader: {
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'space-between',
  },
  cutPieceTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  cutPieceValue: {
    ...typography.body,
    color: colors.primary,
    fontWeight: '800',
    textAlign: 'right',
  },
  traceList: {
    gap: 4,
    marginTop: spacing.xs,
  },
  traceRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'space-between',
  },
  traceLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    flex: 1,
  },
  traceValue: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '700',
    textAlign: 'right',
  },
  readyText: {
    ...typography.caption,
    color: colors.success,
    fontWeight: '800',
    textAlign: 'right',
  },
  blockedText: {
    ...typography.caption,
    color: colors.warning,
    fontWeight: '800',
    textAlign: 'right',
  },
  snapshotText: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  profileList: {
    gap: spacing.sm,
  },
  profileListCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: spacing.md,
    padding: spacing.md,
  },
  profileListHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
  },
  profileListTitle: {
    ...typography.body,
    color: colors.textPrimary,
    flex: 1,
    fontSize: 18,
    fontWeight: '900',
    textAlign: 'center',
  },
  listAddButton: {
    alignItems: 'center',
    height: controlSizes.small,
    justifyContent: 'center',
    width: 38,
  },
  profileSearchRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
  },
  profileSearchBox: {
    alignItems: 'center',
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    flex: 1,
    flexDirection: 'row',
    gap: spacing.xs,
    minHeight: controlSizes.medium,
    paddingHorizontal: spacing.sm,
  },
  profileSearchInput: {
    ...typography.body,
    color: colors.textPrimary,
    flex: 1,
    minHeight: controlSizes.medium,
  },
  filterButton: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    height: controlSizes.medium,
    justifyContent: 'center',
    width: 44,
  },
  profileRowsCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    overflow: 'hidden',
  },
  emptyListText: {
    ...typography.body,
    color: colors.textSecondary,
    padding: spacing.md,
    textAlign: 'center',
  },
  profileListRow: {
    alignItems: 'center',
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    minHeight: 104,
    padding: spacing.md,
  },
  profileListRowSelected: {
    backgroundColor: '#F2F9F7',
  },
  profileListRowLast: {
    borderBottomWidth: 0,
  },
  crossSectionThumb: {
    alignItems: 'center',
    height: 62,
    justifyContent: 'center',
    width: 62,
  },
  profileListInfo: {
    flex: 1,
    gap: 2,
  },
  profileCodeText: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '900',
  },
  profileListName: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  profileMetaText: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  profileRowRight: {
    alignItems: 'flex-end',
    gap: spacing.sm,
  },
  statusPill: {
    ...typography.caption,
    borderRadius: radius.sm,
    fontWeight: '900',
    overflow: 'hidden',
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
  },
  activePill: {
    backgroundColor: '#E6F4EA',
    color: colors.success,
  },
  passivePill: {
    backgroundColor: '#FFF4E5',
    color: colors.warning,
  },
  emptyProfileCard: {
    alignItems: 'flex-start',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: spacing.sm,
    padding: spacing.md,
  },
  emptyProfileText: {
    gap: 4,
  },
  profileHelpRow: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: controlSizes.medium,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  profileHelpLabel: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  profileHelpIcon: {
    alignItems: 'center',
    borderRadius: radius.full,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  profileGuideSheet: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    gap: spacing.md,
    maxHeight: '82%',
    padding: spacing.md,
    width: '92%',
  },
  guideCard: {
    backgroundColor: '#F7FBFA',
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: spacing.sm,
    padding: spacing.md,
  },
  simpleDraftCard: {
    backgroundColor: colors.surface,
    borderColor: colors.primary,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: spacing.sm,
    padding: spacing.md,
  },
  profileAddCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: spacing.md,
    padding: spacing.md,
  },
  profileAddHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
  },
  headerIconButton: {
    alignItems: 'center',
    height: controlSizes.small,
    justifyContent: 'center',
    width: 38,
  },
  profileAddTitleWrap: {
    alignItems: 'center',
    flex: 1,
    gap: 2,
  },
  profileAddTitle: {
    ...typography.heading,
    color: colors.textPrimary,
    fontSize: 20,
    lineHeight: 26,
  },
  profileAddSubtitle: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '700',
  },
  headerSaveButton: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
    minHeight: controlSizes.small,
    paddingHorizontal: spacing.xs,
  },
  headerSaveText: {
    ...typography.body,
    color: colors.primary,
    fontWeight: '800',
  },
  disabledButton: {
    opacity: 0.55,
  },
  stepRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    justifyContent: 'space-between',
  },
  stepItem: {
    alignItems: 'center',
    flex: 1,
    gap: 4,
  },
  stepCircle: {
    alignItems: 'center',
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: 14,
    borderWidth: 1,
    height: 28,
    justifyContent: 'center',
    width: 28,
  },
  stepCircleActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  stepNumber: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '800',
  },
  stepNumberActive: {
    color: colors.surface,
  },
  stepLabel: {
    ...typography.caption,
    color: colors.textPrimary,
    fontSize: 10,
    fontWeight: '700',
    lineHeight: 13,
    textAlign: 'center',
  },
  profileFormSection: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: spacing.sm,
    padding: spacing.md,
  },
  profileSectionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
  },
  profileSectionNumber: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: 16,
    height: 32,
    justifyContent: 'center',
    width: 32,
  },
  profileSectionNumberText: {
    ...typography.body,
    color: colors.surface,
    fontWeight: '900',
  },
  profileSectionTitle: {
    ...typography.body,
    color: colors.textPrimary,
    flex: 1,
    fontWeight: '900',
  },
  compactGrid: {
    gap: spacing.sm,
  },
  profileHelpText: {
    ...typography.caption,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  threeColumnGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  twoColumnGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  miniField: {
    flexGrow: 1,
    flexShrink: 1,
    gap: spacing.xs,
    minWidth: 92,
  },
  productionModeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  productionModeButton: {
    flexGrow: 1,
    flexShrink: 1,
    gap: 3,
    minWidth: 92,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    padding: spacing.sm,
  },
  productionModeButtonSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.background,
  },
  productionModeButtonText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  productionModeButtonTextSelected: {
    color: colors.primary,
  },
  productionModeButtonDescription: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  compactLabel: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  miniInputWrap: {
    alignItems: 'center',
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    flexDirection: 'row',
    minHeight: controlSizes.medium,
    paddingHorizontal: spacing.sm,
  },
  miniInput: {
    ...typography.body,
    color: colors.textPrimary,
    flex: 1,
    minHeight: controlSizes.medium,
    padding: 0,
  },
  miniSuffix: {
    ...typography.caption,
    color: colors.textSecondary,
    marginLeft: spacing.xs,
  },
  selectFieldWrap: {
    flexGrow: 1,
    flexShrink: 1,
    gap: spacing.xs,
    minWidth: 104,
  },
  selectLikeField: {
    alignItems: 'center',
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.xs,
    minHeight: controlSizes.medium,
    paddingHorizontal: spacing.sm,
  },
  selectLikeText: {
    ...typography.body,
    color: colors.textPrimary,
    flex: 1,
    fontWeight: '700',
  },
  previewRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  uploadBox: {
    alignItems: 'center',
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderStyle: 'dashed',
    borderWidth: 1,
    gap: spacing.xs,
    justifyContent: 'center',
    minHeight: 132,
    minWidth: 132,
    padding: spacing.md,
  },
  uploadText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '800',
    textAlign: 'center',
  },
  uploadCaption: {
    ...typography.caption,
    color: colors.textSecondary,
    fontSize: 10,
    textAlign: 'center',
  },
  crossSectionPreview: {
    alignItems: 'center',
    flexGrow: 1,
    justifyContent: 'center',
    minHeight: 150,
    minWidth: 190,
  },
  compatibilityRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  compatibilityChip: {
    ...typography.caption,
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    color: colors.textPrimary,
    fontWeight: '800',
    overflow: 'hidden',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  addChip: {
    ...typography.caption,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    color: colors.primary,
    fontWeight: '900',
    overflow: 'hidden',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  formStatusRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  draftPill: {
    ...typography.caption,
    backgroundColor: '#FFF4E5',
    borderRadius: radius.sm,
    color: colors.warning,
    fontWeight: '900',
    overflow: 'hidden',
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  guideHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.xs,
  },
  guideTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  guideRows: {
    gap: spacing.xs,
  },
  guideRow: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    gap: 2,
    padding: spacing.sm,
  },
  guideRowLabel: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '800',
  },
  guideRowValue: {
    ...typography.caption,
    color: colors.textPrimary,
  },
  profileRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.md,
  },
  profileInfo: {
    flex: 1,
    gap: 2,
  },
  profileTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  catalogItem: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: spacing.sm,
    padding: spacing.md,
  },
  ruleSection: {
    gap: spacing.sm,
  },
  catalogHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.md,
    justifyContent: 'space-between',
  },
  removeButton: {
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  removeButtonText: {
    ...typography.caption,
    color: colors.error,
    fontWeight: '800',
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  categoryButton: {
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    minHeight: controlSizes.small,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  categoryButtonSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  categoryButtonText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  categoryButtonTextSelected: {
    color: colors.surface,
  },
  examplesCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: spacing.sm,
    padding: spacing.md,
  },
  exampleGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  exampleButton: {
    alignItems: 'center',
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.xs,
    minHeight: controlSizes.small,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  exampleText: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '800',
  },
  selectedCard: {
    borderColor: colors.primary,
  },
  badge: {
    ...typography.caption,
    borderRadius: radius.sm,
    overflow: 'hidden',
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  verifiedBadge: {
    backgroundColor: '#E6F4EA',
    color: colors.success,
  },
  draftBadge: {
    backgroundColor: '#FFF4E5',
    color: colors.warning,
  },
  statusCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: spacing.sm,
    padding: spacing.md,
  },
  statusHeader: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: spacing.sm,
  },
  statusText: {
    flex: 1,
    gap: 2,
  },
  statusTitle: {
    ...typography.heading,
    color: colors.textPrimary,
    fontSize: 18,
    lineHeight: 24,
  },
  completion: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  missingList: {
    gap: 2,
  },
  verifyRow: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.md,
  },
  verifyText: {
    flex: 1,
    gap: 2,
  },
  section: {
    gap: spacing.sm,
  },
  sectionTitle: {
    ...typography.heading,
    color: colors.textPrimary,
    fontSize: 18,
    lineHeight: 24,
  },
  subsectionTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '800',
    marginTop: spacing.xs,
  },
  field: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: spacing.xs,
    padding: spacing.md,
  },
  label: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  caption: {
    ...typography.caption,
    color: colors.textSecondary,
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
  multilineInput: {
    minHeight: 78,
    paddingTop: spacing.sm,
    textAlignVertical: 'top',
  },
  numberRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
  },
  numberInput: {
    flex: 1,
  },
  suffix: {
    ...typography.caption,
    color: colors.textSecondary,
    width: 58,
  },
  modeGrid: {
    gap: spacing.sm,
  },
  modeButton: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: 2,
    padding: spacing.md,
  },
  modeButtonSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  modeTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  modeTitleSelected: {
    color: colors.surface,
  },
  modeCaptionSelected: {
    color: colors.surface,
  },
  pressed: {
    opacity: 0.86,
  },
  accordionHeader: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: spacing.md,
  },
  segmented: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  segment: {
    alignItems: 'center',
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    flex: 1,
    minHeight: controlSizes.small,
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
  segmentSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  segmentText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  segmentTextSelected: {
    color: colors.surface,
  },
  success: {
    ...typography.caption,
    color: colors.success,
  },
  error: {
    ...typography.caption,
    color: colors.error,
  },
  mobileEditor: {
    gap: spacing.md,
  },
  mobileEditorHeader: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    padding: spacing.sm,
  },
  mobileEditorTitleWrap: {
    flex: 1,
    gap: 2,
  },
  profileStepTabs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  profileStepTab: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.full,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: controlSizes.small,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  profileStepTabSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  profileStepTabText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  profileStepTabTextSelected: {
    color: colors.surface,
  },
  mobileAccordion: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    overflow: 'hidden',
  },
  mobileAccordionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: spacing.md,
  },
  mobileAccordionTitleWrap: {
    flex: 1,
    gap: 2,
  },
  mobileAccordionTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '900',
  },
  mobileAccordionBody: {
    borderTopColor: colors.border,
    borderTopWidth: 1,
    gap: spacing.sm,
    padding: spacing.md,
  },
  optionBlock: {
    gap: spacing.xs,
  },
  optionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  optionPill: {
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    minHeight: controlSizes.small,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  optionPillSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  optionPillText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  optionPillTextSelected: {
    color: colors.surface,
  },
  quickOptionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  quickOption: {
    alignItems: 'center',
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: controlSizes.medium,
    paddingHorizontal: spacing.md,
  },
  quickOptionSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  quickOptionText: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  quickOptionTextSelected: {
    color: colors.surface,
  },
  infoLine: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: spacing.xs,
  },
  readinessBox: {
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    gap: spacing.xs,
    padding: spacing.sm,
  },
  compatibilityBlock: {
    gap: spacing.xs,
  },
  compatibilityBlockHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  addSmallButton: {
    alignItems: 'center',
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  addSmallButtonText: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '900',
  },
  compatibilityChipList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  selectedCompatibilityChip: {
    alignItems: 'center',
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  selectedCompatibilityText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '800',
    maxWidth: 220,
  },
  readOnlyPreviewBox: {
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    gap: spacing.xs,
    padding: spacing.sm,
  },
  reinforcementStatusBox: {
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    gap: spacing.xs,
    padding: spacing.sm,
  },
  ruleList: {
    gap: spacing.xs,
  },
  ruleRow: {
    alignItems: 'center',
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    padding: spacing.sm,
  },
  ruleInfo: {
    flex: 1,
    gap: 2,
  },
  ruleActionButton: {
    alignItems: 'center',
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: controlSizes.small,
    paddingHorizontal: spacing.sm,
  },
  ruleActionText: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '900',
  },
  ruleTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  addRuleButton: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    flexDirection: 'row',
    gap: spacing.xs,
    justifyContent: 'center',
    minHeight: controlSizes.medium,
    paddingHorizontal: spacing.md,
  },
  addRuleButtonText: {
    ...typography.body,
    color: colors.surface,
    fontWeight: '900',
  },
  modalBackdrop: {
    backgroundColor: 'rgba(15, 23, 42, 0.35)',
    flex: 1,
    justifyContent: 'flex-end',
  },
  profilePickerSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    gap: spacing.sm,
    maxHeight: '90%',
    padding: spacing.md,
  },
  modalFormScroll: {
    flexShrink: 1,
  },
  modalFormContent: {
    gap: spacing.sm,
    paddingBottom: spacing.md,
  },
  profilePickerHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  profilePickerList: {
    maxHeight: 420,
  },
  profilePickerRow: {
    alignItems: 'center',
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  profilePickerInfo: {
    flex: 1,
    gap: 2,
  },
});
