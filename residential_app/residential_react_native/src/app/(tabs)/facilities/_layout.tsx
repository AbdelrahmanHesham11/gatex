import { useT } from '@/lib/settings';
import { TabStack } from '@/ui/header';

export default function Layout() {
  return <TabStack title={useT().facilities} />;
}
