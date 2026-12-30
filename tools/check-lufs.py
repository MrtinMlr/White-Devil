#!/usr/bin/env python3
"""Mix loudness ceiling check (audit9 #103/#116).

Reads assets/audio/manifest.json (BS.1770 gated LUFS + 4x true peak,
measured by tools/render-audio.py) and fails if any asset breaks the
ceilings the runtime gain staging assumes:
  * true peak <= -1.0 dBTP for every asset (limiter headroom)
  * integrated LUFS within per-category bounds (no hot outliers that
    would jump out of the mix; no silent assets)
Run: python3 tools/check-lufs.py
"""
import json, sys, pathlib

BOUNDS = {  # category: (min_lufs, max_lufs)
    "music": (-26, -12), "ambience": (-40, -18),
    "sfx": (-42, -8), "dialogue": (-32, -12),
}
TP_CEILING = -1.0

def main():
    root = pathlib.Path(__file__).resolve().parent.parent
    man = json.loads((root / "assets/audio/manifest.json").read_text())
    bad = []
    for name, a in man["assets"].items():
        if a.get("truePeakDb", 0) > TP_CEILING:
            bad.append(f"{name}: truePeak {a['truePeakDb']} > {TP_CEILING}")
        lo, hi = BOUNDS.get(a.get("category"), (-45, -6))
        if not (lo <= a.get("lufs", -99) <= hi):
            bad.append(f"{name}: LUFS {a.get('lufs')} outside [{lo},{hi}]")
    print(f"{man['count']} assets checked, "
          f"TP ceiling {TP_CEILING} dBTP, bounds {BOUNDS}")
    if bad:
        print("\n".join("FAIL " + b for b in bad))
        return 1
    print("OK: mix loudness ceilings hold")
    return 0

if __name__ == "__main__":
    sys.exit(main())
