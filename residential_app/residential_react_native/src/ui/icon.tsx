import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useSettings } from '@/lib/settings';
import { useTheme } from '@/lib/theme';

type Name = Exclude<SymbolViewProps['name'], string>;
/** Apple's symbols on iPhone, Google's on Android. */
export const icons = {
  add: { ios: 'plus', android: 'add' },
  back: { ios: 'chevron.left', android: 'arrow_back' },
  bell: { ios: 'bell', android: 'notifications' },
  brightness: { ios: 'sun.max', android: 'light_mode' },
  camera: { ios: 'camera', android: 'photo_camera' },
  calendar: { ios: 'calendar', android: 'calendar_month' },
  check: { ios: 'checkmark', android: 'check' },
  chevron: { ios: 'chevron.right', android: 'chevron_right' },
  clock: { ios: 'clock', android: 'schedule' },
  close: { ios: 'xmark', android: 'close' },
  copy: { ios: 'doc.on.doc', android: 'content_copy' },
  document: { ios: 'doc.text', android: 'description' },
  down: { ios: 'chevron.down', android: 'expand_more' },
  up: { ios: 'chevron.up', android: 'expand_less' },
  edit: { ios: 'pencil', android: 'edit' },
  email: { ios: 'envelope', android: 'mail' },
  error: { ios: 'exclamationmark.circle', android: 'error' },
  eye: { ios: 'eye', android: 'visibility' },
  eyeOff: { ios: 'eye.slash', android: 'visibility_off' },
  globe: { ios: 'globe', android: 'language' },
  help: { ios: 'questionmark.circle', android: 'help' },
  home: { ios: 'house', android: 'home' },
  building: { ios: 'building.2', android: 'apartment' },
  id: { ios: 'person.text.rectangle', android: 'badge' },
  image: { ios: 'photo', android: 'image' },
  lock: { ios: 'lock', android: 'lock' },
  minus: { ios: 'minus', android: 'remove' },
  news: { ios: 'megaphone', android: 'campaign' },
  money: { ios: 'creditcard', android: 'credit_card' },
  neighbour: { ios: 'person.2.wave.2', android: 'forum' },
  offline: { ios: 'wifi.slash', android: 'wifi_off' },
  people: { ios: 'person.2', android: 'group' },
  person: { ios: 'person.crop.circle', android: 'account_circle' },
  phone: { ios: 'phone', android: 'call' },
  pool: { ios: 'figure.pool.swim', android: 'pool' },
  repair: { ios: 'wrench.and.screwdriver', android: 'build' },
  share: { ios: 'square.and.arrow.up', android: 'share' },
  shield: { ios: 'checkmark.shield', android: 'verified_user' },
  shop: { ios: 'storefront', android: 'storefront' },
  signOut: { ios: 'rectangle.portrait.and.arrow.right', android: 'logout' },
  star: { ios: 'star', android: 'star' },
  starFull: { ios: 'star.fill', android: 'star' },
  theme: { ios: 'circle.lefthalf.filled', android: 'contrast' },
  ticket: { ios: 'ticket', android: 'confirmation_number' },
  update: { ios: 'arrow.down.circle', android: 'system_update' },
  trash: { ios: 'trash', android: 'delete' },
  racket: { ios: 'figure.tennis', android: 'sports_tennis' },
  gym: { ios: 'dumbbell', android: 'fitness_center' },
  football: { ios: 'soccerball', android: 'sports_soccer' },
  basketball: { ios: 'basketball', android: 'sports_basketball' },
  grill: { ios: 'flame', android: 'outdoor_grill' },
  spa: { ios: 'leaf', android: 'spa' },
  kids: { ios: 'figure.and.child.holdinghands', android: 'child_care' },
  hall: { ios: 'party.popper', android: 'celebration' },
  air_conditioning: { ios: 'snowflake', android: 'mode_cool' },
  plumbing: { ios: 'drop', android: 'water_drop' },
  electrical: { ios: 'bolt', android: 'bolt' },
  doors_locks: { ios: 'key', android: 'key' },
  carpentry: { ios: 'hammer', android: 'carpenter' },
  painting: { ios: 'paintbrush', android: 'format_paint' },
  other: { ios: 'ellipsis', android: 'more_horiz' },
} satisfies Record<string, Name>;
export type IconName = keyof typeof icons;

const turns: IconName[] = ['back', 'chevron', 'signOut'];

/** Decoration only: the button or row around it says what it is. */
export function Icon({ name, size = 22, color, bold }: { name: IconName; size?: number; color?: string; bold?: boolean }) {
  const c = useTheme();
  const { rtl } = useSettings();
  return (
    <SymbolView
      name={icons[name]} size={size} tintColor={color ?? c.text} weight={bold ? 'semibold' : 'regular'}
      accessible={false} style={[{ width: size, height: size }, rtl && turns.includes(name) && { transform: [{ scaleX: -1 }] }]}
    />
  );
}
