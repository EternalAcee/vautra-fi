#![no_std]
use soroban_sdk::{contract, contractclient, contractimpl, symbol_short, Address, Bytes, Env};

// Only the holder can authorize these three OpenZeppelin calls. No admin,
// delegate, alternate destination or lending state exists in this router.
#[contractclient(name = "TokenClient")]
pub trait Token {
    fn register(env: Env, account: Address, auditor_id: u32, data: Bytes);
    fn deposit(env: Env, from: Address, to: Address, amount: i128);
    fn merge(env: Env, account: Address);
}

#[contract]
pub struct Vautra;

#[contractimpl]
impl Vautra {
    pub fn __constructor(env: Env, token: Address) {
        env.storage().instance().set(&symbol_short!("token"), &token);
    }

    pub fn token(env: Env) -> Address {
        env.storage().instance().get(&symbol_short!("token")).unwrap()
    }

    /// The entire invocation rolls back if any nested call fails.
    pub fn deposit(env: Env, holder: Address, amount: i128, registration: Option<Bytes>) {
        assert!(amount > 0);
        holder.require_auth();
        let token = TokenClient::new(&env, &Self::token(env.clone()));
        if let Some(data) = registration {
            token.register(&holder, &0, &data);
        }
        token.deposit(&holder, &holder, &amount);
        token.merge(&holder);
    }
}
