const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');
process.env.AUTH_SECRET='unit-test-secret-not-a-production-credential';
const actual=require('../netlify/functions/lib/account-core');
function harness(){
 const rows=new Map();let serial=0,lastCode;
 const copy=x=>x?structuredClone(x):null;
 const store={get:async k=>copy(rows.get(k)?.data),getWithMetadata:async k=>copy(rows.get(k)),setJSON:async(k,data,opt={})=>{const old=rows.get(k);if(opt.onlyIfNew&&old||opt.onlyIfMatch&&old?.etag!==opt.onlyIfMatch)return{modified:false};const etag=String(++serial);rows.set(k,{data:copy(data),etag});return{modified:true,etag};}};
 const context=vm.createContext({exports:{},process:{env:{RESEND_API_KEY:'fake',FROM_EMAIL:'test@example.invalid'}},Buffer,AbortSignal,Date,fetch:async(url,options)=>{assert.equal(url,'https://api.resend.com/emails');lastCode=JSON.parse(options.body).text.match(/code is (\d{6})/)[1];return{ok:true};},require:name=>name==='./lib/account-core'?{...actual,store:()=>store}:name==='./lib/paypal-core'?{entitlement:async()=>({plan:'starter',until:0})}:require(name)});
 vm.runInContext(fs.readFileSync('netlify/functions/account.js','utf8'),context);
 const call=(body,headers={})=>context.exports.handler({httpMethod:'POST',headers:{'x-nf-client-connection-ip':'test-only-address',...headers},body:JSON.stringify(body)});
 return{call,code:()=>lastCode,rows,get:cookie=>context.exports.handler({httpMethod:'GET',headers:{cookie}})};
}
test('email verification is single use and grants a signed secure session',async()=>{
 const h=harness(),request=await h.call({action:'request',email:'example@example.invalid',teamId:1});assert.equal(request.statusCode,200);
 const input={action:'verify',challenge:JSON.parse(request.body).challenge,code:h.code()};
 const verified=await h.call(input);assert.equal(verified.statusCode,200);assert.match(verified.headers['Set-Cookie'],/HttpOnly; Secure; SameSite=Lax/);
 assert.equal((await h.call(input)).statusCode,401);
});
test('five wrong codes exhaust a challenge without granting access',async()=>{
 const h=harness(),r=await h.call({action:'request',email:'example@example.invalid',teamId:1});const challenge=JSON.parse(r.body).challenge;
 const wrong=h.code()==='000000'?'111111':'000000';for(let i=0;i<5;i++)assert.equal((await h.call({action:'verify',challenge,code:wrong})).statusCode,401);
 assert.equal((await h.call({action:'verify',challenge,code:h.code()})).statusCode,401);
});
test('simultaneous verification cannot reuse the same code',async()=>{
 const h=harness(),r=await h.call({action:'request',email:'example@example.invalid',teamId:1});const input={action:'verify',challenge:JSON.parse(r.body).challenge,code:h.code()};
 const results=await Promise.all([h.call(input),h.call(input)]);assert.deepEqual(results.map(r=>r.statusCode).sort(),[200,409]);
});
test('email delivery requests are rate limited',async()=>{
 const h=harness(),input={action:'request',email:'example@example.invalid',teamId:1};assert.equal((await h.call(input)).statusCode,200);assert.equal((await h.call(input)).statusCode,429);
});


const cookieFrom=r=>r.headers['Set-Cookie'].split(';')[0];
async function verifiedAccount(h,remember=true){const request=await h.call({action:'request',email:'manager@example.invalid',teamId:5195954});const r=await h.call({action:'verify',challenge:JSON.parse(request.body).challenge,code:h.code(),remember});assert.equal(r.statusCode,200);return cookieFrom(r);}
test('trusted sign-in survives seven days, renews while in use and never exposes stored password hashes',async()=>{const h=harness(),cookie=await verifiedAccount(h);const session=actual.session({headers:{cookie}});assert.equal(session.remember,true);assert.equal(session.exp-session.iat,90*86400000);const old=actual.token('manager@example.invalid',5195954,Date.now()-2*86400000,{remember:true,authTime:Date.now()-2*86400000});const renewed=await h.get('myfpl_session='+old);assert.equal(JSON.parse(renewed.body).signedIn,true);assert.match(renewed.headers['Set-Cookie'],/Max-Age=7776000/);assert(actual.session({headers:{cookie}},Date.now()+8*86400000));assert.equal(actual.session({headers:{cookie}},Date.now()+91*86400000),null);});
test('verified user sets a salted password; later password sign-in needs neither code nor Team ID',async()=>{const h=harness(),cookie=await verifiedAccount(h);assert.equal((await h.call({action:'setPassword',newPassword:'abcd'})).statusCode,401);assert.equal((await h.call({action:'setPassword',newPassword:'abc'},{cookie})).statusCode,400);let r=await h.call({action:'setPassword',newPassword:'a1b2',remember:true},{cookie});assert.equal(r.statusCode,200);const saved=h.rows.get('user:'+actual.userId('manager@example.invalid')).data;assert.notEqual(saved.password.hash,'a1b2');assert(saved.password.salt);assert.equal((await h.get(cookie)).body.includes('"signedIn":false'),true);r=await h.call({action:'passwordLogin',email:'manager@example.invalid',password:'a1b2',remember:false});assert.equal(r.statusCode,200);assert.equal(JSON.parse(r.body).teamId,5195954);assert(!r.headers['Set-Cookie'].includes('Max-Age='));const status=await h.get(cookieFrom(r));assert.equal(JSON.parse(status.body).hasPassword,true);assert(!status.body.includes(saved.password.hash));assert(!status.body.includes(saved.password.salt));assert.equal((await h.call({action:'passwordLogin',email:'manager@example.invalid',password:'wrong'})).statusCode,401);});
test('stale session needs current password or a new email verification; changing it revokes old devices',async()=>{const h=harness(),first=await verifiedAccount(h);let r=await h.call({action:'setPassword',newPassword:'old1'},{cookie:first});assert.equal(r.statusCode,200);const stale='myfpl_session='+actual.token('manager@example.invalid',5195954,Date.now()-3600000,{remember:true,version:1});assert.equal((await h.call({action:'setPassword',newPassword:'new1'},{cookie:stale})).statusCode,403);r=await h.call({action:'setPassword',newPassword:'new1',currentPassword:'old1'},{cookie:stale});assert.equal(r.statusCode,200);assert.equal(JSON.parse((await h.get(stale)).body).signedIn,false);assert.equal((await h.call({action:'passwordLogin',email:'manager@example.invalid',password:'old1'})).statusCode,401);assert.equal((await h.call({action:'passwordLogin',email:'manager@example.invalid',password:'new1'})).statusCode,200);});
test('unknown and wrong passwords have the same error, attempts are limited and cross-origin setup is denied',async()=>{const h=harness();for(let i=0;i<10;i++){const r=await h.call({action:'passwordLogin',email:'unknown@example.invalid',password:'xxxx'});assert.equal(r.statusCode,401);assert.match(JSON.parse(r.body).error,/Email or password is incorrect/);}assert.equal((await h.call({action:'passwordLogin',email:'unknown@example.invalid',password:'xxxx'})).statusCode,429);assert.equal((await h.call({action:'setPassword',newPassword:'xxxx'},{origin:'https://another.example.invalid'})).statusCode,403);});
test('email code sign-in remains available without remembering the device',async()=>{const h=harness(),cookie=await verifiedAccount(h,false);const row=actual.session({headers:{cookie}});assert.equal(row.remember,false);assert.equal(row.exp-row.iat,8*3600000);assert.equal(actual.session({headers:{cookie}},Date.now()+9*3600000),null);});


test('email recovery preserves an existing primary team, owner team list and password until a new password is saved',async()=>{const h=harness(),email='manager@example.invalid',id=actual.userId(email),password=actual.passwordHash('old1');h.rows.set('user:'+id,{data:{email,teamId:1932256,teams:[{teamId:5195954,label:'Other team'}],password,authVersion:3},etag:'existing'});const cookie=await verifiedAccount(h);const record=h.rows.get('user:'+id).data;assert.equal(record.teamId,1932256);assert.equal(record.teams[0].teamId,5195954);assert.equal(actual.passwordMatches('old1',record.password),true);assert.equal(actual.session({headers:{cookie}}).version,3);assert.equal((await h.call({action:'setPassword',newPassword:'new1'},{cookie})).statusCode,200);assert.equal(h.rows.get('user:'+id).data.authVersion,4);});
