import { useState } from 'react';
import { Alert } from 'react-native';

import { friendlyMessage } from '@/api/errors';
import { useAuth } from '@/auth/auth-provider';
import { AppText, Button, Card, Screen, TextField } from '@/components/ui';
import { SUPPORT_EMAIL } from '@/config/constants';
import { useApi } from '@/providers/api-provider';
import { colors } from '@/theme';

const CONFIRM_WORD = 'DEACTIVATE';

export default function DeactivateAccountScreen() {
  const api = useApi();
  const { signOut } = useAuth();
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function deactivateAccount() {
    setBusy(true);
    setError(null);
    try {
      await api.profile.deactivate();
      Alert.alert('Account deactivated', 'You have been signed out. Contact CecureUs if you need your account reactivated.');
      await signOut();
    } catch (e) {
      setError(friendlyMessage(e));
      setBusy(false);
    }
  }

  return (
    <Screen edges={['bottom']}>
      <AppText variant="title">Deactivate your account</AppText>
      <AppText>Your account will be switched off and you will be signed out.</AppText>
      <Card>
        <AppText>You will not be able to sign in again until CecureUs reactivates your account.</AppText>
        <AppText>Your account deactivation does not request permanent deletion of your records.</AppText>
      </Card>
      <AppText variant="caption" color={colors.textMuted}>
        To request account deletion instead, use Delete Account. For help reactivating your account, email {SUPPORT_EMAIL}.
      </AppText>
      <TextField
        testID="deactivate-confirm"
        label={`Type ${CONFIRM_WORD} to confirm`}
        value={confirm}
        onChangeText={setConfirm}
        autoCapitalize="characters"
        autoCorrect={false}
      />
      {error ? <AppText color={colors.danger}>{error}</AppText> : null}
      <Button
        testID="deactivate-account"
        variant="danger"
        label="Deactivate my account"
        disabled={confirm.trim().toUpperCase() !== CONFIRM_WORD}
        loading={busy}
        onPress={() => void deactivateAccount()}
      />
    </Screen>
  );
}
