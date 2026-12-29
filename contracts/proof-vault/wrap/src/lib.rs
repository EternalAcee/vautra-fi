#![no_std]
use soroban_sdk::{contract,contractimpl,contractclient,Address,Bytes,Env,symbol_short};

#[contractclient(name="Token")]
pub trait Confidential {
 fn register(e:Env,h:Address,id:u32,data:Bytes);
 fn deposit(e:Env,from:Address,to:Address,amount:i128);
 fn merge(e:Env,h:Address);
 fn withdraw(e:Env,from:Address,to:Address,amount:i128,data:Bytes);
}
#[contractclient(name="Vault")]
pub trait Lending {
 fn prepare(e:Env,h:Address);
 fn pledge(e:Env,h:Address,proof:Bytes);
 fn release(e:Env,h:Address,proof:Bytes);
}
#[contract]
pub struct Wrap;
fn addresses(e:&Env)->(Address,Address){
 e.storage().instance().extend_ttl(17280,518400);
 e.storage().instance().get(&symbol_short!("ids")).unwrap()
}
#[contractimpl]
impl Wrap {
 pub fn __constructor(e:Env,token:Address,vault:Address){
    e.storage().instance().set(&symbol_short!("ids"),&(token,vault));
 }
 // The public token edge holds no per-user state. If the proof fails,
 // registration, funding and any temporary unlock all roll back together.
 pub fn deposit(e:Env,h:Address,amount:i128,registration:Option<Bytes>,blind:Option<Bytes>,proof:Bytes){
    h.require_auth();
    assert!(amount>0);
    let (token,vault)=addresses(&e);
    let ct=Token::new(&e,&token);
    let v=Vault::new(&e,&vault);
    if let Some(data)=registration {ct.register(&h,&0,&data);}
    v.prepare(&h);
    ct.deposit(&h,&h,&amount);
    ct.merge(&h);
    // A plain wrap starts with zero blinding. Refresh the commitment
    // using the token's existing withdrawal proof without moving USDC.
    if let Some(data)=blind {ct.withdraw(&h,&h,&0,&data);}
    v.pledge(&h,&proof);
 }
 pub fn withdraw(e:Env,h:Address,amount:i128,data:Bytes,proof:Bytes,relock:Option<Bytes>){
    h.require_auth();
    assert!(amount>0);
    let (token,vault)=addresses(&e);
    let v=Vault::new(&e,&vault);
    v.release(&h,&proof);
    Token::new(&e,&token).withdraw(&h,&h,&amount,&data);
    if let Some(p)=relock {v.pledge(&h,&p);}
 }
}
