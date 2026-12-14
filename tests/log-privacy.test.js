// Exercise real service code against mocked HTTP responses, never live APIs.
const assert = require('node:assert/strict');
const Module = require('node:module');
const { safeErrorDetails } = require('../lib/safe-errors');
const originalLoad = Module._load;
const logs = [];
const marker = 'PRIVATE_SENTINEL_9E04';
const privateUser = { id: 'test-user-id', displayName: 'TEST PATRON', userPrincipalName: 'test.patron@greenburghlib.onmicrosoft.com', assignedLicenses: [] };
const booking = { firstName: 'Test', lastName: 'Patron', email: 'test.patron@example.com', account: '987654321012345', status: 'Confirmed', bookId: 'test-booking', fromDate: '2026-12-14', toDate: '2027-01-12', extraField: marker };
const cancelledBooking = {...booking, bookId: 'cancelled-booking', status: 'Cancelled by Admin'};
const oldUser = { id: 'old-id', displayName: 'OLD PATRON', userPrincipalName: 'old.patron@greenburghlib.onmicrosoft.com', assignedLicenses: [{skuId:'test-sku'}] };
const token = marker + '_token';
const fakeError = Object.assign(new Error(marker+' raw error'), {
  code: 'ERR_BAD_REQUEST',
  config: { headers: { Authorization: 'Bearer '+token }, data: marker+'_secret' },
  response: { status: 401, data: { error: 'invalid_client', error_description: 'AADSTS7000222: '+marker, error_codes: [7000222] } },
});
const logger = Object.fromEntries(['info','warn','error'].map(level => [level, (...args)=>logs.push({ level, args })]));
let fail = false;
const axios = {
  get: async (url) => {
    if (fail) throw fakeError;
    if (url.includes('/equipment/bookings')) return { data: [booking, cancelledBooking] };
    if (url.includes('/users?$filter=')) return {data:{value:[privateUser]}};
    if (url.includes('/users?')) return {data:{value:[{...privateUser, assignedLicenses:[{skuId:'test-sku'}]}, oldUser]}};
    return {data: privateUser};
  },
  post: async (url) => {
    if (fail) throw fakeError;
    if (url.includes('/token')) return {data:{access_token:token}};
    return {data:privateUser};
  },
};
const config = {libcal:{client_id:marker,client_secret:marker}, microsoft:{client_id:marker,client_secret:marker,tenant_id:marker}, adobe:{}, software:[{active:true,skuId:'test-sku',productName:'Microsoft Business Standard',disabledPlans:[]}]};
Module._load = function(request,parent,isMain) {
  if(request==='axios') return axios;
  if(request==='qs') return {stringify: data => new URLSearchParams(data).toString()};
  if(request==='../config/config') return config;
  if(request==='../lib/logger' || request==='./logger') return logger;
  return originalLoad.apply(this,arguments);
};
const auth = require('../lib/auth');
const microsoft = require('../services/microsoft');
const libcal = require('../services/libcal');
const { syncLicenses } = require('../services/sync');
const { startOrJoin } = require('../lib/sync-jobs');
(async()=>{
  assert.equal(await auth.getMicrosoftToken(),token);
  assert.deepEqual(await libcal.getBookings({}),[booking, cancelledBooking]);
  await microsoft.getUserByName(booking.firstName,booking.lastName);
  await microsoft.createUser(booking.email,booking.firstName,booking.lastName);
  await microsoft.ensureLicenseWithDisabledPlans(privateUser.id,'test-sku',[],'Microsoft Business Standard');
  await microsoft.revokeMicrosoftLicense(privateUser.id,'test-sku');
  await microsoft.getUsersWithLicense('test-sku');
  await syncLicenses();
  // A mismatched account should be visible without altering the existing match rules.
  privateUser.userPrincipalName = 'different.account@greenburghlib.onmicrosoft.com';
  await syncLicenses();
  const mismatch = logs.find(e => e.args[0] === 'Selected Microsoft account differs from expected email; review account match.');
  assert.equal(mismatch.args[1].microsoftEmail, privateUser.userPrincipalName);
  assert.equal(mismatch.args[1].expectedMicrosoftEmail, 'test.patron@greenburghlib.onmicrosoft.com');
  privateUser.userPrincipalName = 'test.patron@greenburghlib.onmicrosoft.com';
  fail = true;
  await assert.rejects(auth.getMicrosoftToken, e=>e===fakeError);
  await assert.rejects(libcal.getBookings({}), e=>e===fakeError);
  const job=startOrJoin(); await job.promise; assert.equal(job.state,'failed');
  const details=safeErrorDetails(fakeError);
  assert.equal(details.entraCode,'AADSTS7000222');
  assert.equal(details.httpStatus,401);
  assert.match(details.action,/expired/);
  assert.match(safeErrorDetails({response:{status:401,data:{error_codes:[7000215]}}}).action,/invalid/);
  assert.match(safeErrorDetails({response:{status:403}}).action,/permissions/);
  assert.deepEqual(safeErrorDetails({message:marker, code:marker,response:{status:marker,data:{error:{code:marker,message:marker}}}}),{});
  // Force Graph failures AFTER a successful token request, including response messages.
  fail=false;
  const badGraph=Object.assign(new Error(marker), {response:{status:403,data:{error:{code:'Authorization_RequestDenied',message:marker}}}});
  const oldGet=axios.get, oldPost=axios.post;
  axios.get=async()=>{throw badGraph;};
  axios.post=async(url,...args)=>{if(url.includes('/token'))return oldPost(url,...args);throw badGraph;};
  await assert.rejects(microsoft.getUserByName(booking.firstName,booking.lastName));
  await assert.rejects(microsoft.createUser(booking.email,booking.firstName,booking.lastName));
  await assert.rejects(microsoft.ensureLicenseWithDisabledPlans(privateUser.id,'test-sku',[],'Microsoft Business Standard'));
  await assert.rejects(microsoft.revokeMicrosoftLicense(privateUser.id,'test-sku'));
  await assert.rejects(microsoft.getUsersWithLicense('test-sku'));
  await assert.rejects(libcal.getBookings({}));
  axios.get=oldGet; axios.post=oldPost;
  const serialized=JSON.stringify(logs);
  assert.ok(!serialized.includes(marker));
  assert.ok(!serialized.includes(booking.account));
  const evaluated = logs.find(e => e.args[0] === 'LibCal booking evaluated.').args[1];
  assert.equal(evaluated.patronName, 'Test Patron');
  assert.equal(evaluated.reservationEmail, booking.email);
  assert.equal(evaluated.bookingId, booking.bookId);
  assert.equal(evaluated.reservationStart, booking.fromDate);
  assert.equal(evaluated.reservationEnd, booking.toDate);
  assert.equal(evaluated.libraryCardLast4, '2345');
  assert.equal(evaluated.eligible, true);
  assert.ok(logs.some(e => e.args[0] === 'LibCal booking evaluated.' && e.args[1].bookingId === 'cancelled-booking' && !e.args[1].eligible));
  const processed = logs.find(e => e.args[0] === 'Microsoft license processed for reservation.').args[1];
  assert.equal(processed.microsoftEmail, privateUser.userPrincipalName);
  assert.equal(processed.microsoftUserId, privateUser.id);
  assert.equal(processed.outcome, 'assigned');
  const revoked = logs.find(e => e.args[0] === 'Microsoft license cleanup completed for account.').args[1];
  assert.equal(revoked.microsoftEmail, oldUser.userPrincipalName);
  assert.equal(revoked.outcome, 'revoked');
  assert.ok(!serialized.includes('Authorization\"'));
  assert.match(serialized,/AADSTS7000222/);
  assert.match(serialized,/Authorization_RequestDenied/);
  console.log('PASS: safe service logs, token error diagnostics, Graph error diagnostics, allowlisted patron/account details, masked cards, no raw request secrets.');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{Module._load=originalLoad;});
