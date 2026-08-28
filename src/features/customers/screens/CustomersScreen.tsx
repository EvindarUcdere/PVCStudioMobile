import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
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
              <TextInput
                accessibilityLabel="Musteri ara"
                placeholder="Ad, telefon veya adres ara"
                placeholderTextColor={colors.textSecondary}
                style={styles.input}
                value={search}
                onChangeText={(value) => void runSearch(value)}
              />
              <AppCard style={styles.formCard}>
                <Text style={styles.sectionTitle}>Yeni musteri</Text>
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
                {message ? <Text style={styles.success}>{message}</Text> : null}
                {error ? <Text style={styles.error}>{error}</Text> : null}
                <AppButton
                  label="Musteriyi Kaydet"
                  loading={isSaving}
                  disabled={isSaving}
                  onPress={() => void saveCustomer()}
                />
              </AppCard>
              {customers.length > 0 ? (
                <View style={styles.tableHeader}>
                  <Text style={[styles.tableHeaderText, styles.customerColumn]}>Musteri</Text>
                  <Text style={[styles.tableHeaderText, styles.idColumn]}>No</Text>
                  <Text style={[styles.tableHeaderText, styles.phoneColumn]}>Telefon</Text>
                  <Text style={[styles.tableHeaderText, styles.addressColumn]}>Adres</Text>
                  <Text style={[styles.tableHeaderText, styles.dateColumn]}>Tarih</Text>
                </View>
              ) : null}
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
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.tableRow, pressed ? styles.pressedRow : null]}
    >
      <View style={[styles.tableCell, styles.customerColumn]}>
        <Text style={styles.customerName} numberOfLines={2}>
          {customer.fullName}
        </Text>
        {customer.notes ? (
          <Text style={styles.tableSubText} numberOfLines={1}>
            {customer.notes}
          </Text>
        ) : null}
      </View>
      <View style={[styles.tableCell, styles.idColumn]}>
        <Text style={styles.tableText}>{formatCustomerCode(customer.id)}</Text>
      </View>
      <View style={[styles.tableCell, styles.phoneColumn]}>
        <Text style={styles.tableText}>{customer.phone ?? '-'}</Text>
      </View>
      <View style={[styles.tableCell, styles.addressColumn]}>
        <Text style={styles.tableText} numberOfLines={2}>
          {customer.address || '-'}
        </Text>
      </View>
      <View style={[styles.tableCell, styles.dateColumn]}>
        <Text style={styles.tableText}>{new Date(customer.updatedAt).toLocaleDateString('tr-TR')}</Text>
        <Text style={styles.openLink}>Detay</Text>
      </View>
    </Pressable>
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
    gap: 0,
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
    borderRadius: radius.md,
    borderWidth: 1,
    color: colors.textPrimary,
    minHeight: controlSizes.large,
    paddingHorizontal: spacing.md,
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
    minHeight: 64,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  pressedRow: {
    opacity: 0.84,
  },
  tableCell: {
    justifyContent: 'center',
    paddingRight: spacing.xs,
  },
  customerColumn: {
    flex: 1.35,
  },
  idColumn: {
    flex: 0.72,
  },
  phoneColumn: {
    flex: 1,
  },
  addressColumn: {
    flex: 1.15,
  },
  dateColumn: {
    alignItems: 'flex-end',
    flex: 0.75,
  },
  customerName: {
    ...typography.caption,
    color: colors.textPrimary,
    fontWeight: '800',
  },
  caption: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  openLink: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '700',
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
});
