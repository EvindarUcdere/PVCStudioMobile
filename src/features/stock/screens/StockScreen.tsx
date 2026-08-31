import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { AppButton } from '../../../components/ui/AppButton';
import { AppCard } from '../../../components/ui/AppCard';
import { AppHeader } from '../../../components/ui/AppHeader';
import { AppScreen } from '../../../components/ui/AppScreen';
import { EmptyState } from '../../../components/ui/EmptyState';
import { createStockRepository } from '../../../database/repositories/createRepositories';
import { seedSampleStockItems } from '../../../database/seeds/seedSampleStockItems';
import {
  StockItem,
  StockItemType,
  StockUnit,
  stockItemTypeLabels,
  stockUnitLabels,
} from '../../../domain/inventory/entities/StockItem';
import {
  getAvailableQuantity,
  InventoryItem,
  InventoryItemType,
  InventoryTrackingPolicy,
  InventoryUnit,
  StockMovement,
} from '../../../domain/inventory/realInventory';
import { getActiveCompanyId } from '../../../services/firebase/companyWorkspaceService';
import { backupStockItemToCloud } from '../../../services/firebase/fullSyncService';
import {
  applyInventoryMovement,
  listInventoryItems,
  listStockMovements,
  saveInventoryItem,
} from '../../../services/firebase/inventoryCloudService';
import { logger } from '../../../services/logger';
import { controlSizes, colors, radius, spacing, typography } from '../../../theme';
import { maxMoneyAmount, maxStockQuantity, sanitizeDecimalInput } from '../../../utils/inputValidation';
import { navigateBackOrReplace } from '../../../navigation/safeNavigation';

type StockForm = {
  name: string;
  type: StockItemType;
  quantity: string;
  unit: StockUnit;
  minimumQuantity: string;
  purchasePrice: string;
  notes: string;
  materialCode: string;
  materialKind: string;
  color: string;
  productTip: string;
  priceGroup: string;
  standardLength: string;
  packageQuantity: string;
  group1Price: string;
  group2Price: string;
  group3Price: string;
};

type StockTypeFilter = 'all' | StockItemType;

type RealInventoryForm = {
  itemType: InventoryItemType;
  referenceId: string;
  stockCode: string;
  name: string;
  unit: InventoryUnit;
  trackingPolicy: InventoryTrackingPolicy;
  quantity: string;
  minimumQuantity: string;
  location: string;
  color: string;
  variant: string;
  stockLengthMm: string;
  note: string;
};

const defaultForm: StockForm = {
  name: '',
  type: 'pvc_profile',
  quantity: '',
  unit: 'meter',
  minimumQuantity: '',
  purchasePrice: '',
  notes: '',
  materialCode: '',
  materialKind: '',
  color: '',
  productTip: '',
  priceGroup: '',
  standardLength: '',
  packageQuantity: '',
  group1Price: '',
  group2Price: '',
  group3Price: '',
};

const typeOptions: StockItemType[] = [
  'pvc_profile',
  'glass',
  'accessory',
  'hardware',
  'roller_shutter',
  'insect_screen',
  'consumable',
  'other',
];
const unitOptions: StockUnit[] = ['meter', 'square_meter', 'piece', 'set', 'kg', 'box'];
const rollerShutterMaterialKindOptions = ['Beyaz', 'Lamine (Beyaz Prf.)', 'Lamine (Renkli Prf.)'];
const realInventoryTypeOptions: InventoryItemType[] = [
  'PVC_PROFILE',
  'REINFORCEMENT',
  'ACCESSORY',
  'GLASS',
  'PVC_PANEL',
  'INSECT_SCREEN',
  'CONSUMABLE',
  'OTHER',
];
const realInventoryUnitOptions: InventoryUnit[] = ['BAR', 'PIECE', 'METER', 'M2', 'SHEET', 'SET', 'KG', 'BOX'];
const trackingPolicyOptions: InventoryTrackingPolicy[] = ['TRACKED', 'PURCHASE_TO_ORDER', 'NOT_TRACKED'];

const defaultRealInventoryForm: RealInventoryForm = {
  itemType: 'PVC_PROFILE',
  referenceId: '',
  stockCode: '',
  name: '',
  unit: 'BAR',
  trackingPolicy: 'TRACKED',
  quantity: '',
  minimumQuantity: '',
  location: '',
  color: '',
  variant: '',
  stockLengthMm: '',
  note: '',
};

export function StockScreen() {
  const params = useLocalSearchParams<{ type?: string; add?: string }>();
  const initialType = isStockItemType(params.type) ? params.type : 'all';
  const [items, setItems] = useState<StockItem[]>([]);
  const [form, setForm] = useState<StockForm>(
    initialType === 'all' ? defaultForm : { ...defaultForm, type: initialType, unit: defaultUnitForType(initialType) },
  );
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<StockTypeFilter>(initialType);
  const [showForm, setShowForm] = useState(params.add === '1');
  const [showLegacyStock, setShowLegacyStock] = useState(params.add === '1' || initialType !== 'all');
  const [showInactive, setShowInactive] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [realInventoryItems, setRealInventoryItems] = useState<InventoryItem[]>([]);
  const [realStockMovements, setRealStockMovements] = useState<StockMovement[]>([]);
  const [realInventoryForm, setRealInventoryForm] = useState<RealInventoryForm>(defaultRealInventoryForm);
  const [realInventoryQuery, setRealInventoryQuery] = useState('');
  const [realInventoryTypeFilter, setRealInventoryTypeFilter] = useState<'all' | InventoryItemType>('all');
  const [selectedRealInventoryId, setSelectedRealInventoryId] = useState<string | null>(null);
  const [showRealInventoryForm, setShowRealInventoryForm] = useState(false);
  const [isRealInventorySaving, setIsRealInventorySaving] = useState(false);
  const saveInFlightRef = useRef(false);
  const toggleInFlightRef = useRef(false);
  const lowStockItems = useMemo(
    () => items.filter((item) => item.isActive && item.quantity <= item.minimumQuantity),
    [items],
  );
  const activeItems = useMemo(() => items.filter((item) => item.isActive), [items]);
  const stockValue = useMemo(
    () =>
      activeItems.reduce(
        (total, item) => total + item.quantity * (item.purchasePrice ?? 0),
        0,
      ),
    [activeItems],
  );
  const visibleItems = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase('tr-TR');
    return items.filter((item) => {
      if (typeFilter !== 'all' && item.type !== typeFilter) {
        return false;
      }

      if (!normalizedQuery) {
        return true;
      }

      return [
        item.name,
        item.notes ?? '',
        stockItemTypeLabels[item.type],
        ...Object.values(item.metadata).map((value) => (value === null ? '' : String(value))),
      ]
        .join(' ')
        .toLocaleLowerCase('tr-TR')
        .includes(normalizedQuery);
    });
  }, [items, query, typeFilter]);
  const legacyListItems = showLegacyStock ? visibleItems : [];
  const visibleRealInventoryItems = useMemo(() => {
    const normalizedQuery = realInventoryQuery.trim().toLocaleLowerCase('tr-TR');
    return realInventoryItems.filter((item) => {
      if (realInventoryTypeFilter !== 'all' && item.itemType !== realInventoryTypeFilter) {
        return false;
      }

      if (!normalizedQuery) {
        return true;
      }

      return [
        item.name,
        item.stockCode ?? '',
        item.referenceId,
        item.color ?? '',
        item.variant ?? '',
        item.location ?? '',
        item.itemType,
      ]
        .join(' ')
        .toLocaleLowerCase('tr-TR')
        .includes(normalizedQuery);
    });
  }, [realInventoryItems, realInventoryQuery, realInventoryTypeFilter]);
  const realInventoryStats = useMemo(
    () => ({
      items: realInventoryItems.length,
      onHand: realInventoryItems.reduce((sum, item) => sum + item.onHandQuantity, 0),
      reserved: realInventoryItems.reduce((sum, item) => sum + item.reservedQuantity, 0),
    }),
    [realInventoryItems],
  );

  const loadStock = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const repository = await createStockRepository();
      const [legacyItems, companyId] = await Promise.all([
        repository.list({ includeInactive: showInactive, limit: 300 }),
        getActiveCompanyId(),
      ]);
      setItems(legacyItems);
      if (companyId) {
        const [inventoryItems, movements] = await Promise.all([
          listInventoryItems(companyId),
          listStockMovements(companyId),
        ]);
        setRealInventoryItems(inventoryItems);
        setRealStockMovements(movements);
      } else {
        setRealInventoryItems([]);
        setRealStockMovements([]);
      }
    } catch (loadError) {
      logger.error('Stock screen load failed', loadError);
      setError('Stok bilgileri yuklenemedi. Firma kodu veya Firestore izinlerini kontrol edin.');
    } finally {
      setIsLoading(false);
    }
  }, [showInactive]);

  useFocusEffect(
    useCallback(() => {
      void loadStock();
    }, [loadStock]),
  );

  useEffect(() => {
    const nextType = isStockItemType(params.type) ? params.type : 'all';
    setTypeFilter(nextType);
    if (params.add === '1' && nextType !== 'all') {
      setEditingItemId(null);
      setForm({ ...defaultForm, type: nextType, unit: defaultUnitForType(nextType) });
      setShowForm(true);
      setShowLegacyStock(true);
    }
  }, [params.add, params.type]);

  function updateForm<Key extends keyof StockForm>(key: Key, value: StockForm[Key]) {
    setForm((current) => ({ ...current, [key]: value }));
    setError(null);
    setMessage(null);
  }

  function updateRealInventoryForm<Key extends keyof RealInventoryForm>(key: Key, value: RealInventoryForm[Key]) {
    setRealInventoryForm((current) => ({ ...current, [key]: value }));
    setError(null);
    setMessage(null);
  }

  async function saveRealInventoryEntry() {
    if (isRealInventorySaving) {
      return;
    }

    const quantity = parseRequiredNumber(realInventoryForm.quantity);
    const minimumQuantity = parseOptionalNumber(realInventoryForm.minimumQuantity);
    const stockLengthMm = parseOptionalNumber(realInventoryForm.stockLengthMm);
    const referenceId = realInventoryForm.referenceId.trim();
    const name = realInventoryForm.name.trim();

    if (!referenceId || !name || quantity === null || quantity <= 0 || minimumQuantity === undefined || stockLengthMm === undefined) {
      setError('Gercek stok icin referans, ad ve pozitif giris miktari dogru girilmeli.');
      return;
    }

    setIsRealInventorySaving(true);
    setError(null);
    setMessage(null);
    try {
      const companyId = await getActiveCompanyId();
      if (!companyId) {
        setError('Gercek stok girisi icin aktif firma bulunamadi.');
        return;
      }

      const existing = realInventoryItems.find((item) => matchesRealInventoryForm(item, realInventoryForm));
      const inventoryItem = existing ?? await saveInventoryItem({
        companyId,
        itemType: realInventoryForm.itemType,
        referenceId,
        stockCode: nullableTrim(realInventoryForm.stockCode) ?? undefined,
        name,
        unit: realInventoryForm.unit,
        onHandQuantity: 0,
        reservedQuantity: 0,
        minimumQuantity: minimumQuantity ?? null,
        location: nullableTrim(realInventoryForm.location),
        color: nullableTrim(realInventoryForm.color),
        variant: nullableTrim(realInventoryForm.variant),
        stockLengthMm: stockLengthMm ?? null,
        trackingPolicy: realInventoryForm.trackingPolicy,
        status: 'ACTIVE',
      });

      if (!inventoryItem) {
        setError('Gercek stok karti kaydedilemedi. Firebase izinlerini kontrol edin.');
        return;
      }

      const movement = await applyInventoryMovement({
        companyId,
        inventoryItemId: inventoryItem.id,
        quantity,
        idempotencyKey: `stock-entry:${inventoryItem.id}:${Date.now()}`,
        movementType: 'IN',
        reason: 'Stok girisi',
        note: nullableTrim(realInventoryForm.note),
      });

      if (!movement || (movement.status !== 'APPLIED' && movement.status !== 'IDEMPOTENT_REPLAY')) {
        setError(movement?.status === 'INVALID_QUANTITY' ? movement.message : 'Stok girisi hareketi kaydedilemedi.');
        return;
      }

      setRealInventoryForm(defaultRealInventoryForm);
      setShowRealInventoryForm(false);
      setMessage(existing ? 'Gercek stok girisi hareket olarak eklendi.' : 'Gercek stok karti acildi ve giris hareketi eklendi.');
      await loadStock();
    } catch (saveError) {
      logger.error('Real inventory entry failed', saveError);
      setError('Gercek stok girisi kaydedilemedi.');
    } finally {
      setIsRealInventorySaving(false);
    }
  }

  async function saveItem() {
    if (saveInFlightRef.current || isSaving) {
      return;
    }

    const quantity = parseRequiredNumber(form.quantity);
    const minimumQuantity = parseRequiredNumber(form.minimumQuantity);
    const purchasePrice = parseOptionalNumber(form.purchasePrice);

    if (!form.name.trim() || quantity === null || minimumQuantity === null || purchasePrice === undefined) {
      setError('Urun adi, miktar ve minimum stok dogru girilmeli.');
      return;
    }

    saveInFlightRef.current = true;
    setIsSaving(true);
    setError(null);
    setMessage(null);
    try {
      const repository = await createStockRepository();
      const saved = await repository.save({
        ...(editingItemId ? { id: editingItemId } : {}),
        name: form.name,
        type: form.type,
        quantity,
        unit: form.unit,
        minimumQuantity,
        purchasePrice,
        notes: nullableTrim(form.notes),
        metadata: buildStockMetadata(form),
      });
      void backupStockItemToCloud(saved);
      setForm(defaultForm);
      setEditingItemId(null);
      setShowForm(false);
      setMessage(editingItemId ? 'Stok urunu guncellendi.' : 'Stok urunu kaydedildi.');
      await loadStock();
    } catch (saveError) {
      logger.error('Stock item save failed', saveError);
      setError('Stok urunu kaydedilemedi.');
    } finally {
      saveInFlightRef.current = false;
      setIsSaving(false);
    }
  }

  async function toggleActive(item: StockItem) {
    if (toggleInFlightRef.current) {
      return;
    }

    Alert.alert(
      item.isActive ? 'Stok urununu pasife al' : 'Stok urununu aktif yap',
      item.isActive
        ? 'Bu urun listede pasif gorunecek, gecmis kayitlar silinmeyecek.'
        : 'Bu urun tekrar aktif stok listesine alinacak.',
      [
        { text: 'Vazgec', style: 'cancel' },
        {
          text: item.isActive ? 'Pasife Al' : 'Aktif Yap',
          onPress: () => {
            void toggleActiveConfirmed(item);
          },
        },
      ],
    );
  }

  async function toggleActiveConfirmed(item: StockItem) {
    toggleInFlightRef.current = true;
    try {
      const repository = await createStockRepository();
      const saved = await repository.setActive(item.id, !item.isActive);
      void backupStockItemToCloud(saved);
      await loadStock();
    } catch (toggleError) {
      logger.error('Stock item active toggle failed', toggleError);
      setError('Stok durumu guncellenemedi.');
    } finally {
      toggleInFlightRef.current = false;
    }
  }

  async function loadSampleStock() {
    setIsSeeding(true);
    setError(null);
    setMessage(null);

    try {
      const result = await seedSampleStockItems();
      result.savedItems.forEach((item) => {
        void backupStockItemToCloud(item);
      });
      setMessage(
        result.created > 0
          ? `${result.created} ornek stok urunu eklendi.`
          : 'Ornek stok zaten yuklu, yeni urun eklenmedi.',
      );
      await loadStock();
    } catch (seedError) {
      logger.error('Sample stock seed failed', seedError);
      setError('Ornek stok yuklenemedi. Firma kodu aktif olmali ve Firestore stok yazma izni olmalidir.');
    } finally {
      setIsSeeding(false);
    }
  }

  function startEditItem(item: StockItem) {
    setEditingItemId(item.id);
    setShowLegacyStock(true);
    setForm({
      name: item.name,
      type: item.type,
      quantity: String(item.quantity).replace('.', ','),
      unit: item.unit,
      minimumQuantity: String(item.minimumQuantity).replace('.', ','),
      purchasePrice: item.purchasePrice === null ? '' : String(item.purchasePrice).replace('.', ','),
      notes: item.notes ?? '',
      materialCode: stringMetadata(item.metadata.materialCode),
      materialKind: stringMetadata(item.metadata.materialKind),
      color: stringMetadata(item.metadata.color),
      productTip: stringMetadata(item.metadata.productTip),
      priceGroup: stringMetadata(item.metadata.priceGroup),
      standardLength: stringMetadata(item.metadata.standardLength),
      packageQuantity: stringMetadata(item.metadata.packageQuantity),
      group1Price: stringMetadata(item.metadata.group1Price),
      group2Price: stringMetadata(item.metadata.group2Price),
      group3Price: stringMetadata(item.metadata.group3Price),
    });
    setShowForm(true);
    setError(null);
    setMessage(null);
  }

  function cancelEdit() {
    setEditingItemId(null);
    setForm(defaultForm);
    setShowForm(false);
    setError(null);
    setMessage(null);
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.keyboard}>
      <AppScreen scroll={false}>
        <AppHeader
          title="Stok"
          subtitle="PVC, cam ve aksesuar takibi"
          rightAction={<AppButton label="Geri" variant="ghost" onPress={() => navigateBackOrReplace()} />}
        />
        {isLoading ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : (
          <FlatList
            data={legacyListItems}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.list}
            ListHeaderComponent={
              <View style={styles.headerContent}>
                <AppCard style={styles.summaryCard}>
                  <View style={styles.summaryHeader}>
                    <View>
                      <Text style={styles.sectionTitle}>Gercek stok</Text>
                      <Text style={styles.caption}>Uretim icin stok kartlari, rezerv ve hareket gecmisi</Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setShowRealInventoryForm((current) => !current)}
                      style={({ pressed }) => [styles.addButton, pressed ? styles.pressed : null]}
                    >
                      <Ionicons name={showRealInventoryForm ? 'close' : 'add'} size={24} color={colors.surface} />
                    </Pressable>
                  </View>
                  <View style={styles.metricRow}>
                    <Metric label="Kart" value={`${realInventoryStats.items}`} />
                    <Metric label="Eldeki" value={formatNumber(realInventoryStats.onHand)} />
                    <Metric label="Rezerve" value={formatNumber(realInventoryStats.reserved)} />
                  </View>
                  <View style={styles.searchRow}>
                    <Ionicons name="search-outline" size={18} color={colors.textSecondary} />
                    <TextInput
                      accessibilityLabel="Gercek stok ara"
                      onChangeText={setRealInventoryQuery}
                      placeholder="Referans, kod, renk veya stok yeri ara"
                      placeholderTextColor={colors.textSecondary}
                      style={styles.searchInput}
                      value={realInventoryQuery}
                    />
                  </View>
                  <View style={styles.chips}>
                    <Chip label="Tumu" selected={realInventoryTypeFilter === 'all'} onPress={() => setRealInventoryTypeFilter('all')} />
                    {realInventoryTypeOptions.map((type) => (
                      <Chip
                        key={type}
                        label={realInventoryTypeLabel(type)}
                        selected={realInventoryTypeFilter === type}
                        onPress={() => setRealInventoryTypeFilter(type)}
                      />
                    ))}
                  </View>
                  {showRealInventoryForm ? (
                    <View style={styles.realInventoryForm}>
                      <Text style={styles.formSectionTitle}>Stok girisi</Text>
                      <View style={styles.chips}>
                        {realInventoryTypeOptions.map((type) => (
                          <Chip
                            key={type}
                            label={realInventoryTypeLabel(type)}
                            selected={realInventoryForm.itemType === type}
                            onPress={() => updateRealInventoryForm('itemType', type)}
                          />
                        ))}
                      </View>
                      <View style={styles.chips}>
                        {realInventoryUnitOptions.map((unit) => (
                          <Chip
                            key={unit}
                            label={unit}
                            selected={realInventoryForm.unit === unit}
                            onPress={() => updateRealInventoryForm('unit', unit)}
                          />
                        ))}
                      </View>
                      <View style={styles.chips}>
                        {trackingPolicyOptions.map((policy) => (
                          <Chip
                            key={policy}
                            label={trackingPolicyLabel(policy)}
                            selected={realInventoryForm.trackingPolicy === policy}
                            onPress={() => updateRealInventoryForm('trackingPolicy', policy)}
                          />
                        ))}
                      </View>
                      <TextInput
                        accessibilityLabel="Referans id"
                        onChangeText={(value) => updateRealInventoryForm('referenceId', value)}
                        placeholder="Uretim referans id"
                        placeholderTextColor={colors.textSecondary}
                        style={styles.input}
                        value={realInventoryForm.referenceId}
                      />
                      <Text style={styles.caption}>
                        Profil: profil sistem id/kodu. Aksesuar: BOM accessoryId. PVC dolgu: pvc-panel. Sineklik: insect-screen:fixed, insect-screen:sliding-horizontal veya insect-screen:sliding-vertical. Vida: screw. Sarf: sarf kuralindaki referans kodu.
                      </Text>
                      <View style={styles.row}>
                        <TextInput
                          accessibilityLabel="Stok kodu"
                          onChangeText={(value) => updateRealInventoryForm('stockCode', value)}
                          placeholder="Stok kodu"
                          placeholderTextColor={colors.textSecondary}
                          style={[styles.input, styles.flexInput]}
                          value={realInventoryForm.stockCode}
                        />
                        <TextInput
                          accessibilityLabel="Giris miktari"
                          keyboardType="numeric"
                          onChangeText={(value) => updateRealInventoryForm('quantity', sanitizeDecimalInput(value))}
                          placeholder="Giris"
                          placeholderTextColor={colors.textSecondary}
                          style={[styles.input, styles.flexInput]}
                          value={realInventoryForm.quantity}
                        />
                      </View>
                      <TextInput
                        accessibilityLabel="Stok adi"
                        onChangeText={(value) => updateRealInventoryForm('name', value)}
                        placeholder="Stok adi"
                        placeholderTextColor={colors.textSecondary}
                        style={styles.input}
                        value={realInventoryForm.name}
                      />
                      <View style={styles.row}>
                        <TextInput
                          accessibilityLabel="Renk"
                          onChangeText={(value) => updateRealInventoryForm('color', value)}
                          placeholder="Renk"
                          placeholderTextColor={colors.textSecondary}
                          style={[styles.input, styles.flexInput]}
                          value={realInventoryForm.color}
                        />
                        <TextInput
                          accessibilityLabel="Varyant"
                          onChangeText={(value) => updateRealInventoryForm('variant', value)}
                          placeholder="Varyant"
                          placeholderTextColor={colors.textSecondary}
                          style={[styles.input, styles.flexInput]}
                          value={realInventoryForm.variant}
                        />
                      </View>
                      <View style={styles.row}>
                        <TextInput
                          accessibilityLabel="Stok boyu mm"
                          keyboardType="numeric"
                          onChangeText={(value) => updateRealInventoryForm('stockLengthMm', sanitizeDecimalInput(value))}
                          placeholder="Boy mm"
                          placeholderTextColor={colors.textSecondary}
                          style={[styles.input, styles.flexInput]}
                          value={realInventoryForm.stockLengthMm}
                        />
                        <TextInput
                          accessibilityLabel="Minimum miktar"
                          keyboardType="numeric"
                          onChangeText={(value) => updateRealInventoryForm('minimumQuantity', sanitizeDecimalInput(value))}
                          placeholder="Min."
                          placeholderTextColor={colors.textSecondary}
                          style={[styles.input, styles.flexInput]}
                          value={realInventoryForm.minimumQuantity}
                        />
                      </View>
                      <TextInput
                        accessibilityLabel="Stok yeri"
                        onChangeText={(value) => updateRealInventoryForm('location', value)}
                        placeholder="Stok yeri"
                        placeholderTextColor={colors.textSecondary}
                        style={styles.input}
                        value={realInventoryForm.location}
                      />
                      <TextInput
                        accessibilityLabel="Stok girisi notu"
                        onChangeText={(value) => updateRealInventoryForm('note', value)}
                        placeholder="Hareket notu"
                        placeholderTextColor={colors.textSecondary}
                        style={styles.input}
                        value={realInventoryForm.note}
                      />
                      <AppButton
                        label="Stok Girisi Kaydet"
                        loading={isRealInventorySaving}
                        disabled={isRealInventorySaving}
                        onPress={() => void saveRealInventoryEntry()}
                      />
                    </View>
                  ) : null}
                  {visibleRealInventoryItems.length === 0 ? (
                    <Text style={styles.caption}>Gercek stok karti bulunamadi.</Text>
                  ) : (
                    visibleRealInventoryItems.slice(0, 8).map((item) => (
                      <RealInventoryRow
                        key={item.id}
                        item={item}
                        movements={realStockMovements.filter((movement) => movement.inventoryItemId === item.id)}
                        expanded={selectedRealInventoryId === item.id}
                        onPress={() => setSelectedRealInventoryId((current) => (current === item.id ? null : item.id))}
                      />
                    ))
                  )}
                  {visibleRealInventoryItems.length > 8 ? (
                    <Text style={styles.caption}>Ilk 8 kart gosteriliyor. Arama ile daraltabilirsiniz.</Text>
                  ) : null}
                </AppCard>

                <AppCard style={styles.summaryCard}>
                  <View style={styles.summaryHeader}>
                    <View>
                      <Text style={styles.sectionTitle}>Eski/lokal stok listesi</Text>
                      <Text style={styles.caption}>Onceki kayitlar ve fiyat listesi uyumlulugu</Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setShowLegacyStock((current) => !current)}
                      style={({ pressed }) => [styles.addButton, pressed ? styles.pressed : null]}
                    >
                      <Ionicons name={showLegacyStock ? 'chevron-up' : 'chevron-down'} size={24} color={colors.surface} />
                    </Pressable>
                  </View>
                  <View style={styles.metricRow}>
                    <Metric label="Aktif" value={`${activeItems.length}`} />
                    <Metric label="Dusuk" value={`${lowStockItems.length}`} tone={lowStockItems.length > 0 ? 'warning' : 'ok'} />
                    <Metric label="Deger" value={formatCurrency(stockValue)} />
                  </View>
                  {error ? <Text style={styles.error}>{error}</Text> : null}
                  {showLegacyStock ? (
                    <>
                      <View style={styles.legacyActionRow}>
                        <AppButton
                          label={showForm ? 'Eski Ekleme Formunu Kapat' : 'Eski Stok Urunu Ekle'}
                          variant="secondary"
                          onPress={() => setShowForm((current) => !current)}
                          style={styles.flexButton}
                        />
                      </View>
                      <View style={styles.searchRow}>
                        <Ionicons name="search-outline" size={18} color={colors.textSecondary} />
                        <TextInput
                          accessibilityLabel="Stok ara"
                          onChangeText={setQuery}
                          placeholder="Urun, kod, tur veya not ara"
                          placeholderTextColor={colors.textSecondary}
                          style={styles.searchInput}
                          value={query}
                        />
                      </View>
                      <View style={styles.optionGroup}>
                        <Text style={styles.optionLabel}>Kategori</Text>
                        <View style={styles.chips}>
                          <Chip label="Tumu" selected={typeFilter === 'all'} onPress={() => setTypeFilter('all')} />
                          {typeOptions.map((type) => (
                            <Chip
                              key={type}
                              label={stockItemTypeLabels[type]}
                              selected={typeFilter === type}
                              onPress={() => setTypeFilter(type)}
                            />
                          ))}
                        </View>
                      </View>
                    </>
                  ) : (
                    <Text style={styles.caption}>
                      Uretim icin Gercek stok kullanilir. Eski liste yalnizca gecis ve fiyat uyumlulugu icin kapali tutulur.
                    </Text>
                  )}
                </AppCard>

                {showLegacyStock && items.length === 0 ? (
                  <AppCard style={styles.emptyStockCard}>
                    <Text style={styles.sectionTitle}>Eski liste bos</Text>
                    <Text style={styles.caption}>
                      Gecis testleri icin ornek PVC profil, cam, panjur, sineklik ve aksesuar listesini yukleyebilirsiniz.
                    </Text>
                    <AppButton
                      label="Ornek eski liste yukle"
                      loading={isSeeding}
                      disabled={isSeeding}
                      onPress={() => void loadSampleStock()}
                    />
                  </AppCard>
                ) : null}

                {showLegacyStock && showForm ? (
                <AppCard style={styles.formCard}>
                  <View style={styles.formTitleRow}>
                    <Text style={styles.sectionTitle}>{editingItemId ? 'Stok urununu duzenle' : 'Stok urunu ekle'}</Text>
                    {editingItemId ? (
                      <AppButton label="Vazgec" variant="ghost" onPress={cancelEdit} style={styles.smallButton} />
                    ) : null}
                  </View>
                  <TextInput
                    accessibilityLabel="Urun adi"
                    onChangeText={(value) => updateForm('name', value)}
                    placeholder="Orn: 70'lik beyaz profil"
                    placeholderTextColor={colors.textSecondary}
                    style={styles.input}
                    value={form.name}
                  />
                  {editingItemId ? (
                    <View style={styles.readonlyTypeRow}>
                      <Text style={styles.readonlyTypeLabel}>Urun turu</Text>
                      <Text style={styles.readonlyTypeValue}>{stockItemTypeLabels[form.type]}</Text>
                    </View>
                  ) : (
                    <View style={styles.chips}>
                      {typeOptions.map((type) => (
                        <Chip
                          key={type}
                          label={stockItemTypeLabels[type]}
                          selected={form.type === type}
                          onPress={() => updateForm('type', type)}
                        />
                      ))}
                    </View>
                  )}
                  <View style={styles.row}>
                    <TextInput
                      accessibilityLabel="Miktar"
                      keyboardType="numeric"
                      onChangeText={(value) => updateForm('quantity', sanitizeDecimalInput(value))}
                      placeholder="Miktar"
                      placeholderTextColor={colors.textSecondary}
                      style={[styles.input, styles.flexInput]}
                      value={form.quantity}
                    />
                    <TextInput
                      accessibilityLabel="Minimum stok"
                      keyboardType="numeric"
                      onChangeText={(value) => updateForm('minimumQuantity', sanitizeDecimalInput(value))}
                      placeholder="Min."
                      placeholderTextColor={colors.textSecondary}
                      style={[styles.input, styles.flexInput]}
                      value={form.minimumQuantity}
                    />
                  </View>
                  <View style={styles.chips}>
                    {unitOptions.map((unit) => (
                      <Chip
                        key={unit}
                        label={stockUnitLabels[unit]}
                        selected={form.unit === unit}
                        onPress={() => updateForm('unit', unit)}
                      />
                    ))}
                  </View>
                  <TextInput
                    accessibilityLabel="Alis fiyati"
                    keyboardType="numeric"
                    onChangeText={(value) => updateForm('purchasePrice', sanitizeDecimalInput(value))}
                    placeholder="Alis fiyati opsiyonel"
                    placeholderTextColor={colors.textSecondary}
                    style={styles.input}
                    value={form.purchasePrice}
                  />
                  {form.type === 'roller_shutter' ? (
                    <View style={styles.categoryFields}>
                      <Text style={styles.formSectionTitle}>Panjur bilgileri</Text>
                      <TextInput
                        accessibilityLabel="Malzeme kodu"
                        onChangeText={(value) => updateForm('materialCode', value)}
                        placeholder="Malzeme kodu"
                        placeholderTextColor={colors.textSecondary}
                        style={styles.input}
                        value={form.materialCode}
                      />
                      <View style={styles.optionGroup}>
                        <Text style={styles.optionLabel}>Malzeme cinsi</Text>
                        <View style={styles.chips}>
                          {rollerShutterMaterialKindOptions.map((kind) => (
                            <Chip
                              key={kind}
                              label={kind}
                              selected={form.materialKind === kind}
                              onPress={() => updateForm('materialKind', kind)}
                            />
                          ))}
                        </View>
                      </View>
                      <View style={styles.row}>
                        <TextInput
                          accessibilityLabel="Renk"
                          onChangeText={(value) => updateForm('color', value)}
                          placeholder="Renk / kod"
                          placeholderTextColor={colors.textSecondary}
                          style={[styles.input, styles.flexInput]}
                          value={form.color}
                        />
                      </View>
                      <View style={styles.row}>
                        <TextInput
                          accessibilityLabel="Tip"
                          onChangeText={(value) => updateForm('productTip', value)}
                          placeholder="Tip"
                          placeholderTextColor={colors.textSecondary}
                          style={[styles.input, styles.flexInput]}
                          value={form.productTip}
                        />
                        <TextInput
                          accessibilityLabel="Fiyat grubu"
                          onChangeText={(value) => updateForm('priceGroup', value)}
                          placeholder="Fiyat grubu"
                          placeholderTextColor={colors.textSecondary}
                          style={[styles.input, styles.flexInput]}
                          value={form.priceGroup}
                        />
                      </View>
                      <View style={styles.row}>
                        <TextInput
                          accessibilityLabel="Standart boy"
                          keyboardType="numeric"
                          onChangeText={(value) => updateForm('standardLength', sanitizeDecimalInput(value))}
                          placeholder="Std boy"
                          placeholderTextColor={colors.textSecondary}
                          style={[styles.input, styles.flexInput]}
                          value={form.standardLength}
                        />
                        <TextInput
                          accessibilityLabel="Ambalaj miktar adedi"
                          keyboardType="numeric"
                          onChangeText={(value) => updateForm('packageQuantity', sanitizeDecimalInput(value))}
                          placeholder="Ambalaj adet"
                          placeholderTextColor={colors.textSecondary}
                          style={[styles.input, styles.flexInput]}
                          value={form.packageQuantity}
                        />
                      </View>
                      <View style={styles.row}>
                        <TextInput
                          accessibilityLabel="1 Grup fiyati"
                          keyboardType="numeric"
                          onChangeText={(value) => updateForm('group1Price', sanitizeDecimalInput(value))}
                          placeholder="1 Grup TL/mt"
                          placeholderTextColor={colors.textSecondary}
                          style={[styles.input, styles.flexInput]}
                          value={form.group1Price}
                        />
                        <TextInput
                          accessibilityLabel="2 Grup fiyati"
                          keyboardType="numeric"
                          onChangeText={(value) => updateForm('group2Price', sanitizeDecimalInput(value))}
                          placeholder="2 Grup TL/mt"
                          placeholderTextColor={colors.textSecondary}
                          style={[styles.input, styles.flexInput]}
                          value={form.group2Price}
                        />
                      </View>
                      <TextInput
                        accessibilityLabel="3 Grup fiyati"
                        keyboardType="numeric"
                        onChangeText={(value) => updateForm('group3Price', sanitizeDecimalInput(value))}
                        placeholder="3 Grup TL/mt"
                        placeholderTextColor={colors.textSecondary}
                        style={styles.input}
                        value={form.group3Price}
                      />
                    </View>
                  ) : null}
                  <TextInput
                    accessibilityLabel="Not"
                    multiline
                    onChangeText={(value) => updateForm('notes', value)}
                    placeholder="Not"
                    placeholderTextColor={colors.textSecondary}
                    style={[styles.input, styles.noteInput]}
                    textAlignVertical="top"
                    value={form.notes}
                  />
                  {message ? <Text style={styles.success}>{message}</Text> : null}
                  <AppButton
                    label={editingItemId ? 'Guncelle' : 'Kaydet'}
                    loading={isSaving}
                    disabled={isSaving}
                    onPress={() => void saveItem()}
                  />
                </AppCard>
                ) : null}
                {showLegacyStock ? (
                  <>
                    <View style={styles.listHeader}>
                      <Text style={styles.resultCount}>{visibleItems.length} urun</Text>
                      <AppButton
                        label={showInactive ? 'Sadece Aktif' : 'Pasifleri Goster'}
                        variant="secondary"
                        onPress={() => setShowInactive((current) => !current)}
                        style={styles.smallButton}
                      />
                    </View>
                    {typeFilter === 'roller_shutter' ? (
                      <AppCard style={styles.helpCard}>
                        <Text style={styles.helpTitle}>Storbox panjur kitleri</Text>
                        <Text style={styles.caption}>
                          Kitler yuklendiyse aramada 1370 veya 1371 koduyla bulunur. Gormuyorsan asagidaki butonla
                          panjur orneklerini Firebase stok listene ekle/guncelle.
                        </Text>
                        <AppButton
                          label="Storbox panjur ve kitleri yukle/guncelle"
                          variant="secondary"
                          loading={isSeeding}
                          disabled={isSeeding}
                          onPress={() => void loadSampleStock()}
                        />
                      </AppCard>
                    ) : null}
                    <AppButton
                      label="Ornek eski stok ve aksesuar yukle"
                      variant="secondary"
                      loading={isSeeding}
                      disabled={isSeeding}
                      onPress={() => void loadSampleStock()}
                      style={styles.seedButton}
                    />
                    <View style={styles.tableHeader}>
                      <Text style={[styles.tableHeaderText, styles.productCell]}>Urun</Text>
                      <Text style={[styles.tableHeaderText, styles.typeCell]}>Tur</Text>
                      <Text style={[styles.tableHeaderText, styles.quantityCell]}>Miktar</Text>
                      <Text style={[styles.tableHeaderText, styles.priceCell]}>Alis</Text>
                      <Text style={[styles.tableHeaderText, styles.statusCell]}>Durum</Text>
                    </View>
                  </>
                ) : null}
              </View>
            }
            renderItem={({ item }) => (
              <StockRow
                item={item}
                onEdit={() => startEditItem(item)}
                onToggleActive={() => void toggleActive(item)}
              />
            )}
            ListEmptyComponent={showLegacyStock ? (
              <EmptyState
                title="Stok urunu yok"
                description="Kullanmak isterseniz PVC, cam ve aksesuar stoklarini buradan takip edebilirsiniz."
                action={
                  <AppButton
                    label="Ornek stok ve aksesuar yukle"
                    loading={isSeeding}
                    disabled={isSeeding}
                    onPress={() => void loadSampleStock()}
                  />
                }
              />
            ) : null}
          />
        )}
      </AppScreen>
    </KeyboardAvoidingView>
  );
}

function StockRow({
  item,
  onEdit,
  onToggleActive,
}: {
  item: StockItem;
  onEdit: () => void;
  onToggleActive: () => void;
}) {
  const lowStock = item.isActive && item.quantity <= item.minimumQuantity;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onEdit}
      style={({ pressed }) => [
        styles.tableRow,
        !item.isActive ? styles.inactiveTableRow : null,
        pressed ? styles.pressed : null,
      ]}
    >
      <View style={[styles.tableCell, styles.productCell]}>
        <View style={styles.productTitleRow}>
          <View style={styles.typeIcon}>
            <Ionicons name={getStockIcon(item.type)} size={16} color={colors.primary} />
          </View>
          <View style={styles.productTextColumn}>
            <Text style={styles.itemTitle} numberOfLines={2}>
              {item.name}
            </Text>
        {item.notes ? (
          <Text style={styles.tableSubText} numberOfLines={1}>
            {item.notes}
          </Text>
        ) : null}
        {item.type === 'roller_shutter' ? (
          <Text style={styles.tableSubText} numberOfLines={1}>
            {formatRollerShutterMeta(item)}
          </Text>
        ) : null}
      </View>
        </View>
      </View>
      <View style={[styles.tableCell, styles.typeCell]}>
        <Text style={styles.tableText}>{stockItemTypeLabels[item.type]}</Text>
      </View>
      <View style={[styles.tableCell, styles.quantityCell]}>
        <Text style={styles.tableText}>{formatNumber(item.quantity)}</Text>
        <Text style={styles.tableSubText}>{stockUnitLabels[item.unit]}</Text>
        <Text style={styles.tableSubText}>Min {formatNumber(item.minimumQuantity)}</Text>
      </View>
      <View style={[styles.tableCell, styles.priceCell]}>
        <Text style={styles.tableText}>{item.purchasePrice !== null ? formatCurrency(item.purchasePrice) : '-'}</Text>
      </View>
      <View style={[styles.tableCell, styles.statusCell]}>
        <Pressable
          accessibilityRole="button"
          onPress={onToggleActive}
          style={[styles.statusPill, lowStock ? styles.lowBadge : item.isActive ? styles.okBadge : styles.passiveBadge]}
        >
          <Text style={styles.badgeText}>{lowStock ? 'Dusuk' : item.isActive ? 'Aktif' : 'Pasif'}</Text>
        </Pressable>
      </View>
    </Pressable>
  );
}

function RealInventoryRow({
  item,
  movements,
  expanded,
  onPress,
}: {
  item: InventoryItem;
  movements: StockMovement[];
  expanded: boolean;
  onPress: () => void;
}) {
  const available = getAvailableQuantity(item);
  const isLow = typeof item.minimumQuantity === 'number' && available <= item.minimumQuantity;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.realInventoryRow, pressed ? styles.pressed : null]}
    >
      <View style={styles.realInventoryRowHeader}>
        <View style={styles.productTextColumn}>
          <Text style={styles.itemTitle}>{item.name}</Text>
          <Text style={styles.tableSubText} numberOfLines={2}>
            {realInventoryTypeLabel(item.itemType)} - Ref {item.referenceId}
            {item.stockCode ? ` - Kod ${item.stockCode}` : ''}
          </Text>
          <Text style={styles.tableSubText}>
            {[item.color, item.variant, item.stockLengthMm ? `${item.stockLengthMm} mm` : null, item.location]
              .filter(Boolean)
              .join(' / ') || 'Varyant bilgisi yok'}
          </Text>
        </View>
        <View style={styles.realInventoryNumbers}>
          <Text style={styles.tableText}>{formatNumber(available)} {item.unit}</Text>
          <Text style={styles.tableSubText}>Eldeki {formatNumber(item.onHandQuantity)}</Text>
          <Text style={styles.tableSubText}>Rezerve {formatNumber(item.reservedQuantity)}</Text>
        </View>
      </View>
      <View style={styles.chips}>
        <View style={[styles.statusPill, isLow ? styles.lowBadge : styles.okBadge]}>
          <Text style={styles.badgeText}>{isLow ? 'Dusuk' : stockStatusLabel(item.trackingPolicy)}</Text>
        </View>
      </View>
      {expanded ? (
        <View style={styles.movementHistory}>
          <Text style={styles.formSectionTitle}>Hareket gecmisi</Text>
          {movements.length === 0 ? (
            <Text style={styles.caption}>Bu stok kartinda hareket yok.</Text>
          ) : (
            movements.slice(0, 6).map((movement) => (
              <View key={movement.id} style={styles.movementRow}>
                <Text style={styles.tableText}>{movementTypeLabel(movement.movementType)}</Text>
                <Text style={styles.tableSubText}>
                  {formatNumber(movement.quantity)} {movement.unit} - {formatDateTime(movement.createdAt)}
                </Text>
                {movement.reason || movement.note ? (
                  <Text style={styles.tableSubText}>{[movement.reason, movement.note].filter(Boolean).join(' - ')}</Text>
                ) : null}
              </View>
            ))
          )}
        </View>
      ) : null}
    </Pressable>
  );
}

function Metric({ label, value, tone = 'neutral' }: { label: string; value: string; tone?: 'neutral' | 'warning' | 'ok' }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={[styles.metricValue, tone === 'warning' ? styles.metricWarning : tone === 'ok' ? styles.metricOk : null]}>
        {value}
      </Text>
    </View>
  );
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        selected ? styles.chipSelected : null,
        pressed ? styles.pressed : null,
      ]}
    >
      <Text style={[styles.chipText, selected ? styles.chipTextSelected : null]}>{label}</Text>
    </Pressable>
  );
}

function parseRequiredNumber(value: string): number | null {
  if (!value.trim()) {
    return null;
  }

  const parsed = Number(value.replace(',', '.').trim());
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= maxStockQuantity ? parsed : null;
}

function parseOptionalNumber(value: string): number | null | undefined {
  if (!value.trim()) {
    return null;
  }

  const parsed = Number(value.replace(',', '.').trim());
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= maxMoneyAmount ? parsed : undefined;
}

function nullableTrim(value: string): string | null {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function matchesRealInventoryForm(item: InventoryItem, form: RealInventoryForm): boolean {
  return (
    item.itemType === form.itemType &&
    item.referenceId === form.referenceId.trim() &&
    item.unit === form.unit &&
    item.color === nullableTrim(form.color) &&
    item.variant === nullableTrim(form.variant) &&
    item.stockLengthMm === (parseOptionalNumber(form.stockLengthMm) ?? null)
  );
}

function realInventoryTypeLabel(type: InventoryItemType): string {
  const labels: Record<InventoryItemType, string> = {
    PVC_PROFILE: 'PVC profil',
    REINFORCEMENT: 'Destek saci',
    ACCESSORY: 'Aksesuar',
    GLASS: 'Cam',
    PVC_PANEL: 'PVC dolgu',
    INSECT_SCREEN: 'Sineklik',
    CONSUMABLE: 'Sarf',
    OTHER: 'Diger',
  };
  return labels[type];
}

function trackingPolicyLabel(policy: InventoryTrackingPolicy): string {
  const labels: Record<InventoryTrackingPolicy, string> = {
    TRACKED: 'Stoktan takip',
    PURCHASE_TO_ORDER: 'Tedarik',
    NOT_TRACKED: 'Takip yok',
  };
  return labels[policy];
}

function stockStatusLabel(policy: InventoryTrackingPolicy): string {
  return policy === 'TRACKED' ? 'Yeterli' : trackingPolicyLabel(policy);
}

function movementTypeLabel(type: StockMovement['movementType']): string {
  const labels: Record<StockMovement['movementType'], string> = {
    IN: 'Giris',
    RESERVE: 'Rezerv',
    RELEASE: 'Cozum',
    CONSUME: 'Cikis',
    ADJUST: 'Duzeltme',
    RETURN: 'Iade',
  };
  return labels[type];
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' });
}

function buildStockMetadata(form: StockForm): StockItem['metadata'] {
  if (form.type !== 'roller_shutter') {
    return {};
  }

  return {
    materialCode: nullableTrim(form.materialCode),
    materialKind: nullableTrim(form.materialKind),
    color: nullableTrim(form.color),
    productTip: nullableTrim(form.productTip),
    priceGroup: nullableTrim(form.priceGroup),
    standardLength: numberMetadata(form.standardLength),
    packageQuantity: numberMetadata(form.packageQuantity),
    group1Price: numberMetadata(form.group1Price),
    group2Price: numberMetadata(form.group2Price),
    group3Price: numberMetadata(form.group3Price),
  };
}

function numberMetadata(value: string): number | null {
  if (!value.trim()) {
    return null;
  }

  const parsed = Number(value.replace(',', '.').trim());
  return Number.isFinite(parsed) ? parsed : null;
}

function stringMetadata(value: StockItem['metadata'][string] | undefined): string {
  if (value === null || value === undefined) {
    return '';
  }

  return String(value).replace('.', ',');
}

function formatCurrency(value: number): string {
  return `${Math.round(value).toLocaleString('tr-TR')} TL`;
}

function formatNumber(value: number): string {
  return value.toLocaleString('tr-TR', { maximumFractionDigits: 2 });
}

function formatRollerShutterMeta(item: StockItem): string {
  const parts = [
    item.metadata.materialCode ? `Kod ${item.metadata.materialCode}` : null,
    item.metadata.materialKind ? `${item.metadata.materialKind}` : null,
    item.metadata.color ? `Renk ${item.metadata.color}` : null,
    item.metadata.productTip ? `Tip ${item.metadata.productTip}` : null,
    item.metadata.group1Price ? `G1 ${formatNumber(Number(item.metadata.group1Price))}` : null,
    item.metadata.group2Price ? `G2 ${formatNumber(Number(item.metadata.group2Price))}` : null,
    item.metadata.group3Price ? `G3 ${formatNumber(Number(item.metadata.group3Price))}` : null,
  ].filter(Boolean);

  return parts.length > 0 ? parts.join(' - ') : 'Panjur detay bilgisi yok';
}

function getStockIcon(type: StockItemType): keyof typeof Ionicons.glyphMap {
  switch (type) {
    case 'pvc_profile':
      return 'reorder-three-outline';
    case 'glass':
      return 'tablet-portrait-outline';
    case 'accessory':
      return 'construct-outline';
    case 'hardware':
      return 'settings-outline';
    case 'roller_shutter':
      return 'albums-outline';
    case 'insect_screen':
      return 'grid-outline';
    case 'consumable':
      return 'cube-outline';
    case 'other':
      return 'ellipsis-horizontal-outline';
  }
}

function isStockItemType(value: unknown): value is StockItemType {
  return typeof value === 'string' && typeOptions.includes(value as StockItemType);
}

function defaultUnitForType(type: StockItemType): StockUnit {
  switch (type) {
    case 'pvc_profile':
      return 'meter';
    case 'glass':
    case 'roller_shutter':
      return 'square_meter';
    case 'accessory':
    case 'hardware':
    case 'insect_screen':
      return 'set';
    case 'consumable':
      return 'box';
    case 'other':
      return 'piece';
  }
}

const styles = StyleSheet.create({
  keyboard: {
    flex: 1,
  },
  center: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
  list: {
    gap: 0,
    paddingBottom: spacing.xxl,
  },
  emptyList: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  headerContent: {
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  summaryCard: {
    gap: spacing.sm,
  },
  summaryHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  addButton: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radius.full,
    height: controlSizes.medium,
    justifyContent: 'center',
    width: 44,
  },
  metricRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  metric: {
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    flex: 1,
    padding: spacing.sm,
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
  metricWarning: {
    color: colors.warning,
  },
  metricOk: {
    color: colors.success,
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
  formCard: {
    gap: spacing.sm,
  },
  realInventoryForm: {
    gap: spacing.sm,
  },
  formTitleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'space-between',
  },
  legacyActionRow: {
    flexDirection: 'row',
  },
  flexButton: {
    flex: 1,
  },
  readonlyTypeRow: {
    alignItems: 'center',
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  readonlyTypeLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  readonlyTypeValue: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  categoryFields: {
    gap: spacing.sm,
  },
  optionGroup: {
    gap: spacing.xs,
  },
  optionLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '700',
  },
  formSectionTitle: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  emptyStockCard: {
    gap: spacing.sm,
  },
  helpCard: {
    gap: spacing.sm,
  },
  helpTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  sectionTitle: {
    ...typography.heading,
    color: colors.textPrimary,
    fontSize: 18,
    lineHeight: 24,
  },
  caption: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  warning: {
    ...typography.caption,
    color: colors.warning,
    fontWeight: '700',
  },
  success: {
    ...typography.caption,
    color: colors.success,
  },
  error: {
    ...typography.caption,
    color: colors.error,
  },
  input: {
    ...typography.body,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    color: colors.textPrimary,
    minHeight: controlSizes.medium,
    paddingHorizontal: spacing.sm,
  },
  noteInput: {
    minHeight: 72,
    paddingTop: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  flexInput: {
    flex: 1,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  chip: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.full,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  chipSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  chipTextSelected: {
    color: colors.surface,
  },
  pressed: {
    opacity: 0.86,
  },
  listHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.md,
    justifyContent: 'space-between',
  },
  smallButton: {
    minHeight: controlSizes.small,
    paddingHorizontal: spacing.sm,
  },
  seedButton: {
    marginTop: spacing.xs,
  },
  resultCount: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '700',
  },
  tableHeader: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    flexDirection: 'row',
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
    minHeight: 66,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  realInventoryRow: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    gap: spacing.xs,
    padding: spacing.sm,
  },
  realInventoryRowHeader: {
    flexDirection: 'row',
    gap: spacing.sm,
    justifyContent: 'space-between',
  },
  realInventoryNumbers: {
    alignItems: 'flex-end',
    minWidth: 86,
  },
  movementHistory: {
    borderTopColor: colors.border,
    borderTopWidth: 1,
    gap: spacing.xs,
    marginTop: spacing.xs,
    paddingTop: spacing.xs,
  },
  movementRow: {
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    padding: spacing.xs,
  },
  inactiveTableRow: {
    opacity: 0.58,
  },
  tableCell: {
    justifyContent: 'center',
    paddingRight: spacing.xs,
  },
  productCell: {
    flex: 1.8,
  },
  typeCell: {
    flex: 1,
  },
  quantityCell: {
    flex: 0.9,
  },
  priceCell: {
    flex: 0.9,
  },
  statusCell: {
    alignItems: 'flex-end',
    flex: 0.8,
  },
  itemTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  productTitleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.xs,
  },
  typeIcon: {
    alignItems: 'center',
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radius.full,
    borderWidth: 1,
    height: controlSizes.small,
    justifyContent: 'center',
    width: 30,
  },
  productTextColumn: {
    flex: 1,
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
  statusPill: {
    borderRadius: radius.full,
    minWidth: 54,
    paddingHorizontal: spacing.xs,
    paddingVertical: 5,
  },
  lowBadge: {
    backgroundColor: colors.warning,
  },
  okBadge: {
    backgroundColor: colors.primary,
  },
  passiveBadge: {
    backgroundColor: colors.textSecondary,
  },
  badgeText: {
    ...typography.caption,
    color: colors.surface,
    fontWeight: '700',
    textAlign: 'center',
  },
});
