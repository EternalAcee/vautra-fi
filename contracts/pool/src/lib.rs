#![no_std]
use soroban_sdk::{contract, contractimpl, symbol_short, token, Address, Env};

#[contract]
pub struct Pool;

#[contractimpl]
impl Pool {
    pub fn __constructor(env: Env, vault: Address, asset: Address) {
        env.storage().instance().set(&symbol_short!("vault"), &vault);
        env.storage().instance().set(&symbol_short!("asset"), &asset);
    }

    pub fn vault(env: Env) -> Address {
        env.storage().instance().get(&symbol_short!("vault")).unwrap()
    }

    pub fn draw(env: Env, holder: Address, amount: i128) {
        Self::vault(env.clone()).require_auth();
        assert!(amount > 0);
        let asset: Address = env.storage().instance().get(&symbol_short!("asset")).unwrap();
        token::Client::new(&env, &asset).transfer(&env.current_contract_address(), &holder, &amount);
    }
}
