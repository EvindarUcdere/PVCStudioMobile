import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppButton } from '../../../components/ui/AppButton';
import { AppCard } from '../../../components/ui/AppCard';
import { AppHeader } from '../../../components/ui/AppHeader';
import { AppScreen } from '../../../components/ui/AppScreen';
import { routes } from '../../../constants/routes';
import { saveLocalUserRole, saveLocalUserRoleAuthenticated } from '../../../database/repositories/LocalUserSettingsRepository';
import { getUserAccessProfile, UserPermission, UserRole, userRoleOptions } from '../../../domain/access/userAccess';
import { getActiveCompanyId } from '../../../services/firebase/companyWorkspaceService';
import { isFirebaseConfigured } from '../../../services/firebase/firebaseConfig';
import { validateLicenseRolePassword } from '../../../services/firebase/licenseService';
import { navigateBackOrReplace } from '../../../navigation/safeNavigation';
import { colors, controlSizes, radius, spacing, typography } from '../../../theme';
import { useCurrentUserAccess } from '../../access/useCurrentUserAccess';

type SettingsShortcut = {
  title: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
  permission: UserPermission;
  onPress: () => void;
};

const shortcuts: SettingsShortcut[] = [
  {
    title: 'Firma ve ortak kullanım',
    description: 'Firma kodu, patron-çırak kullanımı, e-posta girişi ve bulut senkron ayarları.',
    icon: 'business-outline',
    permission: 'MANAGE_SETTINGS',
    onPress: () => router.push(routes.companyProfile),
  },
  {
    title: 'Fiyat ve kütüphaneler',
    description: 'Profil kalitesi, cam tipleri, renk katsayıları ve hizmet payı.',
    icon: 'calculator-outline',
    permission: 'EDIT_PRICES',
    onPress: () => router.push(routes.pricingSettings),
  },
  {
    title: 'Hareket kayıtları',
    description: 'İş, teklif, ödeme ve atölye hareketlerinin sistem kaydı.',
    icon: 'time-outline',
    permission: 'MANAGE_SETTINGS',
    onPress: () => router.push(routes.activity),
  },
];

export function AppSettingsScreen() {
  const firebaseReady = isFirebaseConfigured();
  const access = useCurrentUserAccess();
  const [selectedRole, setSelectedRole] = useState<UserRole>(access.role);
  const [rolePassword, setRolePassword] = useState('');
  const [rolePasswordVisible, setRolePasswordVisible] = useState(false);
  const [roleMessage, setRoleMessage] = useState<string | null>(null);
  const [roleMessageType, setRoleMessageType] = useState<'success' | 'error'>('success');
  const selectedAccessProfile = useMemo(() => getUserAccessProfile(selectedRole), [selectedRole]);
  const visibleShortcuts = shortcuts.filter(
    (shortcut) =>
      selectedAccessProfile.permissions.has('VIEW_ALL') ||
      selectedAccessProfile.permissions.has(shortcut.permission),
  );

  useEffect(() => {
    if (!access.isLoading) {
      setSelectedRole(access.role);
    }
  }, [access.isLoading, access.role]);

  async function changeRole(role: UserRole) {
    const companyId = await getActiveCompanyId();
    if (!companyId) {
      setRoleMessageType('error');
      setRoleMessage('Firma kodu bulunamadi.');
      return;
    }

    if (!rolePassword.trim()) {
      setRoleMessageType('error');
      setRoleMessage('Yetki sifresini girin.');
      return;
    }

    const roleValidation = await validateLicenseRolePassword(companyId, role, rolePassword);
    if (!roleValidation.ok) {
      setRoleMessageType('error');
      setRoleMessage(roleValidation.message);
      return;
    }

    const savedRole = await saveLocalUserRole(role);
    await saveLocalUserRoleAuthenticated(true);
    setSelectedRole(savedRole);
    setRolePassword('');
    setRolePasswordVisible(false);
    setRoleMessageType('success');
    setRoleMessage('Giris basarili. Menuler bu role gore guncellendi.');
  }

  return (
    <AppScreen>
      <AppHeader
        title="Uygulama Ayarları"
        subtitle="Firma, senkron ve temel uygulama tercihleri."
        rightAction={<AppButton label="Geri" variant="ghost" size="small" onPress={() => navigateBackOrReplace()} />}
      />
      <View style={styles.statusCard}>
        <Ionicons
          name={firebaseReady ? 'cloud-done-outline' : 'cloud-offline-outline'}
          size={24}
          color={firebaseReady ? colors.success : colors.textSecondary}
        />
        <View style={styles.statusText}>
          <Text style={styles.statusTitle}>Bulut durumu</Text>
          <Text style={styles.statusCaption}>
            {firebaseReady
              ? 'Firebase config hazır. Ortak kullanım ve yedekleme kullanılabilir.'
              : 'Firebase config eksik. Uygulama bu cihazda lokal modda çalışır.'}
          </Text>
        </View>
      </View>
      <AppCard style={styles.roleCard}>
        <Text style={styles.title}>Kullanici Rolu</Text>
        <Text style={styles.description}>
          Bu cihazdaki kullanicinin gorecegi ekranlari belirler. Fiyat, maliyet, stok ve ayar alanlari role gore gizlenir.
        </Text>
        <View style={styles.passwordField}>
          <TextInput
            accessibilityLabel="Rol sifresi"
            autoCapitalize="none"
            autoCorrect={false}
            onChangeText={(value) => {
              setRolePassword(value);
              setRoleMessage(null);
            }}
            placeholder="Degistirmek istediginiz rolun sifresi"
            placeholderTextColor={colors.textSecondary}
            secureTextEntry={!rolePasswordVisible}
            style={[styles.input, styles.passwordInput]}
            value={rolePassword}
          />
          <Pressable
            accessibilityLabel={rolePasswordVisible ? 'Sifreyi gizle' : 'Sifreyi goster'}
            accessibilityRole="button"
            onPress={() => setRolePasswordVisible((value) => !value)}
            style={styles.passwordToggle}
          >
            <Ionicons
              name={rolePasswordVisible ? 'eye-off-outline' : 'eye-outline'}
              size={21}
              color={colors.textSecondary}
            />
          </Pressable>
        </View>
        <View style={styles.roleOptions}>
          {userRoleOptions.map((option) => {
            const selected = selectedRole === option.value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="button"
                onPress={() => void changeRole(option.value)}
                style={[styles.roleOption, selected ? styles.roleOptionSelected : null]}
              >
                <View style={styles.roleOptionHeader}>
                  <Text style={[styles.roleTitle, selected ? styles.roleTitleSelected : null]}>{option.label}</Text>
                  {selected ? <Ionicons name="checkmark-circle" size={20} color={colors.primary} /> : null}
                </View>
                <Text style={styles.description}>{option.description}</Text>
              </Pressable>
            );
          })}
        </View>
        {roleMessage ? (
          <Text style={roleMessageType === 'success' ? styles.success : styles.error}>{roleMessage}</Text>
        ) : null}
      </AppCard>
      <View style={styles.list}>
        {visibleShortcuts.map((shortcut) => (
          <AppCard key={shortcut.title} onPress={shortcut.onPress}>
            <View style={styles.row}>
              <Ionicons name={shortcut.icon} size={24} color={colors.primary} />
              <View style={styles.textColumn}>
                <Text style={styles.title}>{shortcut.title}</Text>
                <Text style={styles.description}>{shortcut.description}</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
            </View>
          </AppCard>
        ))}
      </View>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  statusCard: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.md,
    marginBottom: spacing.md,
    padding: spacing.md,
  },
  statusText: {
    flex: 1,
    gap: spacing.xs,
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
  list: {
    gap: spacing.sm,
  },
  roleCard: {
    gap: spacing.sm,
    marginBottom: spacing.md,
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
  passwordField: {
    position: 'relative',
  },
  passwordInput: {
    paddingRight: controlSizes.medium,
  },
  passwordToggle: {
    alignItems: 'center',
    bottom: 0,
    justifyContent: 'center',
    position: 'absolute',
    right: 0,
    top: 0,
    width: controlSizes.medium,
  },
  roleOptions: {
    gap: spacing.sm,
  },
  roleOption: {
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
  roleOptionHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  roleTitle: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  roleTitleSelected: {
    color: colors.primary,
  },
  success: {
    ...typography.caption,
    color: colors.success,
  },
  error: {
    ...typography.caption,
    color: colors.error,
  },
  row: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.md,
  },
  textColumn: {
    flex: 1,
    gap: spacing.xs,
  },
  title: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: '700',
  },
  description: {
    ...typography.caption,
    color: colors.textSecondary,
  },
});
