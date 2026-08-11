/* eslint-disable react/no-unescaped-entities */
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { ReactNode, useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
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
import { calculateFixedGlassProduction } from '../../../domain/production-calculation/productionFrameCalculator';
import {
  CalculationTraceItem,
  FixedGlassPiece,
  FrameCutPiece,
  ProfileCatalogItem,
  ProfileCategory,
  ProductionCuttingRule,
  ProductionCalculationResult,
  ProductionRecipeReadiness,
  ProductionProfileSystem,
  ProfileSystemTechnicalValues,
} from '../../../domain/production-calculation/types';
import {
  listProductionProfileSystemsFromCloud,
  saveProductionProfileSystemToCloud,
} from '../../../services/firebase/productionProfileSystemCloudService';
import { logger } from '../../../services/logger';
import { colors, radius, spacing, typography } from '../../../theme';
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

const newProfileSystemId = () => `profile-system-${Date.now()}`;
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

export function ProductionProfileSettingsScreen() {
  const [profiles, setProfiles] = useState<ProductionProfileSystem[]>([]);
  const [selectedProfile, setSelectedProfile] = useState<ProductionProfileSystem | null>(null);
  const [values, setValues] = useState<ProductionProfileFormValues>(emptyProductionProfileFormValues);
  const [companyId, setCompanyId] = useState('local-company');
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);
  const [showExpertFields, setShowExpertFields] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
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
          const normalizedCompanyId = profile.companyId.trim() || 'local-company';
          const savedProfiles = await listProductionProfileSystemsFromCloud(normalizedCompanyId);
          const firstProfile = savedProfiles[0] ?? null;

          if (isActive) {
            setCompanyId(normalizedCompanyId);
            setProfiles(savedProfiles);
            setSelectedProfile(firstProfile);
            setValues(firstProfile ? toProductionProfileFormValues(firstProfile) : emptyProductionProfileFormValues);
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
    }, []),
  );

  function selectProfile(profile: ProductionProfileSystem) {
    setSelectedProfile(profile);
    setValues(toProductionProfileFormValues(profile));
    setCalculationResult(null);
    setMessage(null);
    setError(null);
  }

  function startNewProfile() {
    setSelectedProfile(null);
    setValues(emptyProductionProfileFormValues);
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
      label: 'Yeni kesim kurali',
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
    const now = new Date().toISOString();
    const id = selectedProfile?.id ?? newProfileSystemId();
    const parsed = toProductionProfileSystem(values, companyId, id, selectedProfile, now);

    if (!parsed) {
      setError('Zorunlu alanları ve sayısal teknik değerleri kontrol edin. Negatif değer kaydedilmez.');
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

      const nextProfiles = await listProductionProfileSystemsFromCloud(companyId);
      setProfiles(nextProfiles);
      setSelectedProfile(saved);
      setValues(toProductionProfileFormValues(saved));
      setMessage(
        downgradeWarning
          ? 'Doğrulanmış teknik verileri değiştirdiniz. Yeni sürümleme hazır olmadığı için profil tekrar taslak durumuna alındı.'
          : saved.status === 'VERIFIED'
            ? 'Profil sistemi doğrulanmış olarak kaydedildi.'
            : 'Profil sistemi taslak olarak kaydedildi.',
      );
    } catch (saveError) {
      logger.error('Production profile settings save failed', saveError);
      setError('Profil sistemi kaydedilemedi.');
    } finally {
      setIsSaving(false);
    }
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
          {profiles.length === 0 ? <EmptyProfileState onCreate={startNewProfile} /> : null}
          {message ? <Text style={styles.success}>{message}</Text> : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <ProfileAddFormCardV2
            values={values}
            isSaving={isSaving}
            onChange={updateValue}
            onSave={() => void save()}
          />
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

          <Section title="Kaynak ve Dogrulama">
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

          <Section title="Kaynak Payı">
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
      <Text style={styles.caption}>Cam alanı: {glass.areaSquareMeters} m²</Text>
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
        <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.headerIconButton}>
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
                  {profile.seriesName} · v{profile.version}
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

function ProfileAddFormCardV2({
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
        <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.headerIconButton}>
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
        <MiniField label="Stok Kodu" placeholder="125673072" value={values.frameProfileCode} onChangeText={(value) => onChange('frameProfileCode', value)} />
        <MiniField
          label="Profil Adi"
          placeholder="Leg.Art Pervaz Kasa 73 Ant.Gri Cift 1m."
          value={values.displayName}
          onChangeText={(value) => onChange('displayName', value)}
        />
        <View style={styles.threeColumnGrid}>
          <SelectLikeField label="Profil Grubu" value="Kasa Profilleri" />
          <MiniField label="Marka / Sistem" placeholder="Legend Art" value={values.brand} onChangeText={(value) => onChange('brand', value)} />
          <MiniField label="Seri / Sistem Adi" placeholder="Pervaz Kasa 73" value={values.seriesName} onChangeText={(value) => onChange('seriesName', value)} />
        </View>
        <SelectLikeField label="Renk" value="Antrasit Gri" />
      </ProfileFormSection>

      <ProfileFormSection number={2} title="Boyut ve Kesit Bilgileri">
        <View style={styles.threeColumnGrid}>
          <MiniField label="Genislik (mm)" placeholder="73" value="" onChangeText={() => undefined} suffix="mm" />
          <MiniField label="Yukseklik (mm)" placeholder="73" value="" onChangeText={() => undefined} suffix="mm" />
          <MiniField label="Et Kalinligi (mm)" placeholder="2.0" value="" onChangeText={() => undefined} suffix="mm" />
        </View>
        <MiniField label="Stok Boyu" suffix="mm" placeholder="6000" value={values.stockLengthMm} onChangeText={(value) => onChange('stockLengthMm', value)} />
        <View style={styles.previewRow}>
          <UploadPlaceholder />
          <CrossSectionPreview />
        </View>
      </ProfileFormSection>

      <ProfileFormSection number={3} title="Kesim ve Isleme Bilgileri">
        <View style={styles.threeColumnGrid}>
          <MiniField label="Yatay Kesim Acisi" suffix="derece" placeholder="45" value={values.horizontalCutAngleDeg} onChangeText={(value) => onChange('horizontalCutAngleDeg', value)} />
          <MiniField label="Dikey Kesim Acisi" suffix="derece" placeholder="45" value={values.verticalCutAngleDeg} onChangeText={(value) => onChange('verticalCutAngleDeg', value)} />
          <SelectLikeField label="Kaynak Payi Yontemi" value="Kesime Ekle" />
        </View>
        <View style={styles.threeColumnGrid}>
          <MiniField label="Kaynak Payi" suffix="mm" placeholder="2" value={values.weldingAllowanceMmPerEnd} onChangeText={(value) => onChange('weldingAllowanceMmPerEnd', value)} />
          <MiniField label="Testere Payi" suffix="mm" placeholder="1" value={values.sawKerfMm} onChangeText={(value) => onChange('sawKerfMm', value)} />
          <MiniField
            label="Kirpma Payi"
            suffix="mm"
            placeholder="0.5"
            value={values.startTrimMm}
            onChangeText={(value) => {
              onChange('startTrimMm', value);
              onChange('endTrimMm', value);
            }}
          />
        </View>
      </ProfileFormSection>

      <ProfileFormSection number={4} title="Kullanim ve Uyumluluk">
        <SelectLikeField label="Kullanim Yeri" value="Dis Kasa" />
        <View style={styles.compatibilityRow}>
          <Text style={styles.compatibilityChip}>T-Kasa 73mm</Text>
          <Text style={styles.compatibilityChip}>Kanat 73mm</Text>
          <Text style={styles.addChip}>+ Ekle</Text>
        </View>
        <View style={styles.twoColumnGrid}>
          <MiniField label="Cam Kalinligi Min" placeholder="24" value={values.fixedGlassDeductionLeftMm} onChangeText={(value) => onChange('fixedGlassDeductionLeftMm', value)} suffix="mm" />
          <MiniField label="Cam Kalinligi Max" placeholder="32" value={values.fixedGlassDeductionRightMm} onChangeText={(value) => onChange('fixedGlassDeductionRightMm', value)} suffix="mm" />
        </View>
      </ProfileFormSection>

      <ProfileFormSection number={5} title="Stok ve Fiyat Bilgileri">
        <View style={styles.twoColumnGrid}>
          <MiniField label="Birim Fiyat" placeholder="85.00" value="" onChangeText={() => undefined} suffix="TL/m" />
          <MiniField label="Birim Agirlik" placeholder="1.586" value="" onChangeText={() => undefined} suffix="kg/m" />
        </View>
        <View style={styles.twoColumnGrid}>
          <SelectLikeField label="Stok Durumu" value="Stokta Var" />
          <MiniField label="Stok Boyu" placeholder="6.00" value={values.stockLengthMm} onChangeText={(value) => onChange('stockLengthMm', value)} suffix="mm" />
        </View>
      </ProfileFormSection>

      <ProfileFormSection number={6} title="Diger Bilgiler">
        <View style={styles.twoColumnGrid}>
          <SelectLikeField label="Renk Secenekleri" value="Antrasit Gri" />
          <MiniField label="Notlar" placeholder="45/45 kesim. Cift conta uyumlu." value={values.note} onChangeText={(value) => onChange('note', value)} />
        </View>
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
        <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.headerIconButton}>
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
        label="Seri adı"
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
      <Text style={styles.subsectionTitle}>Kesim Kurallari</Text>
      <Text style={styles.caption}>
        Formul serbest yazilmaz. Parca, baz olcu, islem ve teknik deger secilir; boylece hesap izi
        sonradan kontrol edilebilir.
      </Text>
      {rules.map((rule, index) => (
        <View key={rule.id} style={styles.catalogItem}>
          <View style={styles.catalogHeader}>
            <Text style={styles.cutPieceTitle}>Kural {index + 1}</Text>
            <Pressable accessibilityRole="button" onPress={() => onRemove(rule.id)} style={styles.removeButton}>
              <Text style={styles.removeButtonText}>Kaldir</Text>
            </Pressable>
          </View>
          <Field label="Kural adi" value={rule.label} onChangeText={(value) => onUpdate(rule.id, 'label', value)} />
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
        Temel kasa verileri: {completion.completed}/{completion.total} tamamlandı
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
    return 'Düş';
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

  if (label.includes('Cam citasi') || label.includes('Cam çıtası')) {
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
    height: 38,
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
    minHeight: 44,
    paddingHorizontal: spacing.sm,
  },
  profileSearchInput: {
    ...typography.body,
    color: colors.textPrimary,
    flex: 1,
    minHeight: 44,
  },
  filterButton: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    height: 44,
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
    height: 38,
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
    minHeight: 38,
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
    minHeight: 44,
    paddingHorizontal: spacing.sm,
  },
  miniInput: {
    ...typography.body,
    color: colors.textPrimary,
    flex: 1,
    minHeight: 42,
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
    minHeight: 44,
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
    minHeight: 38,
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
    minHeight: 40,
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
    minHeight: 44,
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
    minHeight: 40,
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
});
