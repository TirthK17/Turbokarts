const {test}=require('node:test'),assert=require('node:assert/strict'),P=require('../src/physics.js');
function advance(k,input,t){for(let i=0;i<Math.round(t/P.STEP);i++)P.step(k,input);return k;}
const speed=k=>Math.hypot(k.vx,k.vz);
function open(){return Object.assign(P.createKart(),{x:-38,z:-28});}
test('acceleration, coast and braking',()=>{let k=open();advance(k,{forward:true},.8);assert(speed(k)>10);let before=speed(k);advance(k,{},.4);assert(speed(k)<before);advance(k,{back:true},.5);assert(speed(k)<9.1);});
test('right turns screen-right from initial heading',()=>{let k=open();advance(k,{forward:true},.7);advance(k,{forward:true,right:true},.55);assert(k.yaw<-.25);assert(k.x< -38);});
test('boost increases acceleration and consumes energy',()=>{let a=open(),b=open();advance(a,{forward:true},.7);advance(b,{forward:true,boost:true},.7);assert(speed(b)>speed(a));assert(b.boost<80);});
test('drift builds charge and releases a turbo',()=>{let k=Object.assign(P.createKart(),{x:10,z:-27,vz:13});advance(k,{forward:true,drift:true,right:true},.8);assert(k.drifting);assert(k.driftCharge>.55);advance(k,{forward:true},.03);assert(k.driftBoost>0);assert(k.boosting);});
test('outer walls contain kart and bounce velocity',()=>{let k=Object.assign(P.createKart(),{x:47.9,z:10,vx:20});P.step(k,{});assert(k.x<=P.LIMIT_X-P.RADIUS);assert(k.vx<0);});
test('obstacle resolves overlap and bounces',()=>{let k=Object.assign(P.createKart(),{x:0,z:4.4,vz:-10});P.collide(k);assert(k.z>=4.2+P.RADIUS-1e-8);assert(k.vz>0);});
test('pad grants boost and cores count only once',()=>{let k=Object.assign(P.createKart(),{x:-31,z:0,boost:30});P.step(k,{forward:true});assert(k.onPad&&k.boosting&&k.boost>30);let items=P.createCores();k.x=items[0].x;k.z=items[0].z;assert.equal(P.collect(k,items),1);assert.equal(P.collect(k,items),0);assert.equal(items.length,12);});
test('fixed-step simulation is deterministic',()=>{let a=open(),b=open();for(let i=0;i<200;i++){let input={forward:true,right:i>80,drift:i>110};P.step(a,input);P.step(b,input);}assert.deepEqual(a,b);});
