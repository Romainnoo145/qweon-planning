#!/usr/bin/env bash
# Start de telefoon-emulator (qalli_phone) met een zichtbaar venster op het bureaublad, voor de
# klantdemo. Draait er al een emulator met venster, dan doet dit niets. Draait hij zonder venster
# (headless), dan wordt hij gestopt en met venster opnieuw gestart. Blijft draaien zolang de
# emulator draait; start dit dus op de achtergrond.
set -euo pipefail
SDK="$HOME/Android/Sdk"
ADB="$SDK/platform-tools/adb"
AVD="qalli_phone"

if pgrep -f "qemu-system-x86_64-headless.*-avd $AVD" >/dev/null; then
  echo "emulator draait zonder venster: stoppen en met venster opnieuw starten"
  "$ADB" emu kill >/dev/null 2>&1 || true
  for _ in $(seq 1 30); do pgrep -f "qemu-system.*-avd $AVD" >/dev/null || break; sleep 1; done
elif pgrep -f "qemu-system.*-avd $AVD" >/dev/null; then
  echo "emulator draait al met venster"
  exit 0
fi

# De agent-shell heeft geen bureaublad-omgeving: wijs het venster naar het scherm van de ingelogde
# gebruiker (KDE Wayland met Xwayland op :0; het xauth-bestand heeft per login een andere naam).
export DISPLAY="${DISPLAY:-:0}"
if [ -z "${XAUTHORITY:-}" ]; then
  XAUTHORITY="$(ls -t /run/user/"$(id -u)"/xauth_* 2>/dev/null | head -1 || true)"
  export XAUTHORITY
fi
echo "emulator starten met venster (DISPLAY=$DISPLAY)"
exec "$SDK/emulator/emulator" -avd "$AVD" -no-snapshot-save -no-audio -no-boot-anim -gpu swiftshader_indirect
