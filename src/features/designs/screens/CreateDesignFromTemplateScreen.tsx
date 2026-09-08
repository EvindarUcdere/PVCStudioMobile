import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import type { UseFormSetError } from 'react-hook-form';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { AppButton } from '../../../components/ui/AppButton';
import { AppHeader } from '../../../components/ui/AppHeader';
import { AppScreen } from '../../../components/ui/AppScreen';
import { EmptyState } from '../../../components/ui/EmptyState';
import { routes } from '../../../constants/routes';
import {
  createCustomerRepository,
  createDesignRepository,
  createJobRepository,
  createTemplateRepository,
} from '../../../database/repositories/createRepositories';
import { getCompanyProfile } from '../../../database/repositories/CompanyProfileRepository';
import { Customer } from '../../../domain/customers/entities/Customer';
import { defaultProfileColorId } from '../../../domain/designs/colors/profileColorOptions';
import { ProfileSystemSelection } from '../../../domain/designs/entities/ProfileSystemSelection';
import type { FrameShape } from '../../../domain/designs/entities/FrameNode';
import { getDefaultProfileSystemPriceOption } from '../../../domain/designs/pricing/calculateDesignPriceEstimate';
import {
  getSlopedHighSide,
  getSlopedShoulderRatio,
  isSlopedTopFrame,
} from '../../../domain/designs/utils/frameShape';
import {
  isGlasslessProductionDesign,
  isRollerShutterOnlyDesign,
} from '../../../domain/designs/utils/designProductType';
import {
  rollerShutterColorOptions,
  rollerShutterQualityOptions,
} from '../../../domain/designs/rollerShutterOptions';
import { ProductionProfileSystem } from '../../../domain/production-calculation/types';
import { createDesignFromTemplateInputSchema } from '../../../domain/templates/factories/createDesignFromTemplate';
import { DesignTemplate } from '../../../domain/templates/entities/DesignTemplate';
import { backupDesignToCloud } from '../../../services/firebase/fullSyncService';
import { normalizeCompanyId } from '../../../services/firebase/companyWorkspaceService';
import { listProductionProfileSystemsFromCloud } from '../../../services/firebase/productionProfileSystemCloudService';
import { createFallbackDemoProfileSystems } from '../../quotes/services/pdfDataPreparationService';
import { logger } from '../../../services/logger';
import { controlSizes, colors, radius, spacing, typography } from '../../../theme';
import {
  maxDesignMeasurementMm,
  minDesignMeasurementMm,
  sanitizeIntegerInput,
} from '../../../utils/inputValidation';
import { CustomerSelector } from '../../customers/components/CustomerSelector';
import { createTemplateService } from '../../templates/services/templateService';
import { navigateBackOrReplace } from '../../../navigation/safeNavigation';

type FormValues = {
  name: string;
  jobName: string;
  width: string;
  height: string;
  shortHeight: string;
  quantity: string;
};

export function CreateDesignFromTemplateScreen() {
  const { templateId, customerId, jobId } = useLocalSearchParams<{
    templateId: string;
    customerId?: string;
    jobId?: string;
  }>();
  const [template, setTemplate] = useState<DesignTemplate | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [profileSystems, setProfileSystems] = useState<ProductionProfileSystem[]>([]);
  const [selectedProfileSystemId, setSelectedProfileSystemId] = useState<string | null>(null);
  const [selectedSashProfileSystemId, setSelectedSashProfileSystemId] = useState<string | null>(null);
  const [selectedDoorSashProfileSystemId, setSelectedDoorSashProfileSystemId] = useState<string | null>(null);
  const [selectedMullionProfileSystemId, setSelectedMullionProfileSystemId] = useState<string | null>(null);
  const [selectedRollerShutterColorId, setSelectedRollerShutterColorId] = useState('white');
  const [selectedRollerShutterQualityId, setSelectedRollerShutterQualityId] = useState('standard');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [linkedJobName, setLinkedJobName] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saveInFlightRef = useRef(false);
  const {
    control,
    handleSubmit,
    reset,
    setError: setFieldError,
  } = useForm<FormValues>({
    defaultValues: { name: '', jobName: '', width: '', height: '', shortHeight: '', quantity: '1' },
  });
  const watchedValues = useWatch({ control });
  const hasUnsavedInput =
    Boolean(watchedValues.name?.trim()) ||
    Boolean(watchedValues.jobName?.trim()) ||
    Boolean(watchedValues.width?.trim()) ||
    Boolean(watchedValues.height?.trim()) ||
    Boolean(watchedValues.shortHeight?.trim()) ||
    watchedValues.quantity !== '1' ||
    selectedCustomerId !== null;

  useEffect(() => {
    async function loadTemplate() {
      if (!templateId) {
        return;
      }

      try {
        const repository = await createTemplateRepository();
        const customerRepository = await createCustomerRepository();
        const jobRepository = await createJobRepository();
        const companyProfile = await getCompanyProfile();
        const selectedTemplate = await repository.getById(templateId);
        const linkedJob = jobId ? await jobRepository.getById(jobId) : null;
        const shutterOnly = selectedTemplate ? isTemplateRollerShutterOnly(selectedTemplate) : false;
        const normalizedCompanyId = normalizeCompanyId(companyProfile.companyId);
        let savedProfileSystems: ProductionProfileSystem[] = [];
        if (normalizedCompanyId && !shutterOnly) {
          try {
            savedProfileSystems = await listProductionProfileSystemsFromCloud(normalizedCompanyId);
          } catch (profileLoadError) {
            logger.info('Production profile systems could not be loaded for design creation; using demo fallback.', {
              companyId: normalizedCompanyId,
              error: profileLoadError,
            });
          }
        }
        const activeProfileSystems = savedProfileSystems.filter((profileSystem) => profileSystem.status !== 'ARCHIVED');
        const selectableProfileSystems =
          activeProfileSystems.length > 0 || shutterOnly
            ? activeProfileSystems
            : createFallbackDemoProfileSystems(normalizedCompanyId || 'demo-pdf-company');
        const defaultFrameProfileSystem = shutterOnly ? null : findDefaultProfileSystem(selectableProfileSystems, 'CASE');
        setCustomers(await customerRepository.list({ limit: 100 }));
        setProfileSystems(selectableProfileSystems);
        setSelectedProfileSystemId(defaultFrameProfileSystem?.id ?? null);
        setSelectedSashProfileSystemId(
          defaultFrameProfileSystem
            ? findDefaultRelatedProfileSystem(selectableProfileSystems, defaultFrameProfileSystem, 'SASH')?.id ?? null
            : null,
        );
        setSelectedDoorSashProfileSystemId(
          defaultFrameProfileSystem
            ? findDefaultRelatedProfileSystem(selectableProfileSystems, defaultFrameProfileSystem, 'DOOR_SASH')?.id ?? null
            : null,
        );
        setSelectedMullionProfileSystemId(
          defaultFrameProfileSystem
            ? findDefaultRelatedProfileSystem(selectableProfileSystems, defaultFrameProfileSystem, 'MULLION')?.id ?? null
            : null,
        );
        setLinkedJobName(linkedJob?.name ?? null);
        setSelectedCustomerId(customerId ?? linkedJob?.customerId ?? null);
        setTemplate(selectedTemplate);
        if (selectedTemplate) {
          reset({
            name: selectedTemplate.name,
            jobName: linkedJob?.name ?? '',
            width: String(selectedTemplate.defaultWidth),
            height: String(selectedTemplate.defaultHeight),
            shortHeight: getSlopedTemplateShortHeight(selectedTemplate),
            quantity: '1',
          });
        }
      } catch (loadError) {
        logger.error('Create design template load failed', loadError);
        setError('Hazır model yüklenemedi. Lütfen tekrar deneyin.');
      } finally {
        setIsLoading(false);
      }
    }

    void loadTemplate();
  }, [customerId, jobId, reset, templateId]);

  async function submit(values: FormValues) {
    if (!template || saveInFlightRef.current || isSaving) {
      return;
    }

    const rootShapeOverride = parseRootShapeOverride(template, values, setFieldError);
    if (rootShapeOverride === 'invalid') {
      return;
    }

    const parsed = createDesignFromTemplateInputSchema.safeParse({
      name: values.name.trim(),
      jobName: nullableTrim(values.jobName) ?? (jobId ? linkedJobName : null),
      width: Number(values.width),
      height: Number(values.height),
      quantity: Number(values.quantity),
      customerId: selectedCustomerId,
      jobId: jobId ?? null,
    });

    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const fieldName = issue.path[0];
        if (
          fieldName === 'name' ||
          fieldName === 'width' ||
          fieldName === 'height' ||
          fieldName === 'quantity'
        ) {
          setFieldError(fieldName, { message: issue.message });
        }
      }
      return;
    }

    saveInFlightRef.current = true;
    setIsSaving(true);
    setError(null);
    try {
      const templateRepository = await createTemplateRepository();
      const designRepository = await createDesignRepository();
      const service = createTemplateService(templateRepository, designRepository);
      const shutterOnly = isTemplateRollerShutterOnly(template);
      const selectedProfileSystem = shutterOnly
        ? null
        : profileSystems.find((profileSystem) => profileSystem.id === selectedProfileSystemId) ?? null;
      const selectedSashProfileSystem = shutterOnly
        ? null
        : profileSystems.find((profileSystem) => profileSystem.id === selectedSashProfileSystemId) ?? null;
      const selectedDoorSashProfileSystem = shutterOnly
        ? null
        : profileSystems.find((profileSystem) => profileSystem.id === selectedDoorSashProfileSystemId) ?? null;
      const selectedMullionProfileSystem = shutterOnly
        ? null
        : profileSystems.find((profileSystem) => profileSystem.id === selectedMullionProfileSystemId) ?? null;
      const project = await service.createDesign({
        templateId: template.id,
        ...parsed.data,
        profileSystem: toDesignProfileSystemSelection({
          frameProfileSystem: selectedProfileSystem,
          sashProfileSystem: selectedSashProfileSystem,
          doorSashProfileSystem: selectedDoorSashProfileSystem,
          mullionProfileSystem: selectedMullionProfileSystem,
        }),
        rootShapeOverride,
        rollerShutterColorId: shutterOnly ? selectedRollerShutterColorId : null,
        rollerShutterQualityId: shutterOnly ? selectedRollerShutterQualityId : null,
      });
      void backupDesignToCloud(project);
      router.replace(routes.designEditor(project.id));
    } catch (saveError) {
      logger.error('Create design from template failed', saveError);
      setError('Tasarım oluşturulurken bir sorun oluştu. Lütfen tekrar deneyin.');
    } finally {
      saveInFlightRef.current = false;
      setIsSaving(false);
    }
  }

  function handleSelectFrameProfileSystem(profileSystemId: string | null) {
    const frameProfileSystem = profileSystems.find((profileSystem) => profileSystem.id === profileSystemId) ?? null;
    setSelectedProfileSystemId(profileSystemId);
    setSelectedSashProfileSystemId(
      frameProfileSystem
        ? findDefaultRelatedProfileSystem(profileSystems, frameProfileSystem, 'SASH')?.id ?? null
        : null,
    );
    setSelectedDoorSashProfileSystemId(
      frameProfileSystem
        ? findDefaultRelatedProfileSystem(profileSystems, frameProfileSystem, 'DOOR_SASH')?.id ?? null
        : null,
    );
    setSelectedMullionProfileSystemId(
      frameProfileSystem
        ? findDefaultRelatedProfileSystem(profileSystems, frameProfileSystem, 'MULLION')?.id ?? null
        : null,
    );
  }

  if (isLoading) {
    return (
      <AppScreen centered>
        <ActivityIndicator color={colors.primary} />
      </AppScreen>
    );
  }

  if (!template) {
    return (
      <AppScreen centered>
        <EmptyState
          title="Model bulunamadı"
          description={error ?? 'Seçilen model bulunamadı.'}
          action={<AppButton label="Geri Dön" onPress={() => navigateBackOrReplace()} />}
        />
      </AppScreen>
    );
  }

  const shutterOnly = isTemplateRollerShutterOnly(template);
  const glasslessProduction = isTemplateGlasslessProduction(template);
  const slopedTemplate = isSlopedTemplate(template);

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.keyboard}
    >
      <AppScreen>
        <AppHeader
          title="Tasarım Oluştur"
          subtitle={template.name}
          rightAction={<AppButton label="Geri" variant="ghost" onPress={() => confirmBack(hasUnsavedInput)} />}
        />
        <View style={styles.form}>
          <FormField control={control} name="name" label="Tasarım Adı" keyboardType="default" />
          <FormField control={control} name="jobName" label="Is adi" keyboardType="default" />
          {shutterOnly ? (
            <View style={styles.selectorPanel}>
              <Text style={styles.selectorTitle}>Panjur isi</Text>
              <Text style={styles.selectorCaption}>
                PVC profil ve cam sistemi secilmez; genislik, yukseklik ve adet panjur stogu icin kullanilir.
              </Text>
            </View>
          ) : null}
          {glasslessProduction ? (
            <View style={styles.selectorPanel}>
              <Text style={styles.selectorTitle}>Camsiz uretim</Text>
              <Text style={styles.selectorCaption}>
                Cam dahil edilmez; PVC profil, kanat, aksesuar ve uretim ciktisi normal devam eder.
              </Text>
            </View>
          ) : null}
          {shutterOnly ? (
            <RollerShutterSelector
              selectedColorId={selectedRollerShutterColorId}
              selectedQualityId={selectedRollerShutterQualityId}
              onSelectColor={setSelectedRollerShutterColorId}
              onSelectQuality={setSelectedRollerShutterQualityId}
            />
          ) : null}
          {slopedTemplate ? (
            <View style={styles.selectorPanel}>
              <Text style={styles.selectorTitle}>Eğim ölçüsü</Text>
              <Text style={styles.selectorCaption}>
                Genişlik, uzun kenar ve kısa kenar girilir; üst eğim bu iki kenarın farkından hesaplanır.
              </Text>
              <FormField
                control={control}
                name="width"
                label="Genişlik (mm)"
                keyboardType="numeric"
                sanitize={sanitizeIntegerInput}
              />
              <FormField
                control={control}
                name="height"
                label="Uzun kenar (mm)"
                keyboardType="numeric"
                sanitize={sanitizeIntegerInput}
              />
              <FormField
                control={control}
                name="shortHeight"
                label={`${getSlopedShortSideLabel(template)} kısa kenar (mm)`}
                keyboardType="numeric"
                sanitize={sanitizeIntegerInput}
              />
            </View>
          ) : (
            <>
              <FormField
                control={control}
                name="width"
                label={shutterOnly ? 'Panjur genisligi (mm)' : 'Genişlik (mm)'}
                keyboardType="numeric"
                sanitize={sanitizeIntegerInput}
              />
              <FormField
                control={control}
                name="height"
                label={shutterOnly ? 'Panjur yuksekligi (mm)' : 'Yükseklik (mm)'}
                keyboardType="numeric"
                sanitize={sanitizeIntegerInput}
              />
            </>
          )}
          <FormField
            control={control}
            name="quantity"
            label="Adet"
            keyboardType="numeric"
            sanitize={sanitizeIntegerInput}
          />
          <CustomerSelector
            customers={customers}
            selectedCustomerId={selectedCustomerId}
            onSelectCustomer={setSelectedCustomerId}
          />
          {!shutterOnly ? (
            <ProfileSystemSelector
              profileSystems={profileSystems}
              selectedProfileSystemId={selectedProfileSystemId}
              selectedSashProfileSystemId={selectedSashProfileSystemId}
              selectedDoorSashProfileSystemId={selectedDoorSashProfileSystemId}
              selectedMullionProfileSystemId={selectedMullionProfileSystemId}
              onSelectFrameProfileSystem={handleSelectFrameProfileSystem}
              onSelectSashProfileSystem={setSelectedSashProfileSystemId}
              onSelectDoorSashProfileSystem={setSelectedDoorSashProfileSystemId}
              onSelectMullionProfileSystem={setSelectedMullionProfileSystemId}
            />
          ) : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <AppButton
            label="Tasarımı Oluştur"
            loading={isSaving}
            disabled={isSaving}
            onPress={handleSubmit((values) => void submit(values))}
          />
        </View>
      </AppScreen>
    </KeyboardAvoidingView>
  );
}

type FormFieldProps = {
  control: ReturnType<typeof useForm<FormValues>>['control'];
  name: keyof FormValues;
  label: string;
  keyboardType: 'default' | 'numeric';
  sanitize?: (value: string) => string;
};

function FormField({ control, name, label, keyboardType, sanitize }: FormFieldProps) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <View style={styles.field}>
          <Text style={styles.label}>{label}</Text>
          <TextInput
            accessibilityLabel={label}
            inputMode={keyboardType === 'numeric' ? 'numeric' : 'text'}
            keyboardType={keyboardType}
            onBlur={field.onBlur}
            onChangeText={(value) => field.onChange(sanitize ? sanitize(value) : value)}
            returnKeyType={keyboardType === 'numeric' ? 'done' : 'default'}
            selectTextOnFocus={keyboardType === 'numeric'}
            style={[styles.input, fieldState.error ? styles.inputError : null]}
            value={field.value}
          />
          {fieldState.error?.message ? (
            <Text style={styles.error}>{fieldState.error.message}</Text>
          ) : null}
        </View>
      )}
    />
  );
}

function RollerShutterSelector({
  selectedColorId,
  selectedQualityId,
  onSelectColor,
  onSelectQuality,
}: {
  selectedColorId: string;
  selectedQualityId: string;
  onSelectColor: (colorId: string) => void;
  onSelectQuality: (qualityId: string) => void;
}) {
  return (
    <View style={styles.selectorPanel}>
      <Text style={styles.selectorTitle}>Panjur rengi</Text>
      <View style={styles.optionGrid}>
        {rollerShutterColorOptions.map((option) => (
          <Pressable
            key={option.id}
            accessibilityRole="button"
            onPress={() => onSelectColor(option.id)}
            style={[styles.profileOption, selectedColorId === option.id ? styles.profileOptionSelected : null]}
          >
            <Text
              numberOfLines={1}
              style={[styles.profileOptionTitle, selectedColorId === option.id ? styles.profileOptionTitleSelected : null]}
            >
              {option.name}
            </Text>
            <Text style={styles.selectorCaption}>x{option.priceMultiplier}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.selectorTitle}>Panjur kalite</Text>
      <View style={styles.optionGrid}>
        {rollerShutterQualityOptions.map((option) => (
          <Pressable
            key={option.id}
            accessibilityRole="button"
            onPress={() => onSelectQuality(option.id)}
            style={[styles.profileOption, selectedQualityId === option.id ? styles.profileOptionSelected : null]}
          >
            <Text
              numberOfLines={1}
              style={[styles.profileOptionTitle, selectedQualityId === option.id ? styles.profileOptionTitleSelected : null]}
            >
              {option.name}
            </Text>
            <Text style={styles.selectorCaption}>{option.squareMeterPrice.toLocaleString('tr-TR')} TL/m2</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function ProfileSystemSelector({
  profileSystems,
  selectedProfileSystemId,
  selectedSashProfileSystemId,
  selectedDoorSashProfileSystemId,
  selectedMullionProfileSystemId,
  onSelectFrameProfileSystem,
  onSelectSashProfileSystem,
  onSelectDoorSashProfileSystem,
  onSelectMullionProfileSystem,
}: {
  profileSystems: ProductionProfileSystem[];
  selectedProfileSystemId: string | null;
  selectedSashProfileSystemId: string | null;
  selectedDoorSashProfileSystemId: string | null;
  selectedMullionProfileSystemId: string | null;
  onSelectFrameProfileSystem: (profileSystemId: string | null) => void;
  onSelectSashProfileSystem: (profileSystemId: string | null) => void;
  onSelectDoorSashProfileSystem: (profileSystemId: string | null) => void;
  onSelectMullionProfileSystem: (profileSystemId: string | null) => void;
}) {
  if (profileSystems.length === 0) {
    return (
      <View style={styles.selectorPanel}>
        <Text style={styles.selectorTitle}>Profil sistemi</Text>
        <Text style={styles.selectorCaption}>
          Firma icin kayitli aktif profil sistemi yok. Ornek demo sistemi daha sonra PDF on izlemede kullanilabilir.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.selectorPanel}>
      <View style={styles.selectorHeader}>
        <Text style={styles.selectorTitle}>Profil secimi</Text>
        <Pressable accessibilityRole="button" onPress={() => {
          onSelectFrameProfileSystem(null);
          onSelectSashProfileSystem(null);
          onSelectDoorSashProfileSystem(null);
          onSelectMullionProfileSystem(null);
        }}>
          <Text style={styles.clearSelection}>Secme</Text>
        </Pressable>
      </View>
      <ProfileSelectionGroup
        title="Ana kasa profili"
        caption="Dis kasa ve sabit cerceve kesimleri icin kullanilir."
        options={profileSystems.filter((profileSystem) => (profileSystem.profileType ?? 'CASE') === 'CASE')}
        selectedProfileSystemId={selectedProfileSystemId}
        onSelectProfileSystem={onSelectFrameProfileSystem}
      />
      <ProfileSelectionGroup
        title="Orta kayit / T kayit profili"
        caption="Dikey bolme, yatay kayit ve T kayit kesimleri icin kullanilir."
        options={profileSystems.filter((profileSystem) => profileSystem.profileType === 'MULLION')}
        selectedProfileSystemId={selectedMullionProfileSystemId}
        onSelectProfileSystem={onSelectMullionProfileSystem}
        optional
      />
      <ProfileSelectionGroup
        title="Kanat profili"
        caption="Pencere acilir kanat kesimleri icin kullanilir."
        options={profileSystems.filter((profileSystem) => profileSystem.profileType === 'SASH')}
        selectedProfileSystemId={selectedSashProfileSystemId}
        onSelectProfileSystem={onSelectSashProfileSystem}
        optional
      />
      <ProfileSelectionGroup
        title="Kapi kanadi profili"
        caption="Kapi kanadi kesimleri icin ayri profil secilir."
        options={profileSystems.filter((profileSystem) => profileSystem.profileType === 'DOOR_SASH')}
        selectedProfileSystemId={selectedDoorSashProfileSystemId}
        onSelectProfileSystem={onSelectDoorSashProfileSystem}
        optional
      />
    </View>
  );
}

function ProfileSelectionGroup({
  title,
  caption,
  options,
  selectedProfileSystemId,
  onSelectProfileSystem,
  optional = false,
}: {
  title: string;
  caption: string;
  options: ProductionProfileSystem[];
  selectedProfileSystemId: string | null;
  onSelectProfileSystem: (profileSystemId: string | null) => void;
  optional?: boolean;
}) {
  return (
    <View style={styles.profileGroup}>
      <View style={styles.selectorHeader}>
        <View style={styles.profileGroupTitleBlock}>
          <Text style={styles.profileGroupTitle}>{title}</Text>
          <Text style={styles.selectorCaption}>{caption}</Text>
        </View>
        {optional ? (
          <Pressable accessibilityRole="button" onPress={() => onSelectProfileSystem(null)}>
            <Text style={styles.clearSelection}>Secme</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.profileTable}>
        {options.length === 0 ? (
          <Text style={styles.profileEmptyText}>Bu kategori icin profil yok.</Text>
        ) : options.map((profileSystem) => {
          const selected = selectedProfileSystemId === profileSystem.id;
          return (
            <Pressable
              key={profileSystem.id}
              accessibilityRole="button"
              onPress={() => onSelectProfileSystem(profileSystem.id)}
              style={[styles.profileTableRow, selected ? styles.profileTableRowSelected : null]}
            >
              <View style={styles.profileSystemColumn}>
                <Text
                  numberOfLines={1}
                  style={[styles.profileTableTitle, selected ? styles.profileTableTitleSelected : null]}
                >
                  {profileSystem.displayName}
                </Text>
                <Text numberOfLines={1} style={styles.profileTableCode}>
                  {getProfileStockCode(profileSystem) || '-'}
                </Text>
              </View>
              <View style={styles.profileSeriesColumn}>
                <Text numberOfLines={1} style={styles.profileTableCellText}>
                  {profileSystem.brand}
                </Text>
                <Text numberOfLines={1} style={styles.profileTableCode}>
                  {profileSystem.seriesName} - v{profileSystem.version}
                </Text>
              </View>
              <View style={styles.profileStatusColumn}>
                <Text style={profileSystem.status === 'VERIFIED' ? styles.verifiedText : styles.draftText}>
                  {profileSystem.status === 'VERIFIED' ? 'ONAYLI' : 'TASLAK'}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function toDesignProfileSystemSelection({
  frameProfileSystem,
  sashProfileSystem,
  doorSashProfileSystem,
  mullionProfileSystem,
}: {
  frameProfileSystem: ProductionProfileSystem | null;
  sashProfileSystem: ProductionProfileSystem | null;
  doorSashProfileSystem: ProductionProfileSystem | null;
  mullionProfileSystem: ProductionProfileSystem | null;
}): ProfileSystemSelection | null {
  if (!frameProfileSystem) {
    return null;
  }

  const estimateDefault = getDefaultProfileSystemPriceOption();

  const selection: ProfileSystemSelection = {
    brandId: estimateDefault.id,
    seriesId: estimateDefault.id,
    profileWidth: estimateDefault.profileWidth,
    chamberCount: estimateDefault.chamberCount,
    wallClass: estimateDefault.wallClass,
    gasketCount: null,
    gasketColor: null,
    steelThickness: null,
    interiorColorId: defaultProfileColorId,
    exteriorColorId: defaultProfileColorId,
    productionProfileSystemId: frameProfileSystem.id,
    productionProfileSystemName: frameProfileSystem.displayName,
    productionProfileSystemVersion: frameProfileSystem.version,
    productionProfileSystemStatus: frameProfileSystem.status,
  };

  assignOptionalProfileCode(selection, 'productionFrameProfileCode', getProfileStockCode(frameProfileSystem));
  assignOptionalProfileCode(selection, 'productionSashProfileCode', getProfileStockCode(sashProfileSystem) ?? frameProfileSystem.sashProfileCode);
  assignOptionalProfileCode(
    selection,
    'productionDoorSashProfileCode',
    getProfileStockCode(doorSashProfileSystem) ?? frameProfileSystem.doorSashProfileCode ?? frameProfileSystem.sashProfileCode,
  );
  assignOptionalProfileCode(selection, 'productionMullionProfileCode', getProfileStockCode(mullionProfileSystem) ?? frameProfileSystem.mullionProfileCode);
  assignOptionalProfileCode(selection, 'productionTransomProfileCode', frameProfileSystem.transomProfileCode);
  assignOptionalProfileCode(selection, 'productionGlazingBeadProfileCode', frameProfileSystem.glazingBeadProfileCode);
  assignOptionalProfileCode(selection, 'productionGasketCode', frameProfileSystem.gasketCode);
  assignOptionalProfileCode(selection, 'productionHardwareSetCode', frameProfileSystem.hardwareSetCode);

  return selection;
}

function findDefaultProfileSystem(
  profileSystems: ProductionProfileSystem[],
  profileType: NonNullable<ProductionProfileSystem['profileType']>,
): ProductionProfileSystem | null {
  return (
    profileSystems.find((profileSystem) => (profileSystem.profileType ?? 'CASE') === profileType) ??
    profileSystems[0] ??
    null
  );
}

function findDefaultRelatedProfileSystem(
  profileSystems: ProductionProfileSystem[],
  frameProfileSystem: ProductionProfileSystem,
  profileType: NonNullable<ProductionProfileSystem['profileType']>,
): ProductionProfileSystem | null {
  const compatible = frameProfileSystem.companyCompatibilities?.find(
    (compatibility) => compatibility.status === 'ACTIVE' && compatibility.compatibilityType === profileType,
  );
  return (
    (compatible ? profileSystems.find((profileSystem) => profileSystem.id === compatible.targetProfileId) : null) ??
    profileSystems.find((profileSystem) => profileSystem.profileType === profileType) ??
    null
  );
}

function getProfileStockCode(profileSystem: ProductionProfileSystem | null | undefined): string | undefined {
  return profileSystem?.stockCode?.trim() || profileSystem?.frameProfileCode?.trim() || undefined;
}

function assignOptionalProfileCode(
  selection: ProfileSystemSelection,
  key:
    | 'productionFrameProfileCode'
    | 'productionSashProfileCode'
    | 'productionDoorSashProfileCode'
    | 'productionMullionProfileCode'
    | 'productionTransomProfileCode'
    | 'productionGlazingBeadProfileCode'
    | 'productionGasketCode'
    | 'productionHardwareSetCode',
  value: string | null | undefined,
) {
  const trimmed = value?.trim();
  if (trimmed) {
    selection[key] = trimmed;
  }
}

function isTemplateRollerShutterOnly(template: DesignTemplate): boolean {
  return isRollerShutterOnlyDesign({
    id: template.id,
    name: template.name,
    customerId: null,
    templateId: template.id,
    width: template.defaultWidth,
    height: template.defaultHeight,
    quantity: 1,
    jobStatus: 'draft',
    jobName: null,
    jobId: null,
    unit: 'mm',
    rootNode: template.rootNode,
    profileSystem: null,
    defaultGlass: null,
    accessories: [],
    notes: null,
    createdAt: template.createdAt,
    updatedAt: template.updatedAt,
    deletedAt: null,
    syncStatus: 'local',
    version: 1,
  });
}

function isTemplateGlasslessProduction(template: DesignTemplate): boolean {
  return isGlasslessProductionDesign({
    id: template.id,
    name: template.name,
    customerId: null,
    templateId: template.id,
    width: template.defaultWidth,
    height: template.defaultHeight,
    quantity: 1,
    jobStatus: 'draft',
    jobName: null,
    jobId: null,
    unit: 'mm',
    rootNode: template.rootNode,
    profileSystem: null,
    defaultGlass: null,
    accessories: [],
    notes: null,
    createdAt: template.createdAt,
    updatedAt: template.updatedAt,
    deletedAt: null,
    syncStatus: 'local',
    version: 1,
  });
}

function confirmBack(hasUnsavedInput: boolean) {
  if (!hasUnsavedInput) {
    navigateBackOrReplace();
    return;
  }

  Alert.alert('Değişiklikler kaybolacak', 'Bu tasarım henüz oluşturulmadı. Çıkmak istiyor musunuz?', [
    { text: 'Vazgeç', style: 'cancel' },
    { text: 'Çık', style: 'destructive', onPress: () => navigateBackOrReplace() },
  ]);
}

function nullableTrim(value: string): string | null {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function isSlopedTemplate(template: DesignTemplate): boolean {
  return template.rootNode.type === 'frame' && isSlopedTopFrame(template.rootNode);
}

function getSlopedTemplateShortHeight(template: DesignTemplate): string {
  if (!isSlopedTemplate(template) || template.rootNode.type !== 'frame') {
    return '';
  }

  return String(Math.round(template.defaultHeight * (1 - getSlopedShoulderRatio(template.rootNode))));
}

function getSlopedShortSideLabel(template: DesignTemplate): string {
  if (!isSlopedTemplate(template) || template.rootNode.type !== 'frame') {
    return 'Kısa';
  }

  return getSlopedHighSide(template.rootNode) === 'left' ? 'Sağ' : 'Sol';
}

function parseRootShapeOverride(
  template: DesignTemplate,
  values: FormValues,
  setFieldError: UseFormSetError<FormValues>,
): FrameShape | undefined | 'invalid' {
  if (!isSlopedTemplate(template) || template.rootNode.type !== 'frame') {
    return undefined;
  }

  const longHeight = Number(values.height);
  const shortHeight = Number(values.shortHeight);
  if (!isValidDesignMeasurement(longHeight)) {
    setFieldError('height', { message: 'Uzun kenar ölçüsü geçerli değil.' });
    return 'invalid';
  }

  if (!isValidDesignMeasurement(shortHeight)) {
    setFieldError('shortHeight', { message: 'Kısa kenar ölçüsü geçerli değil.' });
    return 'invalid';
  }

  if (shortHeight >= longHeight) {
    setFieldError('shortHeight', { message: 'Kısa kenar, uzun kenardan küçük olmalı.' });
    return 'invalid';
  }

  const shoulderRatio = (longHeight - shortHeight) / longHeight;
  if (shoulderRatio < 0.02 || shoulderRatio > 0.75) {
    setFieldError('shortHeight', {
      message: 'Kısa kenar eğim farkı uzun kenarın %2 ile %75 aralığında olmalı.',
    });
    return 'invalid';
  }

  return {
    type: 'sloped-top',
    highSide: getSlopedHighSide(template.rootNode),
    shoulderRatio,
  };
}

function isValidDesignMeasurement(value: number): boolean {
  return (
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value >= minDesignMeasurementMm &&
    value <= maxDesignMeasurementMm
  );
}

const styles = StyleSheet.create({
  keyboard: {
    flex: 1,
  },
  form: {
    gap: spacing.md,
    paddingBottom: spacing.xxl,
  },
  field: {
    gap: spacing.xs,
  },
  label: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  input: {
    ...typography.body,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    color: colors.textPrimary,
    minHeight: controlSizes.large,
    paddingHorizontal: spacing.md,
  },
  inputError: {
    borderColor: colors.error,
  },
  error: {
    ...typography.caption,
    color: colors.error,
  },
  selectorPanel: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: spacing.sm,
    padding: spacing.md,
  },
  selectorHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  selectorTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  selectorCaption: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  clearSelection: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '800',
  },
  optionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  profileTable: {
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    overflow: 'hidden',
  },
  profileGroup: {
    gap: spacing.xs,
  },
  profileGroupTitleBlock: {
    flex: 1,
    gap: 2,
    minWidth: 0,
  },
  profileGroupTitle: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  profileEmptyText: {
    ...typography.caption,
    color: colors.textSecondary,
    padding: spacing.sm,
  },
  profileTableHeader: {
    alignItems: 'center',
    backgroundColor: colors.background,
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: spacing.xs,
    minHeight: controlSizes.small,
    paddingHorizontal: spacing.sm,
  },
  profileTableHeadText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '800',
  },
  profileTableRow: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: spacing.xs,
    minHeight: 54,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  profileTableRowSelected: {
    backgroundColor: '#E7F1EE',
  },
  profileSystemColumn: {
    flex: 1.2,
    minWidth: 0,
  },
  profileSeriesColumn: {
    flex: 1,
    minWidth: 0,
  },
  profileStatusColumn: {
    alignItems: 'flex-end',
    flex: 0.55,
    minWidth: 54,
  },
  profileTableTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '800',
    lineHeight: 16,
  },
  profileTableTitleSelected: {
    color: colors.primary,
  },
  profileTableCellText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  profileTableCode: {
    ...typography.caption,
    color: colors.textSecondary,
    fontSize: 10,
    lineHeight: 14,
  },
  profileOption: {
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    gap: 2,
    minHeight: 82,
    padding: spacing.sm,
    width: '47.5%',
  },
  profileOptionSelected: {
    borderColor: colors.primary,
    borderWidth: 2,
  },
  profileOptionTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '800',
  },
  profileOptionTitleSelected: {
    color: colors.primary,
  },
  verifiedText: {
    ...typography.caption,
    color: colors.success,
    fontWeight: '800',
  },
  draftText: {
    ...typography.caption,
    color: colors.warning,
    fontWeight: '800',
  },
});
