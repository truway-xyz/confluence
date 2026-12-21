import { useEffect, useMemo, useRef, useState } from "react";
import { STRINGS, type Lang, type Strings } from "./i18n";
import { API, api, session as store, type Session, type KeyRow, type Agent, type Corridor, type Order, type Pool, type Quote, type Ramp, type Route, type BlendTreasury, type Side, type WalletStatus, type YieldInfo } from "./api";
import { connectWallet, signXdr } from "./wallet";

const CORRIDORS: { code: Corridor; flag: string; name: { en: string; es: string } }[] = [
  { code: "VES", flag: "🇻🇪", name: { en: "Bolívar", es: "Bolívar" } },
  { code: "COP", flag: "🇨🇴", name: { en: "Colombian peso", es: "Peso colombiano" } },
  { code: "CLP", flag: "🇨🇱", name: { en: "Chilean peso", es: "Peso chileno" } },
  { code: "BRL", flag: "🇧🇷", name: { en: "Real", es: "Real" } },
];

const fmt = (n: number, d = 2) => n.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
const short = (a?: string) => (a ? `${a.slice(0, 4)}…${a.slice(-4)}` : "");

export default function App() {
  const [entered, setEntered] = useState(false);
  const [pubDocs, setPubDocs] = useState(() => location.hash.startsWith("#docs"));
  const [lang, setLang] = useState<Lang>(() => (navigator.language.startsWith("es") ? "es" : "en"));
  const t = STRINGS[lang];
  const [tab, setTab] = useState<"swap" | "dashboard" | "developers" | "docs" | "profile" | "settings">("swap");
  const [sess, setSess] = useState<Session | null>(() => store.get());
  const [menu, setMenu] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">(() => (localStorage.getItem("theme") === "dark" ? "dark" : "light"));
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("theme", theme);
  }, [theme]);
  const [info, setInfo] = useState<{ router: string; explorer: string; escrow: string } | null>(null);
  const [apiDown, setApiDown] = useState(false);

  useEffect(() => {
    api.info().then(setInfo).catch(() => setApiDown(true));
  }, []);

  useReveal(tab);

  return (
    <>
    <div className={`shell view-${tab}`}>
      <header className="top">
        <div className="brand">
          <Logo />
          <div>
            <div className="brand-name">confluence</div>
            <div className="brand-sub">{t.testnet}</div>
          </div>
        </div>
        {sess && <nav className="tabs">
          {(["swap", "dashboard", "developers"] as const).map((k) => (
            <button key={k} className={tab === k ? "tab active" : "tab"} onClick={() => setTab(k)}>
              {TAB_LABEL[lang][k]}
            </button>
          ))}
        </nav>}
        <span className="spacer" />
        {!sess && (
          <button className="tab docs-btn" onClick={() => { setEntered(false); setPubDocs(true); history.replaceState(null, "", "#docs"); }}>Docs</button>
        )}
        {sess && (
          <button className={tab === "docs" ? "tab active docs-btn" : "tab docs-btn"} onClick={() => setTab("docs")}>
            Docs
          </button>
        )}
        <div className="settings">
          {sess ? (
            <button className="acct-btn" onClick={() => setMenu(!menu)} aria-label="Account">
              <span className="avatar sm">{sess.address.slice(1, 3)}</span>
              <span className="mono small">{short(sess.address)}</span>
              <span className="caret">▾</span>
            </button>
          ) : (
            <button className="ghost sm" onClick={() => setMenu(!menu)} aria-label="Settings">⚙</button>
          )}
          {menu && (
            <div className="menu" onMouseLeave={() => setMenu(false)}>
              {sess && (
                <>
                  <button className="menu-item" onClick={() => { setTab("profile"); setMenu(false); }}>
                    {lang === "es" ? "Perfil" : "Profile"}
                  </button>
                  <button className="menu-item" onClick={() => { setTab("developers"); setMenu(false); }}>API keys</button>
                  <button className="menu-item" onClick={() => { setTab("settings"); setMenu(false); }}>
                    {lang === "es" ? "Configuración" : "Settings"}
                  </button>
                  <div className="menu-sep" />
                </>
              )}
              <div className="menu-row">
                <span>{lang === "es" ? "Idioma" : "Language"}</span>
                <div className="lang">
                  {(["en", "es"] as const).map((l) => (
                    <button key={l} className={lang === l ? "on" : ""} onClick={() => setLang(l)}>
                      {l.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>
              <div className="menu-row">
                <span>{lang === "es" ? "Tema" : "Theme"}</span>
                <div className="lang">
                  {(["light", "dark"] as const).map((m) => (
                    <button key={m} className={theme === m ? "on" : ""} onClick={() => setTheme(m)}>
                      {m === "light" ? (lang === "es" ? "Claro" : "Light") : lang === "es" ? "Oscuro" : "Dark"}
                    </button>
                  ))}
                </div>
              </div>
              {sess && (
                <button className="menu-item" onClick={() => { store.set(null); setSess(null); setMenu(false); }}>
                  {lang === "es" ? "Cerrar sesión" : "Sign out"}
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      {!sess ? (
        entered ? (
          <SignIn lang={lang} onSession={(x) => { store.set(x); setSess(x); }} />
        ) : (
          pubDocs ? (
            <div className="pub-docs">
              <button className="btn-link small back" onClick={() => { setPubDocs(false); history.replaceState(null, "", " "); }}>← {lang === "es" ? "Inicio" : "Home"}</button>
              <Developers lang={lang} info={info} />
            </div>
          ) : (
            <Landing lang={lang} onEnter={() => setEntered(true)} onDocs={() => { setPubDocs(true); history.replaceState(null, "", "#docs"); scrollTo(0, 0); }} />
          )
        )
      ) : (
      <>
      <div className="page-head">
        <h1>{HEAD[lang][tab][0]}</h1>
        <p className="lead">{HEAD[lang][tab][1]}</p>
      </div>

      {apiDown && (
        <div className="banner warn">
          Agent API not reachable at {API}. Run <code>cd agent && npm start</code>.
        </div>
      )}

      {tab === "swap" && <Swap t={t} lang={lang} signedIn={sess?.address ?? null} />}
      {tab === "dashboard" && <Dashboard t={t} lang={lang} info={info} />}
      {tab === "developers" && <KeysManager lang={lang} />}
      {tab === "docs" && <Developers lang={lang} info={info} />}
      {tab === "profile" && sess && <Profile lang={lang} address={sess.address} onKeys={() => setTab("developers")} />}
      {tab === "settings" && (
        <Settings lang={lang} setLang={setLang} theme={theme} setTheme={setTheme} router={info?.router}
          onSignOut={() => { store.set(null); setSess(null); setTab("swap"); }} />
      )}

      {tab === "dashboard" && (
        <div className="grid-2">
          <Activity lang={lang} />
          <Contracts lang={lang} />
        </div>
      )}
      </>
      )}
    </div>
    </>
  );
}

// ------------------------------------------------------------- visual layer
// Brand mark by Jairo Amaya.


function useReveal(dep: unknown) {
  useEffect(() => {
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && e.target.classList.add("in")), { threshold: 0.12 });
    const scan = () => document.querySelectorAll(".reveal:not(.in)").forEach((el) => io.observe(el));
    scan();
    const id = setTimeout(scan, 600);
    return () => {
      clearTimeout(id);
      io.disconnect();
    };
  }, [dep]);
}





function Activity({ lang }: { lang: Lang }) {
  const a = useLoad(api.activity, 15000);
  return (
    <section className="card">
      <div className="sec-head">
        <h3>{lang === "es" ? "Actividad en cadena del router" : "Router on-chain activity"}</h3>
        <span className="badge">{a ? `ledger ${a.latestLedger.toLocaleString()}` : "…"}</span>
      </div>
      <table className="tbl mono">
        <tbody>
          {a?.events.slice(0, 10).map((e) => (
            <tr key={e.tx + e.event + e.ledger}>
              <td className="muted">{e.ledger.toLocaleString()}</td>
              <td><b>{e.event}</b></td>
              <td><a href={e.link} target="_blank" rel="noreferrer">{e.tx.slice(0, 10)}…</a></td>
            </tr>
          ))}
          {a && !a.events.length && (
            <tr><td className="muted small">{lang === "es" ? "Sin eventos en las últimas ~14 h." : "No events in the last ~14 h."}</td></tr>
          )}
        </tbody>
      </table>
    </section>
  );
}

function Contracts({ lang }: { lang: Lang }) {
  const info = useLoad(api.info);
  const [copied, setCopied] = useState("");
  return (
    <section className="card">
      <div className="sec-head">
        <h3>{lang === "es" ? "Contratos verificables" : "Verifiable contracts"}</h3>
      </div>
      <table className="tbl mono">
        <tbody>
          {info?.contracts?.map((c) => {
            const isId = /^C[A-Z2-7]{55}$/.test(c.id);
            const url = `https://stellar.expert/explorer/${c.network === "mainnet" ? "public" : "testnet"}/contract/${c.id}`;
            return (
              <tr key={c.name}>
                <td><b>{c.name}</b><div className="muted small">{c.role} · {c.network}</div></td>
                <td>
                  {isId ? (
                    <>
                      <a href={url} target="_blank" rel="noreferrer">{c.id.slice(0, 6)}…{c.id.slice(-6)}</a>{" "}
                      <button className="ghost xs" onClick={() => { navigator.clipboard.writeText(c.id); setCopied(c.id); }}>
                        {copied === c.id ? "✓" : lang === "es" ? "copiar" : "copy"}
                      </button>
                    </>
                  ) : (
                    <span className="muted small">{c.id}</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

function SignIn({ lang, onSession }: { lang: Lang; onSession: (s: Session) => void }) {
  const es = lang === "es";
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const go = async () => {
    setErr("");
    try {
      setBusy(es ? "Conectando wallet…" : "Connecting wallet…");
      const address = await connectWallet();
      setBusy(es ? "Firma el challenge en tu wallet…" : "Sign the challenge in your wallet…");
      const { xdr } = await api.challenge(address);
      const signed = await signXdr(xdr, address);
      setBusy(es ? "Verificando…" : "Verifying…");
      onSession(await api.token(signed));
    } catch (e) {
      setErr(String((e as Error).message ?? e));
    } finally {
      setBusy("");
    }
  };
  return (
    <div className="signin">
      <section className="card signin-card">
        <Logo />
        <h1>{es ? "Inicia sesión en Confluence" : "Sign in to Confluence"}</h1>
        <p className="muted">
          {es
            ? "Conecta tu wallet de Stellar y firma un challenge (SEP-10). Recibes una API key propia para cotizar, ejecutar órdenes y leer el pool desde tu app."
            : "Connect your Stellar wallet and sign a challenge (SEP-10). You get your own API key to quote, execute orders and read the pool from your app."}
        </p>
        <button className="primary" disabled={!!busy} onClick={go}>
          {busy || (es ? "Conectar wallet" : "Connect wallet")}
        </button>
        {err && <div className="banner warn">{err}</div>}
        <ul className="signin-points">
          <li>{es ? "Freighter, xBull, Albedo, Lobstr y más" : "Freighter, xBull, Albedo, Lobstr and more"}</li>
          <li>{es ? "La firma no mueve fondos: el challenge no se puede enviar a la red" : "Signing moves no funds: the challenge cannot be submitted"}</li>
          <li>{es ? "Una API key por cuenta, rotable" : "One API key per account, rotatable"}</li>
        </ul>
      </section>
    </div>
  );
}


// Service icons, loaded from each service's own domain.
const DOMAINS: Record<string, string> = {
  bitso: "bitso.com",
  blindpay: "blindpay.com",
  moneygram: "moneygram.com",
  abroad: "abroad.finance",
  clpx: "clpx.finance",
};
const favicon = (d: string) => `https://www.google.com/s2/favicons?domain=${d}&sz=64`;

function SvcIcon({ id, name }: { id?: string; name: string }) {
  const d = id ? DOMAINS[id] : undefined;
  const [ok, setOk] = useState(true);
  return (
    <span className="svc-icon">
      {d && ok ? <img src={favicon(d)} alt="" onError={() => setOk(false)} /> : <b>{name.slice(0, 1)}</b>}
    </span>
  );
}





const FLAG: Record<Corridor, string> = { VES: "🇻🇪", COP: "🇨🇴", CLP: "🇨🇱", BRL: "🇧🇷" };

function Charts({ lang, corridor, usdc, quote }: { lang: Lang; corridor: Corridor; usdc: number; quote: Quote | null }) {
  const es = lang === "es";
  const [hist, setHist] = useState<{ t: number; fiatPerUsd: number }[]>([]);
  const [pool, setPool] = useState<Pool | null>(null);
  const [agents, setAgents] = useState<Agent[]>([]);
  useEffect(() => {
    api.history(corridor).then((h) => setHist(h.points)).catch(() => setHist([]));
  }, [corridor]);
  useEffect(() => {
    api.pool().then(setPool).catch(() => {});
    api.agents().then(setAgents).catch(() => {});
  }, [corridor, usdc]);

  // Rate over time
  const W = 520, H = 120;
  const ys = hist.map((p) => p.fiatPerUsd);
  const lo = Math.min(...ys), hi = Math.max(...ys);
  const pts = hist.map((p, i) => [(i / Math.max(1, hist.length - 1)) * W, H - 8 - ((p.fiatPerUsd - lo) / (hi - lo || 1)) * (H - 24)]);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  const change = ys.length > 1 ? ((ys[ys.length - 1] - ys[0]) / ys[0]) * 100 : 0;

  // Cost by route
  const routes = quote?.routes ?? [];
  const maxCost = Math.max(1, ...routes.map((r) => r.costPct));
  const winner = routes.find((r) => r.available);

  // Liquidity for this corridor
  const a = agents.find((x) => x.corridor === corridor);
  const liq = [
    { k: es ? "Pool de tesorerías" : "Treasury pool", v: pool?.liquidity ?? 0 },
    { k: es ? "Inventario del agente" : "Agent inventory", v: a?.inventoryUsdc ?? 0 },
    { k: es ? "Crédito del agente" : "Agent credit line", v: a?.onchain?.creditAvailable ?? 0 },
  ];
  const maxLiq = Math.max(usdc, ...liq.map((x) => x.v), 1);

  return (
    <div className="charts">
      <section className="card chart">
        <div className="sec-head">
          <h3>{es ? `Tasa ${corridor}/USD` : `${corridor}/USD rate`}</h3>
          {ys.length > 1 && (
            <span className={change >= 0 ? "delta up" : "delta down"}>
              {fmt(ys[ys.length - 1], 2)} · {change >= 0 ? "+" : ""}{change.toFixed(2)}%
            </span>
          )}
        </div>
        {hist.length > 1 ? (
          <svg viewBox={`0 0 ${W} ${H}`} className="spark" preserveAspectRatio="none">
            <defs>
              <linearGradient id="sg" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="var(--accent)" stopOpacity="0.22" />
                <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={`${line} L${W},${H} L0,${H} Z`} fill="url(#sg)" />
            <path d={line} fill="none" stroke="var(--accent)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          </svg>
        ) : (
          <div className="spark-empty" />
        )}
        <div className="chart-foot muted small">
          <span>Reflector · {hist.length} {es ? "lecturas" : "records"}</span>
          {hist.length > 1 && <span>{new Date(hist[0].t * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} → {new Date(hist[hist.length - 1].t * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>}
        </div>
      </section>

      <div className="chart-pair">
        <section className="card chart">
          <h3>{es ? "Costo total por ruta" : "All-in cost by route"}</h3>
          <div className="bars">
            {routes.map((r, i) => (
              <div key={i} className={r === winner ? "bar win" : r.available ? "bar" : "bar off"}>
                <span>{r.providerName.split(" · ")[0]}</span>
                <div><i style={{ width: `${(r.costPct / maxCost) * 100}%` }} /></div>
                <b>{fmt(r.costPct, 2)}%</b>
              </div>
            ))}
          </div>
        </section>
        <section className="card chart">
          <h3>{es ? `Liquidez para ${fmt(usdc, 0)} USDC` : `Liquidity for ${fmt(usdc, 0)} USDC`}</h3>
          <div className="bars">
            {liq.map((x) => (
              <div key={x.k} className={x.v >= usdc ? "bar win" : "bar"}>
                <span>{x.k}</span>
                <div>
                  <i style={{ width: `${(x.v / maxLiq) * 100}%` }} />
                  <em style={{ left: `${(usdc / maxLiq) * 100}%` }} />
                </div>
                <b>{fmt(x.v, 0)}</b>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

function Landing({ lang, onEnter, onDocs }: { lang: Lang; onEnter: () => void; onDocs: () => void }) {
  const es = lang === "es";
  const [refs, setRefs] = useState<{ corridor: Corridor; fiatPerUsd: number }[]>([]);
  useEffect(() => {
    api.references().then(setRefs).catch(() => {});
  }, []);
  const pillars = es
    ? [
        ["Un pool de liquidez", "Las tesorerías depositan USDC una vez. El pool presta crédito a agentes P2P con bono y gana una comisión por orden; lo ocioso rinde en Blend."],
        ["Una API para cualquier app", "Una billetera, una remesadora o un programa de ayudas cotiza y ejecuta con una sola llamada y una API key propia."],
        ["Un agente que elige la ruta", "Compara agentes P2P y rampas existentes contra la tasa de Reflector y ejecuta la más barata con escrow de Trustless Work."],
      ]
    : [
        ["One liquidity pool", "Treasuries deposit USDC once. The pool extends credit to bonded P2P agents and earns a fee per order; idle funds earn in Blend."],
        ["One API for any app", "A wallet, a remittance app or an aid program quotes and executes with one call and its own API key."],
        ["One agent picks the route", "It scores P2P agents and existing ramps against the Reflector rate and runs the cheapest with a Trustless Work escrow."],
      ];
  return (
    <div className="landing">
      <section className="hero">
        <span className="eyebrow">Stellar · Soroban · USDC</span>
        <h1>{es ? "Entra y sal de dólares digitales en Latinoamérica, por la ruta más barata." : "Cash in and out of digital dollars across Latin America, on the cheapest route."}</h1>
        <p className="lead">
          {es
            ? "Confluence une la liquidez de tesorerías, agentes P2P y rampas existentes en Venezuela, Colombia, Chile y Brasil, detrás de una sola API."
            : "Confluence pools liquidity from treasuries, P2P agents and existing ramps in Venezuela, Colombia, Chile and Brazil behind one API."}
        </p>
        <div className="hero-cta">
          <button className="primary" onClick={onEnter}>{es ? "Abrir la app" : "Launch app"}</button>
          <button className="btn-ghost" onClick={onDocs}>{lang === "es" ? "Documentación" : "Documentation"}</button>
          <a className="btn-ghost" href="https://github.com/truway-xyz/truway-bridge" target="_blank" rel="noreferrer">GitHub</a>
        </div>
        <div className="ticker">
          {(refs.length ? refs : CORRIDORS.map((c) => ({ corridor: c.code, fiatPerUsd: 0 }))).map((r) => (
            <div key={r.corridor}>
              <span>{FLAG[r.corridor]} {r.corridor}/USD</span>
              <b>{r.fiatPerUsd ? fmt(r.fiatPerUsd, 2) : "…"}</b>
            </div>
          ))}
          <small>{es ? "Tasas en vivo del oráculo Reflector" : "Live rates from the Reflector oracle"}</small>
        </div>
      </section>
      <section className="pillars">
        {pillars.map(([h, p], i) => (
          <div key={h} className="card pillar">
            <span className="num">0{i + 1}</span>
            <h3>{h}</h3>
            <p className="muted">{p}</p>
          </div>
        ))}
      </section>
      <section className="built">
        <span className="muted small">{es ? "Construido con" : "Built with"}</span>
        <div>
          {["Soroban", "Trustless Work", "Reflector", "Blend", "Circle USDC", "Stellar Wallets Kit", "DeFindex"].map((x) => (
            <span key={x} className="built-item">{x}</span>
          ))}
        </div>
      </section>
    </div>
  );
}

type TabKey = "swap" | "dashboard" | "developers" | "docs" | "profile" | "settings";
const TAB_LABEL: Record<Lang, Record<TabKey, string>> = {
  en: { swap: "Swap", dashboard: "Dashboard", developers: "API keys", docs: "Docs", profile: "Profile", settings: "Settings" },
  es: { swap: "Cambiar", dashboard: "Dashboard", developers: "API keys", docs: "Docs", profile: "Perfil", settings: "Configuración" },
};
const HEAD: Record<Lang, Record<TabKey, [string, string]>> = {
  en: {
    swap: ["Quote and execute an order", "Stellar testnet. Rates come from Reflector and every step leaves a verifiable transaction."],
    dashboard: ["Pool and network state", "Read from the router contract, Blend and Stellar RPC."],
    developers: ["API keys", "One key per app. The secret is shown once and stored only as a hash."],
    docs: ["API reference", "The same calls this interface makes."],
    profile: ["Your account", "Wallet, balances, keys and the orders this account has run."],
    settings: ["Settings", "Language, appearance, network and session."],
  },
  es: {
    swap: ["Cotizar y ejecutar una orden", "Stellar testnet. Las tasas vienen de Reflector y cada paso deja una transacción verificable."],
    dashboard: ["Estado del pool y de la red", "Leído del contrato router, de Blend y de Stellar RPC."],
    developers: ["API keys", "Una key por app. El secreto se muestra una vez y se guarda solo su hash."],
    docs: ["Referencia de la API", "Las mismas llamadas que usa esta interfaz."],
    profile: ["Tu cuenta", "Wallet, saldos, keys y las órdenes que ha ejecutado esta cuenta."],
    settings: ["Configuración", "Idioma, apariencia, red y sesión."],
  },
};

function Profile({ lang, address, onKeys }: { lang: Lang; address: string; onKeys: () => void }) {
  const es = lang === "es";
  const [ws, setWs] = useState<WalletStatus | null>(null);
  const [keys, setKeys] = useState<KeyRow[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  useEffect(() => {
    api.wallet(address).then(setWs).catch(() => {});
    api.keys().then((k) => setKeys(k.keys)).catch(() => {});
    api.orders().then((o) => setOrders(o.filter((x) => x.user === address))).catch(() => {});
  }, [address]);
  const active = keys.filter((k) => !k.revokedAt);
  const volume = orders.filter((o) => o.status === "completed").reduce((a, o) => a + o.usdc, 0);
  return (
    <div className="profile">
      <section className="card profile-head">
        <div className="avatar">{address.slice(1, 3)}</div>
        <div>
          <div className="mono">{address}</div>
          <a className="btn-link small" href={`https://stellar.expert/explorer/testnet/account/${address}`} target="_blank" rel="noreferrer">
            {es ? "Ver en Stellar Expert" : "View on Stellar Expert"} ↗
          </a>
        </div>
      </section>
      <div className="ptiles">
        <div className="card ptile"><span>USDC</span><b>{ws ? fmt(ws.usdc) : "…"}</b></div>
        <div className="card ptile"><span>{es ? "Órdenes" : "Orders"}</span><b>{orders.length}</b></div>
        <div className="card ptile"><span>{es ? "Volumen completado" : "Completed volume"}</span><b>{fmt(volume)} USDC</b></div>
        <div className="card ptile"><span>API keys</span><b>{active.length}</b><button className="btn-link small" onClick={onKeys}>{es ? "Gestionar" : "Manage"} →</button></div>
      </div>
      <section className="card">
        <div className="sec-head"><h3>{es ? "Tus órdenes" : "Your orders"}</h3></div>
        {orders.length ? (
          <table className="tbl">
            <thead><tr><th>ID</th><th>{es ? "Corredor" : "Corridor"}</th><th>{es ? "Tipo" : "Side"}</th><th>USDC</th><th>{es ? "Ruta" : "Route"}</th><th>{es ? "Estado" : "Status"}</th></tr></thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id}>
                  <td className="mono small">{o.id}</td>
                  <td>{FLAG[o.corridor]} {o.corridor}</td>
                  <td>{o.side === "onramp" ? (es ? "Compra" : "Buy") : (es ? "Venta" : "Sell")}</td>
                  <td className="mono">{fmt(o.usdc)}</td>
                  <td className="small">{o.route.providerName}</td>
                  <td><span className={`pill ${o.status}`}>{o.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted small">{es ? "Esta cuenta aún no ha ejecutado órdenes. Hazlo desde Cambiar." : "No orders from this account yet. Run one from Swap."}</p>
        )}
      </section>
    </div>
  );
}

function Settings(p: {
  lang: Lang; setLang: (l: Lang) => void; theme: "light" | "dark"; setTheme: (t: "light" | "dark") => void; router?: string; onSignOut: () => void;
}) {
  const es = p.lang === "es";
  const Row = ({ k, d, children }: { k: string; d: string; children: React.ReactNode }) => (
    <div className="set-row">
      <div><b>{k}</b><p className="muted small">{d}</p></div>
      <div>{children}</div>
    </div>
  );
  return (
    <section className="card settings-page">
      <Row k={es ? "Idioma" : "Language"} d={es ? "Interfaz y textos de las rutas." : "Interface and route explanations."}>
        <div className="seg sm">
          {(["es", "en"] as const).map((l) => (
            <button key={l} className={p.lang === l ? "on" : ""} onClick={() => p.setLang(l)}>{l === "es" ? "Español" : "English"}</button>
          ))}
        </div>
      </Row>
      <Row k={es ? "Apariencia" : "Appearance"} d={es ? "Paleta clara u oscura de Truway." : "Truway light or dark palette."}>
        <div className="seg sm">
          {(["light", "dark"] as const).map((m) => (
            <button key={m} className={p.theme === m ? "on" : ""} onClick={() => p.setTheme(m)}>{m === "light" ? (es ? "Claro" : "Light") : (es ? "Oscuro" : "Dark")}</button>
          ))}
        </div>
      </Row>
      <Row k={es ? "Red" : "Network"} d={es ? "Contratos resueltos desde deployments.json." : "Contracts resolved from deployments.json."}>
        <span className="mono small">Stellar testnet</span>
      </Row>
      <Row k="API" d={es ? "Base de todas las llamadas." : "Base for every call."}>
        <span className="mono small">{API}</span>
      </Row>
      <Row k="Router" d={es ? "Contrato Soroban de Confluence." : "Confluence Soroban contract."}>
        {p.router ? <a className="mono small btn-link" href={`https://stellar.expert/explorer/testnet/contract/${p.router}`} target="_blank" rel="noreferrer">{short(p.router)} ↗</a> : "…"}
      </Row>
      <Row k={es ? "Sesión" : "Session"} d={es ? "Firmada con tu wallet; dura 12 horas." : "Signed with your wallet; lasts 12 hours."}>
        <button className="btn-ghost" onClick={p.onSignOut}>{es ? "Cerrar sesión" : "Sign out"}</button>
      </Row>
    </section>
  );
}

// Animates the number inside a formatted string when it changes.
function CountUp({ text }: { text: string }) {
  const m = text.match(/^([\d,]+(?:\.\d+)?)(.*)$/);
  const target = m ? Number(m[1].replace(/,/g, "")) : NaN;
  const dec = m && m[1].includes(".") ? m[1].split(".")[1].length : 0;
  const [v, setV] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    if (isNaN(target)) return;
    const start = performance.now(), a = from.current;
    let raf = 0;
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / 900);
      const e = 1 - Math.pow(1 - k, 3);
      setV(a + (target - a) * e);
      if (k < 1) raf = requestAnimationFrame(tick);
      else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  if (isNaN(target)) return <>{text}</>;
  return <>{v.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec })}{m![2]}</>;
}

function PoolMix({ pool, lang }: { pool: Pool; lang: Lang }) {
  const es = lang === "es";
  const total = Math.max(1, pool.liquidity + pool.outstanding + pool.bonds);
  const parts = [
    { k: es ? "Liquidez disponible" : "Available liquidity", v: pool.liquidity, c: "var(--accent)" },
    { k: es ? "Prestado a agentes" : "Lent to agents", v: pool.outstanding, c: "var(--brass)" },
    { k: es ? "Bonos que respaldan el crédito" : "Bonds backing credit", v: pool.bonds, c: "color-mix(in srgb, var(--ink) 35%, transparent)" },
  ];
  const util = (pool.outstanding / Math.max(1, pool.totalAssets)) * 100;
  const coverage = pool.outstanding ? pool.bonds / pool.outstanding : null;
  return (
    <div className="card mix rise">
      <div className="sec-head">
        <h3>{es ? "Composición del pool" : "Pool composition"}</h3>
        <span className="live"><i />{es ? "en vivo · cada 10 s" : "live · every 10 s"}</span>
      </div>
      <div className="mix-bar">
        {parts.map((p) => (
          <i key={p.k} style={{ width: `${(p.v / total) * 100}%`, background: p.c }} title={`${p.k}: ${fmt(p.v)} USDC`} />
        ))}
      </div>
      <div className="mix-legend">
        {parts.map((p) => (
          <span key={p.k}><i style={{ background: p.c }} />{p.k} <b>{fmt(p.v)}</b></span>
        ))}
      </div>
      <div className="mix-kpis">
        <div><span>{es ? "Utilización" : "Utilization"}</span><b>{util.toFixed(1)}%</b><div className="gauge"><i style={{ width: `${Math.min(100, util)}%` }} /></div></div>
        <div><span>{es ? "Rendimiento de la cuota" : "Share return"}</span><b>+{((pool.shareValue - 1) * 100).toFixed(3)}%</b><div className="gauge"><i style={{ width: `${Math.min(100, (pool.shareValue - 1) * 2000)}%` }} /></div></div>
        <div><span>{es ? "Cobertura de bonos" : "Bond coverage"}</span><b>{coverage === null ? "∞" : `${coverage.toFixed(1)}×`}</b><div className="gauge"><i style={{ width: "100%" }} /></div></div>
      </div>
    </div>
  );
}

function ActivityChart({ lang }: { lang: Lang }) {
  const es = lang === "es";
  const a = useLoad(api.activity, 15000);
  const ev = a?.events ?? [];
  const now = Date.now();
  const N = 24, span = 60 * 60 * 1000;
  const buckets = Array.from({ length: N }, (_, i) => ({ t: now - (N - i) * span, n: 0 }));
  for (const e of ev) {
    const k = Math.floor((new Date(e.at).getTime() - (now - N * span)) / span);
    if (k >= 0 && k < N) buckets[k].n++;
  }
  const max = Math.max(1, ...buckets.map((b) => b.n));
  const kinds = new Map<string, number>();
  for (const e of ev) kinds.set(e.event, (kinds.get(e.event) ?? 0) + 1);
  const lastHour = buckets[N - 1].n;
  return (
    <div className="card act rise">
      <div className="act-head">
        <div className="act-kpi"><span>{es ? "Transacciones del router" : "Router transactions"}</span><b><CountUp text={String(ev.length)} /></b><small>{es ? "últimas 24 h" : "last 24 h"}</small></div>
        <div className="act-kpi"><span>{es ? "Última hora" : "Last hour"}</span><b><CountUp text={String(lastHour)} /></b><small>tx</small></div>
        <div className="act-kpi"><span>{es ? "Tipos de evento" : "Event types"}</span><b>{kinds.size}</b><small>{[...kinds.keys()].slice(0, 3).join(" · ")}</small></div>
        <div className="act-kpi"><span>{es ? "Último ledger" : "Latest ledger"}</span><b className="mono">{a ? a.latestLedger.toLocaleString("en-US") : "…"}</b><span className="live"><i />{es ? "en vivo" : "live"}</span></div>
      </div>
      <div className="act-bars">
        {buckets.map((b, i) => (
          <div key={i} className="act-col" title={`${new Date(b.t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} · ${b.n} tx`}>
            <i style={{ height: `${Math.max(3, (b.n / max) * 100)}%`, animationDelay: `${i * 25}ms` }} className={b.n ? "" : "zero"} />
          </div>
        ))}
      </div>
      <div className="act-axis muted small"><span>-24 h</span><span>-12 h</span><span>{es ? "ahora" : "now"}</span></div>
    </div>
  );
}

type GuideBlock = string | { code?: string; list?: string[] };
const GUIDE: Record<Lang, { id: string; kicker: string; title: string; body: GuideBlock[] }[]> = {
  en: [
    { id: "overview", kicker: "Overview", title: "What Confluence does", body: [
      "Confluence is a routing layer for cash in and cash out between local currencies and USDC on Stellar, across Venezuela (VES), Colombia (COP), Chile (CLP) and Brazil (BRL). It is not a ramp: it routes each order to the cheapest liquidity that can fill it.",
      { list: ["One liquidity pool: treasuries deposit USDC once and earn a fee on every order the pool backs.", "One API: any app quotes and executes with a single key.", "One agent: scores every route against the Reflector rate and runs the best one with a Trustless Work escrow."] },
    ] },
    { id: "quickstart", kicker: "Quickstart", title: "Your first order in three calls", body: [
      "Sign in to the app with a Stellar wallet, create an API key under API keys, then:",
      { code: `# 1. Quote\ncurl "${API}/quote?corridor=COP&side=offramp&usdc=100"\n\n# 2. Execute\ncurl -X POST ${API}/orders \\\n  -H "X-API-Key: cfx_test_…" -H "Content-Type: application/json" \\\n  -d '{"corridor":"COP","side":"offramp","usdc":100}'\n\n# 3. Follow it until status is completed\ncurl ${API}/orders/<id>` },
    ] },
    { id: "routes", kicker: "Concepts", title: "Routes and how the agent picks one", body: [
      "For every order the agent builds three kinds of route and scores them on all-in cost against the Reflector reference rate:",
      { list: ["P2P agent with its own inventory: a bonded local agent pays or collects the fiat.", "P2P agent with pool credit: when the agent lacks inventory, the pool lends against its bond.", "Existing ramp: Bitso, MoneyGram, BlindPay, Abroad or CLPX, when they serve the corridor and side."] },
      "The cheapest available route wins. Every unavailable route says why (no inventory, pool short, ramp inactive for that side).",
    ] },
    { id: "pool", kicker: "Concepts", title: "Pool, bonds and slashing", body: [
      "Treasuries deposit USDC into the router contract and receive shares. Agents post a USDC bond; the pool extends credit up to a multiple of that bond. When an order completes, the agent repays the credit plus a fee and the share value rises.",
      "If an agent does not repay, the contract slashes its bond to cover the pool. Idle liquidity is supplied to Blend to earn yield.",
    ] },
    { id: "escrow", kicker: "Concepts", title: "Escrow and order lifecycle", body: [
      "Every P2P order runs on a single-release Trustless Work escrow: deploy, fund, mark fiat sent, approve, release. Each step is a Stellar transaction you can open on the explorer.",
      { list: ["running: the agent is executing steps", "awaiting_signature: the end user must sign pending.xdr", "completed · defaulted · failed: final states"] },
    ] },
    { id: "contracts", kicker: "Network", title: "Contracts and integrations", body: [
      "Contract IDs are never written in code: they come from deployments.json, overridden by deployments.local.json and environment variables. GET / returns the live list.",
      { list: ["Router: Soroban contract (pool, bonds, orders)", "USDC: Circle test USDC (Stellar Asset Contract)", "Reflector: fiat oracle for VES, COP, CLP, BRL", "Blend: idle liquidity yield", "Trustless Work: order escrow", "Stellar Wallets Kit: sign-in and signing"] },
    ] },
  ],
  es: [
    { id: "overview", kicker: "Resumen", title: "Qué hace Confluence", body: [
      "Confluence es una capa de enrutamiento para entrar y salir entre monedas locales y USDC en Stellar, en Venezuela (VES), Colombia (COP), Chile (CLP) y Brasil (BRL). No es una rampa: envía cada orden a la liquidez más barata que la puede cumplir.",
      { list: ["Un pool de liquidez: las tesorerías depositan USDC una vez y ganan una comisión por cada orden que respalda el pool.", "Una API: cualquier app cotiza y ejecuta con una sola key.", "Un agente: puntúa cada ruta contra la tasa de Reflector y ejecuta la mejor con escrow de Trustless Work."] },
    ] },
    { id: "quickstart", kicker: "Inicio rápido", title: "Tu primera orden en tres llamadas", body: [
      "Inicia sesión en la app con una wallet de Stellar, crea una API key en API keys y luego:",
      { code: `# 1. Cotizar\ncurl "${API}/quote?corridor=COP&side=offramp&usdc=100"\n\n# 2. Ejecutar\ncurl -X POST ${API}/orders \\\n  -H "X-API-Key: cfx_test_…" -H "Content-Type: application/json" \\\n  -d '{"corridor":"COP","side":"offramp","usdc":100}'\n\n# 3. Seguirla hasta que el estado sea completed\ncurl ${API}/orders/<id>` },
    ] },
    { id: "routes", kicker: "Conceptos", title: "Rutas y cómo elige el agente", body: [
      "Para cada orden el agente arma tres tipos de ruta y las puntúa por costo total contra la tasa de referencia de Reflector:",
      { list: ["Agente P2P con inventario propio: un agente local con bono paga o recibe la moneda local.", "Agente P2P con crédito del pool: si al agente le falta inventario, el pool le presta contra su bono.", "Rampa existente: Bitso, MoneyGram, BlindPay, Abroad o CLPX, cuando cubren el corredor y el sentido."] },
      "Gana la ruta disponible más barata. Cada ruta no disponible dice por qué (sin inventario, pool corto, rampa inactiva en ese sentido).",
    ] },
    { id: "pool", kicker: "Conceptos", title: "Pool, bonos y penalización", body: [
      "Las tesorerías depositan USDC en el contrato router y reciben cuotas. Los agentes depositan un bono en USDC; el pool les da crédito hasta un múltiplo de ese bono. Cuando la orden se completa, el agente devuelve el crédito más una comisión y sube el valor de la cuota.",
      "Si un agente no paga, el contrato toma su bono para cubrir al pool. La liquidez quieta se deposita en Blend para generar rendimiento.",
    ] },
    { id: "escrow", kicker: "Conceptos", title: "Escrow y ciclo de una orden", body: [
      "Cada orden P2P corre sobre un escrow de liberación única de Trustless Work: crear, fondear, marcar pago enviado, aprobar y liberar. Cada paso es una transacción de Stellar que puedes abrir en el explorador.",
      { list: ["running: el agente está ejecutando pasos", "awaiting_signature: el usuario debe firmar pending.xdr", "completed · defaulted · failed: estados finales"] },
    ] },
    { id: "contracts", kicker: "Red", title: "Contratos e integraciones", body: [
      "Los IDs de contratos nunca están en el código: salen de deployments.json, y se sobrescriben con deployments.local.json y variables de entorno. GET / devuelve la lista en vivo.",
      { list: ["Router: contrato Soroban (pool, bonos, órdenes)", "USDC: USDC de prueba de Circle (Stellar Asset Contract)", "Reflector: oráculo de tasas para VES, COP, CLP, BRL", "Blend: rendimiento de la liquidez quieta", "Trustless Work: escrow de cada orden", "Stellar Wallets Kit: inicio de sesión y firmas"] },
    ] },
  ],
};

function Logo() {
  // "Arco partido" mark by Jairo Amaya.
  return (
    <svg width="32" height="32" viewBox="0 0 64 64" aria-hidden>
      <path d="M6 22A14 14 0 0 1 20 8h10v28.1A20 20 0 0 0 12 56H6Z" style={{ fill: "var(--logo-a)" }} />
      <path d="M34 8h10a14 14 0 0 1 14 14v34h-6A20 20 0 0 0 34 36.1Z" style={{ fill: "var(--logo-b)" }} />
    </svg>
  );
}

// ------------------------------------------------------------------ swap

function Swap({ t, lang, signedIn }: { t: Strings; lang: Lang; signedIn: string | null }) {
  const [side, setSide] = useState<Side>("onramp");
  const [corridor, setCorridor] = useState<Corridor>("VES");
  const [usdc, setUsdc] = useState(300);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [loading, setLoading] = useState(false);
  const [address, setAddress] = useState<string | null>(signedIn);
  const [demo, setDemo] = useState(!signedIn);
  const [ws, setWs] = useState<WalletStatus | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const signedFor = useRef<string>("");

  useEffect(() => {
    if (!(usdc > 0)) return;
    setLoading(true);
    const id = setTimeout(() => {
      api
        .quote(corridor, side, usdc)
        .then((q) => {
          setQuote(q);
          setErr("");
        })
        .catch((e) => setErr(e.message))
        .finally(() => setLoading(false));
    }, 350);
    return () => clearTimeout(id);
  }, [corridor, side, usdc]);

  const refreshWallet = async (a = address) => {
    if (a) setWs(await api.wallet(a));
  };
  useEffect(() => {
    refreshWallet();
  }, [address]);

  // Poll the running order; sign with the user's wallet when the agent asks.
  useEffect(() => {
    if (!order || ["completed", "defaulted", "failed"].includes(order.status)) return;
    const id = setInterval(async () => {
      const o = await api.getOrder(order.id);
      setOrder(o);
      if (o.status === "awaiting_signature" && o.pending && address && signedFor.current !== o.pending.xdr) {
        signedFor.current = o.pending.xdr;
        try {
          const signed = await signXdr(o.pending.xdr, address);
          setOrder(await api.sign(o.id, signed));
        } catch (e: any) {
          setErr(e?.message ?? "signature rejected");
          signedFor.current = "";
        }
      }
    }, 1200);
    return () => clearInterval(id);
  }, [order?.id, order?.status, address]);

  const connect = async () => {
    try {
      const a = await connectWallet();
      setAddress(a);
      setDemo(false);
    } catch {
      /* closed */
    }
  };

  const walletAction = async (kind: "fund" | "trust" | "usdc") => {
    if (!address) return;
    setBusy(kind);
    try {
      if (kind === "fund") await api.friendbot(address);
      else {
        const { xdr } = kind === "trust" ? await api.trustlineXdr(address) : await api.testUsdcXdr(address, 100);
        await api.submit(await signXdr(xdr, address));
      }
      await refreshWallet();
    } catch (e: any) {
      setErr(e?.message ?? String(e));
    } finally {
      setBusy("");
    }
  };

  const best = quote?.best ?? null;
  const c = CORRIDORS.find((x) => x.code === corridor)!;
  const needs = !demo && ws ? (!ws.exists ? "account" : !ws.hasTrustline ? "trustline" : side === "offramp" && ws.usdc < usdc ? "usdc" : "") : "";
  const canConfirm = !!best && !order && !needs && (demo || !!address);

  const confirm = async () => {
    setBusy("order");
    setErr("");
    try {
      setOrder(await api.order({ corridor, side, usdc, user: demo ? undefined : address! }));
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy("");
    }
  };

  return (
    <>
    <div className="swap-grid">
      <div className="col">
        {order ? (
          <section className="card progress">
            <OrderView
              t={t}
              order={order}
              onNew={() => {
                setOrder(null);
                signedFor.current = "";
                refreshWallet();
              }}
            />
          </section>
        ) : (
          <section className="card">
            <div className="sec-head">
              <h3>{lang === "es" ? "Rutas comparadas" : "Routes compared"}</h3>
              {quote && <span className="badge">Reflector {fmt(quote.reference.fiatPerUsd, 2)} {quote.corridor}/USD</span>}
            </div>
            {quote ? <RoutesTable t={t} quote={quote} /> : <p className="muted small">…</p>}
            {quote?.best && <p className="muted small why">{explain(quote.best, lang)}</p>}
          </section>
        )}
        {!order && <Charts lang={lang} corridor={corridor} usdc={usdc} quote={quote} />}
      </div>
      <section className="card swap">
        <div className="swap-top">
          <b>{side === "onramp" ? t.cashIn : t.cashOut}</b>
          <span className="muted small">{side === "onramp" ? t.cashInHint : t.cashOutHint}</span>
        </div>
        <div className="tok-stack">
          {side === "onramp" ? (
            <div className="tok-box">
              <span className="tok-label">{(side as Side) === "onramp" ? t.youPay : t.youReceive}</span>
              <div className="tok-row">
                <strong className={loading ? "tok-amt loading" : "tok-amt"}>{best ? fmt(best.fiat) : "0.00"}</strong>
                <label className="tok-pick">
                  <span>{FLAG[corridor]}</span>
                  <select value={corridor} onChange={(e) => setCorridor(e.target.value as Corridor)}>
                    {CORRIDORS.map((x) => (
                      <option key={x.code} value={x.code}>{x.code}</option>
                    ))}
                  </select>
                </label>
              </div>
              <span className="tok-sub">{c.name[lang]}</span>
            </div>
          ) : (
            <div className="tok-box">
              <span className="tok-label">{(side as Side) === "onramp" ? t.youReceive : (lang === "es" ? "Envías" : "You send")}</span>
              <div className="tok-row">
                <input className="tok-amt" type="number" min={1} value={usdc} onChange={(e) => setUsdc(Number(e.target.value))} />
                <span className="tok-pick fixed"><i className="usdc-dot">$</i>USDC</span>
              </div>
              <span className="tok-sub">{ws && !demo ? `${lang === "es" ? "Saldo" : "Balance"} ${fmt(ws.usdc)} USDC` : "Circle USDC · Stellar"}</span>
            </div>
          )}
          <button className="flip" aria-label="flip" onClick={() => setSide(side === "onramp" ? "offramp" : "onramp")}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M7 4v16M7 20l-4-4M7 20l4-4M17 20V4M17 4l-4 4M17 4l4 4" /></svg>
          </button>
          {side === "onramp" ? (
            <div className="tok-box">
              <span className="tok-label">{(side as Side) === "onramp" ? t.youReceive : (lang === "es" ? "Envías" : "You send")}</span>
              <div className="tok-row">
                <input className="tok-amt" type="number" min={1} value={usdc} onChange={(e) => setUsdc(Number(e.target.value))} />
                <span className="tok-pick fixed"><i className="usdc-dot">$</i>USDC</span>
              </div>
              <span className="tok-sub">{ws && !demo ? `${lang === "es" ? "Saldo" : "Balance"} ${fmt(ws.usdc)} USDC` : "Circle USDC · Stellar"}</span>
            </div>
          ) : (
            <div className="tok-box">
              <span className="tok-label">{(side as Side) === "onramp" ? t.youPay : t.youReceive}</span>
              <div className="tok-row">
                <strong className={loading ? "tok-amt loading" : "tok-amt"}>{best ? fmt(best.fiat) : "0.00"}</strong>
                <label className="tok-pick">
                  <span>{FLAG[corridor]}</span>
                  <select value={corridor} onChange={(e) => setCorridor(e.target.value as Corridor)}>
                    {CORRIDORS.map((x) => (
                      <option key={x.code} value={x.code}>{x.code}</option>
                    ))}
                  </select>
                </label>
              </div>
              <span className="tok-sub">{c.name[lang]}</span>
            </div>
          )}
        </div>

        {quote && (
          <div className="rates">
            <div>
              <span>{t.marketRate}</span>
              <b>
                {fmt(quote.reference.fiatPerUsd)} {corridor}/USD
              </b>
            </div>
            {best && (
              <div>
                <span>{t.yourRate}</span>
                <b>
                  {fmt(best.rate)} · {fmt(best.costPct, 1)}{lang === "es" ? " %" : "%"} {t.allIn}
                </b>
              </div>
            )}
          </div>
        )}

        {best ? (
          <div className="best">
            <div className="best-k">{t.bestRoute}</div>
            <div className="best-v">
              <b>{t[`kind_${best.kind}` as const]}</b> · <span>{best.providerName}</span> · <span>{best.rails}</span> · <span>~{best.etaMin} min</span>
            </div>
            <div className="best-r">{explain(best, lang)}</div>
          </div>
        ) : (
          quote && <div className="banner warn">{t.noRoute}</div>
        )}



        <div className="wallet">
          {demo || !address ? (
            <>
              <button className="ghost" onClick={connect}>
                {t.connect}
              </button>
              <span className="muted small">{t.demoNote}</span>
            </>
          ) : (
            <>
              <span className="addr">● {short(address)}</span>
              {ws && <span className="muted small">{fmt(ws.usdc)} USDC</span>}
              <button
                className="link"
                onClick={() => {
                  setAddress(null);
                  setDemo(true);
                  setWs(null);
                }}
              >
                {t.disconnect}
              </button>
            </>
          )}
        </div>

        {needs && (
          <div className="banner">
            {needs === "account" && (
              <>
                {t.needAccount}{" "}
                <button className="ghost sm" disabled={!!busy} onClick={() => walletAction("fund")}>
                  {t.fund}
                </button>
              </>
            )}
            {needs === "trustline" && (
              <>
                {t.needTrustline}{" "}
                <button className="ghost sm" disabled={!!busy} onClick={() => walletAction("trust")}>
                  {t.addTrustline}
                </button>
              </>
            )}
            {needs === "usdc" && (
              <>
                {t.needUsdc}{" "}
                <button className="ghost sm" disabled={!!busy} onClick={() => walletAction("usdc")}>
                  {t.getUsdc}
                </button>
              </>
            )}
          </div>
        )}

        {!order && (
          <button className="primary" disabled={!canConfirm || busy === "order"} onClick={confirm}>
            {busy === "order" ? t.starting : t.confirm}
          </button>
        )}
        {err && <div className="banner warn">{err}</div>}
      </section>

    </div>
    </>
  );
}

function RoutesTable({ t, quote }: { t: Strings; quote: Quote }) {
  return (
    <table className="routes">
      <thead>
        <tr>
          <th>{t.route}</th>
          <th>{t.rate}</th>
          <th>{t.cost}</th>
          <th>{t.eta}</th>
        </tr>
      </thead>
      <tbody>
        {quote.routes.map((r, i) => (
          <tr key={i} className={r === quote.routes.find((x) => x.available) ? "win" : r.available ? "" : "off"} title={r.reason}>
            <td className="r-cell">
              <SvcIcon id={r.kind === "ramp" ? r.provider : undefined} name={r.providerName} />
              <div>
                <b>{t[`kind_${r.kind}` as const]}</b>
                <div className="muted small">{r.providerName}{!r.available && ` · ${t.unavailable}`}</div>
              </div>
            </td>
            <td>{fmt(r.rate)}</td>
            <td>{fmt(r.costPct, 2)}%</td>
            <td>{r.etaMin} min</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function OrderView({ t, order, onNew }: { t: Strings; order: Order; onNew: () => void }) {
  const status = { running: t.running, awaiting_signature: t.waitingSignature, completed: t.completed, defaulted: t.defaulted, failed: t.failed }[order.status];
  const done = ["completed", "defaulted", "failed"].includes(order.status);
  return (
    <div>
      <div className="order-head">
        <div>
          <div className="muted small">
            {t.order} {order.onchainId !== undefined ? `#${order.onchainId}` : order.id}
          </div>
          <h3>
            {fmt(order.usdc, 0)} USDC · {order.corridor}
          </h3>
        </div>
        <span className={`status ${order.status}`}>{status}</span>
      </div>
      {order.status === "awaiting_signature" && order.pending && (
        <div className="banner sign">
          ✍️ {t.signing} <b>{order.pending.label}</b>
        </div>
      )}
      <ol className="steps">
        {order.steps.map((s, i) => (
          <li key={i}>
            <div>{s.step}</div>
            {s.note && <div className="muted small">{s.note}</div>}
            {s.link && (
              <a href={s.link} target="_blank" rel="noreferrer" className="small">
                {s.hash?.slice(0, 10)}… ↗
              </a>
            )}
          </li>
        ))}
        {!done && <li className="pending">…</li>}
      </ol>
      {order.escrow && order.escrowMode === "trustless-work" && (
        <div className="muted small">
          {t.escrow}: Trustless Work {short(order.escrow)}
        </div>
      )}
      <p className="muted small">{t.simulatedFiat}</p>
      {done && (
        <button className="primary" onClick={onNew}>
          {t.newOrder}
        </button>
      )}
    </div>
  );
}

// Live pool and yield numbers next to the swap, so the right column carries data, not only copy.
function LiveStrip({ lang }: { lang: Lang }) {
  const pool = useLoad(api.pool, 30000);
  const y = useLoad(api.yield, 120000);
  const blend = y?.sources.find((s) => s.protocol === "Blend");
  const es = lang === "es";
  const cells: [string, string][] = [
    [es ? "Liquidez del pool" : "Pool liquidity", pool ? `${fmt(pool.liquidity, 0)} USDC` : "…"],
    [es ? "Valor de la cuota" : "Share value", pool ? fmt(pool.shareValue, 4) : "…"],
    [es ? "Blend hoy" : "Blend APR", blend?.aprPct != null ? `${fmt(blend.aprPct)}%` : "…"],
  ];
  return (
    <div className="live">
      {cells.map(([k, v]) => (
        <div key={k}>
          <span>{k}</span>
          <b>{v}</b>
        </div>
      ))}
    </div>
  );
}

// Treasury idle allocation: real supply and withdraw in Blend testnet from the treasury wallet.
function BlendCard({ lang }: { lang: Lang }) {
  const es = lang === "es";
  const [b, setB] = useState<BlendTreasury | null>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [amt, setAmt] = useState(100);
  useEffect(() => {
    api.blend().then(setB).catch((e) => setErr(String(e.message ?? e)));
  }, []);
  const act = async (a: "supply" | "withdraw" | "faucet") => {
    setBusy(a);
    setErr("");
    try {
      setB(await api.blendAction(a, amt));
    } catch (e) {
      setErr(String((e as Error).message ?? e));
    } finally {
      setBusy("");
    }
  };
  return (
    <section className="card">
      <div className="sec-head">
        <h3>{es ? "Tesorería: liquidez quieta en Blend" : "Treasury: idle liquidity in Blend"}</h3>
        <span className="badge published">{es ? "depósito real · testnet" : "real deposit · testnet"}</span>
      </div>
      <div className="tiles">
        {(
          [
            [es ? "Depositado en Blend" : "Supplied to Blend", b ? `${fmt(b.suppliedUsdc, 4)} USDC` : "…"],
            [es ? "En la billetera" : "In wallet", b ? `${fmt(b.walletUsdc)} USDC` : "…"],
            ["APR", b ? `${fmt(b.aprPct)}%` : "…"],
            [es ? "Rendimiento al año" : "Yield per year", b ? `${fmt(b.yieldPerYearUsdc)} USDC` : "…"],
          ] as [string, string][]
        ).map(([k, v]) => (
          <div key={k} className="tile">
            <span>{k}</span>
            <b>{v}</b>
          </div>
        ))}
      </div>
      <div className="blend-actions">
        <div className="amount sm">
          <input type="number" min={1} value={amt} onChange={(e) => setAmt(Number(e.target.value))} />
          <b>USDC</b>
        </div>
        <button className="ghost" disabled={!!busy} onClick={() => act("supply")}>
          {busy === "supply" ? "…" : es ? "Depositar" : "Supply"}
        </button>
        <button className="ghost" disabled={!!busy} onClick={() => act("withdraw")}>
          {busy === "withdraw" ? "…" : es ? "Retirar" : "Withdraw"}
        </button>
        {b && b.walletUsdc < 1 && (
          <button className="ghost sm" disabled={!!busy} onClick={() => act("faucet")}>
            {es ? "Pedir USDC de prueba a Blend" : "Get Blend test USDC"}
          </button>
        )}
        {b?.link && (
          <a href={b.link} target="_blank" rel="noreferrer" className="small">
            {es ? "Ver transacción" : "View transaction"} ↗
          </a>
        )}
      </div>
      {err && <div className="banner warn">{err}</div>}
      <p className="muted small">
        {es
          ? `Pool ${b?.pool.slice(0, 6) ?? ""}… · utilización ${b ? fmt(b.utilizationPct, 1) : "…"}%. Blend testnet usa su propio USDC de prueba; en mainnet la reserva de Blend es USDC de Circle, el mismo activo que guarda el router.`
          : `Pool ${b?.pool.slice(0, 6) ?? ""}… · utilization ${b ? fmt(b.utilizationPct, 1) : "…"}%. Blend testnet runs its own test USDC; on mainnet Blend's reserve is Circle USDC, the same asset the router holds.`}
      </p>
    </section>
  );
}

// Localized route reason from the agent's machine-readable `why`.
function explain(r: Route, lang: Lang): string {
  const w = r.why;
  if (!w || lang === "en") return r.reason;
  switch (w.code) {
    case "p2p_ok":
      return `Agente P2P con bono: ${w.completed} órdenes completadas, ${w.defaulted} incumplimientos.`;
    case "p2p_inventory":
      return `El agente tiene ${w.inventory} USDC propios, menos de ${w.usdc}.`;
    case "pool_ok":
      return `El agente cumple con crédito del pool de tesorerías (${w.credit} USDC disponibles contra un bono de ${w.bond} USDC). El pool gana ${w.fee} %.`;
    case "pool_short":
      return `El crédito del agente (${w.credit} USDC) o la liquidez del pool (${w.liquidity} USDC) no alcanza para ${w.usdc}.`;
    case "ramp_inactive":
      return "La rampa no está activa en el registro del router.";
    case "ramp_side":
      return `${w.name} no atiende esta dirección en ${w.corridor}.`;
    default:
      return r.reason;
  }
}

// ------------------------------------------------------------- dashboard

function useLoad<T>(fn: () => Promise<T>, every = 0): T | null {
  const [v, setV] = useState<T | null>(null);
  useEffect(() => {
    let live = true;
    const run = () => fn().then((x) => live && setV(x)).catch(() => {});
    run();
    const id = every ? setInterval(run, every) : 0;
    return () => {
      live = false;
      if (id) clearInterval(id);
    };
  }, []);
  return v;
}

function Dashboard({ t, lang, info }: { t: Strings; lang: Lang; info: { router: string; explorer: string } | null }) {
  const pool = useLoad<Pool>(api.pool, 10_000);
  const y = useLoad<YieldInfo>(api.yield);
  const agents = useLoad<Agent[]>(api.agents, 15_000);
  const ramps = useLoad<Ramp[]>(api.ramps);
  const orders = useLoad<Order[]>(api.orders, 5_000);
  const tiles = useMemo(
    () =>
      pool
        ? [
            [t.totalAssets, `${fmt(pool.totalAssets)} USDC`],
            [t.liquidity, `${fmt(pool.liquidity)} USDC`],
            [t.outstanding, `${fmt(pool.outstanding)} USDC`],
            [t.bonds, `${fmt(pool.bonds)} USDC`],
            [t.shareValue, fmt(pool.shareValue, 4)],
            [t.feesEarned, `${fmt(pool.feesEarned)} USDC`],
          ]
        : [],
    [pool, t],
  );
  return (
    <div className="dash">
      <section>
        <div className="sec-head">
          <h2>{t.pool}</h2>
          {info && (
            <a className="small" href={info.explorer} target="_blank" rel="noreferrer">
              {t.contract} {short(info.router)} ↗
            </a>
          )}
        </div>
        <div className="tiles">
          {tiles.map(([k, v], i) => (
            <div key={k} className="tile rise" style={{ animationDelay: `${i * 60}ms` }}>
              <span>{k}</span>
              <b><CountUp text={v} /></b>
            </div>
          ))}
        </div>
        {pool && <PoolMix pool={pool} lang={lang} />}
        <ActivityChart lang={lang} />
      </section>

      <section className="card">
        <h3>{t.yieldTitle}</h3>
        <div className="yield">
          {y?.sources.filter((s) => s.status === "active").map((s) => (
            <div key={s.protocol} className="yield-item">
              <div className="yield-top">
                <b>{s.protocol}</b>
                <span className={`badge ${s.status === "active" ? "published" : "estimate"}`}>{s.status}</span>
              </div>
              <div className={`yield-apr${s.status === "active" ? "" : " muted"}`}>
                {s.status !== "active" || s.aprPct === null ? (lang === "es" ? "En pausa" : "Paused") : `${fmt(s.aprPct)}%`}
              </div>
              <div className="muted small">TVL {fmt(s.tvlUsdc, 0)} USDC</div>
              <div className="muted small">{s.detail}</div>
            </div>
          ))}
        </div>
        {y && y.idleYieldPerYearUsdc > 0 && (
          <p className="small">
            {t.idleWouldEarn} <b>{fmt(y.idleYieldPerYearUsdc)} USDC</b> {t.perYear}.
          </p>
        )}
      </section>

      <BlendCard lang={lang} />

      <section className="card">
        <h3>{t.agents}</h3>
        <table className="tbl">
          <thead>
            <tr>
              <th>{lang === "es" ? "Agente" : "Agent"}</th>
              <th>{t.rails}</th>
              <th>{t.bond}</th>
              <th>{t.creditAvailable}</th>
              <th>{t.completedOrders}</th>
              <th>{t.defaults}</th>
            </tr>
          </thead>
          <tbody>
            {agents?.map((a) => (
              <tr key={a.corridor}>
                <td>
                  <b>{a.name}</b> <span className="muted small">{a.city} · {a.corridor}</span>
                </td>
                <td>{a.rails}</td>
                <td>{a.onchain ? fmt(a.onchain.bond) : "—"}</td>
                <td>{a.onchain ? fmt(a.onchain.creditAvailable) : "—"}</td>
                <td>{a.onchain?.completed ?? "—"}</td>
                <td>{a.onchain?.defaulted ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h3>{t.ramps}</h3>
        <table className="tbl">
          <thead>
            <tr>
              <th>{lang === "es" ? "Rampa" : "Ramp"}</th>
              <th>{lang === "es" ? "Corredores" : "Corridors"}</th>
              <th>{t.rails}</th>
              <th>{lang === "es" ? "Comisión" : "Fee"}</th>
            </tr>
          </thead>
          <tbody>
            {ramps?.map((r) => (
              <tr key={r.id}>
                <td>
                  <b>{r.name}</b>
                </td>
                <td>{r.corridors.join(" · ")}</td>
                <td className="muted small">{[...new Set(Object.values(r.rails))].join(" · ")}</td>
                <td>{fmt(r.feePct, 2)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h3>{t.orders}</h3>
        {orders && orders.length ? (
          <table className="tbl">
            <tbody>
              {orders.map((o) => {
                const last = [...o.steps].reverse().find((s) => s.link);
                return (
                  <tr key={o.id}>
                    <td>{o.onchainId !== undefined ? `#${o.onchainId}` : o.id}</td>
                    <td>
                      {fmt(o.usdc, 0)} USDC · {o.corridor} · {o.side === "onramp" ? t.cashIn : t.cashOut}
                    </td>
                    <td>{t[`kind_${o.route.kind}` as const]}</td>
                    <td>
                      <span className={`status ${o.status}`}>{o.status}</span>
                    </td>
                    <td>
                      {last && (
                        <a href={last.link} target="_blank" rel="noreferrer" className="small">
                          tx ↗
                        </a>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="muted small">{t.noOrders}</p>
        )}
      </section>
    </div>
  );
}

function KeysManager({ lang }: { lang: Lang }) {
  const es = lang === "es";
  const [rows, setRows] = useState<KeyRow[]>([]);
  const [name, setName] = useState("");
  const [fresh, setFresh] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState("");
  const load = () => api.keys().then((r) => setRows(r.keys)).catch((e) => setErr(String(e.message ?? e)));
  useEffect(() => {
    load();
  }, []);
  const create = async () => {
    setErr("");
    try {
      const k = await api.createKey(name || "Default");
      setFresh(k.secret);
      setCopied(false);
      setName("");
      load();
    } catch (e) {
      setErr(String((e as Error).message ?? e));
    }
  };
  const d = (x?: string) => (x ? x.replace("T", " ").slice(0, 16) : "—");
  return (
    <section className="card" id="keys">
      <div className="sec-head">
        <h3>{es ? "API keys" : "API keys"}</h3>
        <div className="row">
          <input className="input" placeholder={es ? "Nombre de la key" : "Key name"} value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn" onClick={create}>{es ? "Crear key" : "Create key"}</button>
        </div>
      </div>
      {fresh && (
        <div className="fresh">
          <div className="small"><b>{es ? "Copia tu key ahora." : "Copy your key now."}</b> {es ? "Por seguridad no se vuelve a mostrar." : "For security it will not be shown again."}</div>
          <div className="keyrow">
            <code>{fresh}</code>
            <button className="btn-ghost" onClick={() => { navigator.clipboard.writeText(fresh); setCopied(true); }}>{copied ? (es ? "Copiada" : "Copied") : es ? "Copiar" : "Copy"}</button>
            <button className="btn-ghost" onClick={() => setFresh(null)}>{es ? "Listo" : "Done"}</button>
          </div>
        </div>
      )}
      {err && <div className="banner warn">{err}</div>}
      <table className="tbl">
        <thead>
          <tr>
            <th>{es ? "Nombre" : "Name"}</th>
            <th>{es ? "Key" : "Key"}</th>
            <th>{es ? "Creada" : "Created"}</th>
            <th>{es ? "Último uso" : "Last used"}</th>
            <th>{es ? "Solicitudes" : "Requests"}</th>
            <th>{es ? "Estado" : "Status"}</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((k) => (
            <tr key={k.id}>
              <td><b>{k.name}</b></td>
              <td className="mono small">{k.prefix}••••••••</td>
              <td className="mono small">{d(k.createdAt)}</td>
              <td className="mono small">{d(k.lastUsedAt)}</td>
              <td className="mono small">{k.requests}</td>
              <td><span className={`pill ${k.revokedAt ? "off" : "on"}`}>{k.revokedAt ? (es ? "Revocada" : "Revoked") : es ? "Activa" : "Active"}</span></td>
              <td>{!k.revokedAt && <button className="btn-link danger" onClick={() => api.revokeKey(k.id).then(load)}>{es ? "Revocar" : "Revoke"}</button>}</td>
            </tr>
          ))}
          {!rows.length && (
            <tr><td colSpan={7} className="muted small">{es ? "Aún no tienes keys. Crea una para llamar la API desde tu app." : "No keys yet. Create one to call the API from your app."}</td></tr>
          )}
        </tbody>
      </table>
    </section>
  );
}

type Doc = { id: string; method: "GET" | "POST"; path: string; title: string; desc: string; auth: boolean; params: [string, string, string][]; req: string; res: string };

function Developers({ lang, info }: { lang: Lang; info: { router: string } | null }) {
  const es = lang === "es";
  const docs: Doc[] = [
    {
      id: "quote", method: "GET", path: "/quote", auth: false,
      title: es ? "Cotizar una orden" : "Quote an order",
      desc: es ? "Compara todas las rutas contra la tasa de Reflector y devuelve la mejor." : "Compares every route against the Reflector rate and returns the best one.",
      params: [["corridor", "string", "VES · COP · CLP · BRL"], ["side", "string", "onramp · offramp"], ["usdc", "number", es ? "monto en USDC" : "amount in USDC"]],
      req: `curl "${API}/quote?corridor=COP&side=offramp&usdc=100"`,
      res: `{\n  "corridor": "COP",\n  "side": "offramp",\n  "reference": { "fiatPerUsd": 3449.24, "source": "Reflector" },\n  "best": {\n    "kind": "ramp",\n    "provider": "bitso",\n    "rate": 3422.04,\n    "fiat": 342204.17,\n    "costPct": 0.73,\n    "etaMin": 45\n  },\n  "routes": [ … ]\n}`,
    },
    {
      id: "create-order", method: "POST", path: "/orders", auth: true,
      title: es ? "Crear una orden" : "Create an order",
      desc: es ? "Ejecuta la mejor ruta. Si envías user, cada transacción donde el usuario paga queda esperando su firma." : "Executes the best route. If you send user, every transaction the user pays waits for their signature.",
      params: [["corridor", "string", "VES · COP · CLP · BRL"], ["side", "string", "onramp · offramp"], ["usdc", "number", es ? "monto en USDC" : "amount in USDC"], ["user", "string?", es ? "cuenta G… del usuario final" : "end user's G… account"]],
      req: `curl -X POST ${API}/orders \\\n  -H "X-API-Key: cfx_test_…" \\\n  -H "Content-Type: application/json" \\\n  -d '{"corridor":"VES","side":"onramp","usdc":120}'`,
      res: `{\n  "id": "a1b2c3d4",\n  "status": "running",\n  "route": { "kind": "p2p_pool", "providerName": "Agent VE-01 · Caracas" },\n  "steps": [\n    { "step": "route chosen: p2p_pool via Agent VE-01" }\n  ]\n}`,
    },
    {
      id: "get-order", method: "GET", path: "/orders/:id", auth: false,
      title: es ? "Consultar una orden" : "Retrieve an order",
      desc: es ? "Estado y pasos con su transacción. Con status awaiting_signature, pending.xdr trae lo que el usuario debe firmar." : "Status and steps with their transaction. When status is awaiting_signature, pending.xdr holds what the user must sign.",
      params: [["id", "string", es ? "id de la orden" : "order id"]],
      req: `curl ${API}/orders/a1b2c3d4`,
      res: `{\n  "id": "a1b2c3d4",\n  "status": "completed",\n  "steps": [\n    { "step": "Trustless Work: escrow created", "hash": "b418ee7f…" },\n    { "step": "order completed; agent repaid the pool plus 0.6 USDC fee", "hash": "a8a79381…" }\n  ]\n}`,
    },
    {
      id: "sign", method: "POST", path: "/orders/:id/sign", auth: true,
      title: es ? "Enviar una firma" : "Submit a signature",
      desc: es ? "Devuelve el XDR firmado por la wallet del usuario y la orden continúa." : "Send back the XDR signed by the user's wallet and the order continues.",
      params: [["signedXdr", "string", es ? "XDR firmado" : "signed XDR"]],
      req: `curl -X POST ${API}/orders/a1b2c3d4/sign \\\n  -H "X-API-Key: cfx_test_…" \\\n  -H "Content-Type: application/json" \\\n  -d '{"signedXdr":"AAAA…"}'`,
      res: `{ "id": "a1b2c3d4", "status": "running" }`,
    },
    {
      id: "pool", method: "GET", path: "/pool", auth: false,
      title: es ? "Estado del pool" : "Pool state",
      desc: es ? "Activos, liquidez, crédito vigente, comisiones y valor de la cuota, leídos del contrato." : "Assets, liquidity, outstanding credit, fees and share value, read from the contract.",
      params: [],
      req: `curl ${API}/pool`,
      res: `{\n  "totalAssets": 5003.6,\n  "liquidity": 5003.6,\n  "outstanding": 0,\n  "shareValue": 1.00072,\n  "feesEarned": 3.6\n}`,
    },
  ];
  return (
    <div className="docs">
      <aside className="docs-nav">
        <div className="docs-sec">{es ? "Guía" : "Guide"}</div>
        {GUIDE[lang].map((g) => (
          <a key={g.id} href={`#${g.id}`}>{g.title}</a>
        ))}
        <div className="docs-sec">{es ? "Referencia" : "Reference"}</div>
        <a href="#auth">{es ? "Autenticación" : "Authentication"}</a>
        <div className="docs-sec">{es ? "Endpoints" : "Endpoints"}</div>
        {docs.map((d) => (
          <a key={d.id} href={`#${d.id}`}>
            <span className={`m ${d.method}`}>{d.method}</span> {d.path}
          </a>
        ))}
      </aside>
      <div className="docs-main">
        {GUIDE[lang].map((g) => (
          <section key={g.id} className="card guide" id={g.id}>
            <span className="eyebrow">{g.kicker}</span>
            <h2>{g.title}</h2>
            {g.body.map((b, i) =>
              typeof b === "string" ? <p key={i}>{b}</p> : b.code ? <pre key={i} className="doc-code">{b.code}</pre> : <ul key={i}>{b.list!.map((x) => <li key={x}>{x}</li>)}</ul>,
            )}
          </section>
        ))}
        <section className="card doc" id="auth">
          <div className="doc-l">
            <h2>{es ? "Autenticación" : "Authentication"}</h2>
            <p>{es ? "Envía tu API key en el encabezado X-API-Key. Las escrituras la exigen; las lecturas y cotizaciones son públicas." : "Send your API key in the X-API-Key header. Writes require it; reads and quotes are public."}</p>
            <table className="tbl">
              <tbody>
                <tr><td className="muted">Base URL</td><td className="mono small">{API}</td></tr>
                <tr><td className="muted">{es ? "Red" : "Network"}</td><td className="mono small">Stellar testnet</td></tr>
                <tr><td className="muted">Router</td><td className="mono small">{info?.router ?? "…"}</td></tr>
              </tbody>
            </table>
          </div>
          <pre className="doc-code">{`curl ${API}/pool \\\n  -H "X-API-Key: cfx_test_…"`}</pre>
        </section>
        {docs.map((d) => (
          <section key={d.id} className="card doc" id={d.id}>
            <div className="doc-l">
              <div className="doc-title">
                <span className={`m ${d.method}`}>{d.method}</span>
                <code>{d.path}</code>
                {d.auth && <span className="pill">X-API-Key</span>}
              </div>
              <h2>{d.title}</h2>
              <p>{d.desc}</p>
              {!!d.params.length && (
                <table className="tbl params">
                  <tbody>
                    {d.params.map(([n, ty, de]) => (
                      <tr key={n}><td className="mono"><b>{n}</b></td><td className="mono muted small">{ty}</td><td className="small">{de}</td></tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div className="doc-r">
              <div className="code-h">{es ? "Petición" : "Request"}</div>
              <pre className="doc-code">{d.req}</pre>
              <div className="code-h">{es ? "Respuesta" : "Response"}</div>
              <pre className="doc-code">{d.res}</pre>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
