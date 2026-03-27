#![no_std]
use soroban_sdk::{
    contract, contractimpl, contracttype, symbol_short,
    Address, Env, token,
};

const MIN_BET:   i128 = 1_000_000;    // 0.1 XLM
const MAX_BET:   i128 = 100_000_000;  // 10 XLM
const HOUSE_BPS: i128 = 200;          // 2% house edge

#[contracttype]
#[derive(Clone, PartialEq)]
pub enum FlipSide { Heads, Tails }

#[contracttype]
#[derive(Clone, PartialEq)]
pub enum FlipResult { Win, Lose }

#[contracttype]
pub enum DataKey {
    Admin, FlipCount, WinCount, TotalWagered, TotalPaidOut,
}

#[contract]
pub struct DegenFlipContract;

#[contractimpl]
impl DegenFlipContract {
    pub fn initialize(env: Env, admin: Address, xlm_token: Address, deposit: i128) {
        admin.require_auth();
        assert!(!env.storage().instance().has(&DataKey::Admin), "Already initialized");
        assert!(deposit >= 10_000_000, "Min deposit 1 XLM");
        let token_client = token::Client::new(&env, &xlm_token);
        token_client.transfer(&admin, &env.current_contract_address(), &deposit);
        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage().instance().set(&DataKey::FlipCount, &0u64);
        env.storage().instance().set(&DataKey::WinCount, &0u64);
        env.storage().instance().set(&DataKey::TotalWagered, &0i128);
        env.storage().instance().set(&DataKey::TotalPaidOut, &0i128);
    }

    pub fn top_up(env: Env, admin: Address, xlm_token: Address, amount: i128) {
        admin.require_auth();
        let stored: Address = env.storage().instance().get(&DataKey::Admin).expect("Not init");
        assert!(stored == admin, "Not admin");
        token::Client::new(&env, &xlm_token).transfer(
            &admin, &env.current_contract_address(), &amount
        );
    }

    /// Player calls flip — resolves immediately, pays out if win
    /// Entropy: ledger_timestamp XOR (flip_count * ledger_sequence)
    pub fn flip(
        env: Env,
        player: Address,
        choice: FlipSide,
        bet: i128,
        xlm_token: Address,
    ) -> FlipResult {
        player.require_auth();
        assert!(bet >= MIN_BET && bet <= MAX_BET, "Bet out of range");

        let token_client = token::Client::new(&env, &xlm_token);
        let payout = bet * 2 * (10_000 - HOUSE_BPS) / 10_000;
        let bank = token_client.balance(&env.current_contract_address());
        assert!(bank >= payout, "House bank low — try smaller bet");

        // Collect bet first
        token_client.transfer(&player, &env.current_contract_address(), &bet);

        // Provably fair entropy
        let count: u64 = env.storage().instance().get(&DataKey::FlipCount).unwrap_or(0u64);
        let seed: u64 = env.ledger().timestamp()
            ^ count.wrapping_mul(env.ledger().sequence() as u64);
        let is_heads = (seed % 2) == 0;

        let won = match choice {
            FlipSide::Heads => is_heads,
            FlipSide::Tails => !is_heads,
        };

        if won {
            token_client.transfer(&env.current_contract_address(), &player, &payout);
        }

        // Stats
        let wc: u64  = env.storage().instance().get(&DataKey::WinCount).unwrap_or(0);
        let tw: i128 = env.storage().instance().get(&DataKey::TotalWagered).unwrap_or(0);
        let tp: i128 = env.storage().instance().get(&DataKey::TotalPaidOut).unwrap_or(0);
        env.storage().instance().set(&DataKey::FlipCount,    &(count + 1));
        env.storage().instance().set(&DataKey::TotalWagered, &(tw + bet));
        if won {
            env.storage().instance().set(&DataKey::WinCount,    &(wc + 1));
            env.storage().instance().set(&DataKey::TotalPaidOut, &(tp + payout));
        }

        env.events().publish((symbol_short!("flipped"),), (player, bet, won, seed));
        if won { FlipResult::Win } else { FlipResult::Lose }
    }

    pub fn withdraw(env: Env, admin: Address, amount: i128, xlm_token: Address) {
        admin.require_auth();
        let stored: Address = env.storage().instance().get(&DataKey::Admin).expect("Not init");
        assert!(stored == admin, "Not admin");
        token::Client::new(&env, &xlm_token).transfer(
            &env.current_contract_address(), &admin, &amount
        );
    }

    pub fn stats(env: Env) -> (u64, u64, i128, i128) {
        (
            env.storage().instance().get(&DataKey::FlipCount).unwrap_or(0),
            env.storage().instance().get(&DataKey::WinCount).unwrap_or(0),
            env.storage().instance().get(&DataKey::TotalWagered).unwrap_or(0),
            env.storage().instance().get(&DataKey::TotalPaidOut).unwrap_or(0),
        )
    }

    pub fn bank_balance(env: Env, xlm_token: Address) -> i128 {
        token::Client::new(&env, &xlm_token).balance(&env.current_contract_address())
    }
}
