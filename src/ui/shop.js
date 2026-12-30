// Shop page (title -> SHOP): CARS / ITEMS / PASS, the point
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
import { icon } from "./icons.js";

const $ = (id) => document.getElementById(id);
const P = (n) => `${Math.round(n).toLocaleString("ko-KR")}P`;
export const SHOP_PLACEMENT = "shop_item_reward";
export const KIND_LABEL = Object.freeze({ repair: "REPAIR", shield: "SHIELD", exclusive: "전용 아이템" });
const CLASS = { starter: "COUPE", super: "SUPER", mini: "MINI", monster: "MONSTER", armored: "ARMORED" };
const N = (n) => Math.round(n).toLocaleString("ko-KR");
const COIN = '<i class="coin-icon" aria-hidden="true"></i>';
const KIND_ICON = { repair: "wrench", shield: "shield", exclusive: "star" };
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
    this.tab = "vehicles";
    // (The car chosen on the CARS tab: the first one not owned.)
    this.car = null;
    this.page = $("shop-page");
    this.pending = null;
    for (const b of document.querySelectorAll(".shop-tabs [data-tab]"))
      b.addEventListener("click", () => {
        this.tab = b.dataset.tab;
        this.say("");
        this.render();
      });
    $("shop-buy").addEventListener("click", () => this.buyCar(this.car));
    $("shop-confirm-x").addEventListener("click", () => this.closeConfirm());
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
  // The confirmation. bill: { price, balance, vehicle?, title? } shows the
  // price and the balance (a car: its picture, "UNLOCK SUPER"); a balance
  // that is too small says so and only closes.
  ask(title, text, ok, run, bill = null) {
    const short = bill && bill.balance < bill.price;
    this.pending = short ? null : run;
    const t = $("shop-confirm-title");
    t.textContent = bill?.vehicle ? `UNLOCK ${CLASS[bill.vehicle] || getVehicle(bill.vehicle).name}` : title;
    t.classList.toggle("ko", !bill?.vehicle);
    $("shop-confirm-text").textContent = short ? `코인이 ${N(bill.price - bill.balance)}개 부족합니다.` : text;
    $("shop-confirm-text").classList.toggle("bad", !!short);
    $("shop-confirm-ok").textContent = short ? "OK" : ok;
    $("shop-confirm").classList.toggle("short", !!short);
    $("shop-confirm-img").hidden = !bill?.vehicle;
    if (bill?.vehicle) $("shop-confirm-img").src = thumb(bill.vehicle);
    $("shop-confirm-bill").hidden = !bill;
    if (bill) {
      $("shop-confirm-price").textContent = N(bill.price);
      $("shop-confirm-balance").textContent = short ? N(bill.balance) : `${N(bill.balance)} → ${N(bill.balance - bill.price)}`;
    }
    $("shop-confirm").hidden = false;
  }
  closeConfirm() {
    this.pending = null;
    $("shop-confirm").hidden = true;
  }
  // A purchase: always asked first; without the coins it is only refused.
  buy(title, price, run, extra = {}) {
    this.ask(title, "구매하면 바로 지급됩니다.", "BUY", () => {
      const r = run();
      if (!r.ok) return this.say(r.reason === "points" ? "코인이 부족합니다." : "구매할 수 없습니다.", true);
      this.done(`${title} 완료`);
    }, { price, balance: this.economy.points, ...extra });
  }
  buyCar(id) {
    const e = this.economy;
    if (!id || e.owns(id)) return;
    this.buy(`${getVehicle(id).name} 구매`, e.price(id) ?? 0, () => e.buyVehicle(id), { vehicle: id });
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
  // A row: icon, name, what it gives, its buttons (items, the pass).
  card({ ic, title, lines, buttons }) {
    const li = document.createElement("li");
    li.className = "shop-card";
    li.innerHTML = `<span class="sc-ic">${icon(ic)}</span><div class="sc-text"><strong></strong></div><div class="sc-buttons"></div>`;
    li.querySelector("strong").textContent = title;
    for (const l of lines) {
      const d = document.createElement("div");
      if (typeof l === "string") d.textContent = l;
      else d.appendChild(Object.assign(document.createElement("em"), { textContent: l.em }));
      li.querySelector(".sc-text").appendChild(d);
    }
    for (const b of buttons) {
      const el = Object.assign(document.createElement("button"), { type: "button", className: b.price != null ? "v2-tag" : "secondary", disabled: !!b.disabled });
      if (b.price != null) el.innerHTML = `${COIN}<b>${N(b.price)}</b>`;
      else el.textContent = b.label;
      if (b.data) for (const [k, v] of Object.entries(b.data)) el.dataset[k] = v;
      el.addEventListener("click", b.run);
      li.querySelector(".sc-buttons").appendChild(el);
    }
    return li;
  }
  // A car: its picture, OWNED or the price; a tap chooses it, the button
  // under the list buys it.
  carCard(id) {
    const e = this.economy, v = getVehicle(id), owned = e.owns(id), own = ITEMS[slotsFor(id)[2]];
    const li = document.createElement("li"), b = document.createElement("button");
    b.type = "button";
    b.className = `car-card${owned ? " owned" : ""}`;
    b.dataset.vehicle = id;
    b.innerHTML = `<strong></strong><small></small><img alt="" width="480" height="300" decoding="async">${owned ? '<span class="v2-badge">OWNED</span>' : `<span class="v2-tag">${COIN}<b>${N(e.price(id) ?? 0)}</b></span>`}`;
    b.querySelector("strong").textContent = CLASS[id] || v.name;
    b.querySelector("small").textContent = `${own?.label || ""} · ${vehicleSpecs(v).traits[0] || ""}`;
    b.querySelector("img").src = thumb(id);
    if (id === this.car) b.setAttribute("aria-current", "true");
    b.addEventListener("click", () => {
      this.car = id;
      this.say("");
      for (const c of $("shop-list").querySelectorAll(".car-card")) c === b ? c.setAttribute("aria-current", "true") : c.removeAttribute("aria-current");
      this.renderBuy();
    });
    li.append(b);
    return li;
  }
  renderBuy() {
    const cars = this.tab === "vehicles", owned = this.economy.owns(this.car), b = $("shop-buy");
    $("shop-cta").hidden = !cars;
    if (!cars) return;
    b.disabled = owned;
    b.innerHTML = owned ? "OWNED" : `${icon("cart")}BUY ${N(this.economy.price(this.car) ?? 0)}`;
  }
  render() {
    const e = this.economy, c = ECONOMY;
    $("shop-points").textContent = N(e.points);
    this.page.dataset.tab = this.tab;
    for (const b of document.querySelectorAll(".shop-tabs [data-tab]")) b.setAttribute("aria-selected", String(b.dataset.tab === this.tab));
    const list = [];
    const adBusy = this.ads.status(SHOP_PLACEMENT) !== "ready";
    if (this.tab === "items")
      for (const kind of STOCK_KINDS) {
        const pack = c.packs[kind];
        const free = c.freePerGame[kind];
        list.push(
          this.card({
            ic: KIND_ICON[kind],
            title: `${KIND_LABEL[kind]} ×${pack.amount}`,
            lines: [
              kind === "exclusive" ? "타는 차의 전용 아이템 (CLEAR·BOMB·DECOY·GIANT·BULLDOZER)" : ITEMS[kind].kind === "duration" ? `${ITEMS[kind].duration}초 보호` : "내구도 회복",
              `매 게임 무료 ${free}개 먼저 사용 → 구매분 사용`,
              { em: `보유 구매분 ${e.stock(kind)}개` },
            ],
            buttons: [
              { price: pack.price, data: { buy: kind }, run: () => this.buy(`${KIND_LABEL[kind]} ×${pack.amount} 구매`, pack.price, () => e.buyPack(kind)) },
              { label: `광고 보고 +${c.adReward}`, disabled: adBusy, data: { ad: kind }, run: () => this.watchAd(kind) },
            ],
          }),
        );
      }
    if (this.tab === "pass") {
      const p = c.pass;
      list.push(
        this.card({
          ic: "ticket",
          title: `${p.games}게임 패스`,
          lines: [
            `${p.games}게임 동안 게임당 REPAIR ${p.perGame.repair} · SHIELD ${p.perGame.shield} · 전용 아이템 ${p.perGame.exclusive}`,
            "기본 무료 지급(3·3·3) 대신 적용 · 남은 수량은 다음 게임으로 이월되지 않음",
            "게임 시작(재도전 포함) 때 1게임 차감",
            { em: e.passLeft > 0 ? `남은 게임 ${e.passLeft}` : "사용 중인 패스 없음" },
          ],
          buttons: [{ price: p.price, data: { buy: "pass" }, run: () => this.buy(`${p.games}게임 패스 구매`, p.price, () => e.buyPass()) }],
        }),
      );
    }
    if (this.tab === "vehicles") {
      if (!this.car || e.owns(this.car)) this.car = PLAYER_LINEUP.find((id) => !e.owns(id)) || PLAYER_LINEUP[0];
      list.push(...PLAYER_LINEUP.map((id) => this.carCard(id)));
    }
    this.renderBuy();
    $("shop-list").replaceChildren(...list);
  }
}
