const $=id=>document.getElementById(id);
const state=new URLSearchParams(location.search).get('state');
const continuation=/^[a-f0-9]{64}$/.test(state||'')?'/sso/authorize?state='+state:null;
async function api(route,body){
  const response=await fetch(route,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify(body)});
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'Anfrage fehlgeschlagen.');
  return data;
}
function show(page){
  for(const id of ['loading','login','dashboard','connectionError'])$(id).hidden=id!==page;
  $('logout').hidden=page!=='dashboard';
}
function signedIn(){
  if(continuation){location.replace(continuation);return}
  show('dashboard');
}
async function start(){
  show('loading');
  try{(await api('/session')).authenticated?signedIn():show('login')}
  catch{show('connectionError')}
}
$('loginForm').addEventListener('submit',async event=>{
  event.preventDefault();
  const button=event.currentTarget.querySelector('button');
  button.disabled=true;$('loginError').hidden=true;
  try{
    await api('/login',{code:$('code').value});
    $('code').value='';signedIn();
  }catch(error){$('loginError').textContent=error.message;$('loginError').hidden=false}
  finally{button.disabled=false}
});
$('logout').addEventListener('click',async()=>{
  $('logout').disabled=true;$('dashboardError').hidden=true;
  try{await api('/logout',{});location.replace('/')}
  catch(error){$('dashboardError').textContent=error.message;$('dashboardError').hidden=false}
  finally{$('logout').disabled=false}
});
$('retry').addEventListener('click',start);
start();
