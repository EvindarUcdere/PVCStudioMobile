import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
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
import { routes } from '../../../constants/routes';
import { createCustomerRepository } from '../../../database/repositories/createRepositories';
import { Customer } from '../../../domain/customers/entities/Customer';
import { backupCustomerToCloud } from '../../../services/firebase/fullSyncService';
import { logger } from '../../../services/logger';
import { controlSizes, colors, radius, spacing, typography } from '../../../theme';
import { normalizeTurkishPhone, sanitizePhoneInput } from '../../../utils/phone';

type CustomerForm = {
  fullName: string;
  phone: string;
  address: string;
  notes: string;
};

const emptyForm: CustomerForm = {
  fullName: '',
  phone: '',
  address: '',
  notes: '',
};

export function CustomersScreen() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [form, setForm] = useState<CustomerForm>(emptyForm);
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const saveInFlightRef = useRef(false);

  const loadCustomers = useCallback(async (query = search) => {
    setIsLoading(true);
    setError(null);
    try {
      const repository = await createCustomerRepository();
      setCustomers(await repository.list({ search: query }));
    } catch (loadError) {
      logger.error('Customer list load failed', loadError);
      setError('Musteriler yuklenemedi.');
    } finally {
      setIsLoading(false);
    }
  }, [search]);

  useFocusEffect(
    useCallback(() => {
      void loadCustomers();
    }, [loadCustomers]),
  );

  function updateForm(key: keyof CustomerForm, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
    setError(null);
    setMessage(null);
  }

  async function saveCustomer() {
    if (saveInFlightRef.current || isSaving) {
      return;
    }

    if (!form.fullName.trim()) {
      setError('Musteri adi zorunlu.');
      return;
    }

    const phone = form.phone.trim() ? normalizeTurkishPhone(form.phone) : null;
    if (form.phone.trim() && !phone) {
      setError('Telefon 05xxxxxxxxx formatinda olmali.');
      return;
    }

    saveInFlightRef.current = true;
    setIsSaving(true);
    setError(null);
    setMessage(null);
    try {
      const repository = await createCustomerRepository();
      const saved = await repository.save({ ...form, phone });
      void backupCustomerToCloud(saved);
      setForm(emptyForm);
      setShowForm(false);
      setMessage('Musteri kaydedildi.');
      await loadCustomers();
    } catch (saveError) {
      logger.error('Customer save failed', saveError);
      setError('Musteri kaydedilemedi.');
    } finally {
      saveInFlightRef.current = false;
      setIsSaving(false);
    }
  }

  async function runSearch(value: string) {
    setSearch(value);
    await loadCustomers(value);
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.keyboard}>
      <AppScreen scroll={false}>
        <AppHeader title="Musteriler" subtitle="Musteri kartlari ve is gecmisi" />
        <FlatList
          data={customers}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={customers.length === 0 ? styles.emptyList : styles.list}
          ListHeaderComponent={
            <View style={styles.headerContent}>
              <View style={styles.searchToolbar}>
                <TextInput
                  accessibilityLabel="Musteri ara"
                  placeholder="Ad, telefon veya adres ara"
                  placeholderTextColor={colors.textSecondary}
                  style={[styles.input, styles.searchInput]}
                  value={search}
                  onChangeText={(value) => void runSearch(value)}
                />
                <AppButton
                  label={showForm ? 'Kapat' : 'Yeni'}
                  size="medium"
                  variant={showForm ? 'secondary' : 'primary'}
                  onPress={() => setShowForm((current) => !current)}
                  style={styles.newCustomerButton}
                />
              </View>
              {message ? <Text style={styles.success}>{message}</Text> : null}
              {!showForm && error ? <Text style={styles.error}>{error}</Text> : null}
              {showForm ? (
                <AppCard style={styles.formCard}>
                  <SectionHeader icon="person-add-outline" title="Yeni musteri" />
                  <TextInput
                    accessibilityLabel="Musteri adi"
                    placeholder="Ad soyad / firma"
                    placeholderTextColor={colors.textSecondary}
                    style={styles.input}
                    value={form.fullName}
                    onChangeText={(value) => updateForm('fullName', value)}
                  />
                  <TextInput
                    accessibilityLabel="Telefon"
                    keyboardType="phone-pad"
                    placeholder="Telefon"
                    placeholderTextColor={colors.textSecondary}
                    style={styles.input}
                    value={form.phone}
                    onChangeText={(value) => updateForm('phone', sanitizePhoneInput(value))}
                  />
                  <TextInput
                    accessibilityLabel="Adres"
                    placeholder="Adres"
                    placeholderTextColor={colors.textSecondary}
                    style={styles.input}
                    value={form.address}
                    onChangeText={(value) => updateForm('address', value)}
                  />
                  <TextInput
                    accessibilityLabel="Not"
                    multiline
                    placeholder="Not"
                    placeholderTextColor={colors.textSecondary}
                    style={[styles.input, styles.noteInput]}
                    value={form.notes}
                    onChangeText={(value) => updateForm('notes', value)}
                  />
                  {error ? <Text style={styles.error}>{error}</Text> : null}
                  <View style={styles.formActions}>
                    <AppButton
                      label="Vazgec"
                      size="medium"
                      variant="secondary"
                      disabled={isSaving}
                      onPress={() => {
                        setForm(emptyForm);
                        setShowForm(false);
                        setError(null);
                      }}
                      style={styles.formActionButton}
                    />
                    <AppButton
                      label="Kaydet"
                      size="medium"
                      loading={isSaving}
                      disabled={isSaving}
                      onPress={() => void saveCustomer()}
                      style={styles.formActionButton}
                    />
                  </View>
                </AppCard>
              ) : null}
              {customers.length > 0 ? <SectionHeader icon="people-outline" title="Musteri listesi" /> : null}
            </View>
          }
          renderItem={({ item }) => (
            <CustomerCard
              customer={item}
              onPress={() => router.push(routes.customerDetails(item.id))}
            />
          )}
          ListEmptyComponent={
            isLoading ? (
              <View style={styles.center}>
                <ActivityIndicator color={colors.primary} />
              </View>
            ) : (
              <EmptyState
                title="Musteri kaydi yok"
                description="Ilk musteriyi ekleyerek teklifleri daha duzenli takip edebilirsiniz."
              />
            )
          }
        />
      </AppScreen>
    </KeyboardAvoidingView>
  );
}

function CustomerCard({ customer, onPress }: { customer: Customer; onPress: () => void }) {
  return (
    <AppCard onPress={onPress} style={styles.customerCard}>
      <View style={styles.customerHeader}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{customer.fullName.trim().slice(0, 1).toLocaleUpperCase('tr-TR')}</Text>
        </View>
        <View style={styles.customerBody}>
          <Text style={styles.customerName} numberOfLines={1}>
            {customer.fullName}
          </Text>
          <Text style={styles.caption}>{formatCustomerCode(customer.id)}</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
      </View>
      <View style={styles.metaGrid}>
        <MetaPill icon="call-outline" value={customer.phone ?? '-'} />
        <MetaPill icon="calendar-outline" value={new Date(customer.updatedAt).toLocaleDateString('tr-TR')} />
      </View>
      {customer.address ? <Text style={styles.addressText} numberOfLines={2}>{customer.address}</Text> : null}
      {customer.notes ? <Text style={styles.tableSubText} numberOfLines={1}>{customer.notes}</Text> : null}
    </AppCard>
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

function MetaPill({ icon, value }: { icon: keyof typeof Ionicons.glyphMap; value: string }) {
  return (
    <View style={styles.metaPill}>
      <Ionicons name={icon} size={14} color={colors.primary} />
      <Text numberOfLines={1} style={styles.metaPillText}>{value}</Text>
    </View>
  );
}

function formatCustomerCode(customerId: string): string {
  return customerId.slice(0, 8).toUpperCase();
}

const styles = StyleSheet.create({
  keyboard: {
    flex: 1,
  },
  headerContent: {
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  list: {
    gap: spacing.sm,
    paddingBottom: spacing.xxl,
  },
  emptyList: {
    flexGrow: 1,
    gap: spacing.md,
    paddingBottom: spacing.xxl,
  },
  center: {
    alignItems: 'center',
    paddingVertical: spacing.xl,
  },
  formCard: {
    gap: spacing.sm,
  },
  searchToolbar: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
  },
  newCustomerButton: {
    minWidth: 86,
  },
  formActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  formActionButton: {
    flex: 1,
  },
  sectionTitle: {
    ...typography.heading,
    color: colors.textPrimary,
    fontSize: 18,
    lineHeight: 24,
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
    paddingVertical: spacing.sm,
  },
  noteInput: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  success: {
    ...typography.caption,
    color: colors.success,
  },
  error: {
    ...typography.caption,
    color: colors.error,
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
  customerCard: {
    gap: spacing.sm,
  },
  customerHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
  },
  avatar: {
    alignItems: 'center',
    backgroundColor: '#E7F1EE',
    borderRadius: radius.full,
    height: controlSizes.medium,
    justifyContent: 'center',
    width: controlSizes.medium,
  },
  avatarText: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '900',
  },
  customerBody: {
    flex: 1,
    minWidth: 0,
  },
  metaGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  customerName: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  caption: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  metaPill: {
    alignItems: 'center',
    backgroundColor: colors.background,
    borderColor: colors.border,
    borderRadius: radius.full,
    borderWidth: 1,
    flex: 1,
    flexDirection: 'row',
    gap: spacing.xs,
    minHeight: controlSizes.small,
    paddingHorizontal: spacing.sm,
  },
  metaPillText: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '700',
    minWidth: 0,
  },
  addressText: {
    ...typography.caption,
    color: colors.textPrimary,
  },
  tableSubText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontSize: 11,
  },
});
