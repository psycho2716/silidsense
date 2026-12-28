"""Drives the SilidSense app on an emulator and saves a screenshot of every step.

Runs from a checkout of pierridotite/mobile-agent-testers (argv[1]): its screen.py takes each
screenshot and element tree and reports crashes. Helpers follow the Barkode project's journey.
Accounts come from supabase/scripts/dev_seed.ts (local stack only). Edit the steps at the bottom
to test the screens a change touches. Usage: python3 journey.py <testers dir> <results dir>
"""
import base64
import io
import json
import re
import shlex
import subprocess
import sys
import time
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

from PIL import Image

TESTERS, OUT = Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve()
APP = "com.silidsense.app"
DEMO_PASSWORD = "Demo-password-1"  # dev_seed.ts, local stack only
NEW_PASSWORD = "Demo-password-2"
MAILPIT = "http://127.0.0.1:54324"
step = 0
problems = []


def adb(*args):
    return subprocess.run(["adb", *args], capture_output=True, timeout=60).stdout.decode("utf-8", "replace")


def nodes():
    adb("shell", "uiautomator", "dump", "/data/local/tmp/j.xml")
    xml = adb("exec-out", "cat", "/data/local/tmp/j.xml")
    try:
        return list(ET.fromstring(xml[xml.index("<") :]).iter("node"))
    except (ValueError, ET.ParseError):
        return []


def find(pattern, field=False, last=False):
    """Centre of the first (or, with last=True, the lowest) element whose text matches."""
    hits = []
    for n in nodes():
        if field and not n.get("class", "").endswith("EditText"):
            continue
        for key in ("text", "content-desc", "hint"):
            if re.search(pattern, n.get(key) or ""):
                x1, y1, x2, y2 = map(int, re.findall(r"-?\d+", n.get("bounds")))
                if x2 > x1 and y2 > y1:
                    hits.append(((x1 + x2) // 2, (y1 + y2) // 2))
                break
    if not hits:
        return None
    return max(hits, key=lambda p: p[1]) if last else hits[0]


def wait(pattern, seconds=30, field=False, scroll=False, last=False):
    end = time.time() + seconds
    while True:
        at = find(pattern, field, last)
        if at or time.time() > end:
            return at
        if scroll:
            adb("shell", "input", "swipe", "540", "1500", "540", "700", "300")
        time.sleep(1)


def print_screen():
    """Artifacts can't be downloaded from everywhere the log can, so put a small screenshot in the log."""
    png = subprocess.run(["adb", "exec-out", "screencap", "-p"], capture_output=True, timeout=60).stdout
    try:
        image = Image.open(io.BytesIO(png)).convert("RGB")
    except Exception:
        return
    image.thumbnail((360, 800))
    small = io.BytesIO()
    image.save(small, "JPEG", quality=50)
    print("screenshot-base64:", base64.b64encode(small.getvalue()).decode(), flush=True)


def shot(name):
    global step
    step += 1
    time.sleep(2)
    print(f"\n=== {step:02d} {name}", flush=True)
    done = subprocess.run(
        ["python3", str(TESTERS / "scripts/android/screen.py"), str(OUT), f"{step:02d}"],
        capture_output=True, text=True, timeout=120,
    )
    print(done.stdout + done.stderr, flush=True)
    print_screen()
    errors = done.stdout.partition("ERRORS SINCE LAST SCREENSHOT:\n")[2].split("\n\n")[0].splitlines()
    if any(line.strip() and "ANR in com.google.android." not in line for line in errors):
        problems.append(f"step {step:02d} {name}: errors in logcat")


def diagnose():
    """What a screenshot would show, as text in the log: the widgets on screen and the app's own messages."""
    print("widgets:", sorted({n.get("class", "").split(".")[-1] for n in nodes()}))
    lines = adb("logcat", "-d", "ReactNativeJS:V", "ReactNative:W", "*:S").splitlines()
    print("app log:", *lines[-30:], sep="\n  ")
    log = subprocess.run("docker logs --since 4m supabase_kong_silidsense 2>&1", shell=True,
                         capture_output=True, text=True, timeout=60).stdout
    seen = [f"{m[0]} {m[1]} -> {m[2]}" for m in re.findall(r'"(GET|POST|HEAD|PATCH|PUT) (/[^ ?"]*)[^"]*" (\d{3})', log)]
    print("requests:", *seen[-40:], sep="\n  ")
    print_screen()


def fail(message):
    problems.append(message)
    diagnose()
    shot("failed here")
    finish()


def tap(pattern, **kw):
    at = wait(pattern, **kw)
    if not at:
        fail(f"not on screen: {pattern}")
    adb("shell", "input", "tap", str(at[0]), str(at[1]))
    time.sleep(1.5)


def tab(label):
    """Tab labels repeat the screen title: the tab is the lowest match."""
    tap(rf"^{label}$", last=True)


def see(pattern, name, seconds=45):
    if not wait(pattern, seconds):
        fail(f"{name}: expected {pattern}")
    shot(name)


def back_if_keyboard():
    if "mInputShown=true" in adb("shell", "dumpsys", "input_method"):
        adb("shell", "input", "keyevent", "KEYCODE_BACK")
        time.sleep(1)


def typed(text):
    """Is `text` in some field? A password shows as dots."""
    for n in nodes():
        if n.get("class", "").endswith("EditText"):
            value = n.get("text") or ""
            if value == text or (n.get("password") == "true" and len(value) == len(text)):
                return True
    return False


def type_text(text):
    """A few characters at a time: in one go, a busy emulator loses the end of the text."""
    for i in range(0, len(text), 4):
        adb("shell", "input", "text", shlex.quote(text[i : i + 4].replace(" ", "%s")))
        time.sleep(0.4)


def fill(label, text):
    back_if_keyboard()
    at = wait(label, field=True, scroll=True)
    if not at:
        fail(f"not on screen: {label}")
    for _ in range(3):
        adb("shell", "input", "tap", str(at[0]), str(at[1]))
        time.sleep(1.5)
        adb("shell", "input", "keyevent", "KEYCODE_MOVE_END", *["KEYCODE_DEL"] * 60)
        type_text(text)
        time.sleep(1)
        ok = typed(text)
        back_if_keyboard()
        if ok:
            return
        held = [n.get("text") for n in nodes() if n.get("class", "").endswith("EditText") and n.get("password") != "true"]
        print(f"retyping {label}: the fields hold {held}", flush=True)
    fail(f"could not type into {label}")


def sign_in(email, password, home_pattern, name):
    fill(r"^Email$", email)
    fill(r"^Password$", password)
    tap(r"^Sign in$", scroll=True)
    see(home_pattern, name, 60)


def latest_code(to, seconds=45):
    """The 6-digit code in the newest email to `to`, from the local stack's Mailpit."""
    end = time.time() + seconds
    while time.time() < end:
        try:
            with urllib.request.urlopen(f"{MAILPIT}/api/v1/messages?limit=10", timeout=10) as r:
                msgs = json.load(r).get("messages", [])
            for m in msgs:
                if any(a.get("Address") == to for a in m.get("To", [])):
                    with urllib.request.urlopen(f"{MAILPIT}/api/v1/message/{m['ID']}", timeout=10) as r:
                        msg = json.load(r)
                    print("reset email subject:", msg.get("Subject"), flush=True)
                    code = re.search(r"\b(\d{6})\b", msg.get("Text") or "")
                    if code:
                        return code.group(1)
        except Exception as e:  # Mailpit still starting, or no email yet
            print("mailpit:", e, flush=True)
        time.sleep(3)
    return None


def finish():
    text = "\n".join(problems) or "No problems found by the script. Look at the screenshots."
    (OUT / "problems.txt").write_text(text + "\n")
    print("\n" + text)
    sys.exit(1 if problems else 0)


OUT.mkdir(parents=True, exist_ok=True)
adb("logcat", "-c")
adb("shell", "monkey", "-p", APP, "-c", "android.intent.category.LAUNCHER", "1")

# Sign-in: no app-name header bar
see(r"^Classroom heat alerts$", "sign-in", 90)
if find(r"^SilidSense$"):
    problems.append("sign-in still shows the SilidSense header bar")

# Password fields: the eye shows what was typed, and hides it again
fill(r"^Password$", "Peek-123")
tap(r"^Show password$")
if not any(n.get("text") == "Peek-123" and n.get("password") != "true" for n in nodes() if n.get("class", "").endswith("EditText")):
    problems.append("Show password did not reveal the password")
shot("password shown")
tap(r"^Hide password$")
fill(r"^Password$", "")

# Register: no employee number
tap(r"^New teacher\? Request an account$")
see(r"^Send request$", "register form")
if find(r"[Ee]mployee"):
    problems.append("the register form still asks for an employee number")
adb("shell", "input", "keyevent", "KEYCODE_BACK")

# Forgot password, end to end: the code comes from the local mail catcher
see(r"^Classroom heat alerts$", "back on sign-in")
tap(r"^Forgot password\?$")
see(r"^Send code$", "forgot password: email step")
fill(r"^Email$", "teacher@demo.test")
tap(r"^Send code$")
see(r"^Code from the email$", "forgot password: code step")
code = latest_code("teacher@demo.test")
if not code:
    fail("no reset email with a 6-digit code reached the local mail catcher")
fill(r"^Code from the email$", code)
fill(r"^New password", NEW_PASSWORD)
tap(r"^Set new password$", scroll=True)
see(r"Other paired rooms|Not in a paired room|Current room", "teacher home after the reset", 60)

# Teacher screens
if wait(r"^Room 204,", 20, scroll=True):
    tap(r"^Room 204,")
    see(r"Room 204", "room 204 details")
    adb("shell", "input", "keyevent", "KEYCODE_BACK")
else:
    problems.append("teacher: paired room 204 not listed")
    shot("teacher rooms without room 204")
tab("Phone setup")
see(r"^Room alerts on this phone$", "phone setup")
tap(r"^Sign out$", scroll=True)

# The new password works
see(r"^Classroom heat alerts$", "signed out")
sign_in("teacher@demo.test", NEW_PASSWORD, r"Other paired rooms|Not in a paired room|Current room", "teacher signs in with the new password")
tab("Phone setup")
tap(r"^Sign out$", scroll=True)

# Admin screens
see(r"^Classroom heat alerts$", "signed out again")
sign_in("admin@demo.test", DEMO_PASSWORD, r"^All rooms$", "admin dashboard")
wait(r"^Room 20[1-4],", 20)
shot("admin dashboard with rooms")
tab("Alert log")
shot("alert log")
tab("Accounts")
see(r"Pat Pending", "accounts: pending request")
# Devices: add a room in the app, then fix its "problems"
tab("Devices")
see(r"^Room 204,", "devices: list of rooms and their devices")
tap(r"^Add a room and its device$")
fill(r"^Room name", "Room 301")
tap(r"^Add room$", scroll=True)
see(r"^Device key: shown only now$", "devices: room added, device key shown once")
if not wait(r"^SilidSense . teachers: scan to pair$", 20, scroll=True):
    problems.append("devices: the new room's QR sticker is not shown")
shot("devices: the new room's QR sticker")
tap(r"^I have entered or written down the key$", scroll=True)
tap(r"^Done$", scroll=True)
tap(r"^Room 301,", scroll=True)
see(r"^QR sticker$", "devices: the room's page")
tap(r"^Make a new device key$", scroll=True)
tap(r"(?i)^make key$")
see(r"^Device key: shown only now$", "devices: a new device key")
tap(r"^Turn the device off$", scroll=True)
tap(r"(?i)^turn off$")
see(r"^Turned off\.$", "devices: device turned off")
adb("shell", "input", "keyevent", "KEYCODE_BACK")
time.sleep(2)
if not wait(r"^Room 301, Turned off", 20, scroll=True):
    problems.append("devices: the list does not show Room 301 as turned off")
tab("Guide")
see(r"^How SilidSense works$", "guide: topics")
# Search first, while the search box is at the top of the screen
fill(r"Search the guide", "offline")
see(r"^Troubleshooting$", "guide: search for offline")
if not find(r"topics? match"):
    problems.append("guide search shows no match count")
if find(r"^Privacy and security$"):
    problems.append("guide search did not filter the topics")
# Clear the search (an empty field reports its placeholder as text, so check the screen instead)
at = wait(r"^offline$", field=True)
if at:
    adb("shell", "input", "tap", str(at[0]), str(at[1]))
    time.sleep(1)
    adb("shell", "input", "keyevent", "KEYCODE_MOVE_END", *["KEYCODE_DEL"] * 20)
    back_if_keyboard()
see(r"^Tap a topic to open it", "guide: search cleared, all topics back")
# A topic further down: scroll to it, open it, scroll to its steps
tap(r"^Adding a room and its device$", scroll=True)
if not wait(r"Add a room and its device”", 30, scroll=True):
    fail("guide: the Adding a room topic did not open")
shot("guide: adding a room in the Devices tab")
tab("All rooms")
shot("all rooms, sign out in the header")
tap(r"^Sign out$")  # header button
see(r"^Classroom heat alerts$", "admin signed out")
finish()
