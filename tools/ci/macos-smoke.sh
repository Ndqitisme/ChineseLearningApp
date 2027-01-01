#!/usr/bin/env bash
# Installs the .dmg the way a user does, opens the app and checks that it stays up, shows its windows,
# comes back from the Dock and quits. Screenshots and logs go to smoke/.
# Usage: bash tools/ci/macos-smoke.sh path/to/app.dmg
set -euo pipefail

dmg=$1
id=com.tieumai.app
out=smoke
mkdir -p "$out"

mount=$(mktemp -d)
hdiutil attach "$dmg" -nobrowse -readonly -mountpoint "$mount" >/dev/null
src=$(ls -d "$mount"/*.app)
app="/Applications/$(basename "$src")"
rm -rf "$app"
ditto "$src" "$app"
hdiutil detach "$mount" >/dev/null
bin="$app/Contents/MacOS/$(defaults read "$app/Contents/Info" CFBundleExecutable)"

fail() { echo "::error::$1"; screencapture -x "$out/fail.png" || true; exit 1; }
pid_of() { pgrep -f "^$bin" || true; }
wait_gone() { for _ in $(seq 20); do [ -z "$(pid_of)" ] && return 0; sleep 0.5; done; return 1; }

sw_vers
lipo -archs "$bin" | tee "$out/archs.txt"
[[ $(cat "$out/archs.txt") == *x86_64* && $(cat "$out/archs.txt") == *arm64* ]] || fail "not a universal binary"
codesign --verify --deep --strict --verbose=2 "$app" || fail "broken signature"
codesign -d --entitlements - --verbose=2 "$app" 2>&1 | tee "$out/codesign.txt"
/usr/libexec/PlistBuddy -c 'Print :NSMicrophoneUsageDescription' "$app/Contents/Info.plist"
spctl --assess -vv "$app" 2>&1 | tee "$out/gatekeeper.txt" || true # no Apple certificate: "rejected" is expected

cat > "$out/probe.swift" <<'S'
// probe windows PID      -> one line per on-screen window of that process
// probe text IMAGE.png   -> the text Vision reads in the picture
import AppKit
import Vision
let args = CommandLine.arguments
if args[1] == "windows" {
  let all = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as! [[String: Any]]
  for w in all where w[kCGWindowOwnerPID as String] as? Int == Int(args[2])! {
    let b = w[kCGWindowBounds as String] as! [String: Any]
    print("layer=\(w[kCGWindowLayer as String]!) size=\(b["Width"]!)x\(b["Height"]!) at=\(b["X"]!),\(b["Y"]!) id=\(w[kCGWindowNumber as String]!)")
  }
} else {
  let image = NSImage(contentsOfFile: args[2])!.cgImage(forProposedRect: nil, context: nil, hints: nil)!
  let request = VNRecognizeTextRequest()
  request.recognitionLevel = .accurate
  request.recognitionLanguages = try request.supportedRecognitionLanguages().filter { $0 == "zh-Hans" || $0.hasPrefix("vi") }
  try VNImageRequestHandler(cgImage: image).perform([request])
  for line in request.results ?? [] { print(line.topCandidates(1)[0].string) }
}
S
swiftc -o "$out/probe" "$out/probe.swift"
windows() { "$out/probe" windows "$(pid_of)"; }
# The learning window is the only normal-level window wider than 800.
has_main() { windows | grep -Eq '^layer=0 size=([89][0-9]{2}|[0-9]{4})'; }

# A window that exists can still be blank: photograph each one and read the words in it.
read_windows() { # $1 = label
  local size id text
  while read -r _ size _ id; do
    screencapture -x -o -l "${id#id=}" "$out/$1-${size#size=}.png"
    text=$("$out/probe" text "$out/$1-${size#size=}.png")
    echo "-- $1 ${size#size=}"; echo "$text" | tee "$out/$1-${size#size=}.txt"
    [ -n "$text" ] || fail "$1: the ${size#size=} window is blank"
  done < <(windows)
}

start() { # $1 = label, rest = launcher
  local label=$1; shift
  "$@"
  sleep 20
  [ -n "$(pid_of)" ] || fail "$label: the app is not running"
  echo "== $label"; windows | tee "$out/$label.txt"
  has_main || fail "$label: no learning window"
  read_windows "$label"
  screencapture -x "$out/$label.png" || true
}

start open open -b "$id"

osascript -e "with timeout of 10 seconds" -e "tell application id \"$id\" to quit" -e "end timeout" || true
wait_gone || fail "the app ignores Quit"

# --autostart opens the assistant alone; opening the app again must bring the learning window.
open -b "$id" --args --autostart
sleep 15
[ -n "$(pid_of)" ] || fail "autostart: the app is not running"
echo "== autostart"; windows | tee "$out/autostart.txt"
has_main && fail "autostart: the learning window opened"
screencapture -x "$out/autostart.png" || true
open -b "$id"
sleep 8
echo "== reopen"; windows | tee "$out/reopen.txt"
has_main || fail "reopen: no learning window"
screencapture -x "$out/reopen.png" || true
kill "$(pid_of)"; wait_gone || fail "the app ignores SIGTERM"

# The Intel half, where Rosetta is present.
if arch -x86_64 /usr/bin/true 2>/dev/null; then
  arch -x86_64 "$bin" >"$out/intel.log" 2>&1 &
  start intel true
  kill "$(pid_of)"; wait_gone || fail "the app ignores SIGTERM"
else
  echo "::warning::no Rosetta on this runner: the Intel half was not opened"
fi
find "$HOME/Library/Logs/DiagnosticReports" -iname '*tieumai*' -exec cp {} "$out/" \; 2>/dev/null || true
rm -f "$out/probe" "$out/probe.swift"
echo OK
