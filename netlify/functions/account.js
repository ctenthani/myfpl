const crypto = require('node:crypto');
const core = require('./lib/account-core');
exports.handler = async event => {
  try {
    if (!core.sameOrigin(event)) return core.response(403, { error: 'Use the MyFPL app to sign in.' });
    let s;
    if (event.httpMethod === 'GET') {
      const account = await core.authenticated(event,()=>core.store(),Date.now());
      if (!account) return core.response(200, { signedIn: false, promotion: Date.now() < core.LAUNCH });
      s = core.store();
      const saved = await s.get('user:' + account.sub, { type: 'json' });
      if (!saved) return core.response(200, { signedIn: false });
      const { entitlement } = require('./lib/paypal-core');
      const access = await entitlement(account.sub, s);
      return core.response(200, { signedIn: true, owner: !!process.env.OWNER_EMAIL && saved.email === process.env.OWNER_EMAIL.trim().toLowerCase(), teams: saved.teams || [], email: saved.email, teamId: saved.teamId, plan: access.plan, paidUntil: access.until || null, promotion: Date.now() < core.LAUNCH, hasPassword:!!saved.password, remembered:account.remember!==false }, account.remember!==false && Date.now()-(account.iat||0)>86400000 ? { 'Set-Cookie':core.cookie(core.token(saved.email,saved.teamId,Date.now(),{remember:true,version:saved.authVersion||0,authTime:account.authTime||account.iat||0})) } : {});
    }
    if (event.httpMethod !== 'POST') return core.response(405, { error: 'Method not allowed.' });
    const b = core.body(event);
    if (b.action === 'logout') return core.response(200, { ok: true }, { 'Set-Cookie': core.cookie('') });
    s = core.store();
    if (b.action === 'passwordLogin') {
      const email=String(b.email||'').trim().toLowerCase(),password=String(b.password||'');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>120||password.length>128)return core.response(401,{error:'Email or password is incorrect. You can also use an email code.'});
      const bucket=Math.floor(Date.now()/900000),connection=event.headers?.['x-nf-client-connection-ip']||'unknown';
      for(const key of ['password-ip:'+core.hash(connection)+':'+bucket,'password-user:'+core.userId(email)+':'+bucket]){const old=await s.getWithMetadata(key,{type:'json'});if((old?.data?.count||0)>=10)return core.response(429,{error:'Too many sign-in attempts. Wait fifteen minutes or use an email code.'});const claimed=await s.setJSON(key,{count:(old?.data?.count||0)+1},old?{onlyIfMatch:old.etag}:{onlyIfNew:true});if(!claimed.modified)return core.response(429,{error:'Another sign-in attempt is being processed. Try again shortly.'});}
      const saved=await s.get('user:'+core.userId(email),{type:'json'}),valid=core.passwordMatches(password,saved?.password);
      if(!saved?.password||!valid)return core.response(401,{error:'Email or password is incorrect. You can also use an email code.'});
      const remember=b.remember!==false;
      return core.response(200,{ok:true,email:saved.email,teamId:saved.teamId},{'Set-Cookie':core.cookie(core.token(saved.email,saved.teamId,Date.now(),{remember,version:saved.authVersion||0}),remember)});
    }
    if(b.action==='setPassword'){
      const account=await core.authenticated(event,s);if(!account)return core.response(401,{error:'Verify your email or sign in first.'});
      const old=await s.getWithMetadata('user:'+account.sub,{type:'json'}),saved=old?.data,password=String(b.newPassword||'');
      if(password.length<4||password.length>128)return core.response(400,{error:'Use a MyFPL password of 4–128 characters.'});
      const recent=account.authTime && Date.now()-account.authTime<900000;
      if(!recent&&!(saved.password&&core.passwordMatches(String(b.currentPassword||''),saved.password)))return core.response(403,{error:'Use your current MyFPL password, or verify your email once to set a new password.',verifyEmail:true});
      const version=Number(saved.authVersion||0)+1,changed=await s.setJSON('user:'+account.sub,{...saved,password:core.passwordHash(password),authVersion:version,passwordChangedAt:new Date().toISOString()}, {onlyIfMatch:old.etag});
      if(!changed.modified)return core.response(409,{error:'Account changed on another device. Sign in and try again.'});
      const remember=b.remember!==false;return core.response(200,{ok:true,message:'MyFPL password saved. You can now sign in without an email code.'},{'Set-Cookie':core.cookie(core.token(saved.email,saved.teamId,Date.now(),{remember,version}),remember)});
    }
    if (b.action === 'saveTeams') {
      const account = await core.authenticated(event,()=>core.store(),Date.now());
      if (!account) return core.response(401, { error: 'Sign in first.' });
      const saved = await s.getWithMetadata('user:' + account.sub, { type: 'json' });
      if (!process.env.OWNER_EMAIL || saved?.data?.email !== process.env.OWNER_EMAIL.trim().toLowerCase()) return core.response(403, { error: 'Only the verified owner can save multiple teams.' });
      if (!Array.isArray(b.teams) || b.teams.length > 20) return core.response(400, { error: 'Save up to 20 teams.' });
      const teams = b.teams.map(t => ({ teamId: Number(t.teamId), label: String(t.label || '').trim().slice(0, 80) }));
      if (teams.some(t => !Number.isSafeInteger(t.teamId) || t.teamId <= 0 || t.teamId > 100000000) || new Set(teams.map(t => t.teamId)).size !== teams.length) return core.response(400, { error: 'Enter unique valid Team IDs.' });
      const changed = await s.setJSON('user:' + account.sub, { ...saved.data, teams }, { onlyIfMatch: saved.etag });
      if (!changed.modified) return core.response(409, { error: 'Team list changed. Refresh and try again.' });
      return core.response(200, { teams });
    }
    if (b.action === 'request') {
      const email = String(b.email || '').trim().toLowerCase();
      const teamId = Number(b.teamId);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120 || !Number.isSafeInteger(teamId) || teamId <= 0 || teamId > 100000000) return core.response(400, { error: 'Enter a valid email and FPL Team ID.' });
      if (!process.env.RESEND_API_KEY || !process.env.FROM_EMAIL) return core.response(503, { error: 'Email sign-in is being configured. You can use the free preview meanwhile.' });
      core.sign('sign-in-configuration-check');
      const connection = event.headers?.['x-nf-client-connection-ip'] || 'unknown';
      const rateKey = 'connection-rate:' + core.hash(connection) + ':' + Math.floor(Date.now() / 900000);
      const previous = await s.getWithMetadata(rateKey, { type: 'json' });
      if ((previous?.data?.count || 0) >= 10) return core.response(429, { error: 'Too many sign-in requests. Please wait fifteen minutes.' });
      const claimed = await s.setJSON(rateKey, { count: (previous?.data?.count || 0) + 1 }, previous ? { onlyIfMatch: previous.etag } : { onlyIfNew: true });
      if (!claimed.modified) return core.response(429, { error: 'Another request is being processed. Try again shortly.' });
      const bucket = Math.floor(Date.now() / 300000);
      const rate = await s.setJSON('rate:' + core.userId(email) + ':' + bucket, { requested: Date.now() }, { onlyIfNew: true });
      if (!rate.modified) return core.response(429, { error: 'Please wait five minutes before requesting another code.' });
      const challenge = crypto.randomBytes(24).toString('hex');
      const code = String(crypto.randomInt(100000, 1000000));
      await s.setJSON('challenge:' + challenge, { email, teamId, digest: core.sign(challenge + ':' + code), expires: Date.now() + 600000, attempts: 0, used: false });
      const sent = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: process.env.FROM_EMAIL, to: [email], subject: 'Your MyFPL sign-in code', text: `Your MyFPL code is ${code}. It expires in 10 minutes. This email verifies your MyFPL account only; never share your official FPL password. If you did not request this code, ignore this email.` }), signal: AbortSignal.timeout(12000) });
      if (!sent.ok) throw Object.assign(new Error('The sign-in email could not be delivered. Please try later.'), { status: 503 });
      return core.response(200, { challenge, message: 'Check your email for a six-digit code.' });
    }
    if (b.action === 'verify') {
      if (!/^[a-f0-9]{48}$/.test(b.challenge || '') || !/^\d{6}$/.test(b.code || '')) return core.response(400, { error: 'Enter the six-digit code from your email.' });
      const stored = await s.getWithMetadata('challenge:' + b.challenge, { type: 'json' });
      const row = stored?.data;
      if (!row || row.used || row.expires <= Date.now() || row.attempts >= 5) return core.response(401, { error: 'Code expired or already used. Request a new code.' });
      const digest = core.sign(b.challenge + ':' + b.code);
      const valid = digest.length === row.digest.length && crypto.timingSafeEqual(Buffer.from(digest), Buffer.from(row.digest));
      const changed = await s.setJSON('challenge:' + b.challenge, { ...row, attempts: row.attempts + 1, used: valid }, { onlyIfMatch: stored.etag });
      if (!changed.modified) return core.response(409, { error: 'This code is being checked. Try again.' });
      if (!valid) return core.response(401, { error: 'Incorrect code.' });
      const id = core.userId(row.email);
      const previous=await s.getWithMetadata('user:'+id,{type:'json'}),prev=previous?.data,verifiedTeam=prev?.teamId||row.teamId;
      const saved=await s.setJSON('user:' + id, { ...prev, email: row.email, teamId: verifiedTeam, verifiedAt: new Date().toISOString() },previous?{onlyIfMatch:previous.etag}:{onlyIfNew:true});if(!saved.modified)return core.response(409,{error:'Account changed. Request another code and try again.'});
      return core.response(200, { ok: true, email: row.email, teamId: verifiedTeam }, { 'Set-Cookie': core.cookie(core.token(row.email,verifiedTeam,Date.now(),{remember:b.remember!==false,version:prev?.authVersion||0}),b.remember!==false) });
    }
    return core.response(400, { error: 'Unknown account action.' });
  } catch (error) { return core.response(error.status || 503, { error: error.status ? error.message : 'Account service is temporarily unavailable. Try again shortly.' }); }
};
