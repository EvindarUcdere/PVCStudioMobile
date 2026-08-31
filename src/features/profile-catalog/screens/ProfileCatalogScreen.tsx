import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppButton } from '../../../components/ui/AppButton';
import { AppCard } from '../../../components/ui/AppCard';
import { AppHeader } from '../../../components/ui/AppHeader';
import { AppScreen } from '../../../components/ui/AppScreen';
import { routes } from '../../../constants/routes';
import { ProfileCatalogListItem, ProfileCatalogProfileType } from '../../../domain/profile-catalog/types';
import { ProductionProfileSystem, ProductionProfileType } from '../../../domain/production-calculation/types';
import { normalizeProfileCode, normalizeSearchText } from '../../../domain/profile-catalog/validation';
import { getActiveCompanyId } from '../../../services/firebase/companyWorkspaceService';
import {
  createDemoProfileCatalogData,
  listProfileCatalogItems,
  ProfileCatalogPermissionError,
} from '../../../services/firebase/profileCatalogCloudService';
import { listProductionProfileSystemsFromCloud } from '../../../services/firebase/productionProfileSystemCloudService';
import { controlSizes, colors, radius, spacing, typography } from '../../../theme';
import { navigateBackOrReplace } from '../../../navigation/safeNavigation';

const profileTypeLabels: Record<ProfileCatalogProfileType, string> = {
  FRAME: 'Kasa',
  SASH: 'Kanat',
  DOOR_SASH: 'Kapi kanadi',
  MULLION: 'Orta kayit',
  TRANSOM: 'Yatay kayit',
  GLAZING_BEAD: 'Cam citasi',
  ADAPTER: 'Adaptor',
  EXTENSION: 'Kasa genisletme',
  CONNECTOR: 'Birlestirme profili',
  CORNER_PROFILE: 'Kose profili',
  COUPLING_PROFILE: 'Baglanti profili',
  SILL: 'Denizlik',
  DRIP_PROFILE: 'Damlalik',
  THRESHOLD: 'Esik',
  SLIDING_FRAME: 'Surme kasa',
  SLIDING_SASH: 'Surme kanat',
  FLYSCREEN_FRAME: 'Sineklik profili',
  SHUTTER_PROFILE: 'Panjur profili',
  COVER_PROFILE: 'Kapak profili',
  SUPPORT_PROFILE: 'Destek profili',
  DECORATIVE_PROFILE: 'Dekoratif profil',
  AUXILIARY_PROFILE: 'Yardimci profil',
  OTHER: 'Diger',
};

const typeFilters: ('ALL' | ProfileCatalogProfileType)[] = [
  'ALL',
  'FRAME',
  'SASH',
  'MULLION',
  'GLAZING_BEAD',
  'SUPPORT_PROFILE',
  'OTHER',
];

type ProfileDisplayItem = {
  id: string;
  code: string;
  normalizedCode: string;
  name: string;
  normalizedName: string;
  brandName: string;
  systemName: string;
  profileType: ProfileCatalogProfileType;
  dimensionText: string;
  sourceTitle: string;
  statusText: string;
  productionBlocked: boolean;
  isTestData: boolean;
  sourceKind: 'GLOBAL' | 'COMPANY';
  profileSystemId?: string;
};

export function ProfileCatalogScreen() {
  const [items, setItems] = useState<ProfileDisplayItem[]>([]);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | ProfileCatalogProfileType>('ALL');
  const [isLoading, setIsLoading] = useState(true);
  const [isCreatingDemo, setIsCreatingDemo] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filteredItems = useMemo(() => {
    const normalizedQuery = normalizeSearchText(query);
    const normalizedCodeQuery = normalizeProfileCode(query);

    return items.filter((item) => {
      if (typeFilter !== 'ALL' && item.profileType !== typeFilter) {
        return false;
      }

      if (!normalizedQuery && !normalizedCodeQuery) {
        return true;
      }

      const searchHaystack = [
        item.normalizedName,
        item.normalizedCode,
        normalizeSearchText(item.brandName),
        normalizeSearchText(item.systemName),
      ].join(' ');

      return (
        searchHaystack.includes(normalizedQuery) ||
        item.normalizedCode.includes(normalizedCodeQuery)
      );
    });
  }, [items, query, typeFilter]);

  useFocusEffect(
    useCallback(() => {
      let isActive = true;
      void load(isActive);
      return () => {
        isActive = false;
      };
    }, []),
  );

  async function load(isActive = true) {
    setIsLoading(true);
    setError(null);
    try {
      const [catalogItems, companyId] = await Promise.all([listProfileCatalogItems(), getActiveCompanyId()]);
      const companyProfiles = companyId ? await listProductionProfileSystemsFromCloud(companyId) : [];
      const nextItems = [
        ...companyProfiles.map(mapCompanyProfileToDisplayItem),
        ...catalogItems.map(mapCatalogItemToDisplayItem),
      ];
      if (isActive) {
        setItems(nextItems);
      }
    } catch (loadError) {
      if (isActive) {
        setError(
          loadError instanceof ProfileCatalogPermissionError
            ? 'Firebase izinleri profil katalogu icin guncellenmemis. Firestore Rules alanina profileCatalog kurali eklenmeli.'
            : 'Profil katalogu yuklenemedi.',
        );
      }
    } finally {
      if (isActive) {
        setIsLoading(false);
      }
    }
  }

  async function createDemoData() {
    setIsCreatingDemo(true);
    setMessage(null);
    setError(null);
    try {
      const created = await createDemoProfileCatalogData();
      if (!created) {
        setError('Demo profil katalogu olusturulamadi. Firebase baglantisini kontrol edin.');
        return;
      }
      setMessage('Demo taslak profil kayitlari olusturuldu. Bu kayitlar uretimde kullanilamaz.');
      await load();
    } catch (createError) {
      setError(
        createError instanceof ProfileCatalogPermissionError
          ? 'Firebase izinleri profil katalogu icin guncellenmemis. Firestore Rules alanina profileCatalog kurali eklenmeli.'
          : 'Demo profil katalogu olusturulamadi.',
      );
    } finally {
      setIsCreatingDemo(false);
    }
  }

  return (
    <AppScreen>
      <AppHeader
        title="Profil Parçaları"
        subtitle="Kasa, kanat, orta kayıt, cam çıtası ve destek sacı"
        rightAction={<AppButton label="Geri" variant="ghost" size="small" onPress={() => navigateBackOrReplace()} />}
      />

      <View style={styles.searchCard}>
        <View style={styles.searchRow}>
          <Ionicons name="search-outline" size={20} color={colors.textSecondary} />
          <TextInput
            accessibilityLabel="Profil ara"
            onChangeText={setQuery}
            placeholder="Profil kodu, marka veya seri ara"
            placeholderTextColor={colors.textSecondary}
            style={styles.searchInput}
            value={query}
          />
        </View>
        <View style={styles.filterRow}>
          {typeFilters.map((filter) => (
            <Pressable
              key={filter}
              accessibilityRole="button"
              onPress={() => setTypeFilter(filter)}
              style={[styles.filterChip, typeFilter === filter ? styles.filterChipSelected : null]}
            >
              <Text style={[styles.filterText, typeFilter === filter ? styles.filterTextSelected : null]}>
                {filter === 'ALL' ? 'Tümü' : profileTypeLabels[filter]}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <AppCard style={styles.infoCard}>
        <Text style={styles.infoTitle}>Parça kataloğu</Text>
        <Text style={styles.caption}>
          Burada tek tek profil parçaları tutulur. Profil Sistemi ekranında kasa, kanat, orta kayıt,
          cam çıtası ve destek sacı seçimleri bu parça havuzundan yapılır.
        </Text>
        <AppButton
          label="Yeni Parça Ekle"
          onPress={() => router.push(routes.productionProfileSettings)}
        />
        <AppButton
          label="Taslak parça örneklerini yükle"
          variant="secondary"
          loading={isCreatingDemo}
          disabled={isCreatingDemo}
          onPress={() => void createDemoData()}
        />
      </AppCard>

      {message ? <Text style={styles.success}>{message}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}

      {isLoading ? (
        <ActivityIndicator color={colors.primary} />
      ) : (
        <View style={styles.list}>
          <View style={styles.resultBar}>
            <Text style={styles.resultCount}>{filteredItems.length} parça</Text>
            <Text style={styles.resultHint}>Kod, tip, ölçü ve kaynak satır halinde</Text>
          </View>
          {filteredItems.length > 0 ? (
            <View style={styles.tableHeader}>
              <Text style={[styles.tableHeaderText, styles.profileColumn]}>Kod / Ad</Text>
              <Text style={[styles.tableHeaderText, styles.brandColumn]}>Marka</Text>
              <Text style={[styles.tableHeaderText, styles.typeColumn]}>Tür</Text>
              <Text style={[styles.tableHeaderText, styles.dimensionColumn]}>Ölçü</Text>
              <Text style={[styles.tableHeaderText, styles.statusColumn]}>Durum</Text>
            </View>
          ) : null}
          {filteredItems.map((item) => (
            <ProfileRow key={item.id} item={item} />
          ))}
          {filteredItems.length === 0 ? (
            <AppCard>
              <Text style={styles.emptyTitle}>Profil parçası yok</Text>
              <Text style={styles.caption}>
                Kasa, kanat, orta kayıt, cam çıtası veya destek sacı gibi parçaları buradan
                ekleyebilirsin.
              </Text>
            </AppCard>
          ) : null}
        </View>
      )}
    </AppScreen>
  );
}

function ProfileRow({ item }: { item: ProfileDisplayItem }) {
  function openProfile() {
    if (item.sourceKind !== 'COMPANY' || !item.profileSystemId) {
      return;
    }

    router.push(`${routes.productionProfileSettings}?profileId=${encodeURIComponent(item.profileSystemId)}`);
  }

  return (
    <Pressable
      accessibilityRole={item.sourceKind === 'COMPANY' ? 'button' : undefined}
      disabled={item.sourceKind !== 'COMPANY'}
      onPress={openProfile}
      style={[styles.tableRow, item.productionBlocked ? styles.draftRow : null]}
    >
      <View style={[styles.tableCell, styles.profileColumn]}>
        <Text style={styles.profileCode} numberOfLines={1}>
          {item.code}
        </Text>
        <Text style={styles.profileName} numberOfLines={2}>
          {item.name}
        </Text>
        <Text style={styles.tableSubText}>{item.sourceKind === 'COMPANY' ? 'Firma parçası' : 'Global referans'}</Text>
        {item.isTestData ? <Text style={styles.testData}>TEST</Text> : null}
      </View>
      <View style={[styles.tableCell, styles.brandColumn]}>
        <Text style={styles.tableText} numberOfLines={1}>
          {item.brandName || '-'}
        </Text>
        <Text style={styles.tableSubText} numberOfLines={1}>
          {item.systemName || '-'}
        </Text>
      </View>
      <View style={[styles.tableCell, styles.typeColumn]}>
        <Text style={styles.tableText} numberOfLines={2}>
          {profileTypeLabels[item.profileType]}
        </Text>
      </View>
      <View style={[styles.tableCell, styles.dimensionColumn]}>
        <Text style={styles.tableText} numberOfLines={2}>
          {item.dimensionText}
        </Text>
        <Text style={styles.tableSubText} numberOfLines={1}>
          {item.sourceTitle}
        </Text>
      </View>
      <View style={[styles.tableCell, styles.statusColumn]}>
        <Text style={[styles.statusBadge, item.productionBlocked ? styles.draftBadge : styles.verifiedBadge]}>
          {item.statusText}
        </Text>
        <Text style={styles.tableSubText}>{item.productionBlocked ? 'Üretim yok' : 'Üretim var'}</Text>
        {item.sourceKind === 'COMPANY' ? <Text style={styles.editHint}>Düzenle</Text> : null}
      </View>
    </Pressable>
  );
}

function mapCatalogItemToDisplayItem(item: ProfileCatalogListItem): ProfileDisplayItem {
  const productionBlocked = !item.profile.productionUsageAllowed || item.profile.verificationStatus !== 'VERIFIED';
  return {
    id: `global-${item.profile.id}`,
    code: item.profile.manufacturerProfileCode,
    normalizedCode: item.profile.normalizedProfileCode,
    name: item.profile.name,
    normalizedName: item.profile.normalizedName,
    brandName: item.brand?.name ?? '',
    systemName: item.system?.name ?? '',
    profileType: item.profile.profileType,
    dimensionText: formatDimension(item.dimension),
    sourceTitle: item.source?.title ?? 'Kaynak yok',
    statusText: item.profile.verificationStatus === 'VERIFIED' ? 'VERIFIED' : 'DRAFT',
    productionBlocked,
    isTestData: item.profile.isTestData,
    sourceKind: 'GLOBAL',
  };
}

function mapCompanyProfileToDisplayItem(profile: ProductionProfileSystem): ProfileDisplayItem {
  const stockLength = profile.productionOverrides?.stockLengthMm ?? profile.technicalValues.stockLengthMm?.value;
  const dimensions = [
    profile.technicalValues.sectionWidthMm?.value ? `G ${profile.technicalValues.sectionWidthMm.value} mm` : null,
    profile.technicalValues.sectionHeightMm?.value ? `Y ${profile.technicalValues.sectionHeightMm.value} mm` : null,
    stockLength ? `Boy ${stockLength} mm` : null,
  ].filter(Boolean);

  return {
    id: `company-${profile.id}`,
    code: profile.stockCode || profile.frameProfileCode || profile.manufacturerCode || profile.id,
    normalizedCode: normalizeProfileCode(profile.stockCode || profile.frameProfileCode || profile.manufacturerCode || profile.id),
    name: profile.displayName,
    normalizedName: normalizeSearchText(profile.displayName),
    brandName: profile.brand,
    systemName: profile.seriesName,
    profileType: mapProductionProfileType(profile.profileType),
    dimensionText: dimensions.length > 0 ? dimensions.join(' / ') : 'Ölçü yok',
    sourceTitle: profile.sourceReferences[0]?.catalogName ?? profile.technicalSourceNote ?? 'Firma kaydı',
    statusText: profile.status === 'VERIFIED' ? 'VERIFIED' : profile.status === 'ARCHIVED' ? 'PASİF' : 'DRAFT',
    productionBlocked: profile.status !== 'VERIFIED',
    isTestData: false,
    sourceKind: 'COMPANY',
    profileSystemId: profile.id,
  };
}

function mapProductionProfileType(type: ProductionProfileType | undefined): ProfileCatalogProfileType {
  switch (type) {
    case 'CASE':
      return 'FRAME';
    case 'SASH':
      return 'SASH';
    case 'DOOR_SASH':
      return 'DOOR_SASH';
    case 'MULLION':
      return 'MULLION';
    case 'GLAZING_BEAD':
      return 'GLAZING_BEAD';
    case 'TRIM':
      return 'EXTENSION';
    case 'REINFORCEMENT':
      return 'SUPPORT_PROFILE';
    case 'ADAPTER':
      return 'ADAPTER';
    case 'CONNECTOR':
      return 'CONNECTOR';
    default:
      return 'OTHER';
  }
}

function formatDimension(dimension: ProfileCatalogListItem['dimension']): string {
  if (!dimension) {
    return '-';
  }

  const parts = [
    dimension.widthMm ? `G ${dimension.widthMm} mm` : null,
    dimension.heightMm ? `Y ${dimension.heightMm} mm` : null,
    dimension.depthMm ? `D ${dimension.depthMm} mm` : null,
  ].filter(Boolean);

  return parts.length > 0 ? parts.join(' / ') : 'Olcu yok';
}

const styles = StyleSheet.create({
  searchCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: spacing.sm,
    marginBottom: spacing.md,
    padding: spacing.md,
  },
  searchRow: {
    alignItems: 'center',
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
  },
  searchInput: {
    ...typography.body,
    color: colors.textPrimary,
    flex: 1,
    minHeight: controlSizes.medium,
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  filterChip: {
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  filterChipSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  filterTextSelected: {
    color: colors.surface,
  },
  infoCard: {
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  infoTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  caption: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  success: {
    ...typography.caption,
    color: colors.success,
    marginBottom: spacing.sm,
  },
  error: {
    ...typography.caption,
    color: colors.error,
    marginBottom: spacing.sm,
  },
  list: {
    gap: 0,
  },
  resultCount: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '800',
  },
  resultBar: {
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  resultHint: {
    ...typography.caption,
    color: colors.textSecondary,
    flex: 1,
    textAlign: 'right',
  },
  tableHeader: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    flexDirection: 'row',
    marginTop: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  tableHeaderText: {
    ...typography.caption,
    color: colors.surface,
    fontWeight: '800',
  },
  tableRow: {
    alignItems: 'stretch',
    backgroundColor: colors.surface,
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
    borderLeftColor: colors.border,
    borderLeftWidth: 1,
    borderRightColor: colors.border,
    borderRightWidth: 1,
    flexDirection: 'row',
    minHeight: 74,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  draftRow: {
    backgroundColor: '#FFFDF8',
  },
  tableCell: {
    justifyContent: 'center',
    paddingRight: spacing.xs,
  },
  profileColumn: {
    flex: 1.8,
  },
  brandColumn: {
    flex: 1.15,
  },
  typeColumn: {
    flex: 1.05,
  },
  dimensionColumn: {
    flex: 1.25,
  },
  statusColumn: {
    alignItems: 'flex-end',
    flex: 1,
  },
  profileCode: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  profileName: {
    ...typography.caption,
    color: colors.textSecondary,
    fontSize: 11,
  },
  tableText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  tableSubText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontSize: 11,
  },
  editHint: {
    ...typography.caption,
    color: colors.primary,
    fontSize: 11,
    fontWeight: '900',
    marginTop: 2,
  },
  statusBadge: {
    ...typography.caption,
    borderRadius: radius.sm,
    overflow: 'hidden',
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  draftBadge: {
    backgroundColor: '#FFF4E5',
    color: colors.warning,
  },
  verifiedBadge: {
    backgroundColor: '#E6F4EA',
    color: colors.success,
  },
  testData: {
    ...typography.caption,
    color: colors.error,
    fontWeight: '800',
    fontSize: 10,
  },
  emptyTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '800',
  },
});
