// No live API calls or credentials: mock dependencies before loading sync code.
const assert = require('assert').strict;
const Module = require('module');
const originalLoad = Module._load;
let failure = '', revoked = [], calls = 0;
let release;
const booking = {status:'Confirmed',firstName:'Test',lastName:'Patron',email:'test@example.com'};
const libcal = { getBookings: async () => { calls++; if(failure==='fetch') throw Error('fetch'); if(release) await new Promise(r=>{release=r;}); return [booking]; } };
const microsoft = {
  getUserByName: async()=>({id:'active',displayName:'TEST PATRON'}),
  createUser: async()=>{throw Error('not expected');},
  ensureLicenseWithDisabledPlans: async()=>{if(failure==='assign') throw Error('assign');},
  getUsersWithLicense: async()=>{if(failure==='cleanup') throw Error('cleanup');return [{id:'active',displayName:'TEST PATRON'},{id:'old',displayName:'OLD PATRON'}];},
  revokeMicrosoftLicense: async(id)=>{revoked.push(id);}
};
const logger={info(){},warn(){},error(){}};
const config={software:[{active:true,skuId:'sku',productName:'Test',disabledPlans:[]}]};
Module._load=function(request,parent,isMain){
  if(parent && /services\/sync\.js$/.test(parent.filename)){
    if(request==='./libcal') return libcal;
    if(request==='./microsoft') return microsoft;
    if(request==='../config/config') return config;
    if(request==='../lib/logger') return logger;
  }
  if(parent && /lib\/sync-jobs\.js$/.test(parent.filename) && request==='./logger') return logger;
  return originalLoad.apply(this,arguments);
};
const {startOrJoin,getJob,publicStatus}=require('../lib/sync-jobs');
(async()=>{
  const first=startOrJoin();
  assert.equal(first.state,'running');
  assert.equal(startOrJoin(),first);
  assert.equal(getJob(first.id),first);
  await first.promise;
  assert.equal(calls,1);
  assert.deepEqual(revoked,['old']);
  assert.equal(first.state,'success');
  assert.equal(publicStatus(first).phase,'complete');
  assert.equal('id' in publicStatus(first),false);
  for(const mode of ['fetch','assign','cleanup']){
    failure=mode;revoked=[];
    const job=startOrJoin(); assert.notEqual(job.id,first.id);
    await job.promise;
    assert.equal(job.state,'failed');
    assert.deepEqual(revoked,[]);
  }
  failure='';config.software=[];
  const job=startOrJoin();await job.promise;assert.equal(job.state,'failed');
  console.log('PASS: shared jobs, completion, old license cleanup, fetch/assignment/cleanup failure, missing SKU, public status privacy.');
})().catch(e=>{console.error(e);process.exitCode=1;});
