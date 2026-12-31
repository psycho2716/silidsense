import { router } from 'expo-router';
import { useState } from 'react';

import { Button, Card, ErrorText, Field, Muted, Screen, Title } from '@/components/ui';
import { requestPasswordReset, resetPassword } from '@/lib/api';
import { cleanCode, isEmail, isResetCode, isStrongPassword } from '@/lib/password';

// Two steps on one screen: ask for a code by email, then enter it with a new password.
// A code (not a link) avoids sending the user from the email back into the app.
export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const sendCode = () => run(async () => {
    await requestPasswordReset(email);
    setNotice(null);
    setStep('code');
  });

  const resend = () => run(async () => {
    await requestPasswordReset(email);
    setNotice('A new code is on its way. Use the newest email.');
  });

  // On success the user is signed in, and the app moves to their home screen by itself.
  const save = () => run(() => resetPassword(email, cleanCode(code), password));

  if (step === 'email') {
    return (
      <Screen>
        <Title>Reset password</Title>
        <Muted>Enter the email you registered with. We will send you a 6-digit code to set a new password.</Muted>
        <Card>
          <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
          <ErrorText>{error}</ErrorText>
          <Button title="Send code" onPress={sendCode} busy={busy} disabled={!isEmail(email)} />
          <Button title="Back to sign in" kind="secondary" onPress={() => router.replace('/sign-in')} disabled={busy} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      <Title>Reset password</Title>
      <Muted>If {email.trim()} has an account, a 6-digit code is on its way. It can take a minute; check the spam folder too.</Muted>
      <Card>
        <Field label="Code from the email" value={code} onChangeText={setCode} keyboardType="number-pad" autoComplete="one-time-code" maxLength={9} />
        <Field label="New password (8+ characters, upper and lower case, a number)" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" />
        <ErrorText>{error}</ErrorText>
        {notice ? <Muted>{notice}</Muted> : null}
        <Button title="Set new password" onPress={save} busy={busy} disabled={!isResetCode(code) || !isStrongPassword(password)} />
        <Button title="Send a new code" kind="secondary" onPress={resend} disabled={busy} />
        <Button title="Back to sign in" kind="secondary" onPress={() => router.replace('/sign-in')} disabled={busy} />
      </Card>
    </Screen>
  );
}
