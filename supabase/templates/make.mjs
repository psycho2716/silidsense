// Builds the branded Supabase Auth emails from one layout. Run: node supabase/templates/make.mjs
// Colours and header image: DESIGN.md. Template variables: Supabase Auth ({{ .Token }} etc.).
import fs from 'node:fs';
import path from 'node:path';

const here = path.dirname(new URL(import.meta.url).pathname);
const HEADER = 'https://rpdogixkdurqcnuaclqb.supabase.co/storage/v1/object/public/brand/email-header-blue.png';
const C = { paper: '#F3F7F8', card: '#FFFFFF', ink: '#132A33', text: '#2F4650', muted: '#4D636D', line: '#D3DEE2', brand: '#0B5C75' };
const FONT = "Inter, Roboto, 'Segoe UI', Helvetica, Arial, sans-serif";

const p = (t) => `<p style="margin:0 0 16px;font:16px/24px ${FONT};color:${C.text}">${t}</p>`;
const small = (t) => `<p style="margin:0 0 12px;font:14px/21px ${FONT};color:${C.muted}">${t}</p>`;
const button = (href, label) => `
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr>
<td style="background:${C.brand};border-radius:10px">
<a href="${href}" style="display:inline-block;padding:14px 28px;font:700 16px/20px ${FONT};color:#FFFFFF;text-decoration:none;border-radius:10px">${label}</a>
</td></tr></table>`;
const code = (v) => `
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr>
<td style="background:${C.paper};border:2px dashed ${C.brand};border-radius:10px;padding:14px 24px;font:700 32px/36px ${FONT};letter-spacing:8px;color:${C.ink}">${v}</td>
</tr></table>`;

const layout = ({ preheader, title, body }) => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only"><title>${title}</title></head>
<body style="margin:0;padding:0;background:${C.paper}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.paper}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">
<tr><td style="padding:0 0 16px"><img src="${HEADER}" width="300" height="60" alt="SilidSense" style="display:block;border:0;width:300px;height:60px"></td></tr>
<tr><td style="background:${C.card};border:1px solid ${C.line};border-radius:16px;padding:32px 28px">
<h1 style="margin:0 0 16px;font:700 22px/28px ${FONT};color:${C.ink}">${title}</h1>
${body}
</td></tr>
<tr><td style="padding:20px 8px 0">
${small('SilidSense: classroom heat alerts for the school’s teachers and admin.')}
${small('This email went to {{ .Email }} because of an action in the SilidSense app. Your information is used only to run this system (Data Privacy Act, RA 10173).')}
</td></tr>
</table></td></tr></table>
</body></html>
`;

const templates = {
  'confirmation.html': {
    subject: 'Confirm your SilidSense account',
    preheader: 'One tap to confirm your email address.',
    title: 'Confirm your email',
    body: p('Thanks for requesting a SilidSense account. Tap the button to confirm that this email address is yours.') +
      button('{{ .ConfirmationURL }}', 'Confirm my email') +
      p('The button opens the SilidSense app on your phone. If it opens on a computer instead, your email is still confirmed: sign in on your phone.') +
      p('Next, the school’s admin checks your name against the teacher list. You can pair rooms once your account is approved.') +
      small('If you did not ask for an account, ignore this email.'),
  },
  'recovery.html': {
    subject: 'Your SilidSense password reset code',
    preheader: 'Your code to set a new password.',
    title: 'Reset your password',
    body: p('Someone asked to reset the password for this email address. Enter this code in the app, on the <b>Reset password</b> screen:') +
      code('{{ .Token }}') +
      p('It works once and expires in 1 hour. Ask for a new code in the app if it has expired.') +
      small('If you did not ask for this, ignore this email: your password stays the same.'),
  },
  'email_change.html': {
    subject: 'Confirm your new SilidSense email',
    preheader: 'Confirm the change of your email address.',
    title: 'Confirm your new email',
    body: p('Someone asked to change the email of a SilidSense account from {{ .Email }} to {{ .NewEmail }}. Tap the button to confirm the change.') +
      button('{{ .ConfirmationURL }}', 'Confirm the new email') +
      small('If you did not ask for this, ignore this email and tell the school’s admin.'),
  },
  'password_changed_notification.html': {
    subject: 'Your SilidSense password was changed',
    preheader: 'Your password was just changed.',
    title: 'Your password was changed',
    body: p('The password of your SilidSense account was just changed.') +
      p('If this was you, there is nothing to do.') +
      p('If it was not you, open the app, tap <b>Forgot password?</b> on the sign-in screen to set a new password, and tell the school’s admin.'),
  },
};

const subjects = {};
for (const [file, t] of Object.entries(templates)) {
  fs.writeFileSync(path.join(here, file), layout(t));
  subjects[file] = t.subject;
  console.log('wrote', file);
}
fs.writeFileSync(path.join(here, 'subjects.json'), JSON.stringify(subjects, null, 2) + '\n');
