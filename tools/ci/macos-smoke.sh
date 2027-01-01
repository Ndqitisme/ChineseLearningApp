#!/usr/bin/env bash
# Installs the .dmg the way a user does, opens the app and checks that it stays up, shows its windows,
# comes back from the Dock and quits. Screenshots and logs go to smoke/.
# Then starts it once per Skin and checks that each one is drawn in the macOS web view.
# Usage, from the repo root: bash tools/ci/macos-smoke.sh path/to/app.dmg
set -euo pipefail
[ -n "${CI:-}" ] || { echo "Only for CI: it replaces the installed app and its saved data." >&2; exit 2; }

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
// probe diff BEFORE.png AFTER.png X Y W H -> pixels of that screen area that changed, in points, and their mean colour
import AppKit
import Vision
let args = CommandLine.arguments
if args[1] == "windows" {
  let all = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as! [[String: Any]]
  for w in all where w[kCGWindowOwnerPID as String] as? Int == Int(args[2])! {
    let b = w[kCGWindowBounds as String] as! [String: Any]
    print("layer=\(w[kCGWindowLayer as String]!) size=\(b["Width"]!)x\(b["Height"]!) at=\(b["X"]!),\(b["Y"]!) id=\(w[kCGWindowNumber as String]!)")
  }
  exit(0)
}
let image = NSImage(contentsOfFile: args[2])!.cgImage(forProposedRect: nil, context: nil, hints: nil)!
if args[1] == "diff" {
  let after = NSImage(contentsOfFile: args[3])!.cgImage(forProposedRect: nil, context: nil, hints: nil)!
  let rect = args[4...7].map { Int(Double($0)!) }, screen = NSScreen.main!.frame.size
  let scale = CGFloat(image.width) / screen.width
  func pixels(_ i: CGImage) -> [UInt8] {
    var px = [UInt8](repeating: 0, count: rect[2] * rect[3] * 4)
    let ctx = CGContext(data: &px, width: rect[2], height: rect[3], bitsPerComponent: 8, bytesPerRow: rect[2] * 4,
      space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    let crop = i.cropping(to: CGRect(x: CGFloat(rect[0]) * scale, y: CGFloat(rect[1]) * scale, width: CGFloat(rect[2]) * scale, height: CGFloat(rect[3]) * scale))!
    ctx.draw(crop, in: CGRect(x: 0, y: 0, width: rect[2], height: rect[3]))
    return px
  }
  let a = pixels(image), b = pixels(after)
  var n = 0, sum = [0, 0, 0], cells = Set<Int>()
  for i in stride(from: 0, to: a.count, by: 4) where (0..<3).contains(where: { abs(Int(a[i + $0]) - Int(b[i + $0])) > 24 }) {
    n += 1
    cells.insert(i / 4 / rect[2] * 24 / rect[3] * 48 + i / 4 % rect[2] * 48 / rect[2])
    for c in 0..<3 { sum[c] += Int(b[i + c]) }
  }
  print(n, sum.map { String($0 / max(n, 1)) }.joined(separator: ","))
  for r in 0..<24 { print("  |" + (0..<48).map { cells.contains(r * 48 + $0) ? "#" : " " }.joined() + "|") }
} else {
  let request = VNRecognizeTextRequest()
  request.recognitionLevel = .accurate
  request.recognitionLanguages = try request.supportedRecognitionLanguages().filter { $0 == "zh-Hans" || $0.hasPrefix("vi") }
  try VNImageRequestHandler(cgImage: image).perform([request])
  for line in request.results ?? [] { print(line.topCandidates(1)[0].string) }
}
S
swiftc -o "$out/probe" "$out/probe.swift"
# macOS 15 and older also list the menu bar icon, at level 25.
windows() { "$out/probe" windows "$(pid_of)" | grep -v '^layer=25 ' || true; }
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

start open open "$app"

osascript -e "with timeout of 10 seconds" -e "tell application id \"$id\" to quit" -e "end timeout" || true
wait_gone || fail "the app ignores Quit"

# --autostart opens the assistant alone; opening the app again must bring the learning window.
open "$app" --args --autostart
sleep 15
[ -n "$(pid_of)" ] || fail "autostart: the app is not running"
echo "== autostart"; windows | tee "$out/autostart.txt"
has_main && fail "autostart: the learning window opened"
screencapture -x "$out/autostart.png" || true
open "$app"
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
# Every Skin must draw more than the plain bubble does. Each start has no progress, so all show the same first word.
data="$HOME/Library/Application Support/$id"
skin_ink() { # $1 = true/false, $2 = skin id, $3 = label; sets ink: the screen pixels the window changed
  rm -rf "$data"; mkdir -p "$data"
  echo "{\"settings\":{\"petSkinOn\":$1,\"petSkin\":\"$2\",\"guessFirst\":false,\"mode\":\"light\",\"settingsVersion\":99}}" > "$data/settings.json"
  screencapture -x "$out/desktop.png"
  open "$app" --args --autostart
  sleep 12 # the entrance movement is over and the first word is still on
  [ -n "$(pid_of)" ] || fail "skin $3: the app is not running"
  local _ size at png="$out/skin-$3.png"
  read -r _ size at _ < <(windows) || true
  [ -n "${at:-}" ] || fail "skin $3: no assistant window"
  size=${size#size=}; at=${at#at=}
  screencapture -x "$png"
  local look; look=$("$out/probe" diff "$out/desktop.png" "$png" "${at%,*}" "${at#*,}" "${size%x*}" "${size#*x}"); ink=${look%% *}
  echo "skin $3: window $size, changed pixels and mean colour: $look"
  kill "$(pid_of)"; wait_gone || fail "the app ignores SIGTERM"
}
echo "== skins"
skin_ink false assistant none; plain=$ink
[ "$plain" -gt 0 ] || fail "the plain bubble is blank"
for skin in $(sed -nE "s/^ *\{ id: '([a-z]+)'.*/\1/p" src/pet/skins.ts); do
  skin_ink true "$skin" "$skin"
  [ "$ink" -gt $((plain * 105 / 100)) ] || fail "skin $skin: nothing is drawn around the bubble"
done

find "$HOME/Library/Logs/DiagnosticReports" -iname '*tieumai*' -exec cp {} "$out/" \; 2>/dev/null || true
rm -f "$out/probe" "$out/probe.swift"
echo OK
