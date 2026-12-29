#![no_std]
use soroban_sdk::{contract, contractclient, contracterror, contractimpl, contracttype,
    panic_with_error, symbol_short, token, vec, Address, Bytes, BytesN, Env, Vec, xdr::ToXdr,
    crypto::bn254::{Bn254Fr,Bn254G1Affine as G1,Bn254G2Affine as G2}};

#[contracttype]
#[derive(Clone)]
pub struct ConfidentialAccount {
    pub spending_public_key: BytesN<64>,
    pub viewing_public_key: BytesN<64>,
    pub spendable_commitment: BytesN<64>,
    pub receiving_commitment: BytesN<64>,
    pub auditor_id: u32,
}

#[contractclient(name="CT")]
pub trait Confidential {
    fn confidential_balance(e:Env, account:Address)->ConfidentialAccount;
    fn is_frozen(e:Env, account:Address)->bool;
    fn freeze(e:Env, account:Address, operator:Address);
    fn unfreeze(e:Env, account:Address, operator:Address);
}
fn word<const N:usize>(e:&Env, b:&Bytes, offset:u32)->BytesN<N> {
    let mut a=[0u8;N];
    b.slice(offset..offset+N as u32).copy_into_slice(&mut a);
    BytesN::from_array(e,&a)
}
fn verify(e:&Env, inputs:&Vec<BytesN<32>>, proof:Bytes) {
    if proof.len()!=256 || inputs.len()!=6 {panic_with_error!(e,Failure::BadProof)}
    let vk=Bytes::from_slice(e,include_bytes!("../proof/vk.bin"));
    let a=G1::from_bytes(word(e,&proof,0));
    let b=G2::from_bytes(word(e,&proof,64));
    let c=G1::from_bytes(word(e,&proof,192));
    let alpha=G1::from_bytes(word(e,&vk,0));
    let beta=G2::from_bytes(word(e,&vk,64));
    let gamma=G2::from_bytes(word(e,&vk,192));
    let delta=G2::from_bytes(word(e,&vk,320));
    let mut sum=G1::from_bytes(word(e,&vk,448));
    for (i,input) in inputs.iter().enumerate() {
        let coeff=G1::from_bytes(word(e,&vk,512+64*i as u32));
        sum=sum+coeff*Bn254Fr::from_bytes(input);
    }
    if !e.crypto().bn254().pairing_check(vec![e,-a,alpha,sum,c],vec![e,b,beta,gamma,delta]){
        panic_with_error!(e,Failure::BadProof)
    }
}

#[contractclient(name="Pool")]
pub trait LendingPool { fn draw(e:Env,h:Address,amount:i128); }
#[contracttype]
#[derive(Clone,Default)]
pub struct Loan { pub locked:bool, pub nonce:u64, pub debt:i128 }
#[contracttype]
#[derive(Clone)]
pub struct Config {pub token:Address,pub asset:Address,pub pool:Address,pub wrap:Address}
#[contracterror]
#[derive(Copy,Clone,PartialEq,Eq,PartialOrd,Ord,Debug)]
#[repr(u32)]
pub enum Failure { BadProof=1,BadState=2,BadAmount=3,DebtOutstanding=4,LockMissing=5 }
#[contract]
pub struct Vault;

fn config(e:&Env)->Config { e.storage().instance().get(&symbol_short!("cfg")).unwrap() }
fn get(e:&Env,h:&Address)->Loan { e.storage().persistent().get(h).unwrap_or_default() }
fn save(e:&Env,h:&Address,p:&mut Loan) {
 p.nonce+=1;
 e.storage().persistent().set(h,p);
 e.storage().persistent().extend_ttl(h,17280,518400);
 e.storage().instance().extend_ttl(17280,518400);
}
fn assert_lock(e:&Env,c:&Config,h:&Address,p:&Loan) {
 if !p.locked || !CT::new(e,&c.token).is_frozen(h) {panic_with_error!(e,Failure::LockMissing)}
}
// Public inputs are derived by the lending contract from token commitments,
// the authenticated holder, and public loan state. No deposit value is an input.
fn inputs(e:&Env,h:&Address,op:u32,draw:i128,c:&Config,p:&Loan)->Vec<BytesN<32>> {
 let floor=match op {
   1 if draw==0 => (2*p.debt).max(1),
   2 if draw>0 && draw<=i128::from(i64::MAX) => 2*(p.debt+draw),
   3 if draw==0 && p.debt==0 => 1,
   _=>panic_with_error!(e,Failure::BadAmount)
 };
    let ct=CT::new(e,&c.token).confidential_balance(h);
    let commitment:Bytes=ct.spendable_commitment.into();
    let pubkey:Bytes=ct.spending_public_key.into();
    let mut min=[0u8;32];
    min[16..].copy_from_slice(&floor.to_be_bytes());
    let message=(symbol_short!("vautra_v1"),e.current_contract_address(),c.token.clone(),h.clone(),p.nonce,op,draw,p.debt).to_xdr(e);
    let mut ctx=e.crypto().sha256(&message).to_bytes().to_array();
    ctx[0]=0;
    vec![e,word(e,&commitment,0),word(e,&commitment,32),word(e,&pubkey,0),word(e,&pubkey,32),BytesN::from_array(e,&min),BytesN::from_array(e,&ctx)]
}


#[contractimpl]
impl Vault {
 pub fn __constructor(e:Env,token:Address,asset:Address,pool_hash:BytesN<32>,wrap_hash:BytesN<32>){
   let me=e.current_contract_address();
   let pool=e.deployer().with_current_contract(BytesN::from_array(&e,&[0;32])).deploy_v2(pool_hash,(me.clone(),asset.clone()));
   let wrap=e.deployer().with_current_contract(BytesN::from_array(&e,&[1;32])).deploy_v2(wrap_hash,(token.clone(),me));
   e.storage().instance().set(&symbol_short!("cfg"),&Config{token,asset,pool,wrap});
 }
 pub fn settings(e:Env)->Config{config(&e)}
 pub fn position(e:Env,h:Address)->Loan{get(&e,&h)}
 // Only the immutable wrapper can request a temporary unlock and it always
 // calls pledge in the same transaction, including top-ups during a loan.
 pub fn prepare(e:Env,h:Address){
   let c=config(&e); c.wrap.require_auth();
   let p=get(&e,&h);
   if p.locked {
     assert_lock(&e,&c,&h,&p);
     CT::new(&e,&c.token).unfreeze(&h,&e.current_contract_address());
   } else if p.debt!=0 {panic_with_error!(&e,Failure::BadState)}
 }
 pub fn pledge(e:Env,h:Address,proof:Bytes){
   let c=config(&e); c.wrap.require_auth();
   let mut p=get(&e,&h);
   verify(&e,&inputs(&e,&h,1,0,&c,&p),proof);
   CT::new(&e,&c.token).freeze(&h,&e.current_contract_address());
   p.locked=true; assert_lock(&e,&c,&h,&p);
   save(&e,&h,&mut p);
 }
 pub fn borrow(e:Env,h:Address,draw:i128,proof:Bytes){
   h.require_auth();
   let c=config(&e); let mut p=get(&e,&h);
   assert_lock(&e,&c,&h,&p);
   verify(&e,&inputs(&e,&h,2,draw,&c,&p),proof);
   p.debt+=draw;
   save(&e,&h,&mut p);
   Pool::new(&e,&c.pool).draw(&h,&draw);
 }
 pub fn repay(e:Env,h:Address,amount:i128){
   h.require_auth();
   let c=config(&e); let mut p=get(&e,&h);
   if amount<=0 || amount!=p.debt {panic_with_error!(&e,Failure::BadAmount)}
   token::Client::new(&e,&c.asset).transfer(&h,&c.pool,&amount);
   p.debt=0;
   save(&e,&h,&mut p);
 }
 pub fn release(e:Env,h:Address,proof:Bytes){
   let c=config(&e); c.wrap.require_auth();
   let mut p=get(&e,&h);
   if p.debt!=0 {panic_with_error!(&e,Failure::DebtOutstanding)}
   assert_lock(&e,&c,&h,&p);
   verify(&e,&inputs(&e,&h,3,0,&c,&p),proof);
   CT::new(&e,&c.token).unfreeze(&h,&e.current_contract_address());
   p.locked=false;
   save(&e,&h,&mut p);
 }
}
