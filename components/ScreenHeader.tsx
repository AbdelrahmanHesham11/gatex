import { useRouter } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Role } from '../data/mock';
import { useApp } from '../state/AppContext';
import { colors, gutter, hairline, icon, radius, space, type } from '../theme/tokens';

interface Props {
  context?: string;
  title?: string;
  onBack?: () => void;
  right?: ReactNode;
  bordered?: boolean;
}

export function ScreenHeader({ context, title, onBack, right, bordered }: Props) {
  return (
    <View style={[styles.bar, bordered && styles.bordered]}>
      <View style={styles.left}>
        {onBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={12}
            onPress={onBack}
            style={({ pressed }) => [styles.back, pressed && styles.pressed]}
          >
            <ChevronLeft size={24} color={colors.ink} strokeWidth={icon.stroke} />
          </Pressable>
        ) : null}
        {context ? (
          <Text style={[type.monoSmall, styles.context]} numberOfLines={1}>
            {context}
          </Text>
        ) : null}
        {title ? (
          <Text style={[type.bodyStrong, styles.title]} numberOfLines={1}>
            {title}
          </Text>
        ) : null}
      </View>
      {right}
    </View>
  );
}

const ROLES: { key: Role; label: string; href: '/(resident)' | '/(security)' }[] = [
  { key: 'resident', label: 'Resident', href: '/(resident)' },
  { key: 'security', label: 'Security', href: '/(security)' },
];

export function RoleToggle() {
  const { role, setRole } = useApp();
  const router = useRouter();

  return (
    <View style={styles.toggle} accessibilityRole="tablist">
      {ROLES.map((r) => {
        const active = r.key === role;
        return (
          <Pressable
            key={r.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => {
              if (active) return;
              setRole(r.key);
              router.replace(r.href);
            }}
            style={[styles.toggleItem, active && styles.toggleItemActive]}
          >
            <Text style={[type.captionStrong, { color: active ? colors.onAccent : colors.inkMute }]}>{r.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    height: 52,
    paddingHorizontal: gutter,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space[3],
  },
  bordered: {
    borderBottomWidth: hairline,
    borderBottomColor: colors.line,
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    gap: space[1],
  },
  back: {
    marginLeft: -6,
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
  context: {
    color: colors.inkMute,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  title: {
    color: colors.ink,
  },
  toggle: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: radius.pill,
    borderWidth: hairline,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  toggleItem: {
    paddingHorizontal: space[3],
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  toggleItemActive: {
    backgroundColor: colors.accent,
  },
});
