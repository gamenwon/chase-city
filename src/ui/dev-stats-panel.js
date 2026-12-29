// 10th round: the local play statistics in the developer test panel (?dev
// only; a normal player never sees it). A summary table per mode x car,
// "JSON 복사" (clipboard, with a text box to copy by hand as the fallback),
// "CSV 다운로드" (a file made in the page: a Blob link, nothing uploaded)
// and "통계 초기화" (asked first). The data: game/play-stats.js.

const MODE_NAMES = { coin: "COIN RUSH", cargo: "CARGO RUN", escape: "ESCAPE", target: "TARGET", chaos: "CHAOS" };
const END_NAMES = { clear: "클리어", timeout: "시간초과", busted: "체포", wrecked: "파괴", quit: "나감", restart: "재시작", closed: "이탈" };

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
const sec = (v) => (v == null ? "-" : `${Math.round(v)}s`);

// `section`: the developer panel's <details>; `stats`: a PlayStats.
export function mountStatsSection(section, stats) {
  if (!section || !stats) return null;
  const info = el("p", { class: "dev-note" });
  const table = el("table", { class: "dev-stats", "aria-label": "플레이 통계 요약" });
  const devRuns = el("input", { type: "checkbox", "aria-label": "개발자 모드 런 포함" });
  devRuns.checked = true;
  const byMap = el("input", { type: "checkbox", "aria-label": "맵별로 나누기" });
  const status = el("p", { class: "dev-status", role: "status" });
  const out = el("textarea", { class: "dev-copy", readonly: "", rows: "4", "aria-label": "통계 JSON" });
  out.hidden = true;
  const say = (text, bad = false) => {
    status.textContent = text;
    status.classList.toggle("bad", bad);
  };
  function draw() {
    const d = stats.data;
    const s = stats.session;
    info.textContent = `이 기기에만 저장 (key ${stats.key}) · 기록 ${d.runs.length}런 (최근 500런까지) · 세션 ${d.sessions.length}개 · 이번 세션 ${s?.runs ?? 0}런, 연속 재도전 ${s?.retries ?? 0}회`;
    const rows = stats.summary({ dev: devRuns.checked, byMap: byMap.checked });
    const head = ["모드", ...(byMap.checked ? ["맵"] : []), "차량", "런", "클리어율", "중앙 시간", "중앙 클리어", "코인/분", "결과"];
    table.replaceChildren(
      el("thead", {}, el("tr", {}, ...head.map((h) => el("th", { text: h })))),
      el(
        "tbody",
        {},
        ...(rows.length
          ? rows.map((r) =>
              el(
                "tr",
                {},
                ...[
                  MODE_NAMES[r.mode] || r.mode,
                  ...(byMap.checked ? [r.map || "-"] : []),
                  r.car || "-",
                  String(r.runs),
                  r.clearRate == null ? "-" : `${r.clearRate}% (${r.clears}/${r.attempts})`,
                  sec(r.medianTime),
                  sec(r.medianClearTime),
                  r.coinsPerMin == null ? "-" : String(r.coinsPerMin),
                  Object.entries(r.ends).map(([k, v]) => `${END_NAMES[k] || k} ${v}`).join(" · "),
                ].map((t) => el("td", { text: t })),
              ),
            )
          : [el("tr", {}, el("td", { colspan: String(head.length), text: "아직 기록된 런이 없습니다." }))]),
      ),
    );
  }
  devRuns.addEventListener("change", draw);
  byMap.addEventListener("change", draw);
  const reset = el("button", {
    type: "button",
    class: "dev-danger",
    text: "통계 초기화",
    onclick: () => {
      if (!reset.dataset.armed) {
        reset.dataset.armed = "1";
        reset.textContent = "한 번 더 누르면 통계 삭제";
        return say("이 기기의 플레이 통계만 지웁니다 (진행 저장·코인·차량은 그대로). 한 번 더 누르면 삭제됩니다.");
      }
      disarm();
      stats.clear();
      out.hidden = true;
      draw();
      say("플레이 통계를 지웠습니다.");
    },
  });
  const disarm = () => {
    delete reset.dataset.armed;
    reset.textContent = "통계 초기화";
  };
  const buttons = el(
    "div",
    { class: "dev-row" },
    el("button", {
      type: "button",
      text: "JSON 복사",
      onclick: async () => {
        const text = stats.json();
        out.value = text;
        out.hidden = false;
        let ok = false;
        try {
          await navigator.clipboard.writeText(text);
          ok = true;
        } catch {
          out.focus();
          out.select();
          try {
            ok = document.execCommand("copy");
          } catch {}
        }
        say(ok ? `JSON 복사됨 (${stats.data.runs.length}런, ${Math.round(text.length / 1024)} KB)` : "자동 복사가 막혀 있습니다: 아래 칸을 길게 눌러 복사하세요.", !ok);
      },
    }),
    el("button", {
      type: "button",
      text: "CSV 다운로드",
      onclick: () => {
        try {
          const blob = new Blob(["\ufeff" + stats.csv()], { type: "text/csv;charset=utf-8" });
          const url = URL.createObjectURL(blob);
          const a = el("a", { href: url, download: `chase-city-stats-${new Date().toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", "-")}.csv` });
          document.body.append(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 10000);
          say(`CSV 파일 저장 (${stats.data.runs.length}런)`);
        } catch {
          say("이 브라우저에서는 파일 저장이 막혀 있습니다: JSON 복사를 쓰세요.", true);
        }
      },
    }),
    reset,
  );
  const box = el(
    "div",
    { class: "dev-stats-box", id: "dev-stats" },
    el("h3", { text: "플레이 통계 (이 기기에만 저장 · 전송 없음)" }),
    info,
    el("div", { class: "dev-row" }, el("label", { class: "dev-check" }, devRuns, el("span", { text: "개발자 모드 런 포함" })), el("label", { class: "dev-check" }, byMap, el("span", { text: "맵별로" }))),
    el("div", { class: "dev-stats-wrap" }, table),
    buttons,
    status,
    out,
  );
  section.append(box);
  const options = document.getElementById("options");
  if (options)
    new MutationObserver(() => {
      if (!options.hidden) (draw(), disarm());
    }).observe(options, { attributes: true, attributeFilter: ["hidden"] });
  draw();
  return { box, draw };
}
