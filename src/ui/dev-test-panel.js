// V2.0 4th round: the developer test panel, a section of the options popup
// that exists only with ?dev on the page URL (never built otherwise: a
// normal player has no trace of it in the page). It drives the real game:
// CHAOS MODE's own sequencer (chaos-run.js devStartMission / ...), a real
// new run on the chosen map, car and seed, the game's own wrecks and
// building collapse (game/dev-test.js), and session-only tuning values
// (chaos-missions.js TUNING_SESSION: never saved, a reload clears them).
import { CHAOS_MISSIONS, TEST_MISSIONS, MISSION_TUNING, TUNING_READS, TUNING_SESSION, missionTuning, setTuningSession, setTuningStages, resetTuningSession, tuningSessionJson } from "../game/chaos-missions.js";
import { CHAOS_DEV, devStartMission, devRestartMission, devNextMission } from "../game/chaos-run.js";
import { devAddWrecks, devCollapseBuildings, devConditions } from "../game/dev-test.js";
import { summonDestroyer } from "../game/destroyer.js";

const MISSION_NAMES = {
  hotdog: "핫도그 가게",
  rumWarehouse: "럼 창고",
  landmark: "랜드마크",
  gasStation: "주유소",
  lighthouse: "등대",
  buildings: "건물 파괴",
  overpass: "고가도로",
  police: "경찰차 파괴",
  boss: "보스",
  chain: "연쇄 폭발",
  targetCar: "타깃 트럭",
  bigCoins: "대형 코인",
  delivery: "배달",
  checkpoint: "체크포인트",
  hiddenObject: "숨은 물건 (TEST)",
};
const FIELD_NAMES = { quantity: "수량", time: "제한 시간", hits: "타격 수", spawn: "생성 거리", findRadius: "발견 반경", maxPerRun: "런당 최대" };

// Frame timing for the performance read-out: the last FRAMES frames.
const FRAMES = 600;
export class DevPerf {
  constructor() {
    this.frames = new Float32Array(FRAMES);
    this.sims = new Float32Array(FRAMES);
    this.n = 0;
    this.i = 0;
  }
  frame(frameMs, simMs) {
    if (!(frameMs > 0 && frameMs < 2000)) return;
    this.frames[this.i] = frameMs;
    this.sims[this.i] = simMs;
    this.i = (this.i + 1) % FRAMES;
    this.n = Math.min(FRAMES, this.n + 1);
  }
  // avg / 1% low FPS, worst frame, frames over 50 ms, sim ms per frame.
  stats() {
    if (!this.n) return null;
    const f = Array.from(this.frames.subarray(0, this.n)).sort((a, b) => b - a);
    const sum = f.reduce((a, b) => a + b, 0);
    const worst1 = f.slice(0, Math.max(1, Math.ceil(this.n / 100)));
    const simSum = Array.from(this.sims.subarray(0, this.n)).reduce((a, b) => a + b, 0);
    return {
      frames: this.n,
      fps: (1000 * this.n) / sum,
      low1: 1000 / (worst1.reduce((a, b) => a + b, 0) / worst1.length),
      frameMs: sum / this.n,
      worstMs: f[0],
      hitches: f.filter((x) => x > 50).length,
      simMs: simSum / this.n,
    };
  }
}

function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const k of kids) if (k) e.append(k);
  return e;
}
const fmt = (v) => (v === undefined ? "" : JSON.stringify(v));

// Copy to the clipboard (falls back to a selected text box on pages
// without clipboard access, e.g. plain http on a phone).
async function copy(text, box) {
  box.value = text;
  box.hidden = false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    box.focus();
    box.select();
    try {
      return document.execCommand("copy");
    } catch {
      return false;
    }
  }
}

// hooks: sim, renderer(), state(), maps [{id,name}], vehicles [{id,name}],
// newRun({ map, vehicle, seed, first }), resume(), build (version text).
export function mountDevPanel(hooks) {
  const box = document.querySelector("#options .popup-box");
  const before = document.getElementById("opt-resume");
  if (!box || !before) return null;
  const { sim } = hooks;
  const perf = new DevPerf();
  const all = [...CHAOS_MISSIONS, ...TEST_MISSIONS].map((d) => d.id);
  const status = el("p", { class: "dev-status", role: "status" });
  const out = el("textarea", { class: "dev-copy", readonly: "", rows: "4", "aria-label": "복사할 내용" });
  out.hidden = true;
  const say = (text, bad = false) => {
    status.textContent = text;
    status.classList.toggle("bad", bad);
  };
  const result = (r, okText) => say(r.ok ? okText : r.why, !r.ok);
  const inChaos = () => !!sim.chaosRun && !sim.result;

  // ---- missions ----
  const mission = el("select", { "aria-label": "미션" }, ...all.map((id) => el("option", { value: id, text: `${MISSION_NAMES[id] || id} (${id})` })));
  const go = (fn) => () => {
    if (!inChaos()) return say("CHAOS MODE 게임 중에만 쓸 수 있습니다 (아래 '새 CHAOS 런')", true);
    fn();
    refresh();
  };
  const missionRow = el(
    "div",
    { class: "dev-row" },
    mission,
    el("button", { type: "button", text: "바로 시작", onclick: go(() => result(devStartMission(sim, mission.value), `${mission.value} 시작`)) }),
    el("button", { type: "button", text: "재시작", onclick: go(() => result(devRestartMission(sim), "현재 미션 재시작")) }),
    el("button", { type: "button", text: "다음 미션", onclick: go(() => {
      const r = devNextMission(sim);
      result(r, `다음 미션: ${r.id}`);
    }) }),
  );

  // ---- run: map, car, seed ----
  const map = el("select", { "aria-label": "맵" }, ...hooks.maps.map((m) => el("option", { value: m.id, text: m.name })));
  const car = el("select", { "aria-label": "차량" }, ...hooks.vehicles.map((v) => el("option", { value: v.id, text: v.name })));
  const seed = el("input", { type: "text", inputmode: "numeric", placeholder: "시드 (빈칸: 새 도시)", "aria-label": "맵 시드" });
  const runRow = el(
    "div",
    { class: "dev-row" },
    map,
    car,
    seed,
    el("button", { type: "button", text: "시드 복사", onclick: async () => {
      const s = String(sim.layout?.seed ?? "");
      seed.value = s;
      say((await copy(s, out)) ? `시드 ${s} 복사됨` : `시드 ${s} (아래 칸에서 복사)`);
    } }),
    el("button", { type: "button", class: "dev-wide", text: "이 설정으로 새 CHAOS 런 (선택한 미션부터)", onclick: () => {
      const v = seed.value.trim();
      if (v && !/^\d+$/.test(v)) return say("시드는 숫자만", true);
      hooks.newRun({ map: map.value, vehicle: car.value, seed: v ? Number(v) : undefined, first: mission.value });
    } }),
  );

  // ---- pressure ----
  const opt = (list) => list.map(([v, t]) => el("option", { value: v, text: t }));
  const police = el("select", { "aria-label": "경찰 수" }, ...opt([["", "경찰: 단계 기본"], ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => [String(n), `경찰 ${n}대`])]));
  const boss = el("select", { "aria-label": "보스 수" }, ...opt([["", "보스: 단계 기본"], ["0", "보스 0 (BOSS 미션 제외)"], ["1", "보스 1 (항상 허용)"]]));
  const time = el("input", { type: "text", inputmode: "numeric", placeholder: "제한 시간 초 (빈칸 기본, 0 없음)", "aria-label": "미션 제한 시간" });
  const pressureRow = el(
    "div",
    { class: "dev-row" },
    police,
    boss,
    el("button", { type: "button", text: "보스 소환", onclick: go(() => {
      if (CHAOS_DEV.boss === 0) return say("보스 0으로 설정되어 있습니다", true);
      // (Before the boss's stage: allowed for this test from now on.)
      if (CHAOS_DEV.boss == null && !sim.pressure?.boss) {
        CHAOS_DEV.boss = 1;
        boss.value = "1";
      }
      summonDestroyer(sim, { reason: "dev" });
      say("보스 소환 (경로 확보 후 등장)");
    }) }),
    time,
    el("button", { type: "button", text: "시간 적용", onclick: () => {
      const v = time.value.trim();
      if (v && !(/^\d+$/.test(v) && Number(v) <= 3600)) return say("0-3600 초", true);
      CHAOS_DEV.time = v === "" ? null : Number(v);
      const m = sim.chaosRun?.current;
      if (m && CHAOS_DEV.time != null) m.inst.limit = CHAOS_DEV.time;
      say(CHAOS_DEV.time == null ? "제한 시간: 미션 기본값 (다음 미션부터)" : CHAOS_DEV.time ? `제한 시간 ${CHAOS_DEV.time}초 (현재 미션 포함)` : "제한 시간 없음 (현재 미션 포함)");
    } }),
  );
  police.addEventListener("change", () => {
    CHAOS_DEV.police = police.value === "" ? null : Number(police.value);
    say(CHAOS_DEV.police == null ? "경찰: 단계 기본" : `경찰 목표 ${CHAOS_DEV.police}대 (이미 나온 차는 유지)`);
  });
  boss.addEventListener("change", () => {
    CHAOS_DEV.boss = boss.value === "" ? null : Number(boss.value);
    say(CHAOS_DEV.boss == null ? "보스: 단계 기본" : `보스 ${CHAOS_DEV.boss}`);
  });

  // ---- world set-ups ----
  const wrecks = el("select", { "aria-label": "잔해 수" }, ...opt([25, 50, 100, 200].map((n) => [String(n), `잔해 +${n}`])));
  const blds = el("select", { "aria-label": "건물 수" }, ...opt([5, 10, 20, 40].map((n) => [String(n), `건물 ${n}채`])));
  const worldRow = el(
    "div",
    { class: "dev-row" },
    wrecks,
    el("button", { type: "button", text: "잔해 누적", onclick: () => {
      if (!sim.player || hooks.state() === "over") return say("게임 중에만", true);
      const n = devAddWrecks(sim, Number(wrecks.value));
      say(`잔해 ${n}개 추가 (5개마다 트레일러) · 총 ${sim.wrecks.length}`);
      refresh();
    } }),
    blds,
    el("button", { type: "button", text: "건물 붕괴", onclick: () => {
      const c = hooks.renderer()?.locations?.buildingCollapse;
      if (!c || hooks.state() === "over") return say("게임 중에만", true);
      const n = devCollapseBuildings(sim, c, Number(blds.value));
      say(`건물 ${n}채 붕괴 시작 (플레이어 점수·미션 미반영) · 총 ${(sim.stats.buildingsCollapsed || 0)}`);
      refresh();
    } }),
  );

  // ---- performance ----
  const perfBox = el("pre", { class: "dev-perf", "aria-label": "성능 지표" });
  const metrics = () => {
    const s = perf.stats(), r = hooks.renderer()?.renderer, info = r?.info;
    const mem = performance.memory;
    return {
      fps: s && Math.round(s.fps),
      fpsLow1: s && Math.round(s.low1),
      frameMs: s && +s.frameMs.toFixed(1),
      worstMs: s && Math.round(s.worstMs),
      hitchesOver50ms: s?.hitches ?? null,
      simMsPerFrame: s && +s.simMs.toFixed(2),
      sampleFrames: s?.frames ?? 0,
      drawCalls: info?.render.calls ?? null,
      triangles: info?.render.triangles ?? null,
      geometries: info?.memory.geometries ?? null,
      textures: info?.memory.textures ?? null,
      heapMB: mem ? Math.round(mem.usedJSHeapSize / 1048576) : null,
      pixelRatio: r ? +r.getPixelRatio().toFixed(2) : null,
    };
  };
  function refresh() {
    const m = metrics(), c = devConditions(sim);
    perfBox.textContent =
      `FPS ${m.fps ?? "-"} (1% ${m.fpsLow1 ?? "-"})  frame ${m.frameMs ?? "-"}ms  max ${m.worstMs ?? "-"}ms  >50ms ${m.hitchesOver50ms ?? "-"}\n` +
      `sim ${m.simMsPerFrame ?? "-"}ms/frame  draw ${m.drawCalls ?? "-"}  tri ${m.triangles != null ? Math.round(m.triangles / 1000) + "k" : "-"}\n` +
      `geo ${m.geometries ?? "-"}  tex ${m.textures ?? "-"}  heap ${m.heapMB ?? "-"}MB  dpr ${m.pixelRatio ?? "-"}\n` +
      `잔해 ${c.wrecks} (트레일러 ${c.trailerWrecks})  붕괴 ${c.buildingsCollapsed}  경찰 ${c.police.onRoad}/${c.police.total}  보스 ${c.boss}\n` +
      `미션 ${c.mission ?? "-"}  단계 ${c.stage ?? "-"}  완료 ${c.completed}  실패 ${c.failed}  ${Math.round(c.elapsed)}s  시드 ${c.seed}` +
      `\n(최근 ${m.sampleFrames}프레임, 일시정지 직전까지)`;
  }
  const conditions = () => ({
    build: hooks.build,
    ...devConditions(sim),
    dev: { police: CHAOS_DEV.police, boss: CHAOS_DEV.boss, time: CHAOS_DEV.time, firstMission: CHAOS_DEV.first },
    tuning: JSON.parse(tuningSessionJson()),
    perf: metrics(),
    screen: `${innerWidth}x${innerHeight}@${devicePixelRatio}`,
    userAgent: navigator.userAgent,
  });
  const perfRow = el(
    "div",
    { class: "dev-row" },
    el("button", { type: "button", text: "지표 새로고침", onclick: refresh }),
    el("button", { type: "button", text: "테스트 조건 복사", onclick: async () => say((await copy(JSON.stringify(conditions(), null, 2), out)) ? "테스트 조건 복사됨" : "아래 칸에서 복사하세요") }),
  );

  // ---- tuning (session only) ----
  const table = el("div", { class: "dev-tune" });
  function drawTuning() {
    table.replaceChildren();
    for (const id of all) {
      const reads = TUNING_READS[id] || [];
      const now = missionTuning(id, null, 0, []);
      const mine = TUNING_SESSION.overrides[id] || {};
      const row = el("div", { class: "dev-tune-row" }, el("b", { text: MISSION_NAMES[id] || id }));
      for (const f of reads) {
        const val = f === "maxPerRun" ? now.repeat?.maxPerRun : now[f];
        const changed = f === "maxPerRun" ? "repeat" in mine : f in mine;
        const input = el("input", { type: "text", value: fmt(val), title: `${FIELD_NAMES[f]} (기본 ${fmt(f === "maxPerRun" ? MISSION_TUNING[id].repeat.maxPerRun : MISSION_TUNING[id][f])})`, "aria-label": `${id} ${FIELD_NAMES[f]}` });
        if (changed) input.classList.add("changed");
        input.addEventListener("change", () => {
          let v;
          try {
            v = input.value.trim() === "" ? undefined : JSON.parse(input.value);
          } catch {
            return say(`${id}.${f}: JSON 형식이 아닙니다`, true);
          }
          const why = setTuningSession(id, f, v);
          if (why) return say(`${id}.${f}: ${why}`, true);
          say(`${id}.${f} = ${v === undefined ? "기본값" : fmt(v)} (다음 ${id} 미션부터, 이 세션만)`);
          drawTuning();
        });
        row.append(el("label", {}, el("span", { text: FIELD_NAMES[f] }), input));
      }
      table.append(row);
    }
  }
  const stages = el("textarea", { rows: "4", placeholder: '[{"from":{"missions":3},"missions":{"buildings":{"quantity":[5,7]}}}]', "aria-label": "단계별 값 (JSON)" });
  const tuneRow = el(
    "div",
    { class: "dev-row" },
    el("button", { type: "button", text: "단계 적용", onclick: () => {
      let v;
      try {
        v = stages.value.trim() ? JSON.parse(stages.value) : null;
      } catch {
        return say("단계 값: JSON 형식이 아닙니다", true);
      }
      const why = setTuningStages(v);
      say(why || (v ? `단계 ${v.length}개 적용 (이 세션만)` : "단계 해제"), !!why);
    } }),
    el("button", { type: "button", text: "기본값 복원", onclick: () => {
      resetTuningSession();
      stages.value = "";
      drawTuning();
      say("난이도 값: 기본값으로 복원");
    } }),
    el("button", { type: "button", text: "변경값 JSON 복사", onclick: async () => say((await copy(tuningSessionJson(), out)) ? "변경값 JSON 복사됨" : "아래 칸에서 복사하세요") }),
  );
  drawTuning();

  const section = el(
    "details",
    { class: "opt-dev", id: "opt-dev" },
    el("summary", { text: "개발자 테스트 DEV" }),
    el("h3", { text: "미션" }),
    missionRow,
    el("h3", { text: "맵 · 차량 · 시드" }),
    runRow,
    el("h3", { text: "경찰 · 보스 · 제한 시간" }),
    pressureRow,
    el("h3", { text: "부하 테스트" }),
    worldRow,
    el("h3", { text: "성능" }),
    perfBox,
    perfRow,
    el("details", { class: "dev-tuning" }, el("summary", { text: "미션 난이도 (MISSION_TUNING, 이 세션만)" }), el("p", { class: "dev-note", text: "값은 JSON (예: 4, [3,5], null, {\"base\":20,\"perMetre\":0.15}). 빈칸 = 기본값. 새로 시작하는 미션부터 적용, 새로고침하면 사라집니다." }), table, stages, tuneRow),
    status,
    out,
  );
  box.insertBefore(section, before);
  // Opening the popup: what is in play now.
  const sync = () => {
    map.value = sim.stageMap;
    car.value = sim.vehicleId;
    if (!seed.value) seed.placeholder = `시드 (현재 ${sim.layout?.seed ?? "-"}, 빈칸: 새 도시)`;
    if (sim.chaosRun?.current) mission.value = sim.chaosRun.current.id;
    refresh();
  };
  new MutationObserver(() => !document.getElementById("options").hidden && sync()).observe(document.getElementById("options"), { attributes: true, attributeFilter: ["hidden"] });
  sync();
  return { perf, section, refresh, conditions };
}
