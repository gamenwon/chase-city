// What the top-centre mission card shows, per mission (one place, used by
// every map): a short label, the main value, an optional progress bar
// (or the TARGET's durability), the time left with its own bar when the
// mission has a clock, and a one-line note.
//   COIN RUSH             BIG COINS / 5, time left
//   PORT      CARGO RUN   cargo delivered / required, time left
//   (all)     ESCAPE      survived / 45 s, time left; then the open gate
//   MINE      ESCAPE      time left to escape (big), lockdown / exit note
//   TARGET    HUNT        the target's durability bar, time left
// Plain data: interface.js draws it, tests read it.
import { CARGO, MINE_ESCAPE, timeLeft, cargoNote } from "../game/missions.js";
import { formatTime } from "./format.js";
import { RUSH, bigTaken } from "../game/coinrush.js";
import { chaosRunView } from "../game/chaos-run.js";
import { gateNeed, multiplierFor } from "../game/chaos-open.js";

const clock = (sim, def) => {
  if (!def.timeLimit) return null;
  const left = Math.max(0, timeLeft(sim));
  return { left, total: def.timeLimit, text: formatTime(Math.ceil(left)), share: left / def.timeLimit, level: timeLevel(left) };
};

// A mission clock's warning level (5th round): the time and its bar turn
// orange for the last 10 s, red for the last 5 s (so a TIME OVER never
// comes out of nowhere). "" while there is time.
export const TIME_WARN = Object.freeze({ orange: 10, red: 5 });
export function timeLevel(left) {
  if (!(left >= 0)) return "";
  if (left <= TIME_WARN.red) return "red";
  if (left <= TIME_WARN.orange) return "orange";
  return "";
}

// COIN RUSH's last ten seconds: the whole seconds left (10..1) while the
// run is on, else 0.
export const FINAL_COUNTDOWN = 10;
export function finalSeconds(sim) {
  const def = sim.mission?.definition;
  if (def?.id !== "coinRush" || !def.timeLimit || !sim.started || sim.result) return 0;
  const left = timeLeft(sim);
  if (!(left > 0) || left > FINAL_COUNTDOWN) return 0;
  return Math.ceil(left);
}

export function objectiveView(sim) {
  const def = sim.mission?.definition;
  if (!def) return null;
  const p = sim.mission.progress || 0;
  const time = clock(sim, def);
  const count = (label, got, need, extra = {}) => ({ label, value: `${got} / ${need}`, bar: need ? { share: Math.min(1, got / need), kind: "progress" } : null, time, note: null, ...extra });
  switch (def.id) {
    case "cityChaos": {
      const c = sim.chaos;
      return { label: "CITY CHAOS", value: formatTime(sim.elapsed), bar: null, time: null, note: c?.carried > 0 ? `택배 ${c.carried}` : null };
    }
    case "chaosMode": {
      // CHAOS MODE: the mission in play (name, progress), how many are
      // done and how long the run has lasted (no clock: it counts up).
      const v = chaosRunView(sim);
      if (!v) return { label: "CHAOS MODE", value: formatTime(sim.elapsed), bar: null, time: null, note: null };
      // 11th round open run: WANTED, the destruction score toward the gate
      // (its bar), then the open gate and the escape multiplier.
      if (v.open) {
        const score = Math.round(v.gateScore ?? sim.chaos?.score ?? 0), stars = "★".repeat(v.wanted) + "☆".repeat(5 - v.wanted);
        const mult = multiplierFor(v.multLevel || 1), need = gateNeed(sim.elapsed, sim.vehicleId);
        if (!v.gate)
          return { label: `WANTED ${stars}`, value: `${score.toLocaleString("en-US")} / ${need.toLocaleString("en-US")}`, bar: { share: Math.min(1, score / need), kind: "progress" }, time: null, note: `파괴로 게이트 열기 · ${formatTime(sim.elapsed)}`, chaos: true, free: true, wanted: v.wanted };
        return { label: `WANTED ${stars}`, value: Math.round(sim.chaos?.score || 0).toLocaleString("en-US"), bar: null, time: null, note: `게이트 열림 · ×${mult} · ${formatTime(sim.elapsed)}`, chaos: true, free: true, wanted: v.wanted, gate: true };
      }
      // 9th round: no sub-missions - the time left to CHAOS CLEAR (big,
      // with its bar: orange / red at the end) and the police level.
      if (!v.need && v.left != null) {
        const left = v.left, level = timeLevel(left);
        return {
          label: "CHAOS · 생존",
          value: formatTime(Math.ceil(left)),
          bar: null,
          time: { left, total: v.length, text: null, share: left / v.length, level },
          note: `POLICE LV ${v.stage} · ${v.stageName}`,
          urgent: level === "red",
          chaos: true,
          free: true,
        };
      }
      const note = `✔ ${v.completed} · ⏱ ${formatTime(sim.elapsed)}`;
      // (Between missions: free driving. Nothing about the next mission -
      // no countdown: the run's own clock and count, as at its start.)
      if (!v.need) return { label: "CHAOS MODE", value: formatTime(sim.elapsed), bar: null, time: null, note: `✔ ${v.completed}`, chaos: true, free: true };
      return {
        // (6th round: a mission with a clock is a CHALLENGE - the only kind
        // that can be lost - and says so.)
        label: v.challenge ? `도전 · ${v.title}` : v.title,
        value: `${Math.min(v.have, v.need)} / ${v.need}`,
        bar: v.need > 1 ? { share: Math.min(1, v.have / v.need), kind: "progress" } : null,
        // (A timed mission - a checkpoint run, a delivery, a chase: its clock.)
        time: v.time ? { left: v.time.left, total: v.time.total, text: formatTime(Math.ceil(v.time.left)), share: v.time.left / v.time.total, level: timeLevel(v.time.left) } : null,
        urgent: !!v.time && v.time.left <= TIME_WARN.red,
        note,
        chaos: true,
      };
    }
    case "coinRush": {
      // BIG COINS out of the five needed (9th round: the fifth wins; no
      // escape stage).
      return count("BIG COIN", Math.min(RUSH.need, bigTaken(sim)), RUSH.need);
    }
    case "cargoRun": {
      const c = sim.cargo;
      // (Environment pass: the note says what is on board and where it
      // goes - "📦 A 배로 운송 중" in that ship's colour.)
      const item = c?.carried?.[0];
      return count("화물 운송", c?.delivered || 0, CARGO.count, { note: (item ? "📦 " : "") + cargoNote(sim), noteColor: item ? item.tint : null });
    }
    case "survival60": {
      // ESCAPE: the survival count up to the gate (and the run's clock);
      // then the open gate by name.
      if (sim.escape.phase === "locked")
        return count("생존", Math.floor(p), def.target, { value: `${Math.floor(p)} / ${def.target}초`, note: `${def.target}초 버티면 탈출 게이트 개방` });
      return { label: "ESCAPE", value: sim.escape.exit?.name || "탈출 게이트", bar: null, time, note: "게이트를 통과하면 클리어", escape: true, urgent: !!time && time.left < 20 };
    }
    case "mineEscape": {
      const open = sim.escape.phase === "open" || sim.escape.phase === "escaped";
      return {
        label: "탈출 남은 시간",
        value: time ? time.text : "-",
        bar: null,
        time: time && { ...time, text: null },
        note: open ? `${sim.escape.exit?.name || "출구"} 열림 · 탈출하세요` : `봉쇄 해제까지 ${Math.max(0, Math.ceil(MINE_ESCAPE.lockdown - sim.elapsed))}초`,
        urgent: !!time && time.left < 20,
      };
    }
    case "targetHunt":
    case "trainHunt": {
      const t = sim.target;
      if (!t) return { label: "TARGET", value: "-", bar: null, time, note: null };
      const d = Math.round(Math.hypot(t.x - sim.player.x, t.z - sim.player.z));
      return {
        label: "TARGET",
        value: t.state === "wrecked" ? "파괴!" : `${Math.ceil(Math.max(0, t.health))}%`,
        bar: { share: Math.max(0, t.health) / 100, kind: "target", hits: t.hits || 0 },
        time,
        note: t.state === "wrecked" ? null : `${d} m`,
      };
    }
    case "parcels":
      return count("택배 수거", p, def.target);
    default:
      break;
  }
  // The rest by kind: survive (then the gate), checkpoints, collecting.
  if (def.type === "chase")
    return sim.escape.phase === "locked"
      ? count("생존", Math.floor(p), def.target, { value: `${Math.floor(p)} / ${def.target}초` })
      : { label: "탈출", value: "게이트로 이동", bar: null, time, note: null };
  const need = def.id === "trainCoins" ? sim.coins.filter((c) => c.route != null).length : def.target;
  return count(def.progressLabel || "진행", Math.floor(p), need);
}
