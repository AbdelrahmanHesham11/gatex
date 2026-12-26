import type { Tone } from '@/lib/theme';
import type { PostKind } from '@/lib/types';
import type { IconName } from '@/ui/icon';

export const kindLook: Record<PostKind, { icon: IconName; tone: Tone }> = {
  announcement: { icon: 'news', tone: 'accent' }, event: { icon: 'calendar', tone: 'yellow' }, mall_news: { icon: 'shop', tone: 'blue' }, neighbour: { icon: 'neighbour', tone: 'grey' },
};
