#![no_std]
use soroban_sdk::{contract, contractclient, contracterror, contractimpl, contracttype,
    panic_with_error, symbol_short, token, Address, Bytes, BytesN, Env};

#[contractclient(name = "TokenClient")]
pub trait Token {
    fn register(env: Env, account: Address, auditor_id: u32, data: Bytes);
    fn deposit(env: Env, from: Address, to: Address, amount: i128);
    fn merge(env: Env, account: Address);
    fn withdraw(env: Env, from: Address, to: Address, amount: i128, data: Bytes);
    fn freeze(env: Env, account: Address, operator: Address);
    fn unfreeze(env: Env, account: Address, operator: Address);
    fn is_frozen(env: Env, account: Address) -> bool;
}

#[contractclient(name = "PoolClient")]
pub trait Pool {
    fn draw(env: Env, holder: Address, amount: i128);
}

#[contracttype]
#[derive(Clone,Default)]
pub struct Position {
    pub deposited: i128,
    pub debt: i128,
}

#[contracterror]
#[derive(Clone,Copy,PartialEq,Eq,Debug)]
#[repr(u32)]
pub enum Error {
    InvalidAmount = 1,
    LimitExceeded = 2,
    DebtOutstanding = 3,
    FullRepaymentRequired = 4,
    LockMissing = 5,
}

#[contract]
pub struct Vautra;

fn save(env: &Env, holder: &Address, p: &Position) {
    let store = env.storage().persistent();
    if p.deposited == 0 {
        store.remove(holder);
    } else {
        store.set(holder, p);
        store.extend_ttl(holder, 17280, 518400);
    }
}

fn lock_check(env: &Env, client: &TokenClient, holder: &Address) {
    if !client.is_frozen(holder) {
        panic_with_error!(env, Error::LockMissing);
    }
}

#[contractimpl]
impl Vautra {
    pub fn __constructor(env: Env, token: Address, asset: Address, pool_hash: BytesN<32>) {
        let vault = env.current_contract_address();
        let pool = env.deployer().with_current_contract(BytesN::from_array(&env, &[0;32]))
            .deploy_v2(pool_hash, (vault, asset.clone()));
        env.storage().instance().set(&symbol_short!("token"), &token);
        env.storage().instance().set(&symbol_short!("asset"), &asset);
        env.storage().instance().set(&symbol_short!("pool"), &pool);
    }

    pub fn token(env: Env) -> Address {
        env.storage().instance().get(&symbol_short!("token")).unwrap()
    }

    pub fn pool(env: Env) -> Address {
        env.storage().instance().get(&symbol_short!("pool")).unwrap()
    }

    // Public net deposits only. Never infer credit from a private opening.
    pub fn position(env: Env, holder: Address) -> Position {
        env.storage().persistent().get(&holder).unwrap_or_default()
    }

    // Keep the wrapper locked while the position backs any borrowing capacity.
    // Temporary unlocks and all nested calls roll back on failure.
    pub fn deposit(env: Env, holder: Address, amount: i128, registration: Option<Bytes>) {
        holder.require_auth();
        if amount <= 0 { panic_with_error!(&env, Error::InvalidAmount); }
        let mut p = Self::position(env.clone(), holder.clone());
        let ct = TokenClient::new(&env, &Self::token(env.clone()));
        let vault = env.current_contract_address();
        if let Some(data) = registration { ct.register(&holder, &0, &data); }
        if p.deposited > 0 {
            lock_check(&env, &ct, &holder);
            ct.unfreeze(&holder, &vault);
        }
        ct.deposit(&holder, &holder, &amount);
        ct.merge(&holder);
        ct.freeze(&holder, &vault);
        p.deposited += amount;
        save(&env, &holder, &p);
    }

    pub fn borrow(env: Env, holder: Address, amount: i128) {
        holder.require_auth();
        let mut p = Self::position(env.clone(), holder.clone());
        if amount <= 0 { panic_with_error!(&env, Error::InvalidAmount); }
        if amount > p.deposited / 2 - p.debt { panic_with_error!(&env, Error::LimitExceeded); }
        lock_check(&env, &TokenClient::new(&env, &Self::token(env.clone())), &holder);
        p.debt += amount;
        save(&env, &holder, &p);
        PoolClient::new(&env, &Self::pool(env.clone())).draw(&holder, &amount);
    }

    pub fn repay(env: Env, holder: Address, amount: i128) {
        holder.require_auth();
        let mut p = Self::position(env.clone(), holder.clone());
        if amount <= 0 || amount != p.debt { panic_with_error!(&env, Error::FullRepaymentRequired); }
        let asset: Address = env.storage().instance().get(&symbol_short!("asset")).unwrap();
        token::Client::new(&env, &asset).transfer(&holder, &Self::pool(env.clone()), &amount);
        p.debt = 0;
        save(&env, &holder, &p);
    }

    pub fn withdraw(env: Env, holder: Address, amount: i128, data: Bytes) {
        holder.require_auth();
        let mut p = Self::position(env.clone(), holder.clone());
        if p.debt != 0 { panic_with_error!(&env, Error::DebtOutstanding); }
        if amount <= 0 { panic_with_error!(&env, Error::InvalidAmount); }
        let ct = TokenClient::new(&env, &Self::token(env.clone()));
        let vault = env.current_contract_address();
        if p.deposited > 0 {
            lock_check(&env, &ct, &holder);
            ct.unfreeze(&holder, &vault);
        }
        ct.withdraw(&holder, &holder, &amount, &data);
        // Prior Gate 1 holdings can exit but are never credited as deposits here.
        p.deposited = (p.deposited - amount).max(0);
        if p.deposited > 0 { ct.freeze(&holder, &vault); }
        save(&env, &holder, &p);
    }
}
