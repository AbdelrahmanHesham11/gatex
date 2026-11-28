import type { ComponentType } from 'react';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { colors, hairline, icon, radius, space, type } from '../theme/tokens';

type Variant = 'primary' | 'outline' | 'danger' | 'ghost';

interface IconProps {
  size?: number;
  color?: string;
  strokeWidth?: number;
}

interface Props {
  label: string;
  onPress: () => void;
  variant?: Variant;
  icon?: ComponentType<IconProps>;
  disabled?: boolean;
  style?: ViewStyle;
}

const fg: Record<Variant, string> = {
  primary: colors.onAccent,
  outline: colors.ink,
  danger: colors.danger,
  ghost: colors.accent,
};

export function Button({ label, onPress, variant = 'primary', icon: Icon, disabled, style }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        variant === 'primary' && styles.primary,
        variant === 'outline' && styles.outline,
        disabled && styles.disabled,
        pressed && styles.pressed,
        style,
      ]}
    >
      <View style={styles.row}>
        {Icon ? <Icon size={icon.size} color={fg[variant]} strokeWidth={icon.stroke} /> : null}
        <Text style={[type.bodyStrong, { color: fg[variant] }]}>{label}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    height: 52,
    borderRadius: radius.card,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space[4],
  },
  primary: {
    backgroundColor: colors.accent,
  },
  outline: {
    backgroundColor: colors.surface,
    borderWidth: hairline,
    borderColor: colors.line,
  },
  disabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
  },
});
