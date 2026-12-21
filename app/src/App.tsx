import { useEffect, useMemo, useRef, useState } from "react";
import { STRINGS, type Lang, type Strings } from "./i18n";
import { API, api, type Agent, type Corridor, type Order, type Pool, type Quote, type Ramp, type Route, type BlendTreasury, type Side, type WalletStatus, type YieldInfo } from "./api";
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
  const [lang, setLang] = useState<Lang>(() => (navigator.language.startsWith("es") ? "es" : "en"));
  const t = STRINGS[lang];
  const [tab, setTab] = useState<"swap" | "dashboard" | "developers">("swap");
  const [info, setInfo] = useState<{ router: string; explorer: string; escrow: string } | null>(null);
  const [apiDown, setApiDown] = useState(false);

  useEffect(() => {
    api.info().then(setInfo).catch(() => setApiDown(true));
  }, []);

  useReveal(tab);

  return (
    <>
    <Mesh tall={tab === "swap"} />
    <div className={`shell view-${tab}`}>
      <header className="top">
        <div className="brand">
          <Logo />
          <div>
            <div className="brand-name">confluence</div>
            <div className="brand-sub">{t.testnet}</div>
          </div>
        </div>
        <nav className="tabs">
          {(["swap", "dashboard", "developers"] as const).map((k) => (
            <button key={k} className={tab === k ? "tab active" : "tab"} onClick={() => setTab(k)}>
              {t[k]}
            </button>
          ))}
        </nav>
        <div className="lang">
          {(["en", "es"] as const).map((l) => (
            <button key={l} className={lang === l ? "on" : ""} onClick={() => setLang(l)}>
              {l.toUpperCase()}
            </button>
          ))}
        </div>
      </header>

      {tab !== "swap" && (
        <div className="hero-title reveal">
          <p className="kicker">{tab === "dashboard" ? (lang === "es" ? "Panel técnico" : "Technical dashboard") : "API"}</p>
          <h1>
            {tab === "dashboard"
              ? lang === "es" ? <>Un pool, <span>todo en la cadena.</span></> : <>One pool, <span>all on-chain.</span></>
              : lang === "es" ? <>Una API, <span>cualquier app.</span></> : <>One API, <span>any app.</span></>}
          </h1>
          <p className="lead">{t.tagline}</p>
        </div>
      )}

      {apiDown && (
        <div className="banner warn">
          Agent API not reachable at {API}. Run <code>cd agent && npm start</code>.
        </div>
      )}

      {tab === "swap" && <Swap t={t} lang={lang} />}
      {tab === "dashboard" && <Dashboard t={t} lang={lang} info={info} />}
      {tab === "developers" && <Developers t={t} info={info} />}

      <Powered lang={lang} />
      <footer className="foot">
        {lang === "es" ? "Demo en Stellar testnet. No usar con dinero real." : "Demo on Stellar testnet. Do not use real money."}
      </footer>
    </div>
    </>
  );
}

// ------------------------------------------------------------- visual layer
// Immersive hero layer and brand mark by Jairo Amaya, ported from his web prototype.

function Mesh({ tall }: { tall: boolean }) {
  useEffect(() => {
    const root = document.documentElement.style;
    const move = (e: PointerEvent) => {
      root.setProperty("--mx", `${e.clientX}px`);
      root.setProperty("--my", `${e.clientY + window.scrollY}px`);
    };
    const scroll = () => document.body.classList.toggle("scrolled", window.scrollY > 40);
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("scroll", scroll, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("scroll", scroll);
    };
  }, []);
  return (
    <div className={`mesh${tall ? " tall" : ""}`} aria-hidden>
      <div className="blob b1" />
      <div className="blob b2" />
      <div className="blob b3" />
      <div className="cursor-glow" />
    </div>
  );
}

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

function Powered({ lang }: { lang: Lang }) {
  const svcs: [string, string][] = [
    ["Stellar", "stellar.org"],
    ["Soroban", "stellar.org"],
    ["Reflector", "reflector.network"],
    ["Trustless Work", "trustlesswork.com"],
    ["Blend", "blend.capital"],
    ["DeFindex", "defindex.io"],
    ["Stellar Wallets Kit", "stellarwalletskit.dev"],
  ];
  return (
    <div className="powered reveal">
      <span className="lbl">{lang === "es" ? "Con tecnología de" : "Built with"}</span>
      {svcs.map(([n, d]) => (
        <span key={n} className="svc">
          <img src={favicon(d)} alt="" onError={(e) => (e.currentTarget.style.display = "none")} />
          {n}
        </span>
      ))}
    </div>
  );
}

function HeroCopy({ lang }: { lang: Lang }) {
  const es = lang === "es";
  return (
    <div className="hx-copy">
      <p className="kicker">Venezuela · Colombia · Chile · Brasil</p>
      <h1 className="mega">
        {es ? <>Del dólar a tu moneda, <span>por la mejor ruta.</span></> : <>From dollars to local cash, <span>by the best route.</span></>}
      </h1>
      <p className="lead">
        {es
          ? "Un pool de liquidez, una API para cualquier app y un agente que compara agentes P2P, el pool y las rampas existentes, y deja los dólares en escrow hasta que se confirma el pago local."
          : "One liquidity pool, one API for any app, and one agent that compares P2P agents, the pool and existing ramps, keeping the dollars in escrow until the local payment is confirmed."}
      </p>
      <LiveStrip lang={lang} />
    </div>
  );
}

function RatesBand({ lang }: { lang: Lang }) {
  const refs = useLoad(api.references, 60000);
  const es = lang === "es";
  return (
    <div className="band">
      <div className="split reveal">
        <h2 className="mega-2">
          {es ? <>Cuánto vale tu dólar hoy, <span>según Reflector.</span></> : <>What a dollar is worth today, <span>per Reflector.</span></>}
        </h2>
        <p className="note">
          {es
            ? "Tasa de mercado del oráculo Reflector en Stellar. Cada ruta se compara contra ella."
            : "Market rate from the Reflector oracle on Stellar. Every route is measured against it."}
        </p>
      </div>
      <div className="stats reveal">
        {CORRIDORS.map((c, i) => {
          const r = refs?.find((x) => x.corridor === c.code);
          return (
            <div key={c.code} className={`stat${i === 0 ? " hot" : ""}`}>
              <div className="big">{r ? fmt(r.fiatPerUsd, c.code === "BRL" ? 2 : 0) : "…"}</div>
              <div className="dots">••••</div>
              <b>
                {c.flag} {c.code}
              </b>
              <span>{es ? `por 1 USD · ${c.name.es}` : `per 1 USD · ${c.name.en}`}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function HowBand({ lang }: { lang: Lang }) {
  const es = lang === "es";
  const steps = es
    ? [
        ["Cotiza", "El agente compara agentes P2P, el pool y las rampas contra la tasa de Reflector, y elige la mejor ruta."],
        ["Custodia", "Los dólares quedan en un escrow de Trustless Work mientras se paga la moneda local: Pago Móvil, Bre-B o Pix."],
        ["Libera", "Con el pago confirmado se liberan, el agente devuelve el crédito al pool con su comisión y cada paso queda en la cadena."],
      ]
    : [
        ["Quote", "The agent weighs P2P agents, the pool and ramps against the Reflector rate and picks the best route."],
        ["Escrow", "The dollars sit in a Trustless Work escrow while the local payment goes out: Pago Móvil, Bre-B or Pix."],
        ["Release", "Once the payment is confirmed they are released, the agent repays the pool plus its fee, and every step is on-chain."],
      ];
  return (
    <div className="band-dark">
      <div className="split reveal">
        <p className="note light">
          {es ? "El dinero nunca queda en el aire: está en custodia hasta que el pago local se confirma." : "Money is never in the air: it stays in escrow until the local payment is confirmed."}
        </p>
        <h2 className="mega-2 light">
          {es ? <>¿Cómo funciona <span>una orden?</span></> : <>How does <span>an order work?</span></>}
        </h2>
      </div>
      <div className="steps-band reveal">
        {steps.map(([h, p], i) => (
          <article key={h} className={`step${i === 0 ? " hot" : ""}`}>
            <i>0{i + 1}</i>
            <h3>{h}</h3>
            <p>{p}</p>
            <span className="go">→</span>
          </article>
        ))}
      </div>
    </div>
  );
}

function Logo() {
  // "Arco partido" mark by Jairo Amaya.
  return (
    <svg width="32" height="32" viewBox="0 0 64 64" aria-hidden>
      <path d="M6 22A14 14 0 0 1 20 8h10v28.1A20 20 0 0 0 12 56H6Z" fill="#FFFFFF" />
      <path d="M34 8h10a14 14 0 0 1 14 14v34h-6A20 20 0 0 0 34 36.1Z" fill="#81A2F0" />
    </svg>
  );
}

// ------------------------------------------------------------------ swap

function Swap({ t, lang }: { t: Strings; lang: Lang }) {
  const [side, setSide] = useState<Side>("onramp");
  const [corridor, setCorridor] = useState<Corridor>("VES");
  const [usdc, setUsdc] = useState(300);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [loading, setLoading] = useState(false);
  const [showRoutes, setShowRoutes] = useState(false);
  const [address, setAddress] = useState<string | null>(null);
  const [demo, setDemo] = useState(true);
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
    <div className="hero-x">
      <div className="hx-left reveal">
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
          <HeroCopy lang={lang} />
        )}
      </div>
      <section className="card swap glass reveal">
        <div className="seg">
          <button className={side === "onramp" ? "on" : ""} onClick={() => setSide("onramp")}>
            {t.cashIn}
          </button>
          <button className={side === "offramp" ? "on" : ""} onClick={() => setSide("offramp")}>
            {t.cashOut}
          </button>
        </div>
        <p className="hint">{side === "onramp" ? t.cashInHint : t.cashOutHint}</p>

        <div className="chips">
          {CORRIDORS.map((x) => (
            <button key={x.code} className={corridor === x.code ? "chip on" : "chip"} onClick={() => setCorridor(x.code)}>
              <span>{x.flag}</span> {x.code}
            </button>
          ))}
        </div>

        <label className="field">
          <span>{t.amount}</span>
          <div className="amount">
            <input type="number" min={1} value={usdc} onChange={(e) => setUsdc(Number(e.target.value))} />
            <b>USDC</b>
          </div>
        </label>

        <div className={loading ? "result loading" : "result"}>
          <span>{side === "onramp" ? t.youPay : t.youReceive}</span>
          <strong>
            {best ? fmt(best.fiat) : "—"} <small>{corridor}</small>
          </strong>
          <em>{c.name[lang]}</em>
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

        <button className="link" onClick={() => setShowRoutes(!showRoutes)}>
          {showRoutes ? t.hideRoutes : t.seeRoutes}
        </button>
        {showRoutes && quote && <RoutesTable t={t} quote={quote} />}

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
    <RatesBand lang={lang} />
    <HowBand lang={lang} />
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
          <th>{t.source}</th>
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
            <td>
              <span className={`badge ${r.origin}`}>{t[`origin_${r.origin}` as const]}</span>
            </td>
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
          {tiles.map(([k, v]) => (
            <div key={k} className="tile">
              <span>{k}</span>
              <b>{v}</b>
            </div>
          ))}
        </div>
      </section>

      <section className="card">
        <h3>{t.yieldTitle}</h3>
        <div className="yield">
          {y?.sources.map((s) => (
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
              <th>{t.source}</th>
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
                <td>
                  <span className={`badge ${r.origin}`}>{t[`origin_${r.origin}` as "origin_published"] ?? r.origin}</span>
                </td>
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

function Developers({ t, info }: { t: Strings; info: { router: string } | null }) {
  const curlQuote = `curl "${API}/quote?corridor=VES&side=onramp&usdc=200"`;
  const curlOrder = `curl -X POST ${API}/orders \\\n  -H "Content-Type: application/json" \\\n  -d '{"corridor":"COP","side":"offramp","usdc":100,"user":"G..."}'`;
  return (
    <div className="dash">
      <section className="card">
        <h2>{t.apiTitle}</h2>
        <p className="muted intro">{t.apiIntro}</p>
        <pre>{curlQuote}</pre>
        <pre>{curlOrder}</pre>
        <table className="tbl">
          <tbody>
            {[
              ["GET", "/quote", "corridor, side, usdc → routes, best, Reflector reference"],
              ["POST", "/orders", "{ corridor, side, usdc, user? } → order with live steps"],
              ["GET", "/orders/:id", "status, steps, pending.xdr when the user's wallet must sign"],
              ["POST", "/orders/:id/sign", "{ signedXdr }"],
              ["GET", "/pool · /agents · /ramps", "pool accounting, bonded agents, ramp registry"],
              ["GET", "/yield", "live Blend and DeFindex USDC yield (mainnet)"],
            ].map(([m, p, d]) => (
              <tr key={p}>
                <td>
                  <span className={`method ${m}`}>{m}</span>
                </td>
                <td>
                  <code>{p}</code>
                </td>
                <td className="muted small">{d}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {info && (
          <p className="small">
            {t.contract}: <code>{info.router}</code>
          </p>
        )}
      </section>
    </div>
  );
}
