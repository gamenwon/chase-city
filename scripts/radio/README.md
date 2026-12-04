# Police radio voice lines

`public/audio/radio/*.mp3` (10 files, ~124 KB in all, mono 22 kHz, 40 kbit/s,
1.5–2.7 s each) are generated offline by `make-radio.sh` from `lines.tsv`.
Nothing is fetched from an outside service at runtime and no paid service is
used.

## Source

| Voice | Engine | Voice data | Used for |
| --- | --- | --- | --- |
| Male (officer) | Flite 2.x, voice `rms` | CMU ARCTIC "rms" (US English) | pursuit, backup, unit down, roadblock, apprehended, lost |
| Female (dispatch) | Festival 2.x, voice `cmu_us_slt_arctic_hts` | CMU ARCTIC "slt" HTS (US English) | start, explosions, heavy unit, exits |

## Licensing

- CMU ARCTIC voice databases and the Flite voices built from them: CMU
  license, free for any use including commercial, attribution kept.
- Festival and the `festvox-us-slt-hts` voice: EST / BSD-3-clause style
  licenses; commercial use allowed.
- Flite's own program code is partly GPL-2; that covers the program, not
  audio rendered with it. The program is not shipped with the game.
- The radio effect (beeps, static, band-pass, compression, soft clipping) is
  made with ffmpeg filters from generated tones and noise: no third-party
  recordings.

Recommended credit line: "Police radio voices: CMU ARCTIC (Carnegie Mellon
University), synthesized with Flite / Festival."

## Radio chain (ffmpeg)

key-up beep (1450 Hz, 70 ms) → white-noise static burst (140 ms) → voice
(tempo ×1.08–1.12, silence trimmed, 2× high-pass 380 Hz, 2× low-pass
2.9 kHz, compressor 6:1, soft clip, limiter) with a faint band-passed hiss
under it → static tail (180 ms) → roger beep (980 Hz, 90 ms).

## Limitations

These are classic parametric and statistical synthetic voices: clear, and
helped by the radio filter, but less natural than a recorded or neural voice.
To upgrade later, keep the file names and replace the MP3s with recorded or
licensed takes. The game code needs no change.

## Regenerate

```bash
apt-get install -y flite festival festvox-us-slt-hts ffmpeg
```

```bash
./scripts/radio/make-radio.sh
```
