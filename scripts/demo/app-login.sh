#!/usr/bin/env bash
# Logt de chauffeursapp op de emulator in met het account uit een loginbestand (standaard
# data/demo/driver-login.json). Tikt en typt via adb, zoals een mens; het wachtwoord gaat alleen
# via adb naar het toestel en wordt nergens getoond. Verwacht het inlogscherm van de app.
set -euo pipefail
ADB="${ADB:-$HOME/Android/Sdk/platform-tools/adb}"
LOGIN_FILE="${1:-data/demo/driver-login.json}"
APP="nl.qweon.chauffeur.dev"

# Alleen typen als de chauffeursapp zelf vooraan staat: anders gaat de login naar een andere app.
front=$("$ADB" shell dumpsys activity activities | grep -m1 -oE 'topResumedActivity=ActivityRecord\{[^ ]+ [^ ]+ [^/ ]+' | awk '{print $3}')
if [ "$front" != "$APP" ]; then
  echo "weiger: vooraan staat '${front:-niets}', niet de chauffeursapp ($APP)" >&2
  exit 1
fi

tap_node() { # tikt het midden van het laatste knooppunt van de chauffeursapp dat op $1 (regex) past
  "$ADB" shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  local b
  b=$("$ADB" shell cat /sdcard/ui.xml | grep -oE "<node[^>]*$1[^>]*>" | grep -F "package=\"$APP\"" | tail -1 | grep -oE 'bounds="[^"]+"' | grep -oE '[0-9]+' | tr '\n' ' ')
  [ -n "$b" ] || { echo "niet gevonden op het scherm: $1" >&2; return 1; }
  set -- $b
  "$ADB" shell input tap $(( ($1 + $3) / 2 )) $(( ($2 + $4) / 2 ))
}

clear_field() { # na een eerdere poging staat er nog tekst in het veld
  "$ADB" shell input keyevent KEYCODE_MOVE_END
  "$ADB" shell input keyevent $(printf 'KEYCODE_DEL %.0s' $(seq 1 60))
}

read -r EMAIL PASS < <(python3 -c "import json,sys; d=json.load(open(sys.argv[1])); print(d['email'], d['password'])" "$LOGIN_FILE")
tap_node 'password="false"[^>]*class="android.widget.EditText"|class="android.widget.EditText"[^>]*password="false"'
sleep 1
clear_field
"$ADB" shell input text "$EMAIL"
"$ADB" shell input keyevent KEYCODE_ESCAPE >/dev/null 2>&1 || true
sleep 1
tap_node 'password="true"'
sleep 1
clear_field
"$ADB" shell input text "$PASS"
unset PASS
"$ADB" shell input keyevent KEYCODE_ESCAPE >/dev/null 2>&1 || true
sleep 1
tap_node 'text="Inloggen"'
echo "ingelogd als $EMAIL"
