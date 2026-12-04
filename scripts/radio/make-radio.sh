#!/bin/bash
# Police radio lines: TTS voice -> radio chain, with key-up beep, static
# burst, low hiss under the voice, static tail and roger beep baked in.
set -e
# Voices: Flite "rms" (US male, CMU ARCTIC) and Festival "cmu_us_slt_arctic_hts"
# (US female, CMU ARCTIC HTS); both voice databases are under permissive
# CMU / EST / BSD-style licenses that allow commercial use.
#   apt-get install flite festival festvox-us-slt-hts ffmpeg
# Run from this folder: writes raw/*.wav then ../../public/audio/radio/*.mp3
cd "$(dirname "$0")"
mkdir -p raw ../../public/audio/radio
while IFS=$'\t' read -r id text; do
  flite -voice rms -t "$text" -o "raw/$id-m.wav"
  echo "$text" | text2wave -eval "(voice_cmu_us_slt_arctic_hts)" -o "raw/$id-f.wav" 2>/dev/null
done < lines.tsv
# voice per line: f = dispatcher (female), m = officer (male)
declare -A V=([start]=f [pursuit]=m [backup]=m [unitDown]=m [explosions]=f [roadblock]=m [heavy]=f [exits]=f [arrested]=m [lost]=m)
for id in "${!V[@]}"; do
  v=${V[$id]}
  tempo=1.12; [ $v = f ] && tempo=1.08
  ffmpeg -v error -y -i raw/$id-$v.wav \
    -f lavfi -i "sine=f=1450:d=0.07:sample_rate=22050" \
    -f lavfi -i "anoisesrc=c=white:a=0.35:d=0.14:r=22050" \
    -f lavfi -i "anoisesrc=c=pink:a=0.05:d=4:r=22050" \
    -f lavfi -i "anoisesrc=c=white:a=0.3:d=0.18:r=22050" \
    -f lavfi -i "sine=f=980:d=0.09:sample_rate=22050" \
    -filter_complex "\
[0:a]aresample=22050,atempo=$tempo,silenceremove=start_periods=1:start_threshold=-45dB:stop_periods=-1:stop_threshold=-45dB:stop_duration=0.15,highpass=f=380,highpass=f=380,lowpass=f=2900,lowpass=f=2900,acompressor=threshold=-24dB:ratio=6:attack=4:release=80:makeup=8,volume=1.6,asoftclip=type=atan,alimiter=limit=0.85[vo];\
[3:a]highpass=f=500,lowpass=f=3000[hiss];[vo][hiss]amix=inputs=2:duration=first:normalize=0[voice];\
[1:a]volume=0.35,afade=t=out:st=0.05:d=0.02[b1];\
[2:a]highpass=f=600,lowpass=f=3500,volume=0.8,afade=t=out:st=0.08:d=0.06[s1];\
[4:a]highpass=f=600,lowpass=f=3500,volume=0.7,afade=t=in:d=0.02,afade=t=out:st=0.06:d=0.12[s2];\
[5:a]volume=0.3,afade=t=out:st=0.06:d=0.03[b2];\
[b1][s1][voice][s2][b2]concat=n=5:v=0:a=1,aformat=channel_layouts=mono[out]" \
    -map "[out]" -c:a libmp3lame -b:a 40k -ar 22050 ../../public/audio/radio/$id.mp3
done
