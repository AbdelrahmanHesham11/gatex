import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { Tabs } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useEffect, useSyncExternalStore, type ComponentProps } from 'react';
import { StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { Touch } from './basics';
import { Text } from './text';

/** What the bar covers above the home indicator's own space. Pages in a tab leave this free at the end. */
export const BAR_SPACE = 56;
const FULL = 62, SMALL = 46;

// ---- small while reading down, full again when going back up
const listeners = new Set<() => void>();
let small = false;
let last = 0, turned = 0, down = false;
function setSmall(next: boolean) {
  if (small === next) return;
  small = next;
  listeners.forEach((l) => l());
}
const useSmall = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => small);

/** For the page inside a tab. Bouncing at either end, and pages that fit the screen, don't count. */
export function followScroll({ nativeEvent: e }: NativeSyntheticEvent<NativeScrollEvent>) {
  const y = e.contentOffset.y, height = e.layoutMeasurement.height;
  const fits = e.contentSize.height <= height;
  if (fits || y <= -40) setSmall(false); // at the top y is below zero: the title is in that space
  else if (y + height < e.contentSize.height) {
    if (y > last !== down) { down = y > last; turned = last; }
    if (Math.abs(y - turned) > 10) setSmall(down);
  }
  last = y;
}

const symbols: Record<string, [SFSymbol, SFSymbol]> = {
  '(home)': ['house', 'house.fill'],
  visitors: ['person.2', 'person.2.fill'],
  facilities: ['figure.pool.swim', 'figure.pool.swim'],
  profile: ['person.crop.circle', 'person.crop.circle.fill'],
};

type Props = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

/** The iPhone's bar. Apple's own can only shrink to one icon, and this one keeps all of them. */
export function TabBar({ state, descriptors, emitter, navigateToTab }: Props) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const isSmall = useSmall();
  const still = useReducedMotion();
  const size = useSharedValue(0); // 0 full, 1 small
  useEffect(() => { size.set(withTiming(isSmall ? 1 : 0, { duration: still ? 0 : 220 })); }, [isSmall, still, size]);
  useEffect(() => { setSmall(false); }, [state.index]); // another tab starts with the full bar

  const bar = useAnimatedStyle(() => ({
    height: FULL + (SMALL - FULL) * size.get(),
    marginHorizontal: 21 + 40 * size.get(),
  }));
  const label = useAnimatedStyle(() => ({ height: 14 * (1 - size.get()), opacity: 1 - size.get() }));
  const glass = isLiquidGlassAvailable();
  return (
    <View pointerEvents="box-none" style={[styles.place, { bottom: Math.max(insets.bottom - 13, 12) }]}>
      <Animated.View style={bar}>
        {glass
          ? <GlassView colorScheme={c.dark ? 'dark' : 'light'} style={[StyleSheet.absoluteFill, styles.round]} />
          : <View style={[StyleSheet.absoluteFill, styles.round, { backgroundColor: c.card, borderWidth: 1, borderColor: c.line }]} />}
        <View accessibilityRole="tablist" style={styles.row}>
          {state.routes.map((route, i) => {
            const on = i === state.index, title = descriptors[route.key].options.title ?? '';
            const color = on ? c.accent : c.text;
            const open = () => {
              const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!on && !event.defaultPrevented) navigateToTab(route.key);
              setSmall(false);
            };
            return (
              <Touch key={route.key} testID={`tab-${route.name}`} onPress={open} accessibilityRole="tab" accessibilityLabel={title} accessibilityState={{ selected: on }} style={styles.item}>
                {on && <View style={[StyleSheet.absoluteFill, styles.round, { backgroundColor: c.text, opacity: c.dark ? 0.12 : 0.08 }]} />}
                <SymbolView name={symbols[route.name][on ? 1 : 0]} size={25} tintColor={color} accessible={false} style={styles.icon} />
                <Animated.View style={[styles.label, label]}>
                  <Text kind="small" center numberOfLines={1} maxFontSizeMultiplier={1} style={{ color, fontSize: 10.5, lineHeight: 14, fontWeight: '600' }}>{title}</Text>
                </Animated.View>
              </Touch>
            );
          })}
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  place: { position: 'absolute', left: 0, right: 0 },
  round: { borderRadius: 31 },
  row: { flex: 1, flexDirection: 'row', padding: 4 },
  item: { flex: 1, borderRadius: 27, alignItems: 'center', justifyContent: 'center' },
  icon: { width: 28, height: 28 },
  label: { alignSelf: 'stretch', overflow: 'hidden' },
});
