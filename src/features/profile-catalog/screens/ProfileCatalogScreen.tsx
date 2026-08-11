import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppButton } from '../../../components/ui/AppButton';
import { AppCard } from '../../../components/ui/AppCard';
import { AppHeader } from '../../../components/ui/AppHeader';
import { AppScreen } from '../../../components/ui/AppScreen';
import { ProfileCatalogListItem, ProfileCatalogProfileType } from '../../../domain/profile-catalog/types';
import { normalizeProfileCode, normalizeSearchText } from '../../../domain/profile-catalog/validation';
import {
  createDemoProfileCatalogData,
  listProfileCatalogItems,
  ProfileCatalogPermissionError,
} from '../../../services/firebase/profileCatalogCloudService';
import { colors, radius, spacing, typography } from '../../../theme';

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

export function ProfileCatalogScreen() {
  const [items, setItems] = useState<ProfileCatalogListItem[]>([]);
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
      if (typeFilter !== 'ALL' && item.profile.profileType !== typeFilter) {
        return false;
      }

      if (!normalizedQuery && !normalizedCodeQuery) {
        return true;
      }

      const searchHaystack = [
        item.profile.normalizedName,
        item.profile.normalizedProfileCode,
        item.brand?.normalizedName ?? '',
        item.system?.normalizedName ?? '',
      ].join(' ');

      return (
        searchHaystack.includes(normalizedQuery) ||
        item.profile.normalizedProfileCode.includes(normalizedCodeQuery)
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
      const nextItems = await listProfileCatalogItems();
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
        title="PVC Profil Katalogu"
        subtitle="Profil kodlari, seri ve kaynak takibi"
        rightAction={<AppButton label="Geri" variant="ghost" onPress={() => router.back()} />}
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
                {filter === 'ALL' ? 'Tumu' : profileTypeLabels[filter]}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <AppCard style={styles.infoCard}>
        <Text style={styles.infoTitle}>Faz 1 kapsamı</Text>
        <Text style={styles.caption}>
          Bu ekran simdilik global katalog verisini listeler. Dogrulanmamis teknik veri uretim hesabinda
          kullanilmaz; bilinmeyen olculer bos tutulur.
        </Text>
        <AppButton
          label="Taslak profil orneklerini yukle"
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
            <Text style={styles.resultCount}>{filteredItems.length} profil</Text>
            <Text style={styles.resultHint}>Kod, seri, olcu ve durum satir halinde</Text>
          </View>
          {filteredItems.length > 0 ? (
            <View style={styles.tableHeader}>
              <Text style={[styles.tableHeaderText, styles.profileColumn]}>Kod / Ad</Text>
              <Text style={[styles.tableHeaderText, styles.brandColumn]}>Marka</Text>
              <Text style={[styles.tableHeaderText, styles.typeColumn]}>Tur</Text>
              <Text style={[styles.tableHeaderText, styles.dimensionColumn]}>Olcu</Text>
              <Text style={[styles.tableHeaderText, styles.statusColumn]}>Durum</Text>
            </View>
          ) : null}
          {filteredItems.map((item) => (
            <ProfileRow key={item.profile.id} item={item} />
          ))}
          {filteredItems.length === 0 ? (
            <AppCard>
              <Text style={styles.emptyTitle}>Profil kaydi yok</Text>
              <Text style={styles.caption}>
                Gercek profil verileri resmi kataloglardan girilmeli. Test icin demo taslak verisi olusturabilirsin.
              </Text>
            </AppCard>
          ) : null}
        </View>
      )}
    </AppScreen>
  );
}

function ProfileRow({ item }: { item: ProfileCatalogListItem }) {
  const productionBlocked = !item.profile.productionUsageAllowed || item.profile.verificationStatus !== 'VERIFIED';

  return (
    <View style={[styles.tableRow, productionBlocked ? styles.draftRow : null]}>
      <View style={[styles.tableCell, styles.profileColumn]}>
        <Text style={styles.profileCode} numberOfLines={1}>
          {item.profile.manufacturerProfileCode}
        </Text>
        <Text style={styles.profileName} numberOfLines={2}>
          {item.profile.name}
        </Text>
        {item.profile.isTestData ? <Text style={styles.testData}>TEST</Text> : null}
      </View>
      <View style={[styles.tableCell, styles.brandColumn]}>
        <Text style={styles.tableText} numberOfLines={1}>
          {item.brand?.name ?? '-'}
        </Text>
        <Text style={styles.tableSubText} numberOfLines={1}>
          {item.system?.name ?? '-'}
        </Text>
      </View>
      <View style={[styles.tableCell, styles.typeColumn]}>
        <Text style={styles.tableText} numberOfLines={2}>
          {profileTypeLabels[item.profile.profileType]}
        </Text>
      </View>
      <View style={[styles.tableCell, styles.dimensionColumn]}>
        <Text style={styles.tableText} numberOfLines={2}>
          {formatDimension(item.dimension)}
        </Text>
        <Text style={styles.tableSubText} numberOfLines={1}>
          {item.source?.title ?? 'Kaynak yok'}
        </Text>
      </View>
      <View style={[styles.tableCell, styles.statusColumn]}>
        <Text style={[styles.statusBadge, productionBlocked ? styles.draftBadge : styles.verifiedBadge]}>
          {item.profile.verificationStatus === 'VERIFIED' ? 'VERIFIED' : 'DRAFT'}
        </Text>
        <Text style={styles.tableSubText}>{productionBlocked ? 'Uretim yok' : 'Uretim var'}</Text>
      </View>
    </View>
  );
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
    minHeight: 44,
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
