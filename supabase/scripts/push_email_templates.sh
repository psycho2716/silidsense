#!/usr/bin/env bash
# Sends ONLY the branded email templates (and the 6-digit code length) to the hosted project.
# Needs custom SMTP on the project first: the free plan refuses template changes otherwise.
#   SUPABASE_ACCESS_TOKEN=sbp_... supabase/scripts/push_email_templates.sh [project-ref]
set -euo pipefail
REF="${1:-rpdogixkdurqcnuaclqb}"
DIR="$(cd "$(dirname "$0")/../templates" && pwd)"
: "${SUPABASE_ACCESS_TOKEN:?set SUPABASE_ACCESS_TOKEN (a personal access token of the SilidSense account)}"
body=$(jq -n \
  --rawfile confirm "$DIR/confirmation.html" \
  --rawfile recovery "$DIR/recovery.html" \
  --rawfile change "$DIR/email_change.html" \
  --rawfile pwchanged "$DIR/password_changed_notification.html" \
  --slurpfile s "$DIR/subjects.json" '{
    mailer_otp_length: 6,
    mailer_subjects_confirmation: $s[0]["confirmation.html"],
    mailer_templates_confirmation_content: $confirm,
    mailer_subjects_recovery: $s[0]["recovery.html"],
    mailer_templates_recovery_content: $recovery,
    mailer_subjects_email_change: $s[0]["email_change.html"],
    mailer_templates_email_change_content: $change,
    mailer_notifications_password_changed_enabled: true,
    mailer_subjects_password_changed_notification: $s[0]["password_changed_notification.html"],
    mailer_templates_password_changed_notification_content: $pwchanged
  }')
resp=$(curl -sS -w '\n%{http_code}' -X PATCH "https://api.supabase.com/v1/projects/$REF/config/auth" \
  -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" -H 'Content-Type: application/json' -d "$body")
code=${resp##*$'\n'}; resp=${resp%$'\n'*}
if [ "$code" != 200 ]; then echo "Refused (HTTP $code): $resp" >&2; exit 1; fi
echo "$resp" | jq '{mailer_otp_length, mailer_subjects_confirmation, mailer_subjects_recovery,
  mailer_subjects_email_change, mailer_notifications_password_changed_enabled}'
