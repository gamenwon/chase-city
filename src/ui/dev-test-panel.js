// V2.0 4th round: the developer test panel, a section of the options popup
// that exists only with ?dev on the page URL (never built otherwise: a
// normal player has no trace of it in the page). It drives the real game:
// CHAOS MODE's own sequencer (chaos-run.js devStartMission / ...), a real
// new run on the chosen map, car and seed, the game's own wrecks and
// building collapse (game/dev-test.js), and session-only tuning values
// (chaos-missions.js TUNING_SESSION: never saved, a reload clears them).
import { CHAOS_MISSIONS, TEST_MISSIONS, MISSION_TUNING, TUNING_READS, TUNING_SESSION, missionTuning, setTuningSession, setTuningStages, resetTuningSession, tuningSessionJson } from "../game/chaos-missions.js";
import { CHAOS_DEV, CHAOS_RUN, devStartMission, devRestartMission, devNextMission } from "../game/chaos-run.js";
import { devOpenGate } from "../game/chaos-open.js";
import { devAddWrecks, devCollapseBuildings, devConditions } from "../game/dev-test.js";
import { summonDestroyer } from "../game/destroyer.js";
import { DEV_LIMITS, devUnlockAll, devGiveVehicle, devGiveCredits, devSetCredits, devGiveStock, devGivePass, devGiveRunItems, devResetProfile, devProfileSummary } from "../game/dev-profile.js";
import { DEV_CONFIG } from "../game/dev-config.js";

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
// newRun({ map, vehicle, seed, first }), resume(), build (version text),
// account { progress, economy, changed({ vehicle }) -> "now" | "next" | null }
// (the developer save: game/dev-profile.js).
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

  // ---- 9th round: CHAOS length (60 / 90 / 120 s, the curve scales with
  // it) and the preserved sub-missions; both for the next new CHAOS run,
  // this page session only ----
  // (11th round: the default is the open run - no clock; a length runs
  // the 9th round's timed rules, for comparison.)
  const length = el("select", { "aria-label": "CHAOS 길이" }, ...[["", "길이: 기본 (11차 오픈 런, 시간 제한 없음)"], ...CHAOS_RUN.lengths.map((n) => [String(n), `9차 규칙 ${n}초 (비교용)`])].map(([v, t]) => el("option", { value: v, text: t })));
  length.value = CHAOS_DEV.length == null || CHAOS_DEV.length === 0 ? "" : String(CHAOS_DEV.length);
  length.addEventListener("change", () => {
    CHAOS_DEV.length = length.value === "" ? null : Number(length.value);
    say(`CHAOS: ${CHAOS_DEV.length ? `9차 규칙 ${CHAOS_DEV.length}초 (시간 단계, 끝까지 버티면 CLEAR)` : "11차 오픈 런 (WANTED · 탈출 게이트)"} - 다음 새 CHAOS 런부터`);
  });
  const subs = el("select", { "aria-label": "서브 미션" }, ...[["", `서브 미션: 기본 (${CHAOS_RUN.missions ? "켬" : "끔"})`], ["1", "서브 미션 켬 (보존 코드 테스트)"], ["0", "서브 미션 끔"]].map(([v, t]) => el("option", { value: v, text: t })));
  subs.value = CHAOS_DEV.missions == null ? "" : CHAOS_DEV.missions ? "1" : "0";
  subs.addEventListener("change", () => {
    CHAOS_DEV.missions = subs.value === "" ? null : subs.value === "1";
    say(`서브 미션 ${(CHAOS_DEV.missions ?? CHAOS_RUN.missions) ? "켬" : "끔"} (다음 새 CHAOS 런부터)`);
  });
  const lengthRow = el(
    "div",
    { class: "dev-row" },
    length,
    subs,
    el("button", { type: "button", text: "이 길이로 새 CHAOS 런", onclick: () => {
      const v = seed.value.trim();
      if (v && !/^\d+$/.test(v)) return say("시드는 숫자만", true);
      hooks.newRun({ map: map.value, vehicle: car.value, seed: v ? Number(v) : undefined, first: null });
    } }),
  );

  // ---- 11th round: the open run's WANTED level and its gate ----
  const wanted = el("select", { "aria-label": "WANTED" }, ...[["", "WANTED: 행동 기반 (기본)"], ...[1, 2, 3, 4, 5].map((n) => [String(n), `WANTED ${"★".repeat(n)} 고정`])].map(([v, t]) => el("option", { value: v, text: t })));
  wanted.value = CHAOS_DEV.wanted == null ? "" : String(CHAOS_DEV.wanted);
  wanted.addEventListener("change", () => {
    CHAOS_DEV.wanted = wanted.value === "" ? null : Number(wanted.value);
    say(CHAOS_DEV.wanted == null ? "WANTED: 행동 기반으로 되돌림 (지금 레벨에서 다시 오르내림)" : `WANTED ${CHAOS_DEV.wanted} 고정 (지금 런 포함)`);
  });
  const wantedRow = el(
    "div",
    { class: "dev-row" },
    wanted,
    el("button", { type: "button", text: "탈출 게이트 지금 열기", onclick: () => {
      if (!inChaos()) return say("CHAOS MODE 게임 중에만 쓸 수 있습니다", true);
      result(devOpenGate(sim), "탈출 게이트 열림");
      refresh();
    } }),
  );

  // ---- run: map, car, seed ----
  const map = el("select", { "aria-label": "맵" }, ...hooks.maps.map((m) => el("option", { value: m.id, text: m.name })));
  const car = el("select", { "aria-label": "차량" }, ...hooks.vehicles.map((v) => el("option", { value: v.id, text: v.name })));
  const seed = el("input", { type: "text", inputmode: "numeric", placeholder: "시드 (빈칸: 새 도시)", "aria-label": "맵 시드" });
  // (9th round: any mode with any car, at once - car ownership and the
  // CHAOS lock do not apply to a developer run.)
  const modeSel = el("select", { "aria-label": "모드" }, ...(hooks.modes || []).map((m) => el("option", { value: m.id, text: m.name })));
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
    modeSel,
    el("button", { type: "button", text: "이 모드로 바로 시작", onclick: () => {
      const v = seed.value.trim();
      if (v && !/^\d+$/.test(v)) return say("시드는 숫자만", true);
      hooks.newRun({ map: map.value, vehicle: car.value, seed: v ? Number(v) : undefined, first: null, mode: modeSel.value });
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
      `미션 ${c.mission ?? "-"}  단계 ${c.stage ?? "-"}  완료 ${c.completed}  실패 ${c.failed}  ${Math.round(c.elapsed)}s${c.chaosLength != null ? `/${c.chaosLength || "∞"}s` : ""}  시드 ${c.seed}` +
      `\n(최근 ${m.sampleFrames}프레임, 일시정지 직전까지)`;
  }
  const conditions = () => ({
    build: hooks.build,
    ...devConditions(sim),
    ...(acc ? { account: devProfileSummary(acc.progress, acc.economy) } : {}),
    dev: { police: CHAOS_DEV.police, boss: CHAOS_DEV.boss, time: CHAOS_DEV.time, firstMission: CHAOS_DEV.first, chaosLength: sim.chaosRun?.length ?? CHAOS_DEV.length ?? CHAOS_RUN.length, chaosMissions: CHAOS_DEV.missions ?? CHAOS_RUN.missions },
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

  // ---- test account (developer save only) ----
  const acc = hooks.account;
  const accInfo = el("pre", { class: "dev-perf dev-account", "aria-label": "테스트 계정 상태" });
  const ITEM_NAMES = { repair: "REPAIR", shield: "SHIELD", exclusive: "차량 전용" };
  function drawAccount() {
    if (!acc) return;
    const a = devProfileSummary(acc.progress, acc.economy);
    accInfo.textContent =
      `저장: ${a.save === "dev" ? "개발자 전용 (일반 플레이 데이터와 분리)" : "일반 플레이 데이터 (변경 불가)"}\n` +
      `코인 ${a.credits.toLocaleString("ko-KR")}P  차량 ${a.vehicles.length}/${hooks.vehicles.length}  선택 ${a.selected}  CHAOS ${a.unlockChaos ? "해금" : "잠김"}\n` +
      `재고 REPAIR ${a.stock.repair ?? 0}  SHIELD ${a.stock.shield ?? 0}  전용 ${a.stock.exclusive ?? 0}  패스 ${a.pass}게임`;
  }
  const num = (input, max) => {
    const v = input.value.trim();
    return /^\d+$/.test(v) && Number(v) <= max ? Number(v) : NaN;
  };
  const after = (r, text, opts) => {
    if (!r.ok) return say(r.why, true);
    const when = acc.changed(opts);
    say(text + (when === "now" ? " · 바로 적용" : when === "next" ? " · 다음 게임부터 (진행 중인 게임은 그대로)" : ""));
    drawAccount();
  };
  let accountRows = [];
  let disarm = () => {};
  if (acc) {
    const giveCar = el("select", { "aria-label": "지급할 차량" }, ...hooks.vehicles.map((v) => el("option", { value: v.id, text: v.name })));
    const credits = el("input", { type: "text", inputmode: "numeric", value: "10000", "aria-label": "코인 수량" });
    const kind = el("select", { "aria-label": "아이템 종류" }, ...opt([["all", "아이템 전체"], ...Object.entries(ITEM_NAMES)]));
    const items = el("input", { type: "text", inputmode: "numeric", value: "10", "aria-label": "아이템 수량" });
    const unlimited = el("input", { type: "checkbox", "aria-label": "아이템 무제한" });
    unlimited.checked = !!DEV_CONFIG.unlimitedItems;
    unlimited.addEventListener("change", () => {
      DEV_CONFIG.unlimitedItems = unlimited.checked;
      say(unlimited.checked ? "아이템 무제한 켜짐 (이 세션, 사용해도 줄지 않음)" : "아이템 무제한 꺼짐");
    });
    // (Two presses: the first only asks; reopening the popup cancels it.)
    const reset = el("button", { type: "button", class: "dev-danger", text: "테스트 데이터 초기화", onclick: () => {
      if (!reset.dataset.armed) {
        reset.dataset.armed = "1";
        reset.textContent = "한 번 더 누르면 초기화";
        return say("개발자 저장 데이터만 초기화합니다 (일반 플레이 데이터는 그대로). 한 번 더 누르면 초기화됩니다.");
      }
      disarm();
      unlimited.checked = DEV_CONFIG.unlimitedItems = false;
      after(devResetProfile(acc.progress, acc.economy), "테스트 데이터 초기화 (코인 0, 기본 차량, 기록·트로피·재고 없음)", { vehicle: true });
    } });
    disarm = () => {
      delete reset.dataset.armed;
      reset.textContent = "테스트 데이터 초기화";
    };
    accountRows = [
      accInfo,
      el("div", { class: "dev-row" },
        el("button", { type: "button", class: "dev-wide", text: "전체 잠금 해제 (차량 전부 보유 + 모든 맵 CHAOS MODE)", onclick: () => {
          const r = devUnlockAll(acc.progress);
          after(r, r.ok ? `전체 잠금 해제: 차량 ${r.vehicles}대 보유${r.added.length ? ` (+${r.added.join(", ")})` : ""}, CHAOS MODE 해금` : "");
        } }),
        giveCar,
        el("button", { type: "button", text: "무료 지급 + 선택", onclick: () => {
          const r = devGiveVehicle(acc.progress, giveCar.value);
          after(r, r.ok ? `${giveCar.selectedOptions[0].text} ${r.added ? "무료 지급 후 " : ""}선택` : "", { vehicle: true });
        } }),
      ),
      el("div", { class: "dev-row" },
        credits,
        el("button", { type: "button", text: "코인 지급", onclick: () => {
          const r = devGiveCredits(acc.progress, num(credits, DEV_LIMITS.credits));
          after(r, r.ok ? `코인 +${Number(credits.value).toLocaleString("ko-KR")}P → ${r.credits.toLocaleString("ko-KR")}P` : "");
        } }),
        el("button", { type: "button", text: "이 값으로 설정", onclick: () => {
          const r = devSetCredits(acc.progress, num(credits, DEV_LIMITS.credits));
          after(r, r.ok ? `코인 ${r.credits.toLocaleString("ko-KR")}P로 설정` : "");
        } }),
      ),
      el("div", { class: "dev-row" },
        kind,
        items,
        el("button", { type: "button", text: "재고 지급", onclick: () => {
          const r = devGiveStock(acc.progress, acc.economy, kind.value, num(items, DEV_LIMITS.stock));
          after(r, r.ok ? `아이템 재고 +${items.value} (${kind.selectedOptions[0].text}, 다음 게임부터 사용)` : "");
        } }),
        el("button", { type: "button", text: "현재 게임 +수량", onclick: () => {
          if (hooks.state() === "over") return say("게임 중에만", true);
          const r = devGiveRunItems(acc.progress, sim, num(items, DEV_LIMITS.runItems));
          after(r, r.ok ? `현재 게임 아이템: ${Object.entries(r.items).map(([k, v]) => `${k} ${v}`).join(", ")}` : "");
        } }),
        el("button", { type: "button", text: "10게임 패스 지급", onclick: () => {
          const r = devGivePass(acc.progress, acc.economy, 10);
          after(r, r.ok ? `패스 남은 ${r.left}게임` : "");
        } }),
        el("label", { class: "dev-check" }, unlimited, el("span", { text: "아이템 무제한 (이 세션)" })),
      ),
      el("div", { class: "dev-row" }, reset),
    ];
    drawAccount();
  }

  const section = el(
    "details",
    { class: "opt-dev", id: "opt-dev" },
    el("summary", { text: "개발자 테스트 DEV" }),
    ...(acc ? [el("h3", { text: "테스트 계정 (개발자 전용 저장 데이터)" }), ...accountRows] : []),
    el("h3", { text: "맵 · 차량 · 시드" }),
    runRow,
    el("h3", { text: "CHAOS 오픈 런 (11차): WANTED · 탈출 게이트" }),
    wantedRow,
    el("h3", { text: "CHAOS 길이 비교 (9차 규칙 60 · 90 · 120초)" }),
    lengthRow,
    el("h3", { text: "미션 (보존된 서브 미션 코드 · 기본 CHAOS에서는 꺼짐)" }),
    missionRow,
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
    drawAccount();
    disarm();
  };
  new MutationObserver(() => !document.getElementById("options").hidden && sync()).observe(document.getElementById("options"), { attributes: true, attributeFilter: ["hidden"] });
  sync();
  return { perf, section, refresh, conditions };
}
