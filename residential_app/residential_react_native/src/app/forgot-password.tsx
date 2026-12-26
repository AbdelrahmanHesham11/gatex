import { useLocalSearchParams } from 'expo-router';
import { useSettings } from '@/lib/settings';
import { ChoosePassword } from '@/features/choose-password';

export default function ForgotPassword() {
  const { t } = useSettings();
  const { typed } = useLocalSearchParams<{ typed?: string }>();
  return <ChoosePassword title={t.forgotTitle} body={t.forgotBody} passwordLabel={t.newPassword} mobile={typed} />;
}
