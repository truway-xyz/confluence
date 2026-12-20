//! Truway Bridge liquidity router.
//!
//! One contract with three liquidity sides and one order book record:
//!
//! * **Treasury pool.** Companies deposit idle USDC and receive shares
//!   (SEP-56 style accounting, adapted from Truway's `reserve-vault`). The
//!   pool earns the fee bonded P2P agents pay when they borrow its liquidity
//!   to fill orders. Yield comes from that fee, not from a generic "APY".
//! * **Bonded P2P agents.** People (or businesses) who already trade P2P post
//!   a USDC bond. They may draw pool liquidity up to `bond * credit_bps /
//!   10_000`. If an agent defaults, its bond is slashed to cover the pool
//!   first, so a treasury only loses what a defaulting agent's bond cannot
//!   cover.
//! * **Existing ramps.** The router is not a ramp. It keeps a registry of
//!   ramps (by id and corridor) so the routing agent can send an order to one
//!   when it beats P2P, and the choice stays on-chain.
//!
//! The escrow of each order lives in Trustless Work; the router stores the
//! escrow id next to the order, the source that filled it and its outcome.
//! Fiat legs (Bre-B, Pago Movil, Pix, transfers in Chile) settle off-chain.
#![no_std]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, token, Address, Env,
    String, Symbol, Vec,
};

const BPS: i128 = 10_000;

#[contracttype]
enum Key {
    Config,
    Supply,
    Shares(Address),
    /// USDC lent to agents and not yet repaid. Counts as pool assets.
    Outstanding,
    /// Sum of all agent bonds held by the contract. Not pool assets.
    Bonds,
    Agent(Address),
    Ramp(Symbol),
    RampIds,
    Order(u64),
    OrderCount,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub admin: Address,
    /// Address allowed to open and settle orders: the routing agent.
    pub router: Address,
    pub usdc: Address,
    /// Fee an agent pays the pool on pool-funded orders, in basis points.
    pub fee_bps: u32,
    /// Credit line as a share of the bond, in basis points (20_000 = 2x).
    pub credit_bps: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Agent {
    pub bond: i128,
    pub credit_used: i128,
    /// Fiat currency codes the agent serves, e.g. VES, COP, CLP, BRL.
    pub corridors: Vec<Symbol>,
    pub completed: u32,
    pub defaulted: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Ramp {
    pub corridors: Vec<Symbol>,
    pub active: bool,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Side {
    /// Fiat in, USDC out to the user.
    OnRamp,
    /// USDC in from the user, fiat out.
    OffRamp,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Source {
    /// A bonded agent fills with its own USDC.
    P2p(Address),
    /// A bonded agent fills with USDC advanced by the treasury pool.
    P2pPool(Address),
    /// An existing ramp fills it.
    Ramp(Symbol),
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Status {
    Open,
    Completed,
    Defaulted,
    Cancelled,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Order {
    pub user: Address,
    pub corridor: Symbol,
    pub side: Side,
    /// USDC amount, 7 decimals.
    pub usdc: i128,
    /// Fiat amount, 2 decimals.
    pub fiat: i128,
    /// Reference rate (fiat per USD, 14 decimals) read from Reflector when routed.
    pub ref_rate: i128,
    pub source: Source,
    /// Trustless Work escrow (contract id or engagement id).
    pub escrow: String,
    pub status: Status,
    pub opened_at: u64,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    InvalidAmount = 1,
    InsufficientShares = 2,
    InsufficientLiquidity = 3,
    UnknownAgent = 4,
    AgentExists = 5,
    CorridorNotServed = 6,
    CreditLimit = 7,
    UnknownRamp = 8,
    RampInactive = 9,
    UnknownOrder = 10,
    NotOpen = 11,
    PoolOnlyOnRamp = 12,
    BondLocked = 13,
}

#[contractevent]
pub struct Deposited {
    #[topic]
    pub treasury: Address,
    pub assets: i128,
    pub shares: i128,
}

#[contractevent]
pub struct Withdrawn {
    #[topic]
    pub treasury: Address,
    pub assets: i128,
    pub shares: i128,
}

#[contractevent]
pub struct AgentBonded {
    #[topic]
    pub agent: Address,
    pub bond: i128,
}

#[contractevent]
pub struct RampSet {
    #[topic]
    pub ramp: Symbol,
    pub active: bool,
}

#[contractevent]
pub struct OrderOpened {
    #[topic]
    pub id: u64,
    #[topic]
    pub corridor: Symbol,
    pub source: Source,
    pub usdc: i128,
    pub fiat: i128,
    pub escrow: String,
}

#[contractevent]
pub struct OrderSettled {
    #[topic]
    pub id: u64,
    pub status: Status,
    /// Fee paid to the pool (completed pool orders).
    pub fee: i128,
    /// Bond slashed (defaulted pool orders).
    pub slashed: i128,
    /// Loss the pool absorbed beyond the bond.
    pub loss: i128,
}

#[contract]
pub struct BridgeRouter;

fn cfg(e: &Env) -> Config {
    e.storage().instance().get(&Key::Config).unwrap()
}
fn get_i(e: &Env, k: &Key) -> i128 {
    e.storage().instance().get(k).unwrap_or(0)
}
fn set_i(e: &Env, k: &Key, v: i128) {
    e.storage().instance().set(k, &v);
}
fn usdc(e: &Env) -> token::TokenClient<'_> {
    token::TokenClient::new(e, &cfg(e).usdc)
}
fn balance(e: &Env) -> i128 {
    usdc(e).balance(&e.current_contract_address())
}
/// USDC the pool holds right now (contract balance minus agent bonds).
fn liquid(e: &Env) -> i128 {
    balance(e) - get_i(e, &Key::Bonds)
}
/// Pool assets: liquid USDC plus what agents still owe.
fn pool_assets(e: &Env) -> i128 {
    liquid(e) + get_i(e, &Key::Outstanding)
}
fn shares_of(e: &Env, who: &Address) -> i128 {
    e.storage()
        .persistent()
        .get(&Key::Shares(who.clone()))
        .unwrap_or(0)
}
fn agent_of(e: &Env, who: &Address) -> Result<Agent, Error> {
    e.storage()
        .persistent()
        .get(&Key::Agent(who.clone()))
        .ok_or(Error::UnknownAgent)
}
fn set_agent(e: &Env, who: &Address, a: &Agent) {
    e.storage().persistent().set(&Key::Agent(who.clone()), a);
}
fn order_of(e: &Env, id: u64) -> Result<Order, Error> {
    e.storage()
        .persistent()
        .get(&Key::Order(id))
        .ok_or(Error::UnknownOrder)
}
fn credit_limit(e: &Env, a: &Agent) -> i128 {
    a.bond * cfg(e).credit_bps as i128 / BPS
}

#[contractimpl]
impl BridgeRouter {
    pub fn __constructor(
        e: Env,
        admin: Address,
        router: Address,
        usdc: Address,
        fee_bps: u32,
        credit_bps: u32,
    ) {
        e.storage().instance().set(
            &Key::Config,
            &Config {
                admin,
                router,
                usdc,
                fee_bps,
                credit_bps,
            },
        );
    }

    pub fn config(e: Env) -> Config {
        cfg(&e)
    }

    // ---------------------------------------------------------------- pool

    pub fn total_assets(e: Env) -> i128 {
        pool_assets(&e)
    }
    pub fn total_supply(e: Env) -> i128 {
        get_i(&e, &Key::Supply)
    }
    /// USDC available to lend or withdraw now.
    pub fn liquidity(e: Env) -> i128 {
        liquid(&e)
    }
    pub fn outstanding(e: Env) -> i128 {
        get_i(&e, &Key::Outstanding)
    }
    pub fn shares(e: Env, treasury: Address) -> i128 {
        shares_of(&e, &treasury)
    }
    pub fn convert_to_assets(e: Env, shares: i128) -> i128 {
        let s = get_i(&e, &Key::Supply);
        if s == 0 {
            shares
        } else {
            shares * pool_assets(&e) / s
        }
    }

    /// A treasury adds idle USDC to the pool and receives shares.
    pub fn deposit(e: Env, treasury: Address, assets: i128) -> Result<i128, Error> {
        treasury.require_auth();
        if assets <= 0 {
            return Err(Error::InvalidAmount);
        }
        let (s, t) = (get_i(&e, &Key::Supply), pool_assets(&e));
        let shares = if s == 0 || t == 0 { assets } else { assets * s / t };
        if shares <= 0 {
            return Err(Error::InvalidAmount);
        }
        usdc(&e).transfer(&treasury, &e.current_contract_address(), &assets);
        e.storage()
            .persistent()
            .set(&Key::Shares(treasury.clone()), &(shares_of(&e, &treasury) + shares));
        set_i(&e, &Key::Supply, s + shares);
        Deposited {
            treasury,
            assets,
            shares,
        }
        .publish(&e);
        Ok(shares)
    }

    /// A treasury burns shares for USDC, limited to liquid USDC.
    pub fn withdraw(e: Env, treasury: Address, shares: i128) -> Result<i128, Error> {
        treasury.require_auth();
        let held = shares_of(&e, &treasury);
        if shares <= 0 {
            return Err(Error::InvalidAmount);
        }
        if shares > held {
            return Err(Error::InsufficientShares);
        }
        let s = get_i(&e, &Key::Supply);
        let assets = shares * pool_assets(&e) / s;
        if assets > liquid(&e) {
            return Err(Error::InsufficientLiquidity);
        }
        e.storage()
            .persistent()
            .set(&Key::Shares(treasury.clone()), &(held - shares));
        set_i(&e, &Key::Supply, s - shares);
        usdc(&e).transfer(&e.current_contract_address(), &treasury, &assets);
        Withdrawn {
            treasury,
            assets,
            shares,
        }
        .publish(&e);
        Ok(assets)
    }

    // -------------------------------------------------------------- agents

    pub fn register_agent(
        e: Env,
        agent: Address,
        bond: i128,
        corridors: Vec<Symbol>,
    ) -> Result<(), Error> {
        agent.require_auth();
        if bond <= 0 {
            return Err(Error::InvalidAmount);
        }
        if e.storage().persistent().has(&Key::Agent(agent.clone())) {
            return Err(Error::AgentExists);
        }
        usdc(&e).transfer(&agent, &e.current_contract_address(), &bond);
        set_i(&e, &Key::Bonds, get_i(&e, &Key::Bonds) + bond);
        set_agent(
            &e,
            &agent,
            &Agent {
                bond,
                credit_used: 0,
                corridors,
                completed: 0,
                defaulted: 0,
            },
        );
        AgentBonded { agent, bond }.publish(&e);
        Ok(())
    }

    pub fn add_bond(e: Env, agent: Address, amount: i128) -> Result<i128, Error> {
        agent.require_auth();
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        let mut a = agent_of(&e, &agent)?;
        usdc(&e).transfer(&agent, &e.current_contract_address(), &amount);
        a.bond += amount;
        set_i(&e, &Key::Bonds, get_i(&e, &Key::Bonds) + amount);
        set_agent(&e, &agent, &a);
        AgentBonded {
            agent,
            bond: a.bond,
        }
        .publish(&e);
        Ok(a.bond)
    }

    /// An agent takes back bond it is not using as collateral.
    pub fn withdraw_bond(e: Env, agent: Address, amount: i128) -> Result<i128, Error> {
        agent.require_auth();
        let mut a = agent_of(&e, &agent)?;
        if amount <= 0 || amount > a.bond {
            return Err(Error::InvalidAmount);
        }
        a.bond -= amount;
        if a.credit_used > credit_limit(&e, &a) {
            return Err(Error::BondLocked);
        }
        set_i(&e, &Key::Bonds, get_i(&e, &Key::Bonds) - amount);
        set_agent(&e, &agent, &a);
        usdc(&e).transfer(&e.current_contract_address(), &agent, &amount);
        Ok(a.bond)
    }

    pub fn agent(e: Env, agent: Address) -> Result<Agent, Error> {
        agent_of(&e, &agent)
    }

    pub fn credit_available(e: Env, agent: Address) -> Result<i128, Error> {
        let a = agent_of(&e, &agent)?;
        Ok(credit_limit(&e, &a) - a.credit_used)
    }

    // --------------------------------------------------------------- ramps

    pub fn set_ramp(e: Env, id: Symbol, corridors: Vec<Symbol>, active: bool) {
        cfg(&e).admin.require_auth();
        let mut ids: Vec<Symbol> = e
            .storage()
            .instance()
            .get(&Key::RampIds)
            .unwrap_or(Vec::new(&e));
        if !ids.contains(&id) {
            ids.push_back(id.clone());
            e.storage().instance().set(&Key::RampIds, &ids);
        }
        e.storage()
            .persistent()
            .set(&Key::Ramp(id.clone()), &Ramp { corridors, active });
        RampSet { ramp: id, active }.publish(&e);
    }

    pub fn ramps(e: Env) -> Vec<Symbol> {
        e.storage()
            .instance()
            .get(&Key::RampIds)
            .unwrap_or(Vec::new(&e))
    }

    pub fn ramp(e: Env, id: Symbol) -> Result<Ramp, Error> {
        e.storage()
            .persistent()
            .get(&Key::Ramp(id))
            .ok_or(Error::UnknownRamp)
    }

    // -------------------------------------------------------------- orders

    /// The routing agent records the route it chose for an order. For
    /// `P2pPool`, the pool advances `usdc` to the agent, who funds the
    /// Trustless Work escrow with it.
    #[allow(clippy::too_many_arguments)]
    pub fn open_order(
        e: Env,
        user: Address,
        corridor: Symbol,
        side: Side,
        usdc_amount: i128,
        fiat: i128,
        ref_rate: i128,
        source: Source,
        escrow: String,
    ) -> Result<u64, Error> {
        let c = cfg(&e);
        c.router.require_auth();
        if usdc_amount <= 0 || fiat <= 0 {
            return Err(Error::InvalidAmount);
        }
        match &source {
            Source::P2p(agent) => {
                let a = agent_of(&e, agent)?;
                if !a.corridors.contains(&corridor) {
                    return Err(Error::CorridorNotServed);
                }
            }
            Source::P2pPool(agent) => {
                if side != Side::OnRamp {
                    return Err(Error::PoolOnlyOnRamp);
                }
                let mut a = agent_of(&e, agent)?;
                if !a.corridors.contains(&corridor) {
                    return Err(Error::CorridorNotServed);
                }
                if a.credit_used + usdc_amount > credit_limit(&e, &a) {
                    return Err(Error::CreditLimit);
                }
                if usdc_amount > liquid(&e) {
                    return Err(Error::InsufficientLiquidity);
                }
                a.credit_used += usdc_amount;
                set_agent(&e, agent, &a);
                set_i(
                    &e,
                    &Key::Outstanding,
                    get_i(&e, &Key::Outstanding) + usdc_amount,
                );
                usdc(&e).transfer(&e.current_contract_address(), agent, &usdc_amount);
            }
            Source::Ramp(id) => {
                let r: Ramp = e
                    .storage()
                    .persistent()
                    .get(&Key::Ramp(id.clone()))
                    .ok_or(Error::UnknownRamp)?;
                if !r.active {
                    return Err(Error::RampInactive);
                }
                if !r.corridors.contains(&corridor) {
                    return Err(Error::CorridorNotServed);
                }
            }
        }
        let id: u64 = e.storage().instance().get(&Key::OrderCount).unwrap_or(0);
        e.storage().persistent().set(
            &Key::Order(id),
            &Order {
                user,
                corridor: corridor.clone(),
                side,
                usdc: usdc_amount,
                fiat,
                ref_rate,
                source: source.clone(),
                escrow: escrow.clone(),
                status: Status::Open,
                opened_at: e.ledger().timestamp(),
            },
        );
        e.storage().instance().set(&Key::OrderCount, &(id + 1));
        OrderOpened {
            id,
            corridor,
            source,
            usdc: usdc_amount,
            fiat,
            escrow,
        }
        .publish(&e);
        Ok(id)
    }

    /// The escrow released and the fiat leg was confirmed. A pool-funded
    /// agent repays the advance plus the pool fee in the same call.
    pub fn complete_order(e: Env, id: u64) -> Result<i128, Error> {
        let c = cfg(&e);
        c.router.require_auth();
        let mut o = order_of(&e, id)?;
        if o.status != Status::Open {
            return Err(Error::NotOpen);
        }
        let mut fee = 0;
        match &o.source {
            Source::P2pPool(agent) => {
                agent.require_auth();
                fee = o.usdc * c.fee_bps as i128 / BPS;
                usdc(&e).transfer(agent, &e.current_contract_address(), &(o.usdc + fee));
                let mut a = agent_of(&e, agent)?;
                a.credit_used -= o.usdc;
                a.completed += 1;
                set_agent(&e, agent, &a);
                set_i(&e, &Key::Outstanding, get_i(&e, &Key::Outstanding) - o.usdc);
            }
            Source::P2p(agent) => {
                let mut a = agent_of(&e, agent)?;
                a.completed += 1;
                set_agent(&e, agent, &a);
            }
            Source::Ramp(_) => {}
        }
        o.status = Status::Completed;
        e.storage().persistent().set(&Key::Order(id), &o);
        OrderSettled {
            id,
            status: Status::Completed,
            fee,
            slashed: 0,
            loss: 0,
        }
        .publish(&e);
        Ok(fee)
    }

    /// A pool-funded agent did not repay. Its bond covers the pool first;
    /// the pool absorbs only what the bond cannot cover.
    pub fn default_order(e: Env, id: u64) -> Result<i128, Error> {
        cfg(&e).router.require_auth();
        let mut o = order_of(&e, id)?;
        if o.status != Status::Open {
            return Err(Error::NotOpen);
        }
        let (mut slashed, mut loss) = (0, 0);
        if let Source::P2pPool(agent) = &o.source {
            let mut a = agent_of(&e, agent)?;
            slashed = if a.bond < o.usdc { a.bond } else { o.usdc };
            loss = o.usdc - slashed;
            a.bond -= slashed;
            a.credit_used -= o.usdc;
            a.defaulted += 1;
            set_agent(&e, agent, &a);
            // The slashed bond stops being a bond and becomes pool liquidity.
            set_i(&e, &Key::Bonds, get_i(&e, &Key::Bonds) - slashed);
            set_i(&e, &Key::Outstanding, get_i(&e, &Key::Outstanding) - o.usdc);
        } else if let Source::P2p(agent) = &o.source {
            let mut a = agent_of(&e, agent)?;
            a.defaulted += 1;
            set_agent(&e, agent, &a);
        }
        o.status = Status::Defaulted;
        e.storage().persistent().set(&Key::Order(id), &o);
        OrderSettled {
            id,
            status: Status::Defaulted,
            fee: 0,
            slashed,
            loss,
        }
        .publish(&e);
        Ok(loss)
    }

    /// Nothing happened (no fiat sent, escrow refunded). A pool-funded agent
    /// returns the advance without fee.
    pub fn cancel_order(e: Env, id: u64) -> Result<(), Error> {
        cfg(&e).router.require_auth();
        let mut o = order_of(&e, id)?;
        if o.status != Status::Open {
            return Err(Error::NotOpen);
        }
        if let Source::P2pPool(agent) = &o.source {
            agent.require_auth();
            usdc(&e).transfer(agent, &e.current_contract_address(), &o.usdc);
            let mut a = agent_of(&e, agent)?;
            a.credit_used -= o.usdc;
            set_agent(&e, agent, &a);
            set_i(&e, &Key::Outstanding, get_i(&e, &Key::Outstanding) - o.usdc);
        }
        o.status = Status::Cancelled;
        e.storage().persistent().set(&Key::Order(id), &o);
        OrderSettled {
            id,
            status: Status::Cancelled,
            fee: 0,
            slashed: 0,
            loss: 0,
        }
        .publish(&e);
        Ok(())
    }

    pub fn order(e: Env, id: u64) -> Result<Order, Error> {
        order_of(&e, id)
    }

    pub fn order_count(e: Env) -> u64 {
        e.storage().instance().get(&Key::OrderCount).unwrap_or(0)
    }
}

#[cfg(test)]
mod test;
