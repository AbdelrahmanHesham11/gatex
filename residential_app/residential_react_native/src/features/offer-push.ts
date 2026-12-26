import { File, Paths } from 'expo-file-system';
import { queries } from '@/lib/data';
import { askForPush, pushState } from '@/lib/push';
import type { Words } from '@/lib/words';
import { ask } from '@/ui/ask';

const offered = new File(Paths.document, 'push-offered');

/** Once per install, after sharing a pass: that is when knowing about an arrival is worth something. Later it is on the Notifications page. */
export async function offerPush(t: Words, guest: string) {
  if (offered.exists || (await pushState()) !== 'ask') return;
  await new Promise((r) => setTimeout(r, 500)); // the share sheet is still closing
  offered.create();
  if (await ask({ title: t.offerPushTitle(guest), body: t.offerPushBody, yes: t.turnOn, no: t.notNow })) await askForPush();
  await queries.invalidateQueries({ queryKey: ['push'] });
}
