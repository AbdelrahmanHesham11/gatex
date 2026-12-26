import { useSettings } from '@/lib/settings';
import { ChoosePassword } from '@/features/choose-password';

export default function Register() {
  const { t } = useSettings();
  return <ChoosePassword terms title={t.registerTitle} body={t.registerBody} passwordLabel={t.password} />;
}
