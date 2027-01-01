// Controls of the test district: pick a look, drive, compare the same
// moment, measure on this device.
import { STEPS } from "./show.js";
import { PRESETS, TIER_NAMES } from "./presets.js";
import { LINEUPS } from "./lineup.js";
import emulated from "./emulated.json";

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); return e.append(...kids), e; };
const NAMES = Object.fromEntries(Object.entries(PRESETS).map(([k, p]) => [k, p.name]));
const mb = (b) => `${(b / 1048576).toFixed(0)} MB`;
const ROWS = [
  ["초당 화면 수 (FPS)", (r) => (r.fps ? r.fps.toFixed(0) : "–")],
  ["느린 순간 FPS (하위 5%)", (r) => (r.slow ? r.slow.toFixed(0) : "–")],
  ["한 화면 처리 시간", (r) => `${r.ms.toFixed(1)} ms`],
  ["느린 화면 처리 시간", (r) => `${r.ms95.toFixed(1)} ms`],
  ["드로콜 (평균)", (r) => r.calls.toLocaleString()],
  ["삼각형 (평균)", (r) => `${Math.round(r.triangles / 1000).toLocaleString()}천`],
  ["그래픽 메모리", (r) => `${(r.memory / 1048576).toFixed(0)} MB`],
  ["· 모양(정점)", (r) => mb(r.vertex)],
  ["· 그림: 도시 표면과 모델", (r) => mb(r.items.surfaces + r.items.models)],
  ["· 그림: 반사, 바닥, 건물", (r) => mb(r.items.env + r.items.ground + r.items.house)],
  ["· 화면 출력", (r) => mb(r.items.screen)],
  ["· 그림자", (r) => mb(r.items.shadow)],
  ["· 후처리와 외곽선 다듬기", (r) => mb(r.items.main + r.items.edges + r.items.bloom)],
  ["화면 크기", (r) => r.size.join(" × ")],
];
export function table(results) {
  const keys = Object.keys(PRESETS).filter((k) => results[k]);
  return el("div", { className: "wide" }, el("table", {}, el("thead", {}, el("tr", {}, el("th", { textContent: "" }), ...keys.map((k) => el("th", { textContent: NAMES[k] })))), el("tbody", {}, ...ROWS.map(([name, f]) => el("tr", {}, el("td", { textContent: name }), ...keys.map((k) => el("td", { textContent: f(results[k]) })))))));
}
const CITY = [
  ["구간", (l) => `${l.at + 1 - ((l.at + 1) % 10)}초`],
  ["FPS", (l) => (l.fps ? l.fps.toFixed(0) : "–")],
  ["처리 시간", (l) => `${l.ms.toFixed(1)} ms`],
  ["드로콜", (l) => l.calls.toLocaleString()],
  ["메모리", (l) => mb(l.memory)],
  ["잔해 차량", (l) => l.wrecks],
  ["경찰", (l) => l.police],
  ["무너진 벽", (l) => l.broken],
];
export function cityTable(r) {
  return el("div", { className: "wide" }, el("table", {}, el("thead", {}, el("tr", {}, ...CITY.map(([n]) => el("th", { textContent: n })))), el("tbody", {}, ...r.legs.map((l) => el("tr", {}, ...CITY.map(([, f]) => el("td", { textContent: f(l) })))))));
}
const cityLine = (r) => `주행 ${r.metres.toLocaleString()} m, 경찰차 폭발 ${r.explosions}회(연쇄 ${r.chains}회), 무너진 벽 ${r.broken}/${r.cells}칸, 남은 잔해 차량 ${r.wrecks}대`;
const OUTER = { now: "이전", none: "외곽 제거", low: "저폴리곤(적용)" };
export function panel(T) {
  const { state, view, sim } = T, root = document.querySelector("#ui"), syncs = [];
  let busy = false, sheet = null, working = Promise.resolve();
  const set = (o) => (working = working.then(() => T.apply(o)).then(sync, (e) => console.error(e)));
  const seg = (label, options, get, pick, half = false) => {
    const box = el("div", { className: half ? "seg half" : "seg", role: "group", ariaLabel: label }), all = options.map(([value, text]) => [value, el("button", { type: "button", textContent: text, onclick: () => pick(value) })]);
    box.append(...all.map((a) => a[1]));
    syncs.push(() => all.forEach(([v, b]) => b.setAttribute("aria-pressed", String(get() === v))));
    return box;
  };
  const act = (text, onclick, extra = "") => el("button", { type: "button", className: `act ${extra}`, textContent: text, onclick });
  const read = el("div", { className: "read" }), number = el("b", { textContent: "–" }), note = el("small");
  read.append(number, " FPS", note);
  const zoom = seg("카메라 확대", [[1, "100%"], [1.1, "110"], [1.2, "120"], [1.3, "130"]], () => state.zoom, (v) => set({ zoom: v }), true);
  const presets = seg("그래픽", Object.entries(NAMES), () => state.preset, (v) => set({ preset: v }));
  const time = seg("시간", [[false, "낮"], [true, "밤"]], () => state.night, (v) => set({ night: v }), true);
  const go = act("주행 시작", () => (state.drive && !T.scripted() ? set({ drive: false }) : (T.setScript(null), set({ drive: false }).then(() => set({ drive: true })))), "go");
  const ram = act("건물 돌파 보기", () => { set({ drive: true }).then(() => (T.restart(true), sync())); });
  const more = [zoom, time, act("같은 장면 비교", compare), act("외곽 비교", outside), act("성능 측정", measure), act("세부 설정", details)], bar = el("div", { className: "bar" }, presets, ...more, go, ram);
  // The city's cars side by side: which ones, the old or the new.
  const gather = act("차량 모아 보기", () => set({ drive: false, lineup: "police", zoom: 1.2 }), "go");
  const cars = [seg("모아 볼 차량", Object.entries(LINEUPS), () => state.lineup, (v) => set({ lineup: v })), seg("경찰·일반 차량 모델", [[false, "기존"], [true, "신규"]], () => state.fleet, (v) => set({ fleet: v }), true), seg("시간", [[false, "낮"], [true, "밤"]], () => state.night, (v) => set({ night: v }), true), seg("보는 거리", [[1.2, "게임 크기"], [2.6, "가까이"]], () => state.zoom, (v) => set({ zoom: v }), true), act("모아 보기 끝내기", () => set({ lineup: null, zoom: 1.2 }))];
  // The corner building coming down, step by step.
  const show = T.show, fell = act("파괴 과정 보기", () => set({ drive: false, lineup: null, ...(state.on ? {} : { preset: "standard" }) }).then(() => show.play()), "go");
  const steps = [act("처음부터 재생", () => show.play(), "go"), seg("파괴 단계", STEPS.map(([k, n]) => [k, n]), () => STEPS[show.at]?.[0], (k) => show.play(k, true)), seg("재생 속도", [[1, "보통"], [0.35, "느리게"]], () => show.slow, (v) => ((show.slow = v), sync()), true), seg("그래픽", Object.entries(NAMES).filter(([k]) => k !== "old"), () => state.preset, (v) => set({ preset: v, zoom: state.zoom }).then(() => show.play())), seg("시간", [[false, "낮"], [true, "밤"]], () => state.night, (v) => set({ night: v }).then(() => show.play()), true), act("보기 끝내기", () => { show.stop(), T.restart(), sync(); })];
  show.changed = () => sync();
  bar.append(gather, ...cars, fell, ...steps);
  const hint = el("p", { className: "hint", hidden: true, textContent: "화면 왼쪽·오른쪽을 눌러 방향을 바꿉니다. PC는 ← → 키." });
  root.append(read, hint, bar);

  function sync() {
    for (const f of syncs) f();
    const driving = state.drive;
    root.classList.toggle("driving", driving && !T.scripted());
    hint.hidden = !driving || T.scripted();
    go.textContent = driving && !T.scripted() ? "주행 끝내기" : "주행 시작";
    // (While driving only what matters stays on screen.)
    const slim = driving && !T.scripted();
    const seen = (m, on) => ((m.hidden = !on), (m.style.display = on ? "" : "none"));
    for (const m of [presets, ...more, ram, gather, fell]) seen(m, !slim && !state.lineup && !show.on);
    for (const m of cars) seen(m, !!state.lineup);
    for (const m of steps) seen(m, show.on);
    seen(go, !state.lineup && !show.on);
  }
  function open(title, ...kids) {
    sheet?.remove();
    const close = act("닫기", shut);
    sheet = el("div", { className: "sheet", role: "dialog", ariaLabel: title }, el("div", {}, el("header", {}, el("h2", { textContent: title }), close), ...kids));
    document.body.append(sheet), close.focus();
  }
  function shut() { sheet?.remove(), (sheet = null), sync(); }
  addEventListener("keydown", (e) => e.key === "Escape" && shut());

  function details() {
    const row = (name, control) => el("div", { className: "row" }, el("span", { textContent: name }), control), onoff = [[true, "켬"], [false, "끔"]];
    const off = !state.on;
    const box = el("div", {},
      row("차량", seg("차량", [["starter", "STARTER"], ["super", "SUPER"], ["mini", "MINI"], ["monster", "MONSTER"], ["armored", "ARMORED"], ["boss", "보스"]], () => state.vehicle, (v) => set({ vehicle: v }))),
      row("경찰·일반 차량", seg("경찰·일반 차량", [[false, "기존"], [true, "신규"]], () => state.fleet, (v) => set({ fleet: v }))),
      row("차량 모델", seg("차량 모델", [["old", "기존"], ["low", "LOW"], ["mid", "MID"], ["high", "HIGH"]], () => state.car, (v) => set({ car: v }))),
      row("차량 크기", seg("차량 크기", [[1, "100%"], [1.1, "110"], [1.15, "115"], [1.25, "125"]], () => state.size, (v) => set({ size: v }))),
      row("맵 밖 배경", seg("맵 밖 배경", Object.entries(OUTER), () => state.outer, (v) => set({ outer: v }))),
      row("충돌 범위", seg("충돌 범위 표시", onoff, () => state.hull, (v) => set({ hull: v }))),
      ...(off ? [el("p", { textContent: "아래 항목은 LOW, STANDARD, HIGH 중 하나를 골랐을 때 바꿀 수 있습니다." })] : [
        row("건물 모델", seg("건물 모델", [["auto", "자동"], ["low", "LOW"], ["mid", "MID"], ["high", "HIGH"]], () => state.house, (v) => set({ house: v }))),
        ...(state.post ? [row("빛 번짐", seg("빛 번짐", [[PRESETS[state.preset].bloom, "켬"], [0, "끔"]], () => state.bloom, (v) => set({ bloom: v }))), row("색 보정", seg("색 보정", onoff, () => state.grade, (v) => set({ grade: v })))] : []),
        row("구운 음영", seg("구운 음영", onoff, () => state.baked, (v) => set({ baked: v }))),
        row("거리 반사", seg("거리 반사", onoff, () => state.env, (v) => set({ env: v }))),
        row("선명도 단계", seg("선명도 단계", [["auto", "자동"], ...TIER_NAMES.slice(0, T.steps()).map((n, i) => [i, n])], () => state.tier, (v) => set({ tier: v }))),
      ]),
      el("p", { textContent: "차량 크기를 키워도 부딪히는 범위는 그대로입니다. ‘충돌 범위’를 켜고 벽이나 경찰차에 붙여 보면 그림이 얼마나 겹치는지 보입니다." }));
    open("세부 설정", box), sync();
  }
  // This very moment, once per look and once per camera.
  async function compare() {
    open("같은 장면 비교", el("p", { textContent: "지금 이 순간을 같은 위치에서 다시 그리는 중입니다…" }));
    await working, (busy = true);
    const was = { ...state }, shots = {}, src = view.renderer.domElement, tall = src.height > src.width;
    const take = async (key, o) => { await T.apply({ ...o, drive: false }); T.draw(0, false), T.draw(0, false), (shots[key] = src.toDataURL("image/jpeg", 0.9)); };
    for (const k of Object.keys(PRESETS)) await take(k, { preset: k, zoom: was.zoom });
    for (const z of [1, 1.1, 1.2, 1.3]) await take(`z${z}`, { preset: was.preset === "old" ? "old" : was.preset, zoom: z });
    await T.apply(was), (busy = false);
    const fig = (key, text) => el("figure", {}, el("img", { src: shots[key], alt: text }), el("figcaption", { textContent: text }));
    open("같은 장면 비교", el("h3", { textContent: "그래픽 4종" }), el("div", { className: `shots two ${tall ? "tall" : ""}` }, ...Object.keys(PRESETS).map((k) => fig(k, NAMES[k]))), el("h3", { textContent: `카메라 확대 4종 (${NAMES[was.preset]})` }), el("div", { className: `shots two ${tall ? "tall" : ""}` }, ...[1, 1.1, 1.2, 1.3].map((z) => fig(`z${z}`, `${Math.round(z * 100)}%`))));
  }
  // The map's edge from inside, the three versions side by side.
  async function outside() {
    open("외곽 비교", el("p", { textContent: "맵 북쪽 끝에서 세 버전을 같은 위치로 그리는 중입니다…" }));
    await working, (busy = true);
    const was = { ...state }, src = view.renderer.domElement, tall = src.height > src.width, out = {}, p = sim.player;
    for (const spot of [[22, -86, 0], [-84, -84, 0.8]]) for (const k of Object.keys(OUTER)) {
      await T.apply({ outer: k, drive: false });
      Object.assign(p, { x: spot[0], z: spot[1], angle: spot[2], vx: 0, vz: 0 }), view.cameraRig.reset();
      for (let i = 0; i < 6; i++) view.cameraRig.update(p, 0.5);
      T.draw(0, false), T.draw(0, false);
      (out[k] ||= []).push({ src: src.toDataURL("image/jpeg", 0.9), calls: T.R.info.render.calls, tris: T.R.info.render.triangles });
    }
    await T.apply({ ...was, drive: false }), T.restart(), (busy = false);
    const names = Object.entries(OUTER), shots = (i) => el("div", { className: `shots three ${tall ? "tall" : ""}` }, ...names.map(([k, n]) => el("figure", {}, el("img", { src: out[k][i].src, alt: n }), el("figcaption", { textContent: `${n} · 드로콜 ${out[k][i].calls} · 삼각형 ${Math.round(out[k][i].tris / 1000)}천` }))));
    open("외곽 비교", el("p", { textContent: "차가 갈 수 없는 맵 밖 배경만 바꿨습니다. 울타리, 맵 경계, 주행 가능 구역은 세 버전이 같습니다. 저폴리곤 배경이 적용된 버전이며, 이전 배경은 비교용입니다. 다른 버전으로 주행하려면 세부 설정의 ‘맵 밖 배경’에서 바꿉니다." }), el("h3", { textContent: "북쪽 출구 앞" }), shots(0), el("h3", { textContent: "북서쪽 모서리" }), shots(1));
  }
  function measure() {
    const list = [el("p", { textContent: "네 가지 그래픽으로 똑같은 13초 주행(건물 돌파, 경찰차 폭발 2회 포함)을 차례로 돌려 이 기기에서 잽니다. 1분 반쯤 걸리며, 그동안 화면을 켜 두세요. 각 그래픽의 가장 선명한 단계로 잽니다." }), act("이 기기에서 측정 시작", run, "go"),
      el("h3", { textContent: "도시 전체 스트레스 주행" }), el("p", { textContent: `지금 고른 그래픽(${NAMES[state.preset]})으로 도시 전체를 60초 동안 돕니다. 경찰차 최대 8대와 보스 트럭, 4.5초마다 연쇄 폭발, 저층 건물 10채 붕괴, 잔해는 치우지 않습니다.` }), act("스트레스 측정 시작", hard)];
    if (emulated.city) list.push(el("p", { textContent: `참고: 에뮬레이션 휴대폰 화면, STANDARD. ${cityLine(emulated.city.standard)}` }), cityTable(emulated.city.standard));
    if (emulated.pc) list.push(el("h3", { textContent: "참고: 에뮬레이션 PC 화면" }), table(emulated.pc), el("h3", { textContent: "참고: 에뮬레이션 휴대폰 화면" }), table(emulated.phone), el("p", { textContent: "에뮬레이션은 그래픽 칩 없이 돌린 값이라 처리 시간은 서로의 비율만 의미가 있습니다. 드로콜, 삼각형, 메모리는 실제 기기와 같은 방식으로 셉니다." }));
    open("성능 측정", ...list);
  }
  async function hard() {
    const k = state.preset, r = (await run([k], "&city", true))?.[k];
    if (!r) return;
    const soft = /swiftshader|llvmpipe|software/i.test(r.gpu), head = `${soft ? "에뮬레이션(그래픽 칩 없음)" : "실제 기기 측정"} · ${r.gpu} · ${NAMES[k]} · 카메라 ${Math.round(state.zoom * 100)}%`;
    const text = [`도시 전체 스트레스 · ${head}`, `평균 FPS ${r.fps?.toFixed(0) ?? "–"}, 느린 순간 ${r.slow?.toFixed(0) ?? "–"}, 드로콜 평균 ${r.calls} 최대 ${r.callsMax}`, cityLine(r), ...r.legs.map((l) => CITY.map(([n, f]) => `${n} ${f(l)}`).join(", "))].join("\n");
    open("스트레스 측정 결과", el("p", { textContent: head }), el("p", { textContent: `평균 ${r.fps?.toFixed(0) ?? "–"} FPS, 느린 순간(하위 5%) ${r.slow?.toFixed(0) ?? "–"} FPS. ${cityLine(r)}` }), cityTable(r), copier(text));
  }
  const copier = (text) => { const b = act("결과 복사", async () => { try { await navigator.clipboard.writeText(text), (b.textContent = "복사했습니다"); } catch { b.replaceWith(el("textarea", { value: text, readOnly: true, rows: 6, style: "width:100%" })); } }); return b; };
  async function run(which, extra = "", only = false) {
    which = Array.isArray(which) ? which : Object.keys(PRESETS);
    shut(), await working, (busy = true);
    const say = el("output", { textContent: "준비 중" }), stage = el("div", { className: "run" }, say), results = {}, zoomed = state.zoom, night = state.night;
    document.body.append(stage);
    let failed = null;
    for (const k of which) {
      const frame = el("iframe", { title: NAMES[k], src: `${location.pathname}?bench=${k}&zoom=${zoomed}${night ? "&night" : ""}${state.outer === "low" ? "" : `&outer=${state.outer}`}${extra}` });
      say.textContent = `${NAMES[k]} 준비 중`, stage.prepend(frame);
      results[k] = await new Promise((done) => {
        // (Given up only when nothing has been heard for a while.)
        let late = setTimeout(() => done(null), 90000);
        const hear = (e) => {
          if (e.source !== frame.contentWindow || e.data?.type !== "street-bench") return;
          if (e.data.progress != null) return clearTimeout(late), (late = setTimeout(() => done(null), 90000)), void (say.textContent = `${NAMES[k]} 측정 ${Math.round(e.data.progress * 100)}%`);
          clearTimeout(late), removeEventListener("message", hear), done(e.data.result || null);
        };
        addEventListener("message", hear);
      });
      frame.remove();
      if (!results[k]) failed = k;
    }
    stage.remove(), (busy = false);
    if (failed) return open("성능 측정", el("p", { textContent: `${NAMES[failed]} 측정이 끝나지 않았습니다. 다른 앱을 닫고 다시 눌러 주세요.` }), act("다시 측정", () => (only ? hard() : run()), "go"));
    if (only) return results;
    const soft = /swiftshader|llvmpipe|software/i.test(results.old.gpu), same = new Set(Object.values(results).map((r) => r.end)).size === 1, where = soft ? "에뮬레이션(그래픽 칩 없음)" : "실제 기기 측정";
    const text = () => [`${where} · ${results.old.gpu}`, ...Object.entries(results).map(([k, r]) => `${NAMES[k]}: ${ROWS.map(([n, f]) => `${n} ${f(r)}`).join(", ")}`)].join("\n");
    open("측정 결과", el("p", { textContent: `${where} · ${results.old.gpu} · 카메라 ${Math.round(zoomed * 100)}% · ${night ? "밤" : "낮"}` }), table(results), el("p", { textContent: same ? "네 번 모두 같은 주행으로 끝났습니다(위치, 부서진 벽, 폭발 수 일치)." : "주의: 주행 결과가 서로 달라 비교가 정확하지 않습니다. 다시 측정해 주세요." }), copier(text()));
  }
  let n = 0, sum = 0;
  sync();
  return {
    busy: () => busy, changed: sync,
    frame(d) {
      (sum += d), n++;
      if (sum < 0.5) return;
      number.textContent = String(Math.round(n / sum)), (n = 0), (sum = 0);
      const i = T.R.info.render, t = T.tierNow();
      note.textContent = `${NAMES[state.preset]}${state.on ? ` ${TIER_NAMES[T.governor.at]}` : ""}${T.governor.stuck && state.on && state.preset !== "low" ? ` · 이 기기는 ${state.preset === "high" ? "STANDARD" : "LOW"} 권장` : ""} · 드로콜 ${i.calls} · 삼각형 ${Math.round(i.triangles / 1000)}천`;
    },
  };
}
