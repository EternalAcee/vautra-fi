#![no_std]

use soroban_sdk::{contract, contractimpl, Env, String};

/// Read-only environment check. No token custody or lending operations yet.
#[contract]
pub struct Vautra;

#[contractimpl]
impl Vautra {
    pub fn version(env: Env) -> String {
        String::from_str(&env, env!("CARGO_PKG_VERSION"))
    }
}
