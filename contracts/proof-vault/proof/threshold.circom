pragma circom 2.1.6;
include "node_modules/circomlib/circuits/bitify.circom";
include "fixed.circom";

// Distinct-x short Weierstrass addition on already validated fixed-base points.
// A degenerate input fails closed, including an identity output.
template Add(){
  signal input px; signal input py; signal input qx; signal input qy;
  signal output x; signal output y;
  signal inv; signal slope;
  inv <-- 1/(qx-px);
  inv*(qx-px) === 1;
  slope <== (qy-py)*inv;
  x <== slope*slope-px-qx;
  y <== slope*(px-x)-py;
}
template Threshold(){
  signal input cx; signal input cy;
  signal input yx; signal input yy;
  signal input floor; signal input context;
  signal input value; signal input blind; signal input sk;
  component v=Num2Bits(127); v.in <== value;
  component f=Num2Bits(127); f.in <== floor;
  component diff=Num2Bits(127); diff.in <== value-floor;
  component ctx=Num2Bits(248); ctx.in <== context;
  component r=Num2Bits_strict(); r.in <== blind;
  component k=Num2Bits_strict(); k.in <== sk;
  component g=TimesG(); g.bits <== v.out;
  component h=TimesH(); h.bits <== r.out;
  component owner=TimesH(); owner.bits <== k.out;
  owner.x === yx; owner.y === yy;
  component c=Add(); c.px<==g.x; c.py<==g.y; c.qx<==h.x; c.qy<==h.y;
  c.x === cx; c.y === cy;
}
component main {public [cx,cy,yx,yy,floor,context]} = Threshold();
