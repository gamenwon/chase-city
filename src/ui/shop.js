// Shop page (title -> SHOP): ITEMS / GAME PASS / VEHICLES, the point
// balance, a confirmation before every purchase, a line of feedback after
// it. Prices and amounts come from ECONOMY (game/economy.js). Rewarded ads
// are simulated here (an AdBridge with a pretend provider; no ad SDK): the
// reward only for an ad watched to the end, once per ad.
import { ECONOMY, STOCK_KINDS } from "../game/economy.js";
import { AdBridge } from "../platform/ads.js";
import { ITEMS } from "../game/items.js";
import { slotsFor } from "../game/abilities.js";
import { getVehicle, vehicleSpecs, PLAYER_LINEUP } from "../game/vehicles.js";
import { DEV_CONFIG } from "../game/dev-config.js";

const $ = (id) => document.getElementById(id);
const P = (n) => `${Math.round(n).toLocaleString("ko-KR")}P`;
export const SHOP_PLACEMENT = "shop_item_reward";
export const KIND_LABEL = Object.freeze({ repair: "REPAIR", shield: "SHIELD", exclusive: "전용 아이템" });
const CLASS = { starter: "BASIC", super: "SPEED", mini: "MINI", monster: "MONSTER", armored: "ARMORED" };
const thumb = (id) => `${import.meta.env.BASE_URL}vehicles/${id}.webp`;

// The pretend ad: a popup with a progress bar; closing it early gives
// nothing.
// (seconds: a number or a function giving it when an ad starts.)
export function simulatedAdProvider(length = ECONOMY.adSeconds) {
  return {
    isReady: () => true,
    showRewarded: () =>
      new Promise((resolve) => {
        const box = $("ad-sim"), fill = $("ad-sim-fill"), cancel = $("ad-sim-cancel");
        const t0 = performance.now(), seconds = typeof length === "function" ? length() : length;
        let done = false;
        const finish = (rewarded) => {
          if (done) return;
          done = true;
          clearInterval(timer);
          cancel.removeEventListener("click", onCancel);
          box.hidden = true;
          resolve({ rewarded });
        };
        const onCancel = () => finish(false);
        const tick = () => {
          const t = (performance.now() - t0) / 1000;
          fill.style.width = `${Math.min(100, (t / seconds) * 100)}%`;
          $("ad-sim-text").textContent = `광고 재생 중… ${Math.max(0, Math.ceil(seconds - t))}초`;
          if (t >= seconds) finish(true);
        };
        cancel.addEventListener("click", onCancel);
        box.hidden = false;
        const timer = setInterval(tick, 100);
        tick();
      }),
  };
}

export class Shop {
  constructor({ economy, onChange = () => {}, ads = null }) {
    this.economy = economy;
    // The simulated ad's length (tests may lengthen it).
    this.adSeconds = ECONOMY.adSeconds;
    ads ||= new AdBridge(simulatedAdProvider(() => this.adSeconds));
    this.onChange = onChange;
    this.ads = ads;
    this.tab = "items";
    this.page = $("shop-page");
    this.pending = null;
    for (const b of document.querySelectorAll(".shop-tabs [data-tab]"))
      b.addEventListener("click", () => {
        this.tab = b.dataset.tab;
        this.say("");
        this.render();
      });
    $("shop-confirm-cancel").addEventListener("click", () => this.closeConfirm());
    $("shop-confirm-ok").addEventListener("click", () => {
      const run = this.pending;
      this.closeConfirm();
      run?.();
    });
    $("shop-dev").hidden = !DEV_CONFIG.shopDev;
    $("shop-dev-grant").addEventListener("click", () => {
      this.economy.devGrant();
      this.done(`테스트 포인트 +${P(ECONOMY.devGrant)}`);
    });
    $("shop-dev-reset").addEventListener("click", () =>
      this.ask("경제 초기화 (개발용)", "포인트·구매 아이템·패스·구매 차량을 처음 상태로 되돌립니다. 미션 기록은 유지됩니다.", "초기화", () => {
        this.economy.devReset();
        this.done("경제 데이터를 초기화했습니다.");
      }),
    );
  }
  show() {
    this.page.hidden = false;
    this.say("");
    this.render();
  }
  hide() {
    this.page.hidden = true;
    this.closeConfirm();
  }
  say(text, bad = false) {
    $("shop-msg").textContent = text;
    $("shop-msg").classList.toggle("bad", bad);
  }
  done(text) {
    this.say(text);
    this.render();
    this.onChange();
  }
  ask(title, text, ok, run) {
    this.pending = run;
    $("shop-confirm-title").textContent = title;
    $("shop-confirm-text").textContent = text;
    $("shop-confirm-ok").textContent = ok;
    $("shop-confirm").hidden = false;
  }
  closeConfirm() {
    this.pending = null;
    $("shop-confirm").hidden = true;
  }
  // A purchase: refused at once without the points, else asked first.
  buy(title, price, run) {
    if (this.economy.points < price) return this.say(`포인트가 부족합니다 (필요 ${P(price)} · 보유 ${P(this.economy.points)})`, true);
    this.ask(title, `${P(price)}를 사용합니다. 보유 ${P(this.economy.points)} → ${P(this.economy.points - price)}`, "구매", () => {
      const r = run();
      if (!r.ok) return this.say(r.reason === "points" ? "포인트가 부족합니다." : "구매할 수 없습니다.", true);
      this.done(`${title} 완료`);
    });
  }
  async watchAd(kind) {
    if (this.ads.status(SHOP_PLACEMENT) !== "ready") return;
    const token = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const shown = this.ads.showRewarded(SHOP_PLACEMENT);
    this.render(); // (the ad buttons off while it plays)
    const { rewarded } = await shown;
    if (!rewarded) {
      this.say("광고를 끝까지 보지 않아 보상이 없습니다.", true);
      return this.render();
    }
    const got = this.economy.claimAd(token, kind);
    this.done(got ? `광고 보상: ${KIND_LABEL[kind]} +${got}` : "이미 받은 보상입니다.");
  }
  card({ img, title, lines, buttons, owned = false }) {
    const li = document.createElement("li");
    li.className = "shop-card" + (owned ? " owned" : "");
    if (img) li.appendChild(Object.assign(document.createElement("img"), { src: img, alt: "", width: 96, height: 60, decoding: "async" }));
    const text = document.createElement("div");
    text.className = "sc-text";
    text.appendChild(Object.assign(document.createElement("strong"), { textContent: title }));
    for (const l of lines) {
      const d = document.createElement("div");
      if (typeof l === "string") d.textContent = l;
      else d.appendChild(Object.assign(document.createElement("em"), { textContent: l.em }));
      text.appendChild(d);
    }
    li.appendChild(text);
    const bs = document.createElement("div");
    bs.className = "sc-buttons";
    for (const b of buttons) {
      const el = Object.assign(document.createElement("button"), { type: "button", className: b.primary ? "primary" : "secondary", textContent: b.label, disabled: !!b.disabled });
      if (b.data) for (const [k, v] of Object.entries(b.data)) el.dataset[k] = v;
      el.addEventListener("click", b.run);
      bs.appendChild(el);
    }
    li.appendChild(bs);
    return li;
  }
  render() {
    const e = this.economy, c = ECONOMY;
    $("shop-points").textContent = Math.round(e.points).toLocaleString("ko-KR");
    for (const b of document.querySelectorAll(".shop-tabs [data-tab]")) b.setAttribute("aria-selected", String(b.dataset.tab === this.tab));
    const list = [];
    const adBusy = this.ads.status(SHOP_PLACEMENT) !== "ready";
    if (this.tab === "items")
      for (const kind of STOCK_KINDS) {
        const pack = c.packs[kind];
        const free = c.freePerGame[kind];
        list.push(
          this.card({
            title: `${KIND_LABEL[kind]} ×${pack.amount}`,
            lines: [
              kind === "exclusive" ? "타는 차의 전용 아이템 (CLEAR·BOMB·DECOY·GIANT·BULLDOZER)" : ITEMS[kind].kind === "duration" ? `${ITEMS[kind].duration}초 보호` : "내구도 회복",
              `매 게임 무료 ${free}개 먼저 사용 → 구매분 사용`,
              { em: `보유 구매분 ${e.stock(kind)}개` },
            ],
            buttons: [
              { label: P(pack.price), primary: true, data: { buy: kind }, run: () => this.buy(`${KIND_LABEL[kind]} ×${pack.amount} 구매`, pack.price, () => e.buyPack(kind)) },
              { label: `광고 보고 +${c.adReward}`, disabled: adBusy, data: { ad: kind }, run: () => this.watchAd(kind) },
            ],
          }),
        );
      }
    if (this.tab === "pass") {
      const p = c.pass;
      list.push(
        this.card({
          title: `${p.games}게임 패스`,
          lines: [
            `${p.games}게임 동안 게임당 REPAIR ${p.perGame.repair} · SHIELD ${p.perGame.shield} · 전용 아이템 ${p.perGame.exclusive}`,
            "기본 무료 지급(3·3·3) 대신 적용 · 남은 수량은 다음 게임으로 이월되지 않음",
            "게임 시작(재도전 포함) 때 1게임 차감",
            { em: e.passLeft > 0 ? `남은 게임 ${e.passLeft}` : "사용 중인 패스 없음" },
          ],
          buttons: [{ label: P(p.price), primary: true, data: { buy: "pass" }, run: () => this.buy(`${p.games}게임 패스 구매`, p.price, () => e.buyPass()) }],
        }),
      );
    }
    if (this.tab === "vehicles")
      for (const id of PLAYER_LINEUP) {
        const v = getVehicle(id), spec = vehicleSpecs(v), own = ITEMS[slotsFor(id)[2]];
        const owned = e.owns(id), price = e.price(id) ?? 0;
        list.push(
          this.card({
            img: thumb(id),
            owned,
            title: `${CLASS[id] || ""} · ${v.name}`,
            lines: [
              spec.rows.slice(0, 4).map((r) => `${r.label} ${r.value}`).join(" · "),
              `전용 능력: ${own?.label || "-"}${own?.duration ? ` (${own.duration}초)` : ""} · ${spec.traits[0] || ""}`,
              { em: owned ? (price === 0 ? "기본 차량 · 보유" : "보유") : `가격 ${P(price)}` },
            ],
            buttons: owned ? [{ label: "보유 중", disabled: true, run: () => {} }] : [{ label: P(price), primary: true, data: { buy: id }, run: () => this.buy(`${v.name} 구매`, price, () => e.buyVehicle(id)) }],
          }),
        );
      }
    $("shop-list").replaceChildren(...list);
  }
}
