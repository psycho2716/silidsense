import { Link } from 'expo-router';
import { useState } from 'react';
import { Keyboard, Text } from 'react-native';

import { colors } from '@/components/theme';
import { Button, Card, ErrorText, Field, Muted, Screen, Title } from '@/components/ui';
import { signIn } from '@/lib/api';
import { versionLabel } from '@/lib/version';

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    Keyboard.dismiss();
    setBusy(true);
    setError(null);
    try {
      // The button keeps spinning until the next screen replaces this one.
      await signIn(email, password);
    } catch (e: any) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Title>Classroom heat alerts</Title>
      <Muted>For the school’s teachers and admin. Students see the conditions on the classroom screen.</Muted>
      <Card>
        <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
        <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" />
        <ErrorText>{error}</ErrorText>
        <Button title="Sign in" onPress={submit} busy={busy} disabled={!email || !password} testID="sign-in" />
      </Card>
      <Link href="/forgot-password" style={{ color: colors.primary, fontWeight: '700', textAlign: 'center', padding: 8 }}>
        <Text>Forgot password?</Text>
      </Link>
      <Link href="/register" style={{ color: colors.primary, fontWeight: '700', textAlign: 'center', padding: 8 }}>
        <Text>New teacher? Request an account</Text>
      </Link>
      <Muted style={{ textAlign: 'center', fontSize: 12 }}>{versionLabel()}</Muted>
    </Screen>
  );
}
