import { useEffect, useState, type ReactNode } from 'react';
import { Keyboard, RefreshControl, ScrollView, StyleSheet, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { OfflineError } from '@/lib/api';
import { useErrorText } from '@/lib/data';
import { useSettings, useT } from '@/lib/settings';
import { ios, useTheme } from '@/lib/theme';
import { Empty, Loading } from './basics';
import { BAR_SPACE, followScroll } from './tab-bar';

/** How much of the window the keyboard covers. */
function useKeyboard() {
  const { height } = useWindowDimensions();
  const [covered, setCovered] = useState(0);
  useEffect(() => {
    const shown = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (e) => {
      Keyboard.scheduleLayoutAnimation(e);
      setCovered(Math.max(0, height - e.endCoordinates.screenY));
    });
    const hidden = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', (e) => {
      Keyboard.scheduleLayoutAnimation(e);
      setCovered(0);
    });
    return () => { shown.remove(); hidden.remove(); };
  }, [height]);
  return covered;
}

interface Props {
  children: ReactNode;
  /** Stays at the bottom, above the keyboard. */
  footer?: ReactNode;
  onRefresh?: () => Promise<unknown>;
  /** Near the end of the list. */
  onEnd?: () => void;
  /** For screens without a header. */
  top?: boolean;
  /** Inside a tab. Android's bar keeps its own space; the iPhone's lies over the page. */
  tab?: boolean;
  gap?: number;
}
export function Screen({ children, footer, onRefresh, onEnd, top, tab, gap = 16 }: Props) {
  const c = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboard();
  const [refreshing, setRefreshing] = useState(false);
  const checkEnd = ({ nativeEvent: e }: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (e.contentOffset.y + e.layoutMeasurement.height > e.contentSize.height - 400) onEnd?.();
  };
  const scroll = (
    <ScrollView
      style={[styles.fill, { backgroundColor: c.bg }]}
      // "automatic" leaves out the header's space when a page fits without scrolling, and the top hides under it
      contentInsetAdjustmentBehavior="always" automaticallyAdjustKeyboardInsets={ios && !footer}
      keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      // Without onRefresh a page that fits doesn't move at all
      alwaysBounceVertical={!!onRefresh} onScroll={tab && ios ? followScroll : undefined} scrollEventThrottle={16}
      contentContainerStyle={[styles.content, { gap, paddingTop: top && !ios ? insets.top + 12 : 12, paddingBottom: 24 + (tab && ios ? BAR_SPACE : 0) + (footer || tab || ios ? 0 : insets.bottom) + (footer || ios ? 0 : keyboard) }]}
      onScrollEndDrag={onEnd && checkEnd} onMomentumScrollEnd={onEnd && checkEnd}
      refreshControl={onRefresh && (
        <RefreshControl
          refreshing={refreshing} tintColor={c.accent} colors={[c.accent]} progressBackgroundColor={c.card} progressViewOffset={top && !ios ? insets.top : 0}
          onRefresh={() => { setRefreshing(true); void onRefresh().finally(() => setRefreshing(false)); }}
        />
      )}>
      {children}
    </ScrollView>
  );
  if (!footer) return scroll;
  return (
    <View style={[styles.fill, { backgroundColor: c.bg, paddingBottom: keyboard }]}>
      {scroll}
      <View style={[styles.footer, { paddingBottom: keyboard ? 12 : Math.max(insets.bottom, 16) }]}>{footer}</View>
    </View>
  );
}

/** Waiting, failed or ready. What was read before stays on the screen when reading again fails. */
export function Load<T>({ of, children }: { of: { data: T | undefined; error: Error | null; refetch: () => Promise<unknown> }; children: (data: T) => ReactNode }) {
  const t = useT();
  const text = useErrorText();
  if (of.data !== undefined) return children(of.data);
  if (!of.error) return <Loading />;
  const offline = of.error instanceof OfflineError;
  return (
    <Empty
      icon={offline ? 'offline' : 'error'} title={offline ? t.offlineTitle : t.failedTitle} body={offline ? t.offlineBody : text(of.error)}
      action={{ label: t.tryAgain, onPress: () => void of.refetch(), testID: 'try-again' }}
    />
  );
}

/** Slides sideways to the edges of the screen, and starts from the right in Arabic. */
export function Sideways({ children, gap = 8 }: { children: ReactNode; gap?: number }) {
  const { rtl } = useSettings();
  return (
    <ScrollView
      key={String(rtl)} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.sideways}
      contentContainerStyle={{ gap, paddingHorizontal: 16 }}>
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // On iPhone the space for the bars comes on top of the content, so stretching it would make every page scroll
  content: { flexGrow: ios ? 0 : 1, paddingHorizontal: 16 },
  footer: { paddingHorizontal: 16, paddingTop: 8, gap: 8 },
  sideways: { marginHorizontal: -16, flexGrow: 0 },
});
