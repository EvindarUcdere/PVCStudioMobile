import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppButton } from '../../../components/ui/AppButton';
import { AppHeader } from '../../../components/ui/AppHeader';
import { AppScreen } from '../../../components/ui/AppScreen';
import { routes } from '../../../constants/routes';
import {
  getCompanyProfile,
  saveCompanyProfile,
} from '../../../database/repositories/CompanyProfileRepository';
import {
  getLocalOperatorName,
  isLocalUserRoleAuthenticated,
  saveLocalOperatorName,
  saveLocalUserRole,
  saveLocalUserRoleAuthenticated,
} from '../../../database/repositories/LocalUserSettingsRepository';
import {
  CompanyProfile,
  defaultCompanyProfile,
} from '../../../domain/company/entities/CompanyProfile';
import { UserRole, userRoleOptions } from '../../../domain/access/userAccess';
import {
  signOutFirebaseUser,
} from '../../../services/firebase/firebaseAuthService';
import { isFirebaseConfigured } from '../../../services/firebase/firebaseConfig';
import { normalizeCompanyId } from '../../../services/firebase/companyWorkspaceService';
import {
  backupCompanyProfileToCloud,
  restoreCompanyProfileFromCloud,
} from '../../../services/firebase/companyProfileCloudService';
import { restoreAllCloudDataToLocal } from '../../../services/firebase/fullSyncService';
import {
  getLicenseSeatSummary,
  LicenseSeatSummary,
  releaseLicenseRoleSeat,
  releaseCurrentLicenseSeat,
  validateLicenseRolePassword,
  validateAndJoinLicense,
} from '../../../services/firebase/licenseService';
import { logger } from '../../../services/logger';
import { controlSizes, colors, radius, spacing, typography } from '../../../theme';

type CompanyProfileForm = Record<keyof CompanyProfile, string>;

const fields: { key: keyof CompanyProfile; label: string; keyboardType?: 'default' | 'numeric' | 'phone-pad' }[] = [
  { key: 'companyName', label: 'Firma adi' },
  { key: 'ownerName', label: 'Yetkili kisi' },
  { key: 'phone', label: 'Telefon', keyboardType: 'phone-pad' },
  { key: 'address', label: 'Adres' },
  { key: 'taxInfo', label: 'Vergi / firma notu' },
  { key: 'pdfNote', label: 'PDF alt notu' },
  { key: 'quoteValidityDays', label: 'Teklif gecerlilik gunu', keyboardType: 'numeric' },
];

export function CompanyProfileScreen() {
  const [values, setValues] = useState<CompanyProfileForm>(toFormValues(defaultCompanyProfile));
  const [companyCodeInput, setCompanyCodeInput] = useState('');
  const [operatorName, setOperatorName] = useState('');
  const [loginRole, setLoginRole] = useState<UserRole>('ADMIN');
  const [rolePassword, setRolePassword] = useState('');
  const [savedCompanyId, setSavedCompanyId] = useState('');
  const [isRoleAuthenticated, setIsRoleAuthenticated] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isLicenseBusy, setIsLicenseBusy] = useState(false);
  const [licenseSummary, setLicenseSummary] = useState<LicenseSeatSummary | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const submitLockRef = useRef(false);
  const firebaseReady = isFirebaseConfigured();

  const loadLicenseSummary = useCallback(
    async (companyId: string) => {
      const normalizedCompanyId = normalizeCompanyId(companyId);
      if (!firebaseReady || !normalizedCompanyId) {
        setLicenseSummary(null);
        return;
      }

      setIsLicenseBusy(true);
      try {
        setLicenseSummary(await getLicenseSeatSummary(normalizedCompanyId));
      } finally {
        setIsLicenseBusy(false);
      }
    },
    [firebaseReady],
  );

  useEffect(() => {
    async function loadProfile() {
      try {
        const [loadedProfile, loadedOperatorName, loadedRoleAuthenticated] = await Promise.all([
          getCompanyProfile(),
          getLocalOperatorName(),
          isLocalUserRoleAuthenticated(),
        ]);
        setValues(toFormValues(loadedProfile));
        const normalizedCompanyId = normalizeCompanyId(loadedProfile.companyId);
        setCompanyCodeInput(normalizedCompanyId);
        setSavedCompanyId(normalizedCompanyId);
        setOperatorName(loadedOperatorName ?? '');
        setIsRoleAuthenticated(loadedRoleAuthenticated);
        void loadLicenseSummary(normalizedCompanyId);
      } catch (loadError) {
        logger.error('Company profile load failed', loadError);
        setError('Firma bilgileri yüklenemedi.');
      } finally {
        setIsLoading(false);
      }
    }

    void loadProfile();
  }, [loadLicenseSummary]);

  function updateValue(key: keyof CompanyProfile, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
    clearStatus();
  }

  function updateCompanyCode(value: string) {
    setCompanyCodeInput(normalizeCompanyId(value));
    clearStatus();
  }

  function unlockSubmit() {
    submitLockRef.current = false;
    setIsSaving(false);
  }

  async function authenticateSelectedRole(companyId: string): Promise<boolean> {
    const roleValidation = await validateLicenseRolePassword(companyId, loginRole, rolePassword);
    if (!roleValidation.ok) {
      await releaseCurrentLicenseSeat(companyId);
      setError(roleValidation.message);
      return false;
    }

    await saveLocalUserRole(loginRole);
    await saveLocalUserRoleAuthenticated(true);
    setIsRoleAuthenticated(true);
    setRolePassword('');
    return true;
  }

  async function save() {
    if (submitLockRef.current) {
      return;
    }

    submitLockRef.current = true;
    setIsSaving(true);
    setError(null);
    setMessage(null);

    const parsed = parseProfile(values, companyCodeInput);
    if (!parsed) {
      setError('Teklif gecerlilik gunu 0 veya daha buyuk sayi olmali.');
      unlockSubmit();
      return;
    }

    if (!canUseCompanyCode(parsed.companyId)) {
      unlockSubmit();
      return;
    }

    if (!parsed.companyId) {
      setError('Uygulamayi kullanmak icin firma kodu girilmeli.');
      unlockSubmit();
      return;
    }

    if (!firebaseReady) {
      setError('Firma kodunu dogrulamak icin Firebase config girilmeli.');
      unlockSubmit();
      return;
    }

    try {
      const license = await validateAndJoinLicense(parsed.companyId);
      if (!license.ok) {
        setError(license.message);
        return;
      }

      const savedProfile = await saveCompanyProfile(parsed);
      await saveLocalOperatorName(operatorName);
      const roleAuthenticated = await authenticateSelectedRole(parsed.companyId);
      if (!roleAuthenticated) {
        return;
      }
      setValues(toFormValues(savedProfile));
      const normalizedCompanyId = normalizeCompanyId(savedProfile.companyId);
      setCompanyCodeInput(normalizedCompanyId);
      setSavedCompanyId(normalizedCompanyId);
      void loadLicenseSummary(normalizedCompanyId);
      void backupCompanyProfileToCloud(savedProfile);
      setMessage('Firma bilgileri kaydedildi.');
      router.replace(routes.home);
    } catch (saveError) {
      logger.error('Company profile save failed', saveError);
      setError('Firma bilgileri kaydedilemedi.');
    } finally {
      unlockSubmit();
    }
  }
  async function releaseThisDeviceSeat() {
    const companyId = normalizeCompanyId(companyCodeInput);
    if (!firebaseReady || !companyId) {
      setError('Cihaz lisansını boşaltmak için firma kodu ve Firebase gerekli.');
      return;
    }

    setIsLicenseBusy(true);
    setError(null);
    setMessage(null);
    try {
      const released = await releaseCurrentLicenseSeat(companyId);
      if (!released) {
        setError('Bu cihaz lisans koltuğundan çıkarılamadı.');
        return;
      }

      await loadLicenseSummary(companyId);
      setMessage('Bu cihaz lisans koltuğundan çıkarıldı. Firma verileri silinmedi.');
    } finally {
      setIsLicenseBusy(false);
    }
  }

  async function releaseRoleSeat(role: UserRole) {
    const companyId = normalizeCompanyId(companyCodeInput);
    if (!firebaseReady || !companyId) {
      setError('Rol koltugunu bosaltmak icin firma kodu ve Firebase gerekli.');
      return;
    }

    setIsLicenseBusy(true);
    setError(null);
    setMessage(null);
    try {
      const adminValidation = await validateLicenseRolePassword(companyId, 'ADMIN', rolePassword);
      if (!adminValidation.ok) {
        setError(`Rol koltugu bosaltmak icin yonetici sifresi gerekli. ${adminValidation.message}`);
        return;
      }

      const released = await releaseLicenseRoleSeat(companyId, role);
      if (!released) {
        setError('Rol koltugu bosaltilamadi.');
        return;
      }

      setRolePassword('');
      await loadLicenseSummary(companyId);
      setMessage(`${role} rol koltugu bosaltildi.`);
    } finally {
      setIsLicenseBusy(false);
    }
  }

  function confirmLeaveCompany() {
    Alert.alert(
      'Firmadan çık',
      'Bu cihaz firma kodundan ayrılacak. Müşteri, tasarım ve teklif verileri silinmez; tekrar firma koduyla bağlanabilirsiniz.',
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Firmadan Çık',
          style: 'destructive',
          onPress: () => {
            void leaveCompany();
          },
        },
      ],
    );
  }

  async function leaveCompany() {
    const companyId = normalizeCompanyId(companyCodeInput);
    setIsSaving(true);
    setError(null);
    setMessage(null);
    try {
      if (firebaseReady && companyId) {
        await releaseCurrentLicenseSeat(companyId);
        await signOutFirebaseUser();
      }

      await saveCompanyProfile(defaultCompanyProfile);
      await saveLocalOperatorName('');
      await saveLocalUserRole('ADMIN');
      await saveLocalUserRoleAuthenticated(false);
      setIsRoleAuthenticated(false);
      setValues(toFormValues(defaultCompanyProfile));
      setCompanyCodeInput('');
      setSavedCompanyId('');
      setOperatorName('');
      setLoginRole('ADMIN');
      setRolePassword('');
      setLicenseSummary(null);
      setMessage('Bu cihaz firmadan ayrıldı. Tekrar firma koduyla giriş yapabilirsiniz.');
      router.replace(routes.companyProfile);
    } catch (leaveError) {
      logger.error('Company leave failed', leaveError);
      setError('Firmadan çıkış tamamlanamadı. Lütfen tekrar deneyin.');
    } finally {
      setIsSaving(false);
    }
  }

  async function joinCompanyByCode() {
    if (submitLockRef.current) {
      return;
    }

    submitLockRef.current = true;
    setIsSaving(true);
    setError(null);
    setMessage(null);

    if (!firebaseReady) {
      setError('Firebase config girilmedi.');
      unlockSubmit();
      return;
    }

    if (!hasCompanyCode()) {
      setError('Ortak veriye baglanmak icin firma kodu girilmeli.');
      unlockSubmit();
      return;
    }

    try {
      const parsed = parseProfile(values, companyCodeInput);
      if (!parsed) {
        setError('Firma koduyla katilmak icin firma alanlarini duzeltin.');
        return;
      }

      if (!canUseCompanyCode(parsed.companyId)) {
        return;
      }

      const license = await validateAndJoinLicense(parsed.companyId);
      if (!license.ok) {
        setError(license.message);
        return;
      }

      await saveCompanyProfile(parsed);
      await saveLocalOperatorName(operatorName);
      const roleAuthenticated = await authenticateSelectedRole(parsed.companyId);
      if (!roleAuthenticated) {
        return;
      }
      const result = await restoreAllCloudDataToLocal();
      const restoredProfile = result ? await getCompanyProfile() : parsed;
      setValues(toFormValues(restoredProfile));
      const normalizedCompanyId = normalizeCompanyId(restoredProfile.companyId);
      setCompanyCodeInput(normalizedCompanyId);
      setSavedCompanyId(normalizedCompanyId);
      void loadLicenseSummary(normalizedCompanyId);
      setMessage(`Giris yapildi.${license.maxUsers ? ` Kullanici: ${license.activeUserCount}/${license.maxUsers}` : ''}`);
      router.replace(routes.home);
    } catch (joinError) {
      logger.error('Company join failed', joinError);
      setError('Firma kodu ile giris tamamlanamadi. Internet ve Firebase lisansini kontrol edin.');
    } finally {
      unlockSubmit();
    }
  }
  async function backupProfile() {
    const parsed = parseProfile(values, companyCodeInput);
    if (!parsed) {
      setError('Buluta yedeklemek için firma alanlarını düzeltin.');
      return;
    }

    if (!canUseCompanyCode(parsed.companyId)) {
      return;
    }

    setIsSaving(true);
    setError(null);
    setMessage(null);
    try {
      const savedProfile = await saveCompanyProfile(parsed);
      await saveLocalOperatorName(operatorName);
      const backedUp = await backupCompanyProfileToCloud(savedProfile);
      setValues(toFormValues(savedProfile));
      const normalizedCompanyId = normalizeCompanyId(savedProfile.companyId);
      setCompanyCodeInput(normalizedCompanyId);
      setSavedCompanyId(normalizedCompanyId);
      void loadLicenseSummary(normalizedCompanyId);
      setMessage(backedUp ? 'Firma bilgileri buluta yedeklendi.' : 'Bulut yedeği yapılamadı.');
    } finally {
      setIsSaving(false);
    }
  }

  async function restoreProfile() {
    if (!hasCompanyCode()) {
      setError('Buluttan almak için firma kodu girilmeli.');
      return;
    }

    if (!canUseCompanyCode(companyCodeInput)) {
      return;
    }

    setIsSaving(true);
    setError(null);
    setMessage(null);
    try {
      const cloudProfile = await restoreCompanyProfileFromCloud();
      if (!cloudProfile) {
        setError('Bulutta firma bilgisi bulunamadı.');
        return;
      }

      const savedProfile = await saveCompanyProfile(cloudProfile);
      setValues(toFormValues(savedProfile));
      const normalizedCompanyId = normalizeCompanyId(savedProfile.companyId);
      setCompanyCodeInput(normalizedCompanyId);
      setSavedCompanyId(normalizedCompanyId);
      void loadLicenseSummary(normalizedCompanyId);
      setMessage('Buluttaki firma bilgileri cihaza alındı.');
    } finally {
      setIsSaving(false);
    }
  }

  function clearStatus() {
    setMessage(null);
    setError(null);
  }

  function hasCompanyCode(): boolean {
    return normalizeCompanyId(companyCodeInput).length > 0;
  }

  function canUseCompanyCode(nextCompanyId: string): boolean {
    const normalizedNext = normalizeCompanyId(nextCompanyId);

    if (!savedCompanyId || savedCompanyId === normalizedNext) {
      return true;
    }

    setError(
      `Bu cihaz ${savedCompanyId} firmasına bağlı. Farklı firmaya geçiş normal kullanımda kapalı. Test için uygulamayı kaldırıp temiz kurulum yapın.`,
    );
    return false;
  }

  if (isLoading) {
    return (
      <AppScreen centered>
        <ActivityIndicator color={colors.primary} />
      </AppScreen>
    );
  }

  if (!savedCompanyId || !isRoleAuthenticated) {
    return (
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.keyboard}>
        <AppScreen scroll={false}>
          <AppHeader title="Giris" subtitle="Firma kodu ve yetki sifresi" />
          <ScrollView contentContainerStyle={styles.loginContent} showsVerticalScrollIndicator={false}>
            <View style={styles.loginPanel}>
              <View style={styles.field}>
                <Text style={styles.label}>Lisans kodu</Text>
                <TextInput
                  accessibilityLabel="Lisans kodu"
                  autoCapitalize="characters"
                  autoCorrect={false}
                  onChangeText={updateCompanyCode}
                  placeholder="ALI-PVC-2026"
                  placeholderTextColor={colors.textSecondary}
                  style={styles.input}
                  value={companyCodeInput}
                />
              </View>
              <View style={styles.field}>
                <Text style={styles.label}>Yetki</Text>
                <View style={styles.roleOptions}>
                  {userRoleOptions.map((option) => {
                    const selected = loginRole === option.value;
                    return (
                      <Pressable
                        key={option.value}
                        accessibilityRole="button"
                        onPress={() => {
                          setLoginRole(option.value);
                          setRolePassword('');
                          clearStatus();
                        }}
                        style={[styles.roleOption, selected ? styles.roleOptionSelected : null]}
                      >
                        <Text style={[styles.roleTitle, selected ? styles.roleTitleSelected : null]}>
                          {option.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
              <View style={styles.field}>
                <Text style={styles.label}>Sifre</Text>
                <TextInput
                  accessibilityLabel="Yetki sifresi"
                  autoCapitalize="none"
                  autoCorrect={false}
                  onChangeText={(value) => {
                    setRolePassword(value);
                    clearStatus();
                  }}
                  placeholder="Yetki sifresi"
                  placeholderTextColor={colors.textSecondary}
                  secureTextEntry
                  style={styles.input}
                  value={rolePassword}
                />
              </View>
              {message ? <Text style={styles.success}>{message}</Text> : null}
              {error ? <Text style={styles.error}>{error}</Text> : null}
              <AppButton
                label="Giris Yap"
                loading={isSaving}
                disabled={isSaving}
                onPress={() => void joinCompanyByCode()}
              />
            </View>
          </ScrollView>
        </AppScreen>
      </KeyboardAvoidingView>
    );
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.keyboard}>
      <AppScreen scroll={false}>
        <AppHeader
          title="Firma Bilgileri"
          subtitle="Firma kodu, ortak kullanım ve PDF bilgileri"
          rightAction={
            savedCompanyId ? <AppButton label="Geri" variant="ghost" onPress={() => router.back()} /> : null
          }
        />
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.statusCard}>
            <Text style={styles.statusTitle}>Firma bağlantısı</Text>
            <Text style={styles.statusCaption}>
              Firma kodu: {hasCompanyCode() ? normalizeCompanyId(companyCodeInput) : 'Girilmedi'}
            </Text>
            <Text style={styles.statusCaption}>
              Kullanıcı: {operatorName.trim() || 'Belirtilmedi'}
            </Text>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Firma profili</Text>
            <Text style={styles.statusCaption}>
              Aynı firma kodunu giren cihazlar aynı bulut verilerine bağlanır. Kullanıcı adı hareket kayıtlarında
              işlemi yapan kişi olarak görünür. Firma kodunun Firebase lisans kaydında aktif olması gerekir.
            </Text>
            <View style={styles.field}>
              <Text style={styles.label}>Firma kodu</Text>
              <TextInput
                accessibilityLabel="Firma kodu"
                autoCapitalize="characters"
                autoCorrect={false}
                onChangeText={updateCompanyCode}
                placeholder="Örn: ALI-PVC-2026"
                placeholderTextColor={colors.textSecondary}
                style={styles.input}
                value={companyCodeInput}
              />
              <Text style={styles.statusCaption}>
                Kod yazarken işlem yapılmaz; yalnızca Firma Koduyla Katıl veya Kaydet butonuna basınca kontrol edilir.
              </Text>
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Bu cihazdaki kullanıcı adı</Text>
              <TextInput
                accessibilityLabel="Bu cihazdaki kullanıcı adı"
                onChangeText={(value) => {
                  setOperatorName(value);
                  clearStatus();
                }}
                placeholder="Örn: Ali Usta, Mehmet Çırak"
                placeholderTextColor={colors.textSecondary}
                style={styles.input}
                value={operatorName}
              />
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Giris rolu</Text>
              <View style={styles.roleOptions}>
                {userRoleOptions.map((option) => {
                  const selected = loginRole === option.value;
                  return (
                    <Pressable
                      key={option.value}
                      accessibilityRole="button"
                      onPress={() => {
                        setLoginRole(option.value);
                        setRolePassword('');
                        clearStatus();
                      }}
                      style={[styles.roleOption, selected ? styles.roleOptionSelected : null]}
                    >
                      <Text style={[styles.roleTitle, selected ? styles.roleTitleSelected : null]}>{option.label}</Text>
                      <Text style={styles.statusCaption}>{option.description}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Rol sifresi</Text>
              <TextInput
                accessibilityLabel="Rol sifresi"
                autoCapitalize="none"
                autoCorrect={false}
                onChangeText={(value) => {
                  setRolePassword(value);
                  clearStatus();
                }}
                placeholder="Secilen role ait sifre"
                placeholderTextColor={colors.textSecondary}
                secureTextEntry
                style={styles.input}
                value={rolePassword}
              />
            </View>
            {fields.map((field) => (
              <View key={field.key} style={styles.field}>
                <Text style={styles.label}>{field.label}</Text>
                <TextInput
                  accessibilityLabel={field.label}
                  autoCapitalize="sentences"
                  autoCorrect
                  keyboardType={field.keyboardType ?? 'default'}
                  multiline={field.key === 'address' || field.key === 'pdfNote'}
                  onChangeText={(value) => updateValue(field.key, value)}
                  style={[
                    styles.input,
                    field.key === 'address' || field.key === 'pdfNote' ? styles.multilineInput : null,
                  ]}
                  textAlignVertical="top"
                  value={values[field.key]}
                />
              </View>
            ))}
            <AppButton
              label="Firma Koduyla Katıl"
              disabled={isSaving}
              onPress={() => void joinCompanyByCode()}
            />
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Lisans cihazları</Text>
            <Text style={styles.statusCaption}>
              Bu alan sadece lisans koltuğunu yönetir; müşteri, tasarım, teklif veya stok verisi silmez.
            </Text>
            {licenseSummary ? (
              <View style={styles.statusCard}>
                <Text style={styles.statusTitle}>
                  Kullanıcı: {licenseSummary.activeUserCount}
                  {licenseSummary.maxUsers ? `/${licenseSummary.maxUsers}` : ''}
                </Text>
                {licenseSummary.seats.map((seat, index) => (
                  <Text key={seat.userId} style={styles.statusCaption}>
                    {index + 1}. {seat.userId.slice(0, 10)}... {seat.roles.length > 0 ? ` ${seat.roles.join(', ')}` : 'rol yok'} {seat.isCurrentDevice ? '(bu cihaz)' : ''}
                  </Text>
                ))}
              </View>
            ) : (
              <Text style={styles.statusCaption}>Lisans cihaz bilgisi henüz yüklenmedi.</Text>
            )}
            <View style={styles.row}>
              <AppButton
                label="Yenile"
                variant="secondary"
                loading={isLicenseBusy}
                disabled={isLicenseBusy}
                onPress={() => void loadLicenseSummary(companyCodeInput)}
                style={styles.flexButton}
              />
              <AppButton
                label="Bu Cihazı Çıkar"
                variant="secondary"
                loading={isLicenseBusy}
                disabled={isLicenseBusy}
                onPress={() => void releaseThisDeviceSeat()}
                style={styles.flexButton}
              />
            </View>
            <Text style={styles.statusCaption}>
              Rol koltugu bosaltmak icin Rol sifresi alanina yonetici sifresi yazin.
            </Text>
            <View style={styles.roleReleaseGrid}>
              {userRoleOptions.map((option) => (
                <AppButton
                  key={option.value}
                  label={`${option.label} Bosalt`}
                  variant="secondary"
                  loading={isLicenseBusy}
                  disabled={isLicenseBusy}
                  onPress={() => void releaseRoleSeat(option.value)}
                />
              ))}
            </View>
            <AppButton
              label="Firmadan Çık"
              variant="ghost"
              disabled={isSaving}
              onPress={confirmLeaveCompany}
            />
          </View>

          {message ? <Text style={styles.success}>{message}</Text> : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}

          <AppButton label="Kaydet" loading={isSaving} disabled={isSaving} onPress={() => void save()} />
          <View style={styles.row}>
            <AppButton
              label="Buluta Yedekle"
              variant="secondary"
              disabled={isSaving}
              onPress={() => void backupProfile()}
              style={styles.flexButton}
            />
            <AppButton
              label="Buluttan Al"
              variant="secondary"
              disabled={isSaving}
              onPress={() => void restoreProfile()}
              style={styles.flexButton}
            />
          </View>
        </ScrollView>
      </AppScreen>
    </KeyboardAvoidingView>
  );
}

function toFormValues(profile: CompanyProfile): CompanyProfileForm {
  return {
    companyId: profile.companyId,
    companyName: profile.companyName,
    ownerName: profile.ownerName,
    phone: profile.phone,
    address: profile.address,
    taxInfo: profile.taxInfo,
    pdfNote: profile.pdfNote,
    quoteValidityDays: String(profile.quoteValidityDays),
  };
}

function parseProfile(values: CompanyProfileForm, companyCode: string): CompanyProfile | null {
  const quoteValidityDays = Number(values.quoteValidityDays.replace(',', '.').trim());

  if (!Number.isFinite(quoteValidityDays) || quoteValidityDays < 0) {
    return null;
  }

  return {
    companyId: normalizeCompanyId(companyCode),
    companyName: values.companyName.trim(),
    ownerName: values.ownerName.trim(),
    phone: values.phone.trim(),
    address: values.address.trim(),
    taxInfo: values.taxInfo.trim(),
    pdfNote: values.pdfNote.trim(),
    quoteValidityDays: Math.round(quoteValidityDays),
  };
}

const styles = StyleSheet.create({
  keyboard: {
    flex: 1,
  },
  content: {
    gap: spacing.md,
    paddingBottom: spacing.xl,
  },
  loginContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingBottom: spacing.xl,
  },
  loginPanel: {
    gap: spacing.md,
  },
  statusCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: spacing.xs,
    padding: spacing.md,
  },
  statusTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  statusCaption: {
    ...typography.caption,
    color: colors.textSecondary,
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
  field: {
    gap: spacing.xs,
  },
  roleOptions: {
    gap: spacing.sm,
  },
  roleOption: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    gap: spacing.xs,
    padding: spacing.md,
  },
  roleOptionSelected: {
    backgroundColor: '#E7F1EE',
    borderColor: colors.primary,
  },
  roleTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  roleTitleSelected: {
    color: colors.primary,
  },
  label: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  input: {
    ...typography.body,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.sm,
    borderWidth: 1,
    color: colors.textPrimary,
    minHeight: controlSizes.large,
    paddingHorizontal: spacing.sm,
  },
  multilineInput: {
    minHeight: 78,
    paddingTop: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  roleReleaseGrid: {
    gap: spacing.sm,
  },
  flexButton: {
    flex: 1,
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
