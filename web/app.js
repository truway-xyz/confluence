// Truway Bridge web app. Plain JS, no build step. Talks to the routing agent (agent/).
// API base: ?api=http://host:port, saved in localStorage; default http://localhost:8787.
const params = new URLSearchParams(location.search);
if (params.get("api")) localStorage.setItem("tb-api", params.get("api"));
const API = (localStorage.getItem("tb-api") || "http://localhost:8787").replace(/\/$/, "");

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const num = (n, d = 2) => Number(n).toLocaleString("es-CO", { maximumFractionDigits: d, minimumFractionDigits: 0 });

const FLAG = { VES: "🇻🇪", COP: "🇨🇴", CLP: "🇨🇱", BRL: "🇧🇷" };
const NAMES = { VES: "bolívares", COP: "pesos colombianos", CLP: "pesos chilenos", BRL: "reales" };
const KIND = { p2p: "Agente P2P", p2p_pool: "P2P + pool", ramp: "Rampa" };
// Truway solid icons, same language as the logo: blocks, arcs, no thin lines.
// Noche #040B24 for structure, Azul Truway #1E42D8 for the accent.
const SVG = (d) => `<svg viewBox="0 0 24 24">${d}</svg>`;
const NF = 'fill="#040B24"', BF = 'fill="#1E42D8"', LF = 'fill="#81A2F0"';
const KICON = {
  // two people facing each other: one person sells to another
  p2p: SVG(`<circle cx="7" cy="7" r="3.2" ${NF}/><path d="M1.5 21a5.5 5.5 0 0 1 11 0Z" ${NF}/><circle cx="17" cy="7" r="3.2" ${BF}/><path d="M11.5 21a5.5 5.5 0 0 1 11 0Z" ${BF}/>`),
  // a person standing on the pool
  p2p_pool: SVG(`<circle cx="12" cy="5.5" r="3" ${NF}/><path d="M7 15a5 5 0 0 1 10 0Z" ${NF}/><rect x="2" y="16.5" width="20" height="5" rx="2.5" ${BF}/>`),
  // the Bridge arch itself
  ramp: SVG(`<path d="M2 8a5 5 0 0 1 5-5h3.5v9.6A7 7 0 0 0 4.2 20H2Z" ${NF}/><path d="M13.5 3H17a5 5 0 0 1 5 5v12h-2.2a7 7 0 0 0-6.3-7.4Z" ${BF}/>`),
};
const AVATAR = [
  "background:#D9E5FE;color:#1E42D8",
  "background:#040B24;color:#81A2F0",
  "background:#1E42D8;color:#FFFFFF",
  "background:#0B1F77;color:#D9E5FE",
];
// Official logos, loaded from each service's own domain icon. Unknown domain → initial in Truway blues.
const DOMAIN = { bitso: "bitso.com", blindpay: "blindpay.com", moneygram: "moneygram.com" };
const logoUrl = (d) => `https://www.google.com/s2/favicons?domain=${d}&sz=128`;
function serviceLogo(name, fallback) {
  const d = DOMAIN[String(name).toLowerCase().replace(/[^a-z]/g, "")];
  if (!d) return fallback;
  return `<img class="logo-img" src="${logoUrl(d)}" alt="" onerror="this.replaceWith(document.createRange().createContextualFragment(this.dataset.fb))" data-fb='${fallback.replace(/'/g, "&#39;")}' />`;
}
const INITIAL = (n) => `<span style="font:800 18px var(--display);color:#1E42D8">${esc(String(n)[0] || "?")}</span>`;
const POWERED = [
  ["Stellar", "stellar.org"], ["Soroban", "stellar.org"], ["Reflector", "reflector.network"], ["Trustless Work", "trustlesswork.com"],
];
function renderPowered() {
  $("#powered").innerHTML = `<span class="lbl">Con tecnología de</span>` +
    POWERED.map(([n, d]) => `<span class="svc"><img src="${logoUrl(d)}" alt="" />${n}</span>`).join("");
}

const STATUS = { running: "En curso", completed: "Completada", failed: "Falló" };

const state = { side: "onramp", corridor: "VES", usdc: 100, quote: null };

async function api(path, opts) {
  const res = await fetch(API + path, opts);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
  return body;
}

// ---------------------------------------------------------------- navigation
function stageFit() {
  const v = document.querySelector(".view.active");
  const first = v && v.querySelector(".stage, .hero-title");
  const h = first ? first.getBoundingClientRect().bottom + window.scrollY : 520;
  document.documentElement.style.setProperty("--stage-h", `${Math.round(h)}px`);
}
const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && e.target.classList.add("in")), { threshold: 0.12 });
function observe() { $$(".reveal:not(.in)").forEach((el) => io.observe(el)); }
window.addEventListener("resize", stageFit);
window.addEventListener("scroll", () => document.body.classList.toggle("scrolled", window.scrollY > 40), { passive: true });
window.addEventListener("pointermove", (e) => {
  document.documentElement.style.setProperty("--mx", `${e.clientX}px`);
  document.documentElement.style.setProperty("--my", `${e.clientY + window.scrollY}px`);
});
function show(view) {
  document.body.dataset.view = view;
  requestAnimationFrame(() => { stageFit(); observe(); });
  $$(".dock button").forEach((b) => b.classList.toggle("on", b.dataset.go === view));
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${view}`));
  window.scrollTo({ top: 0, behavior: "smooth" });
  if (view === "orders") loadOrders();
  if (view === "agents") loadAgents();
  if (view === "pool") loadPool();
}
$$("[data-go]").forEach((b) =>
  b.addEventListener("click", (e) => {
    e.preventDefault();
    show(b.dataset.go);
  }),
);

// ---------------------------------------------------------------- header
async function loadStatus() {
  const el = $("#status");
  try {
    const info = await api("/");
    el.className = "status ok";
    el.textContent = info.escrow === "trustless-work" ? "Agente en línea · custodia Trustless Work" : "Agente en línea · custodia simulada";
    const link = $("#router-link");
    link.href = info.explorer;
    link.textContent = `Contrato router ${info.router.slice(0, 6)}…${info.router.slice(-4)} ↗`;
  } catch {
    el.className = "status bad";
    el.textContent = "Agente sin conexión";
  }
}

async function loadTicker() {
  try {
    const refs = await api("/reference");
    state.ref = Object.fromEntries(refs.map((r) => [r.corridor, r.fiatPerUsd]));
    equiv();
    $("#ticker").innerHTML = refs
      .map((r, i) => `<div class="stat${i === refs.length - 1 ? " hot" : ""}"><div class="big">${num(r.fiatPerUsd)}</div><div class="dots">• •</div><b>${FLAG[r.corridor] || ""} ${r.corridor} por dólar</b><span>${NAMES[r.corridor] || r.corridor}</span></div>`)
      .join("");
  } catch {
    $("#ticker").innerHTML = `<p class="note">No se pudieron leer las tasas de referencia.</p>`;
  }
}

// ---------------------------------------------------------------- exchange
function pick(id, attr, key) {
  $(id).addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    $$(`${id} button`).forEach((x) => x.classList.toggle("on", x === b));
    state[key] = b.dataset[attr];
    refreshQuote();
  });
}
pick("#side", "side", "side");
pick("#corridor", "c", "corridor");

let timer;
document.querySelectorAll("#presets button").forEach((b) =>
  b.addEventListener("click", () => {
    $("#usdc").value = b.dataset.v;
    $("#usdc").dispatchEvent(new Event("input"));
  })
);
function equiv() {
  const r = state.ref?.[state.corridor];
  document.querySelectorAll("#presets button").forEach((b) => b.classList.toggle("on", Number(b.dataset.v) === state.usdc));
  $("#equiv").innerHTML = r && state.usdc > 0
    ? `≈ <b>${num(state.usdc * r)} ${state.corridor}</b> a tasa de mercado`
    : "";
}
$("#usdc").addEventListener("input", (e) => {
  state.usdc = Number(e.target.value);
  clearTimeout(timer);
  timer = setTimeout(refreshQuote, 350);
});

function loadingQuote() {
  $("#quote-body").innerHTML = `<div class="q-lbl">Comparando rutas…</div><div class="skeleton" style="width:70%;height:44px"></div><div class="skeleton"></div><div class="skeleton" style="width:60%"></div>`;
}

async function refreshQuote() {
  equiv();
  const { side, corridor, usdc } = state;
  $("#confirm").disabled = true;
  $("#confirm-msg").textContent = "";
  if (!(usdc > 0)) {
    $("#quote-body").innerHTML = `<div class="q-empty"><div class="q-lbl">Escribe una cantidad</div></div>`;
    $("#routes").innerHTML = "";
    return;
  }
  loadingQuote();
  try {
    const q = await api(`/quote?corridor=${corridor}&side=${side}&usdc=${usdc}`);
    if (q.corridor !== state.corridor || q.side !== state.side || q.usdc !== state.usdc) return; // stale
    state.quote = q;
    renderQuote(q);
  } catch (e) {
    $("#quote-body").innerHTML = `<div class="q-empty"><div class="q-lbl">No se pudo cotizar</div><div class="q-via">${esc(e.message)}</div></div>`;
    $("#routes").innerHTML = "";
  }
}

function renderQuote(q) {
  const ref = q.reference.fiatPerUsd;
  $("#ref").textContent = `${FLAG[q.corridor]} Mercado ${num(ref)} ${q.corridor}/USD`;
  const b = q.best;
  if (b) {
    const verb = q.side === "onramp" ? `Pagas por ${num(q.usdc)} USDC` : `Recibes por ${num(q.usdc)} USDC`;
    const vs = (b.rate / ref - 1) * 100;
    $("#quote-body").innerHTML = `
      <div class="q-lbl">${verb}</div>
      <div class="q-big">${num(b.fiat)} <small>${q.corridor}</small></div>
      <div class="q-tiles">
        <div class="q-tile"><div class="k">Tasa</div><div class="v sun">${num(b.rate)}</div></div>
        <div class="q-tile"><div class="k">vs. mercado</div><div class="v">${vs > 0 ? "+" : ""}${num(vs)} %</div></div>
        <div class="q-tile"><div class="k">Tiempo</div><div class="v">~${b.etaMin} min</div></div>
      </div>
      <div class="q-via">Vía <b>${esc(b.providerName)}</b> · ${KIND[b.kind]} · ${esc(b.rails)}</div>`;
    $("#confirm").disabled = false;
  } else {
    $("#quote-body").innerHTML = `
      <div class="q-empty">
        <div class="q-lbl">${FLAG[q.corridor]} ${num(q.usdc)} USDC en ${NAMES[q.corridor]}</div>
        <div class="q-big">Sin ruta por ahora</div>
        <div class="q-via">Ninguna fuente puede ${q.side === "onramp" ? "venderte" : "comprarte"} esa cantidad en este momento. Prueba otra cantidad o la otra dirección.</div>
      </div>`;
  }

  const routes = [...q.routes].sort((a, z) => z.available - a.available || a.score - z.score);
  $("#routes").innerHTML = routes.length
    ? routes
        .map((r) => {
          const isBest = b && r.provider === b.provider && r.kind === b.kind;
          return `
      <div class="route ${isBest ? "best" : ""} ${r.available ? "" : "off"}">
        <div class="r-icon ${r.kind}" aria-hidden="true">${r.kind === "ramp" ? serviceLogo(r.providerName, INITIAL(r.providerName)) : KICON[r.kind] || "•"}</div>
        <div class="r-main">
          <div class="r-head">
            <div><span class="r-name">${esc(r.providerName)}</span><span class="r-kind">${KIND[r.kind] || r.kind}</span></div>
            <div class="r-amt">${num(r.fiat)} ${q.corridor}</div>
          </div>
          <div class="r-tags">
            ${isBest ? `<span class="tag win">★ Elegida</span>` : ""}
            ${r.available ? "" : `<span class="tag no">No disponible</span>`}
            <span class="tag">Costo ${num(r.costPct)} %</span>
            ${r.riskPct ? `<span class="tag">Riesgo ${num(r.riskPct)} %</span>` : ""}
            <span class="tag">~${r.etaMin} min</span>
            <span class="tag">${esc(r.rails)}</span>
            <span class="tag ${r.origin === "published" ? "pub" : ""}">${r.origin === "published" ? "Tarifa publicada" : "Tarifa estimada"}</span>
          </div>
          <div class="r-why">${esc(r.reason)}</div>
        </div>
      </div>`;
        })
        .join("")
    : `<div class="empty">No hay fuentes registradas para ${q.corridor} en esta dirección.</div>`;
}

$("#confirm").addEventListener("click", async () => {
  const btn = $("#confirm");
  const msg = $("#confirm-msg");
  btn.disabled = true;
  msg.className = "msg";
  msg.textContent = "Abriendo la orden…";
  try {
    const run = await api("/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ corridor: state.corridor, side: state.side, usdc: state.usdc }),
    });
    msg.textContent = "";
    show("orders");
    pollOrder(run.id);
  } catch (e) {
    msg.className = "msg bad";
    msg.textContent = /Demo wallets missing/.test(e.message)
      ? "Este agente no tiene las cuentas demo configuradas, así que no puede abrir órdenes. La cotización sí es real."
      : e.message;
    btn.disabled = false;
  }
});

// ---------------------------------------------------------------- orders
function renderOrder(o) {
  const title = o.side === "onramp" ? `Compra de ${num(o.usdc)} USDC` : `Venta de ${num(o.usdc)} USDC`;
  const steps = o.steps || [];
  const done = o.status === "completed" ? 5 : Math.min(4, Math.max(1, steps.length));
  return `
    <div class="order">
      <div class="o-head">
        <div>
          <div class="o-title">${FLAG[o.corridor] || ""} ${title}</div>
          <div class="o-sub">${num(o.route?.fiat)} ${o.corridor} · ${esc(o.route?.providerName)} (${KIND[o.route?.kind] || ""}) · custodia ${esc(o.escrowMode)}${o.onchainId ? ` · orden #${o.onchainId}` : ""}</div>
        </div>
        <span class="st ${o.status}">${STATUS[o.status] || o.status}</span>
      </div>
      <div class="bars">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= done ? "on" : ""}"></i>`).join("")}</div>
      ${o.error ? `<div class="o-err">${esc(o.error)}</div>` : ""}
      <ul class="steps">
        ${steps
          .map(
            (s) => `<li><span class="ck">✓</span><span>${esc(s.step)}${s.note ? `<br/><span class="note">${esc(s.note)}</span>` : ""}</span>${
              s.link ? `<a class="tx" href="${esc(s.link)}" target="_blank" rel="noopener">Prueba ↗</a>` : ""
            }</li>`,
          )
          .join("")}
      </ul>
    </div>`;
}

async function loadOrders() {
  try {
    const list = await api("/orders");
    $("#orders").innerHTML = list.length
      ? list.map(renderOrder).join("")
      : `<div class="empty">Todavía no hay órdenes en esta sesión del agente.<br/>Cotiza y confirma una desde <a href="#" data-go2="exchange">Cambiar</a>.</div>`;
    $$("[data-go2]").forEach((a) => a.addEventListener("click", (e) => (e.preventDefault(), show(a.dataset.go2))));
  } catch (e) {
    $("#orders").innerHTML = `<div class="empty">${esc(e.message)}</div>`;
  }
}

function pollOrder(id) {
  const tick = async () => {
    await loadOrders();
    try {
      const o = await api(`/orders/${id}`);
      if (o.status === "running") setTimeout(tick, 2000);
    } catch {}
  };
  tick();
}

// ---------------------------------------------------------------- agents & ramps
const stat = (k, v) => `<div class="t-stat"><div class="k">${k}</div><div class="v">${v}</div></div>`;

async function loadAgents() {
  try {
    const [agents, ramps] = await Promise.all([api("/agents"), api("/ramps")]);
    $("#agents").innerHTML = agents
      .map(
        (a, i) => `
      <div class="tile">
        <div class="t-head">
          <div class="avatar" style="${AVATAR[i % AVATAR.length]}">${esc(a.name[0])}</div>
          <div><div class="t-name">${esc(a.name)} ${FLAG[a.corridor] || ""}</div><div class="t-sub">${esc(a.city)} · ${esc(a.rails)}</div></div>
        </div>
        <div class="t-stats">
          ${stat("Spread", `${num(a.spreadPct)} %`)}
          ${stat("Tiempo", `~${a.etaMin} min`)}
          ${stat("Inventario", `${num(a.inventoryUsdc)} USDC`)}
          ${stat("Garantía", a.onchain ? `${num(a.onchain.bond)} USDC` : "—")}
        </div>
        <div class="t-foot"><span class="dot ${a.onchain ? "ok" : ""}"></span>${a.onchain ? "Registrado en el router" : "Sin garantía registrada todavía"}</div>
      </div>`,
      )
      .join("");
    $("#ramps").innerHTML = ramps
      .map(
        (r, i) => `
      <div class="tile">
        <div class="t-head">
          <div class="avatar ramp" aria-hidden="true">${serviceLogo(r.name, INITIAL(r.name))}</div><div hidden>${esc(r.name[0])}</div>
          <div><div class="t-name">${esc(r.name)}</div><div class="t-sub">${r.corridors.map((c) => `${FLAG[c] || ""} ${c}`).join("  ")} · ${r.sides.map((s) => (s === "onramp" ? "entrada" : "salida")).join(" y ")}</div></div>
        </div>
        <div class="t-stats">
          ${stat("Comisión", `${num(r.feePct)} %${r.fixedUsd ? ` + $${num(r.fixedUsd)}` : ""}`)}
          ${stat("Tiempo", `~${r.etaMin} min`)}
        </div>
        <div class="t-note">${esc(r.note)}</div>
        <div class="t-foot"><span class="dot ${r.onchain?.active ? "ok" : ""}"></span>${r.onchain?.active ? "Registrada en el router" : "No registrada"}</div>
      </div>`,
      )
      .join("");
  } catch (e) {
    $("#agents").innerHTML = `<div class="empty">${esc(e.message)}</div>`;
  }
}

// ---------------------------------------------------------------- pool
async function loadPool() {
  try {
    const p = await api("/pool");
    const s = (v, k, bg) => `<div class="stat" style="background:${bg}"><div class="v">${v}</div><div class="k">${k}</div></div>`;
    $("#pool").innerHTML = `
      <div class="pool-hero">
        <div class="glow" aria-hidden="true"></div>
        <div class="q-lbl" style="position:relative">Activos del pool</div>
        <div class="q-big" style="position:relative">${num(p.totalAssets)} <small>USDC</small></div>
        <div class="pool-chips">
          <span>Participación <b>${num(p.shareValue, 4)}</b></span>
          <span>Comisiones <b>${num(p.feesEarned)} USDC</b></span>
          <span>Comisión por orden <b>0,5 %</b></span>
        </div>
      </div>
      <div class="stats">
        ${s(`${num(p.liquidity)} USDC`, "Liquidez disponible", "var(--mint)")}
        ${s(`${num(p.outstanding)} USDC`, "Prestado a agentes", "var(--sky)")}
        ${s(`${num(p.bonds)} USDC`, "Garantías de agentes", "var(--peach)")}
        ${s(p.bondCoverage == null ? "—" : `${num(p.bondCoverage * 100)} %`, "Cobertura de garantías", "var(--lilac)")}
      </div>`;
  } catch (e) {
    $("#pool").innerHTML = `<div class="empty">${esc(e.message)}</div>`;
  }
}

loadStatus();
loadTicker();
renderPowered();
document.body.dataset.view = "exchange";
requestAnimationFrame(() => { stageFit(); observe(); });
setTimeout(stageFit, 800);
refreshQuote();
