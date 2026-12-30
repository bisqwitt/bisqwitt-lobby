const $=id=>document.getElementById(id);
const params=new URLSearchParams(location.search);
const state=params.get('state'),client=params.get('client');
let sshView;
const continuation=/^[a-f0-9]{64}$/.test(state||'')?'/sso/authorize?state='+state+(client?'&client='+encodeURIComponent(client):''):null;
async function api(route,body){
  const response=await fetch(route,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify(body)});
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'Anfrage fehlgeschlagen.');
  return data;
}
function show(page){
  if(page==='dashboard')opened=performance.now();
  if(page!=='ssh')sshView?.disconnect();
  for(const id of ['loading','login','dashboard','ssh','connectionError'])$(id).hidden=id!==page;
  $('headerActions').hidden=!['dashboard','ssh'].includes(page);
}
function signedIn(){
  if(continuation){location.replace(continuation);return}
  if(params.get('next')==='builds'){location.replace('/builds');return}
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
  sshView?.disconnect();
  $('logout').disabled=true;$('dashboardError').hidden=true;
  try{await api('/logout',{});location.replace('/')}
  catch(error){$('dashboardError').textContent=error.message;$('dashboardError').hidden=false}
  finally{$('logout').disabled=false}
});
$('openSsh').addEventListener('click',async()=>{
  show('ssh');
  void api('/analytics/visit',{route:'/ssh'}).catch(()=>{});
  try{if(!sshView){const {createSshView}=await import('/terminal.js');sshView=createSshView(api,$)}await sshView.open()}
  catch{$('sshError').textContent='Terminal konnte nicht geladen werden.';$('sshError').hidden=false}
});
$('backToHub').addEventListener('click',()=>show('dashboard'));
$('retry').addEventListener('click',start);
// Build each visible screen once per session view, without delaying navigation.
const motion=matchMedia('(prefers-reduced-motion: reduce)');
const easing='cubic-bezier(.2,.8,.2,1)';
const running=new Set();
function play(el,frames,delay=0,duration=460){
  if(!el||motion.matches||el.matches(':focus-within'))return;
  const animation=el.animate(frames,{duration,delay,easing,fill:'backwards'});
  running.add(animation);
  animation.onfinish=animation.oncancel=()=>running.delete(animation);
}
function rise(el,delay){
  play(el,[{opacity:0,transform:'translateY(14px)'},{opacity:1,transform:'none'}],delay);
}
function assemble(card,delay){
  const line=card.querySelector('.draw-line');
  play(line,[{transform:'scaleX(0)'},{transform:'scaleX(1)'}],delay,420);
  [...card.children].filter(el=>el!==line).forEach((el,i)=>rise(el,delay+60+i*65));
  card.querySelectorAll('.preview-main > *, .preview-ticket').forEach((el,i)=>rise(el,delay+260+i*55));
}
const cards=[...document.querySelectorAll('#dashboard .service')];
for(const card of cards){
  const line=document.createElement('span');
  line.className='draw-line';line.setAttribute('aria-hidden','true');card.prepend(line);
}
const seen=new WeakSet();
const reveal=new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries){
    if(!isIntersecting||seen.has(target))continue;
    seen.add(target);
    reveal.unobserve(target);
    if(target.matches('.service')){
      if(target.matches(':focus-within'))continue;
      const index=cards.indexOf(target);
      assemble(target,performance.now()-opened<180?180+index*85:0);
    }else if(target.matches('.dashboard-intro')){
      rise(target.querySelector('h1'),0);
      rise(target.querySelector('p'),90);
      rise(document.querySelector('#dashboard .section-title'),150);
      play(document.querySelector('.top'),[{opacity:.3,transform:'translateY(-8px)'},{opacity:1,transform:'none'}]);
    }else if(target.matches('.login-card')){
      [...target.children].slice(1).forEach((el,i)=>rise(el,i*55));
    }else{
      target.querySelectorAll('ellipse').forEach((ring,i)=>{
        play(ring,[{strokeDashoffset:1,opacity:.15},{strokeDashoffset:0,opacity:1}],i*19,760);
      });
    }
  }
});
let opened=0;
for(const art of document.querySelectorAll('.workspace-art,.login-art')){
  const rings=[...document.querySelectorAll('#orbits > *')].map((_,i)=>{
    const ring=document.querySelector('#orbit').cloneNode();
    ring.removeAttribute('id');ring.setAttribute('pathLength','1');
    ring.setAttribute('stroke-dasharray','1 1');
    ring.setAttribute('transform','rotate('+(-32+i*3)+')');
    return ring;
  });
  art.replaceChildren(...rings);
  let pos=0,goal=0,twist=0,wanted=0,frame=0;
  function update(){
    pos+=(goal-pos)*.12;twist+=(wanted-twist)*.12;
    rings.forEach((ring,i)=>{
      ring.setAttribute('transform','rotate('+(-32+i*3+pos+twist*(i/21-.5))+')');
    });
    frame=Math.abs(pos-goal)+Math.abs(twist-wanted)>.05?requestAnimationFrame(update):0;
  }
  function steer(angle,spread){
    goal=motion.matches?0:angle;wanted=motion.matches?0:spread;
    if(!frame)frame=requestAnimationFrame(update);
  }
  art.addEventListener('pointermove',e=>{
    const box=art.getBoundingClientRect();
    steer(60*((e.clientX-box.left)/box.width-.5),65*((e.clientY-box.top)/box.height-.5));
  });
  art.addEventListener('pointerleave',()=>steer(0,0));
  if(art.matches('.workspace-art')){
    cards.forEach((card,i)=>{
      if(!card.matches('.active'))return;
      for(const event of ['pointerenter','focus'])card.addEventListener(event,()=>steer((i-2)*18,18+i*7));
      for(const event of ['pointerleave','blur'])card.addEventListener(event,()=>steer(0,0));
    });
  }
  motion.addEventListener('change',()=>steer(0,0));
  reveal.observe(art);
}
for(const el of [...cards,document.querySelector('.dashboard-intro'),document.querySelector('.login-card')])reveal.observe(el);
function finishBuild(){
  for(const animation of running)animation.finish();
}
motion.addEventListener('change',finishBuild);
document.addEventListener('focusin',e=>{
  if(e.target.closest('.service,.login-card'))finishBuild();
});

start();
