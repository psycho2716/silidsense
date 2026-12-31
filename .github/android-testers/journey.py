"""SilidSense on an emulator: the teacher's and the admin's screens.

Run by psycho2716/android-testers (see .github/workflows/android-testers.yml). Accounts and data come
from supabase/scripts/dev_seed.ts on the throwaway local stack. The emulator has no Bluetooth device
and no real QR code, so adding a device is only checked up to its camera screen: see
docs/pilot/test-checklist.md for the real-device checks.
"""
import os
import sys
import time

from droid import *  # noqa: F401,F403

DEMO_PASSWORD = "Demo-password-1"  # dev_seed.ts, local stack only
NEW_PASSWORD = "Demo-password-2"
TEACHER_HOME = r"^You are not in one of your rooms|^Your rooms$|^You are in$"

configure(os.environ["ANDROID_TESTERS_APP_ID"], sys.argv[1],
          extra_diagnostics="docker logs --since 4m supabase_kong_silidsense 2>&1 | tail -40")


def scroll_top():
    for _ in range(3):
        adb("shell", "input", "swipe", "540", "800", "540", "1800", "200")
    time.sleep(1)


def sign_out(name):
    tab("Account")
    see(r"^Sign out$", name)
    tap(r"^Sign out$")
    see(r"^Sign out\?$", name + " asks first")
    tap(r"(?i)^sign out$")  # the dialog's button (the title ends with "?")


def sign_in(email, password, home, name):
    fill(r"^Email$", email)
    fill(r"^Password$", password)
    tap(r"^Sign in$", scroll=True)
    see(home, name, 60)


launch()
see(r"^Classroom heat alerts$", "sign-in", 90)

# The eye shows the password, and hides it again
fill(r"^Password$", "Peek-123")
tap(r"^Show password$")
check(any(n.get("text") == "Peek-123" and n.get("password") != "true" for n in nodes()),
      "Show password did not reveal the password")
tap(r"^Hide password$")
fill(r"^Password$", "")

tap(r"^New teacher\? Request an account$")
see(r"^Send request$", "request an account")
back()

# Forgot password, end to end: the code comes from the local mail catcher
see(r"^Classroom heat alerts$", "back on sign-in")
tap(r"^Forgot password\?$")
see(r"^Send code$", "forgot password email")
fill(r"^Email$", "teacher@demo.test")
tap(r"^Send code$")
see(r"^Code from the email$", "forgot password code")
code = latest_email_code("teacher@demo.test")
if not code:
    fail("no reset email with a 6-digit code reached the local mail catcher")
fill(r"^Code from the email$", code)
fill(r"^New password", NEW_PASSWORD)
tap(r"^Set new password$", scroll=True)
see(TEACHER_HOME, "teacher home", 60)

# Teacher: a room with an open alert
tap(r"^Room 204,", scroll=True)
see(r"^Heat alert open$", "teacher room 204", scroll=True)
check(not find(r"^Room settings$"), "teachers can still change room settings")
tap(r"^Open the alert$", scroll=True)
see(r"^What to do now$", "teacher heat alert")
tap(r"^I.m handling it$", scroll=True)
see(r"^Thank you\. Your response is recorded\.$", "alert response recorded", scroll=True)
back()
back()

tab("Add room")
see(r"^Touch the classroom device", "add a room by scanning the device screen")
tab("Phone setup")
see(r"^Get this phone ready$|^This phone is ready$", "phone setup")
sign_out("teacher account")

# The new password works
see(r"^Classroom heat alerts$", "signed out")
sign_in("teacher@demo.test", NEW_PASSWORD, TEACHER_HOME, "teacher signs in with the new password")
sign_out("teacher account, new password")

# Admin: the devices dashboard
see(r"^Classroom heat alerts$", "signed out again")
sign_in("admin@demo.test", DEMO_PASSWORD, r"^\+ Add device$", "admin devices")
check(wait(r"^Room 204,", 20, scroll=True), "admin: Room 204 is not on the dashboard")
shot("admin rooms")

# One device: alert settings, then reset it
tap(r"^Room 204,")
see(r"Room 204", "admin room 204")
tap(r"^Manage device$", scroll=True)
see(r"^Room and alerts$", "manage device", scroll=True)
tap(r"^Large room$", scroll=True)
tap(r"^Save$", scroll=True)
see(r"^Saved\.", "device settings saved", scroll=True)
tap(r"^Reset device$", scroll=True)
tap(r"(?i)^reset$")
see(r"^Reset sent\.", "reset sent", scroll=True)
scroll_top()
see(r"^Set up again$", "device waiting to be set up again")
tap(r"^Set up again$")
see(r"Scan the code on the device", "set up again camera")
back()
back()
back()

# Add a device: up to the camera (the rest needs a real device)
scroll_top()
tap(r"^\+ Add device$")
see(r"Scan the code on the device", "add device camera")
back()

# Remove a room
tap(r"^Room 203,", scroll=True)
tap(r"^Manage device$", scroll=True)
tap(r"^Remove this room$", scroll=True)
tap(r"(?i)^remove$")
see(r"^\+ Add device$", "room removed", 60)
check(not wait(r"^Room 203,", 3, scroll=True), "Room 203 is still listed after removing it")
scroll_top()

# Teachers
tab("Teachers")
see(r"Pat Pending", "teacher request")
tap(r"^Approve$")
see(r"^No new requests", "teacher approved")
sign_out("admin account")
see(r"^Classroom heat alerts$", "admin signed out")
finish()
