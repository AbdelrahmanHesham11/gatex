import { BottomSheet } from '@expo/ui';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, ActionSheetIOS, Alert, Appearance, Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettings } from '@/lib/settings';
import { ios, useTheme } from '@/lib/theme';
import { Row, Touch } from './basics';
import type { IconName } from './icon';
import { Text } from './text';

interface Question { title: string; body?: string; yes: string; no: string; danger?: boolean }
interface Choice<T extends string = string> { id: T; label: string; icon: IconName; danger?: boolean }
type Open =
  | { kind: 'question'; question: Question; answer: (yes: boolean) => void }
  | { kind: 'choices'; title: string; choices: Choice[]; answer: (id: string | null) => void };

let show: (open: Open) => void = () => {};
let showMessage: (text: string) => void = () => {};

/** Yes or no: Apple's alert on iPhone, Material's dialog on Android. */
export const ask = (question: Question) =>
  new Promise<boolean>((answer) => {
    if (!ios) return show({ kind: 'question', question, answer });
    Alert.alert(question.title, question.body, [
      { text: question.no, style: 'cancel', onPress: () => answer(false) },
      { text: question.yes, style: question.danger ? 'destructive' : 'default', onPress: () => answer(true) },
    ], { userInterfaceStyle: Appearance.getColorScheme() === 'light' ? 'light' : 'dark' });
  });

/** One of a few actions: Apple's action sheet, or Material's bottom sheet. */
export const choose = <T extends string>(title: string, choices: Choice<T>[], cancel: string) =>
  new Promise<T | null>((answer) => {
    if (!ios) return show({ kind: 'choices', title, choices, answer: answer as (id: string | null) => void });
    ActionSheetIOS.showActionSheetWithOptions({
      title, options: [...choices.map((x) => x.label), cancel], cancelButtonIndex: choices.length, destructiveButtonIndex: choices.flatMap((x, i) => (x.danger ? [i] : [])),
      userInterfaceStyle: Appearance.getColorScheme() === 'light' ? 'light' : 'dark',
    }, (i) => answer(choices[i]?.id ?? null));
  });

/** A short message that goes away by itself. */
export const say = (text: string) => { AccessibilityInfo.announceForAccessibility(text); showMessage(text); };

/** Once, around the whole app. */
export function Overlays() {
  const c = useTheme();
  const { rtl } = useSettings();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState<Open | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => { show = setOpen; showMessage = setMessage; }, []);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 3500);
    return () => clearTimeout(timer);
  }, [message]);

  const question = open?.kind === 'question' ? open : null;
  const choices = open?.kind === 'choices' ? open : null;
  const reply = (yes: boolean) => { setOpen(null); question?.answer(yes); };
  const picked = (id: string | null) => { setOpen(null); choices?.answer(id); };
  const direction = { direction: rtl ? 'rtl' : 'ltr' } as const;
  return (
    <>
      {!ios && (
        <Modal visible={!!question} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => reply(false)}>
          <Pressable style={[styles.scrim, direction]} accessible={false} onPress={() => reply(false)}>
            <Pressable accessible={false} style={[styles.dialog, { backgroundColor: c.raised }]}>
              <Text kind="heading" style={{ fontSize: 24, lineHeight: rtl ? 36 : 30 }}>{question?.question.title}</Text>
              {!!question?.question.body && <Text color="text2">{question.question.body}</Text>}
              <View style={styles.answers}>
                <Touch testID="answer-no" onPress={() => reply(false)} style={styles.answer}><Text kind="strong" color="accent">{question?.question.no}</Text></Touch>
                <Touch testID="answer-yes" onPress={() => reply(true)} style={styles.answer}><Text kind="strong" color={question?.question.danger ? 'red' : 'accent'}>{question?.question.yes}</Text></Touch>
              </View>
            </Pressable>
          </Pressable>
        </Modal>
      )}
      {!ios && (
        <BottomSheet isPresented={!!choices} onDismiss={() => picked(null)} containerColor={c.raised} contentPadding={{ bottom: 16 }}>
          <View style={direction}>
            <Text kind="heading" style={styles.sheetTitle}>{choices?.title}</Text>
            {choices?.choices.map((x) => <Row key={x.id} testID={`choice-${x.id}`} icon={x.icon} title={x.label} danger={x.danger} onPress={() => picked(x.id)} />)}
          </View>
        </BottomSheet>
      )}
      {message && (
        <Animated.View entering={FadeInDown} exiting={FadeOutDown} pointerEvents="none" style={[styles.message, { bottom: insets.bottom + 96, backgroundColor: c.primary }, ios ? styles.pill : styles.snack]}>
          <Text kind="sub" color={c.onPrimary} center={ios} style={{ fontWeight: '500' }}>{message}</Text>
        </Animated.View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 28 },
  dialog: { width: '100%', maxWidth: 420, borderRadius: 28, padding: 24, gap: 14 },
  answers: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8, marginTop: 6 },
  answer: { minHeight: 48, borderRadius: 24, paddingHorizontal: 14, justifyContent: 'center' },
  sheetTitle: { paddingHorizontal: 16, paddingBottom: 6 },
  message: { position: 'absolute', alignSelf: 'center', paddingHorizontal: 18, paddingVertical: 13 },
  pill: { borderRadius: 24, maxWidth: '88%' },
  snack: { borderRadius: 8, left: 16, right: 16 },
});
