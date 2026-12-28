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
  if(page!=='ssh')sshView?.disconnect();
  for(const id of ['loading','login','dashboard','ssh','connectionError'])$(id).hidden=id!==page;
  $('headerActions').hidden=!['dashboard','ssh'].includes(page);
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
start();
/* A woven torus-knot sculpture: local, original and independent of network assets. */
function mountArtwork(canvas){
  const context=canvas.getContext('2d');
  if(!context)return;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const surface=canvas.parentElement;
  const hero=surface.classList.contains('hero-art');
  let width=0,height=0,ratio=1,frame=0,currentX=0,currentY=0,targetX=0,targetY=0;
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const normalize=v=>{const n=Math.hypot(...v)||1;return v.map(x=>x/n)};
  const center=t=>[(2+.71*Math.cos(3*t))*Math.cos(2*t),(2+.71*Math.cos(3*t))*Math.sin(2*t),.87*Math.sin(3*t)];
  const samples=Array.from({length:241},(_,i)=>{
    const t=i*Math.PI*2/240,c=center(t),before=center(t-.001),after=center(t+.001);
    const tangent=normalize(after.map((v,j)=>v-before[j])),normal=normalize(cross(tangent,[0,0,1]));
    return {t,c,normal,binormal:cross(tangent,normal)};
  });
  function paint(){
    if(!width||!height)return;
    const ctx=context;
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.clearRect(0,0,width,height);
    const rotation=.59+currentY*.32,spin=-.32+currentX*.46;
    const ca=Math.cos(rotation),sa=Math.sin(rotation),cb=Math.cos(spin),sb=Math.sin(spin);
    const stretch=hero?1.38:1;
    const scale=Math.min(width/(hero?8.8:7.4),height/6.6);
    const cx=width*(hero?.57:.5),cy=height*.51;
    const project=(x,y,z)=>{
      const rx=x*cb-y*sb,ry=x*sb+y*cb;
      const py=ry*ca-z*sa,pz=ry*sa+z*ca;
      const perspective=1+pz*.055;
      return [cx+rx*scale*stretch*perspective,cy+py*scale*perspective];
    };
    ctx.strokeStyle='#c5d1b50b';ctx.lineWidth=.6;
    const ring=Math.min(width,height)*.42;
    ctx.beginPath();ctx.ellipse(cx,cy,ring*stretch,ring*.88,0,0,Math.PI*2);ctx.stroke();
    const gradient=ctx.createLinearGradient(cx-scale*3.1*stretch,cy-scale*2.4,cx+scale*3.1*stretch,cy+scale*2.4);
    gradient.addColorStop(0,'#7b9273');gradient.addColorStop(.37,'#d8dfc8');gradient.addColorStop(.63,'#f3f3e5');gradient.addColorStop(1,'#798b70');
    ctx.strokeStyle=gradient;ctx.lineWidth=hero?.75:.9;
    for(let strand=0;strand<42;strand++){
      const angle=strand*Math.PI*2/42;
      ctx.globalAlpha=.34+.28*(.5+.5*Math.sin(angle));
      ctx.beginPath();
      for(let i=0;i<samples.length;i++){
        const {t,c,normal,binormal}=samples[i];
        const twist=angle+1.0*t,w=.43+.075*Math.sin(4*t+angle);
        const a=Math.cos(twist)*w,b=Math.sin(twist)*w;
        const [x,y]=project(c[0]+normal[0]*a+binormal[0]*b,c[1]+normal[1]*a+binormal[1]*b,c[2]+normal[2]*a+binormal[2]*b);
        if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha=1;
  }
  function animate(){
    frame=0;
    if(reduced.matches){currentX=currentY=targetX=targetY=0;paint();return}
    currentX+=(targetX-currentX)*.13;currentY+=(targetY-currentY)*.13;
    paint();
    if(Math.abs(targetX-currentX)+Math.abs(targetY-currentY)>.002)frame=requestAnimationFrame(animate);
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(animate)}
  function resize(){
    const rect=canvas.getBoundingClientRect();
    width=rect.width;height=rect.height;
    if(!width||!height)return;
    ratio=Math.min(devicePixelRatio||1,2);
    canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);paint();
  }
  new ResizeObserver(resize).observe(canvas);
  surface.addEventListener('pointermove',event=>{
    if(reduced.matches||event.pointerType==='touch')return;
    const bounds=surface.getBoundingClientRect();
    targetX=(event.clientX-bounds.left)/bounds.width-.5;
    targetY=(event.clientY-bounds.top)/bounds.height-.5;schedule();
  });
  surface.addEventListener('pointerleave',()=>{targetX=targetY=0;schedule()});
  reduced.addEventListener('change',schedule);
  resize();
}
document.querySelectorAll('[data-artwork]').forEach(mountArtwork);


// Each link pulls the horizon towards a different point in the landscape.
function mountHorizon(canvas){
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const links=[...document.querySelectorAll('#dashboard .service,#dashboard .project-card')];
  let w,h,frame,last=0,t=0,x=.5,y=.4,mx=.5,my=.4,focus=.5,energy=0;
  let active=-1,sky;
  function schedule(){
    if(!frame&&w&&h&&!document.hidden)frame=requestAnimationFrame(draw);
  }
  function draw(now){
    frame=0;
    if(!w||!h||document.hidden)return;
    const still=reduced.matches;
    if(!still&&now-last<32){schedule();return}
    const dt=Math.min(60,now-last);last=now;
    const ease=still?1:1-Math.exp(-dt/230);
    if(!still)t+=dt*.00034;
    x+=(mx-x)*ease;y+=(my-y)*ease;
    focus+=((active<0?.5:(active+.5)/4)-focus)*ease;
    energy+=((active<0?0:1)-energy)*ease;
    const mobile=w<=760,unit=Math.min(w,h),level=mobile?.29:.37;
    const cx=w*(.5+(x-.5)*.08+(focus-.5)*.48);
    const cy=h*level+unit*((y-.4)*.055+.012*Math.sin(t));
    const r=unit*(mobile?.21:.155)*(1+energy*.13);
    ctx.fillStyle='#06080e';ctx.fillRect(0,0,w,h);
    const halo=ctx.createRadialGradient(cx,cy,r*.93,cx,cy,r*3.5);
    for(const [at,color] of [[0,'#fff9eb'],[.04,'#a3d9ff'],[.12,'#507fc6'],[.33,'#223d75'],[1,'#06080e00']])halo.addColorStop(at,color);
    ctx.fillStyle=halo;ctx.fillRect(0,0,w,h);
    ctx.fillStyle='#d5eaff';
    for(const [u,v,a] of sky){
      ctx.globalAlpha=a;ctx.fillRect(u*w+(x-.5)*a*22,v*h,1.2,1.2);
    }
    ctx.globalAlpha=1;
    const disc=ctx.createLinearGradient(cx,cy-r,cx,cy+r);
    disc.addColorStop(0,'#06080e');disc.addColorStop(.64,'#101932');disc.addColorStop(1,'#44669b');
    ctx.fillStyle=disc;ctx.beginPath();ctx.arc(cx,cy,r,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#edfaff';ctx.lineWidth=1.3;ctx.stroke();
    const rows=mobile?48:78;
    for(let i=0;i<rows;i++){
      const q=i/rows;
      ctx.beginPath();
      for(let j=0;j<=240;j++){
        const u=j/240,d=u-focus;
        const wave=.061*Math.sin(8*u+q*4+t*.68)+.034*Math.cos(13*u-q*5-t*.44)+.017*Math.sin(21*u+q*3+t);
        const crest=energy*.13*Math.exp(-d*d*32)*Math.cos(8*q-t);
        const ripple=.047*Math.exp(-45*(u-x)**2)*Math.sin(9*q+y*7);
        const z=(level+(mobile?.085:.11)+q*.32)*h+unit*(wave+ripple-crest+.08*Math.cos(5*(u-.5)+q*3));
        ctx.lineTo(u*w,z);
      }
      ctx.strokeStyle='rgba(161,206,255,'+(.12+.47*(1-q)**3)+')';
      ctx.lineWidth=.85;ctx.stroke();
      ctx.lineTo(w,h);ctx.lineTo(0,h);ctx.fillStyle='#0a1120';ctx.fill();
    }
    const shade=ctx.createLinearGradient(0,h*(mobile?.35:.55),0,h*(mobile?.62:.84));
    shade.addColorStop(0,'#06080e00');shade.addColorStop(1,'#06080e');
    ctx.fillStyle=shade;ctx.fillRect(0,0,w,h);
    if(!still)schedule();
  }
  sky=Array.from({length:380},()=>[Math.random(),Math.random()*.68,Math.random()*.65]);
  new ResizeObserver(()=>{
    w=canvas.clientWidth;h=canvas.clientHeight;
    const ratio=Math.min(devicePixelRatio,2);
    canvas.width=w*ratio;canvas.height=h*ratio;
    ctx.setTransform(ratio,0,0,ratio,0,0);
    cancelAnimationFrame(frame);last=0;draw(Math.max(32,performance.now()));
  }).observe(canvas);
  function select(){
    active=links.findIndex(link=>link.matches(':hover,:focus-visible'));
    schedule();
  }
  for(const link of links){
    for(const event of ['pointerenter','pointerleave','focus','blur'])link.addEventListener(event,()=>queueMicrotask(select));
  }
  window.addEventListener('pointermove',e=>{
    if(reduced.matches||!w||!h)return;
    mx=e.clientX/w;my=e.clientY/h;
  });
  document.addEventListener('pointerleave',()=>{mx=.5;my=.4});
  reduced.addEventListener('change',schedule);
  document.addEventListener('visibilitychange',schedule);
}
mountHorizon($('sculpture'));
