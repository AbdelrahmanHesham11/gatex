import { useRouter } from 'expo-router';
import { CircleCheck } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '../../components/Button';
import { DateTimeField, Field, FieldGroup, SelectField } from '../../components/Field';
import { ScreenHeader } from '../../components/ScreenHeader';
import { Segmented } from '../../components/Segmented';
import { GATES, PASS_TYPES, type Gate, type Pass, type PassType } from '../../data/mock';
import { formatWindow } from '../../lib/format';
import { useApp } from '../../state/AppContext';
import { colors, gutter, hairline, motion, radius, space, type } from '../../theme/tokens';

const ALL_GATES = 'All gates';
type GateOption = Gate | typeof ALL_GATES;
const GATE_OPTIONS: GateOption[] = [ALL_GATES, ...GATES];

const HOUR = 3_600_000;
const defaults: Record<PassType, { hours: number; gate: GateOption }> = {
  Guest: { hours: 5, gate: 'Gate 1' },
  Delivery: { hours: 2, gate: 'Gate 3' },
  Contractor: { hours: 8, gate: 'Service Gate' },
  Family: { hours: 72, gate: ALL_GATES },
};

type OpenField = 'from' | 'to' | 'gate' | null;

function floorToSlot(ts: number) {
  const d = new Date(ts);
  d.setMinutes(d.getMinutes() < 30 ? 0 : 30, 0, 0);
  return d.getTime();
}

function initialForm() {
  const from = floorToSlot(Date.now());
  return {
    visitor: '',
    phone: '',
    passType: 'Guest' as PassType,
    from,
    to: from + defaults.Guest.hours * HOUR,
    gate: defaults.Guest.gate,
    notes: '',
  };
}

const isValidPhone = (v: string) => /^(\+?20|0)?1[0125]\d{8}$/.test(v.replace(/[\s-]/g, ''));

export default function NewPass() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { createPass, now } = useApp();
  const [form, setForm] = useState(initialForm);
  const [open, setOpen] = useState<OpenField>(null);
  const [attempted, setAttempted] = useState(false);
  const [created, setCreated] = useState<Pass | null>(null);

  const set = <K extends keyof ReturnType<typeof initialForm>>(key: K, value: ReturnType<typeof initialForm>[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  const toggle = (field: Exclude<OpenField, null>) => setOpen((o) => (o === field ? null : field));

  const nameError = form.visitor.trim().length < 2 ? 'Required' : undefined;
  const phoneError = !isValidPhone(form.phone) ? 'Enter an Egyptian mobile number' : undefined;
  const windowError = form.to <= form.from ? 'Must be after Valid from' : undefined;

  const onType = (passType: PassType) =>
    setForm((f) => ({ ...f, passType, to: f.from + defaults[passType].hours * HOUR, gate: defaults[passType].gate }));

  const onFrom = (from: number) =>
    setForm((f) => ({ ...f, from, to: f.to > from ? f.to : from + defaults[f.passType].hours * HOUR }));

  const submit = () => {
    setAttempted(true);
    if (nameError || phoneError || windowError) return;
    const pass = createPass({
      visitor: form.visitor.trim(),
      phone: form.phone.trim(),
      type: form.passType,
      validFrom: form.from,
      validTo: form.to,
      gates: form.gate === ALL_GATES ? [...GATES] : [form.gate],
      notes: form.notes.trim() || undefined,
    });
    setForm(initialForm());
    setOpen(null);
    setAttempted(false);
    setCreated(pass);
  };

  const viewPass = () => {
    if (!created) return;
    const id = created.id;
    setCreated(null);
    router.replace(`/pass/${id}`);
  };

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <ScreenHeader onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} title="New pass" bordered />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.form}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Field
            label="Visitor name"
            error={attempted ? nameError : undefined}
            placeholder="Full name"
            value={form.visitor}
            onChangeText={(v) => set('visitor', v)}
            autoCapitalize="words"
            autoComplete="name"
            returnKeyType="next"
          />
          <Field
            label="Phone"
            error={attempted ? phoneError : undefined}
            placeholder="010 0482 1937"
            value={form.phone}
            onChangeText={(v) => set('phone', v)}
            keyboardType="phone-pad"
            autoComplete="tel"
            mono
          />
          <FieldGroup label="Type">
            <Segmented options={PASS_TYPES} value={form.passType} onChange={onType} />
          </FieldGroup>
          <DateTimeField
            label="Valid from"
            value={form.from}
            onChange={onFrom}
            open={open === 'from'}
            onToggle={() => toggle('from')}
            now={now}
          />
          <View>
            <DateTimeField
              label="Valid to"
              value={form.to}
              onChange={(v) => set('to', v)}
              open={open === 'to'}
              onToggle={() => toggle('to')}
              now={now}
            />
            {windowError ? <Text style={[type.caption, styles.error]}>{windowError}</Text> : null}
          </View>
          <SelectField
            label="Gate"
            options={GATE_OPTIONS}
            value={form.gate}
            onChange={(v) => set('gate', v)}
            open={open === 'gate'}
            onToggle={() => toggle('gate')}
          />
          <Field
            label="Notes"
            hint="Optional"
            placeholder="Parking near building B"
            value={form.notes}
            onChangeText={(v) => set('notes', v)}
            multiline
          />
        </ScrollView>
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space[4]) }]}>
          <Button label="Generate pass" onPress={submit} />
        </View>
      </KeyboardAvoidingView>
      <GeneratedSheet pass={created} onView={viewPass} bottomInset={insets.bottom} />
    </SafeAreaView>
  );
}

function GeneratedSheet({ pass, onView, bottomInset }: { pass: Pass | null; onView: () => void; bottomInset: number }) {
  const [progress] = useState(() => new Animated.Value(0));
  const visible = pass !== null;

  useEffect(() => {
    if (!visible) return;
    progress.setValue(0);
    Animated.timing(progress, {
      toValue: 1,
      duration: motion.duration,
      easing: Easing.out(Easing.quad),
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [visible, progress]);

  const p = pass;

  return (
    <Modal visible={visible} transparent animationType="none" statusBarTranslucent onRequestClose={onView}>
      <Animated.View style={[styles.scrim, { opacity: progress }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onView} accessibilityLabel="Dismiss" />
      </Animated.View>
      <Animated.View
        style={[
          styles.sheet,
          { paddingBottom: Math.max(bottomInset, space[4]) },
          { transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }], opacity: progress },
        ]}
      >
        {p ? (
          <>
            <CircleCheck size={28} color={colors.success} strokeWidth={1.75} />
            <Text style={[type.title, styles.ink]}>Pass generated</Text>
            <Text style={[type.body, styles.mute]}>
              {`${p.visitor} · ${p.type}`}
            </Text>
            <View style={styles.sheetMeta}>
              <Text style={[type.monoLarge, styles.ink]}>{p.code}</Text>
              <Text style={[type.monoSmall, styles.mute]}>{formatWindow(p.validFrom, p.validTo)}</Text>
            </View>
            <Button label="View pass" onPress={onView} style={styles.sheetButton} />
          </>
        ) : null}
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.paper,
  },
  flex: {
    flex: 1,
  },
  form: {
    paddingHorizontal: gutter,
    paddingTop: space[5],
    paddingBottom: space[8],
    gap: space[5],
  },
  error: {
    color: colors.danger,
    marginTop: space[2],
  },
  footer: {
    paddingHorizontal: gutter,
    paddingTop: space[3],
    borderTopWidth: hairline,
    borderTopColor: colors.line,
    backgroundColor: colors.paper,
  },
  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.scrim,
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
    borderTopWidth: hairline,
    borderColor: colors.line,
    paddingHorizontal: gutter,
    paddingTop: space[6],
    gap: space[2],
  },
  sheetMeta: {
    marginTop: space[3],
    paddingVertical: space[4],
    borderTopWidth: hairline,
    borderBottomWidth: hairline,
    borderColor: colors.line,
    gap: space[1],
  },
  sheetButton: {
    marginTop: space[4],
  },
  ink: {
    color: colors.ink,
  },
  mute: {
    color: colors.inkMute,
  },
});
