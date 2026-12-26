import { Host, Switch } from '@expo/ui';
import { SegmentedControl } from '@expo/ui/community/segmented-control';
import * as Haptics from 'expo-haptics';
import { useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { useSettings } from '@/lib/settings';
import { ios, useTheme } from '@/lib/theme';
import { Touch } from './basics';
import { Icon } from './icon';
import { Text } from './text';

type FieldRef = { ref?: Ref<ComponentRef<typeof TextInput>> };

/** A filled field with its label above. The label is read out with the field. */
export function Field({ label, hint, error, prefix, after, multiline, style, ...props }: TextInputProps & { label: string; hint?: string; error?: string | null; prefix?: string; after?: ReactNode } & FieldRef) {
  const c = useTheme();
  const { rtl } = useSettings();
  const [focused, setFocused] = useState(false);
  const digits = props.keyboardType === 'phone-pad' || props.keyboardType === 'email-address';
  return (
    <View style={{ gap: 6 }}>
      <Text kind="small" color="text" style={styles.label}>{label}</Text>
      <View style={[styles.box, digits && styles.ltr, { backgroundColor: c.card, borderColor: error ? c.red : focused ? c.accent : c.lineStrong, borderWidth: focused || error ? 2 : 1 }, multiline && styles.tall]}>
        {prefix && <Text kind="strong" color="text2">{prefix}</Text>}
        <TextInput
          accessibilityLabel={label} placeholderTextColor={c.disabled} selectionColor={c.accent} cursorColor={c.accent} multiline={multiline}
          maxFontSizeMultiplier={1.6} keyboardAppearance={c.dark ? 'dark' : 'light'} {...props}
          onFocus={(e) => { setFocused(true); props.onFocus?.(e); }} onBlur={(e) => { setFocused(false); props.onBlur?.(e); }}
          style={[styles.input, { color: c.text, textAlign: digits || !rtl ? 'left' : 'right' }, multiline && styles.tallInput, style]}
        />
        {after}
      </View>
      {!!(error || hint) && <Text kind="small" color={error ? 'red' : 'text2'} accessibilityLiveRegion={error ? 'polite' : 'none'} style={styles.label}>{error || hint}</Text>}
    </View>
  );
}

/** Egyptian numbers can be typed the way people say them: 0100 123 4567. */
export const toMobile = (typed: string) => {
  const latin = typed.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const digits = latin.replace(/\D/g, '').replace(/^(00)?20(?=1)/, '').replace(/^0/, '');
  return /^1[0125]\d{8}$/.test(digits) ? `+20${digits}` : null;
};
export const PhoneField = (props: TextInputProps & { label: string; hint?: string; error?: string | null }) => (
  <Field keyboardType="phone-pad" textContentType="telephoneNumber" autoComplete="tel" prefix="+20" placeholder="100 123 4567" maxLength={18} {...props} />
);

/** `fresh` is a password being chosen, so the phone can offer to make and save one. */
export function PasswordField({ fresh, ...props }: TextInputProps & { label: string; hint?: string; error?: string | null; fresh?: boolean } & FieldRef) {
  const c = useTheme();
  const { t } = useSettings();
  const [shown, setShown] = useState(false);
  return (
    <Field
      secureTextEntry={!shown} autoCapitalize="none" autoCorrect={false} spellCheck={false} maxLength={128}
      textContentType={fresh ? 'newPassword' : 'password'} autoComplete={fresh ? 'new-password' : 'current-password'} {...props}
      after={<Touch accessibilityLabel={shown ? t.hidePassword : t.showPassword} onPress={() => setShown(!shown)} style={styles.eye}><Icon name={shown ? 'eyeOff' : 'eye'} size={22} color={c.text2} /></Touch>}
    />
  );
}

/** Six boxes over one real field, so pasting and the code from the message both work. */
export function CodeField({ value, onChange, label, wrong }: { value: string; onChange: (code: string) => void; label: string; wrong?: boolean }) {
  const c = useTheme();
  return (
    <View style={styles.ltr}>
      <View style={styles.boxes} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <View key={i} style={[styles.digit, { backgroundColor: c.card, borderColor: wrong ? c.red : i === value.length ? c.accent : c.lineStrong, borderWidth: wrong || i === value.length ? 2 : 1 }]}>
            <Text kind="title" center maxFontSizeMultiplier={1.2} style={{ fontFamily: undefined, fontSize: 24, fontWeight: '600' }}>{value[i] ?? ''}</Text>
          </View>
        ))}
      </View>
      <TextInput
        testID="code" value={value} autoFocus accessibilityLabel={label} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete={ios ? 'one-time-code' : 'sms-otp'}
        maxLength={12} caretHidden onChangeText={(x) => onChange(x.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/\D/g, '').slice(0, 6))} style={styles.over}
      />
    </View>
  );
}

export function Segments<T extends string>({ options, value, onChange, testID }: { options: { id: T; label: string; count?: number }[]; value: T; onChange: (id: T) => void; testID?: string }) {
  const c = useTheme();
  const { rtl } = useSettings();
  if (ios) {
    const shown = rtl ? [...options].reverse() : options;
    return (
      <SegmentedControl
        testID={testID} values={shown.map((o) => o.label + (o.count ? ` (${o.count})` : ''))} selectedIndex={shown.findIndex((o) => o.id === value)}
        appearance={c.dark ? 'dark' : 'light'} style={{ height: 36 }} onChange={(e) => onChange(shown[e.nativeEvent.selectedSegmentIndex].id)}
      />
    );
  }
  // Material's connected buttons
  return (
    <View accessibilityRole="radiogroup" testID={testID} style={styles.connected}>
      {options.map((o, i) => (
        <Touch
          key={o.id} testID={`${testID}-${o.id}`} onPress={() => onChange(o.id)} accessibilityRole="radio" accessibilityState={{ selected: o.id === value, checked: o.id === value }}
          style={[styles.piece, { backgroundColor: o.id === value ? c.chip : c.card, borderRadius: o.id === value ? 22 : 8 },
            o.id !== value && i === 0 && { borderStartStartRadius: 22, borderEndStartRadius: 22 }, o.id !== value && i === options.length - 1 && { borderStartEndRadius: 22, borderEndEndRadius: 22 }]}>
          <Text kind="sub" center color={o.id === value ? c.onChip : 'text2'} style={{ fontWeight: '600' }}>{o.label}{o.count ? ` (${o.count})` : ''}</Text>
        </Touch>
      ))}
    </View>
  );
}

export function SwitchRow({ label, value, onChange, disabled, testID }: { label: string; value: boolean; onChange: (on: boolean) => void; disabled?: boolean; testID?: string }) {
  const c = useTheme();
  const { rtl } = useSettings();
  return (
    <View style={styles.switchRow}>
      <Text style={{ flex: 1 }}>{label}</Text>
      <View accessible accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value, disabled }} onAccessibilityTap={() => !disabled && onChange(!value)}>
        <Host matchContents seedColor={c.accent} colorScheme={c.dark ? 'dark' : 'light'} layoutDirection={rtl ? 'rightToLeft' : 'leftToRight'}>
          <Switch testID={testID} value={value} disabled={disabled} onValueChange={(on) => { void Haptics.selectionAsync(); onChange(on); }} />
        </Host>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { marginHorizontal: 4 },
  ltr: { direction: 'ltr' },
  box: { minHeight: 54, borderRadius: 16, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10 },
  input: { flex: 1, fontSize: 17, paddingVertical: 12 },
  tall: { alignItems: 'flex-start' },
  tallInput: { minHeight: 120, textAlignVertical: 'top', paddingTop: 14 },
  eye: { width: 48, height: 48, marginEnd: -12, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  boxes: { flexDirection: 'row', gap: 8 },
  digit: { flex: 1, height: 60, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  over: { ...StyleSheet.absoluteFill, opacity: 0.02, color: 'transparent' },
  connected: { flexDirection: 'row', gap: 2 },
  piece: { flex: 1, minHeight: 44, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  switchRow: { minHeight: 56, paddingHorizontal: 16, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 14 },
});
