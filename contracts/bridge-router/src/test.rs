extern crate std;

use super::*;
use soroban_sdk::{symbol_short, testutils::Address as _, vec};

const U: i128 = 10_000_000; // 1 USDC, 7 decimals

struct T<'a> {
    e: Env,
    r: BridgeRouterClient<'a>,
    usdc: Address,
}

fn setup<'a>() -> T<'a> {
    let e = Env::default();
    e.mock_all_auths();
    let sac = e.register_stellar_asset_contract_v2(Address::generate(&e));
    let usdc = sac.address();
    let admin = Address::generate(&e);
    let router = Address::generate(&e);
    // 0.5 % fee to the pool, credit line of 2x the bond.
    let id = e.register(BridgeRouter, (admin, router, usdc.clone(), 50u32, 20_000u32));
    T {
        r: BridgeRouterClient::new(&e, &id),
        e,
        usdc,
    }
}

impl T<'_> {
    fn funded(&self, amount: i128) -> Address {
        let a = Address::generate(&self.e);
        token::StellarAssetClient::new(&self.e, &self.usdc).mint(&a, &amount);
        a
    }
    fn bal(&self, a: &Address) -> i128 {
        token::TokenClient::new(&self.e, &self.usdc).balance(a)
    }
    fn esc(&self) -> String {
        String::from_str(&self.e, "tw-escrow-1")
    }
}

#[test]
fn treasury_earns_the_fee_of_pool_funded_orders() {
    let t = setup();
    let treasury = t.funded(1_000 * U);
    let agent = t.funded(200 * U);
    let user = Address::generate(&t.e);
    let ves = symbol_short!("VES");

    t.r.deposit(&treasury, &(1_000 * U));
    t.r.register_agent(&agent, &(100 * U), &vec![&t.e, ves.clone()]);
    assert_eq!(t.r.credit_available(&agent), 200 * U);

    let id = t.r.open_order(
        &user,
        &ves,
        &Side::OnRamp,
        &(100 * U),
        &(4_200_000 * 100),
        &0,
        &Source::P2pPool(agent.clone()),
        &t.esc(),
    );
    // Advance left the pool but still counts as pool assets.
    assert_eq!(t.r.liquidity(), 900 * U);
    assert_eq!(t.r.total_assets(), 1_000 * U);

    let fee = t.r.complete_order(&id);
    assert_eq!(fee, U / 2); // 0.5 % of 100 USDC
    assert_eq!(t.r.outstanding(), 0);
    assert_eq!(t.r.convert_to_assets(&t.r.shares(&treasury)), 1_000 * U + U / 2);

    let out = t.r.withdraw(&treasury, &t.r.shares(&treasury));
    assert_eq!(out, 1_000 * U + U / 2);
    assert_eq!(t.bal(&treasury), 1_000 * U + U / 2);
    assert_eq!(t.r.agent(&agent).completed, 1);
}

#[test]
fn bond_covers_the_pool_when_an_agent_defaults() {
    let t = setup();
    let treasury = t.funded(1_000 * U);
    let agent = t.funded(100 * U);
    let cop = symbol_short!("COP");
    t.r.deposit(&treasury, &(1_000 * U));
    t.r.register_agent(&agent, &(100 * U), &vec![&t.e, cop.clone()]);

    let id = t.r.open_order(
        &Address::generate(&t.e),
        &cop,
        &Side::OnRamp,
        &(150 * U),
        &(150 * 3_800 * 100),
        &0,
        &Source::P2pPool(agent.clone()),
        &t.esc(),
    );
    let loss = t.r.default_order(&id);
    // 150 lent, 100 bond slashed, 50 absorbed by the pool.
    assert_eq!(loss, 50 * U);
    assert_eq!(t.r.total_assets(), 950 * U);
    let a = t.r.agent(&agent);
    assert_eq!((a.bond, a.credit_used, a.defaulted), (0, 0, 1));
}

#[test]
fn fully_bonded_default_costs_the_pool_nothing() {
    let t = setup();
    let treasury = t.funded(1_000 * U);
    let agent = t.funded(100 * U);
    let brl = symbol_short!("BRL");
    t.r.deposit(&treasury, &(1_000 * U));
    t.r.register_agent(&agent, &(100 * U), &vec![&t.e, brl.clone()]);
    let id = t.r.open_order(
        &Address::generate(&t.e),
        &brl,
        &Side::OnRamp,
        &(80 * U),
        &(80 * 6 * 100),
        &0,
        &Source::P2pPool(agent.clone()),
        &t.esc(),
    );
    assert_eq!(t.r.default_order(&id), 0);
    assert_eq!(t.r.total_assets(), 1_000 * U);
    assert_eq!(t.r.agent(&agent).bond, 20 * U);
}

#[test]
fn credit_line_and_corridors_are_enforced() {
    let t = setup();
    let treasury = t.funded(1_000 * U);
    let agent = t.funded(50 * U);
    let clp = symbol_short!("CLP");
    t.r.deposit(&treasury, &(1_000 * U));
    t.r.register_agent(&agent, &(50 * U), &vec![&t.e, clp.clone()]);
    let user = Address::generate(&t.e);

    assert_eq!(
        t.r.try_open_order(
            &user, &clp, &Side::OnRamp, &(101 * U), &1, &0,
            &Source::P2pPool(agent.clone()), &t.esc()
        ),
        Err(Ok(Error::CreditLimit))
    );
    assert_eq!(
        t.r.try_open_order(
            &user, &symbol_short!("VES"), &Side::OnRamp, &(10 * U), &1, &0,
            &Source::P2pPool(agent.clone()), &t.esc()
        ),
        Err(Ok(Error::CorridorNotServed))
    );
    assert_eq!(
        t.r.try_open_order(
            &user, &clp, &Side::OffRamp, &(10 * U), &1, &0,
            &Source::P2pPool(agent.clone()), &t.esc()
        ),
        Err(Ok(Error::PoolOnlyOnRamp))
    );
}

#[test]
fn treasury_cannot_withdraw_money_that_is_lent_out() {
    let t = setup();
    let treasury = t.funded(100 * U);
    let agent = t.funded(100 * U);
    let ves = symbol_short!("VES");
    t.r.deposit(&treasury, &(100 * U));
    t.r.register_agent(&agent, &(100 * U), &vec![&t.e, ves.clone()]);
    t.r.open_order(
        &Address::generate(&t.e), &ves, &Side::OnRamp, &(60 * U), &1, &0,
        &Source::P2pPool(agent.clone()), &t.esc(),
    );
    let all = t.r.shares(&treasury);
    assert_eq!(t.r.try_withdraw(&treasury, &all), Err(Ok(Error::InsufficientLiquidity)));
    // The bond is never pool liquidity.
    assert_eq!(t.r.liquidity(), 40 * U);
}

#[test]
fn ramps_route_without_touching_the_pool() {
    let t = setup();
    let cop = symbol_short!("COP");
    let abroad = symbol_short!("abroad");
    t.r.set_ramp(&abroad, &vec![&t.e, cop.clone(), symbol_short!("BRL")], &true);
    assert_eq!(t.r.ramps().len(), 1);
    let id = t.r.open_order(
        &Address::generate(&t.e), &cop, &Side::OffRamp, &(20 * U), &(20 * 3_800 * 100), &0,
        &Source::Ramp(abroad.clone()), &t.esc(),
    );
    t.r.complete_order(&id);
    assert_eq!(t.r.order(&id).status, Status::Completed);
    assert_eq!(
        t.r.try_open_order(
            &Address::generate(&t.e), &symbol_short!("VES"), &Side::OffRamp, &U, &1, &0,
            &Source::Ramp(abroad), &t.esc()
        ),
        Err(Ok(Error::CorridorNotServed))
    );
}

#[test]
fn agent_cannot_pull_bond_that_backs_open_credit() {
    let t = setup();
    let treasury = t.funded(1_000 * U);
    let agent = t.funded(100 * U);
    let ves = symbol_short!("VES");
    t.r.deposit(&treasury, &(1_000 * U));
    t.r.register_agent(&agent, &(100 * U), &vec![&t.e, ves.clone()]);
    t.r.open_order(
        &Address::generate(&t.e), &ves, &Side::OnRamp, &(150 * U), &1, &0,
        &Source::P2pPool(agent.clone()), &t.esc(),
    );
    // 150 used needs a bond of at least 75 at 2x.
    assert_eq!(t.r.try_withdraw_bond(&agent, &(30 * U)), Err(Ok(Error::BondLocked)));
    assert_eq!(t.r.withdraw_bond(&agent, &(25 * U)), 75 * U);
}
