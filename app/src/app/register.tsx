import { router } from 'expo-router';
import { useState } from 'react';

import { Button, Card, ErrorText, Field, Muted, Screen, Title } from '@/components/ui';
import { signUp } from '@/lib/api';
import { isEmail, isStrongPassword } from '@/lib/password';

export default function Register() {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const valid = fullName.trim().length >= 2 && isEmail(email) && isStrongPassword(password);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await signUp({ email, password, fullName });
      setSent(true);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <Screen>
        <Card>
          <Muted>Request sent. If you get an email, open its link to confirm your address. The admin then checks your name against the school’s teacher list; you can add your classrooms once approved.</Muted>
          <Button title="Back to sign in" onPress={() => router.replace('/sign-in')} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      <Title>Request an account</Title>
      <Muted>Your request goes to the school’s admin for approval. Your name is used only to verify that you teach here (Data Privacy Act, RA 10173).</Muted>
      <Card>
        <Field label="Full name" value={fullName} onChangeText={setFullName} autoComplete="name" maxLength={120} />
        <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
        <Field label="Password (8+ characters, upper and lower case, a number)" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" />
        <ErrorText>{error}</ErrorText>
        <Button title="Send request" onPress={submit} busy={busy} disabled={!valid} />
        <Button title="Back to sign in" kind="secondary" onPress={() => router.replace('/sign-in')} disabled={busy} />
      </Card>
    </Screen>
  );
}
