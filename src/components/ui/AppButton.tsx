import { ActivityIndicator, Pressable, StyleSheet, Text, ViewStyle } from 'react-native';
import { useRef } from 'react';

import { colors, controlSizes, ControlSize, radius, spacing, typography } from '../../theme';

type ButtonVariant = 'primary' | 'secondary' | 'ghost';

type AppButtonProps = {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ControlSize;
  disabled?: boolean;
  loading?: boolean;
  style?: ViewStyle;
};

export function AppButton({
  label,
  onPress,
  variant = 'primary',
  size = 'large',
  disabled = false,
  loading = false,
  style,
}: AppButtonProps) {
  const isDisabled = disabled || loading;
  const pressLockedRef = useRef(false);
  const labelSizeStyle = size === 'small' ? styles.smallLabel : size === 'medium' ? styles.mediumLabel : styles.largeLabel;

  function handlePress() {
    if (!onPress || isDisabled || pressLockedRef.current) {
      return;
    }

    pressLockedRef.current = true;
    onPress();
    setTimeout(() => {
      pressLockedRef.current = false;
    }, 600);
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={handlePress}
      style={({ pressed }) => [
        styles.base,
        styles[variant],
        styles[size],
        pressed && !isDisabled ? styles.pressed : null,
        isDisabled ? styles.disabled : null,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={variant === 'primary' ? colors.surface : colors.primary} />
      ) : (
        <Text style={[styles.label, labelSizeStyle, variant === 'primary' ? styles.primaryLabel : styles.altLabel]}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    borderRadius: radius.md,
    justifyContent: 'center',
  },
  small: {
    minHeight: controlSizes.small,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  medium: {
    minHeight: controlSizes.medium,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  large: {
    minHeight: controlSizes.large,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  primary: {
    backgroundColor: colors.primary,
  },
  secondary: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
  },
  ghost: {
    backgroundColor: 'transparent',
  },
  pressed: {
    opacity: 0.86,
  },
  disabled: {
    opacity: 0.5,
  },
  label: {
    textAlign: 'center',
  },
  smallLabel: {
    ...typography.caption,
    fontWeight: '800',
    lineHeight: 16,
  },
  mediumLabel: {
    ...typography.caption,
    fontSize: 14,
    fontWeight: '800',
    lineHeight: 18,
  },
  largeLabel: {
    ...typography.button,
  },
  primaryLabel: {
    color: colors.surface,
  },
  altLabel: {
    color: colors.primary,
  },
});
