import {randomBytes,createHash} from 'node:crypto';
export const monitoringHost='monitoring.bisqwitt.dev';
export const monitoringOrigin='https://'+monitoringHost;
const lobbyOrigin='https://bisqwitt.dev';
const grantCookie='__Host-bisqwitt-monitoring',stateCookie='__Host-bisqwitt-monitoring-state';
const valid=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const digest=value=>createHash('sha256').update(value).digest('hex');
const fresh=()=>randomBytes(32).toString('hex');
function fail(message,status){throw Object.assign(Error(message),{status})}
function getCookie(req,name){const values=(req.headers.cookie||'').split(';').map(v=>v.trim()).filter(v=>v.startsWith(name+'='));const value=values.length===1?values[0].slice(name.length+1):null;return valid(value)?value:null}
function cookie(res,name,value,age){res.appendHeader('Set-Cookie',name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+age)}
function redirect(res,to){res.writeHead(303,{Location:to});res.end()}
export function createMonitorAuth({secret,fetchAuth=fetch,clock=Date.now}){
  if(!valid(secret))throw Error('BISQWITT_MONITOR_SECRET must be 64 hex characters');
  async function call(route,body){
    let response,data;
    try{response=await fetchAuth(lobbyOrigin+route,{method:'POST',headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(5000),redirect:'error'});data=await response.json()}
    catch{fail('Zentrale Anmeldung momentan nicht erreichbar.',503)}
    if(response.status===403&&route==='/sso/exchange')fail('Anmeldung abgelaufen. Bitte Monitoring erneut öffnen.',403);
    if(!response.ok)fail('Zentrale Anmeldung momentan nicht erreichbar.',503);
    return data;
  }
  async function authenticated(req){const grant=getCookie(req,grantCookie);if(!grant)return false;return (await call('/sso/session',{grant})).authenticated===true}
  function start(res){const verifier=fresh();cookie(res,stateCookie,verifier,300);redirect(res,lobbyOrigin+'/sso/authorize?client=monitoring&state='+digest(verifier))}
  async function callback(req,res,url){
    const verifier=getCookie(req,stateCookie),state=url.searchParams.get('state'),code=url.searchParams.get('code');
    if(!verifier||!valid(state)||!valid(code)||digest(verifier)!==state)fail('Ungültige Anmeldung.',403);
    const {grant,expiresAt}=await call('/sso/exchange',{code,verifier});
    if(!valid(grant)||!Number.isFinite(expiresAt)||expiresAt<=clock())fail('Ungültige Sitzung.',403);
    cookie(res,grantCookie,grant,Math.min(28800,Math.ceil((expiresAt-clock())/1000)));cookie(res,stateCookie,'',0);redirect(res,monitoringOrigin+'/');
  }
  return {authenticated,start,callback};
}
