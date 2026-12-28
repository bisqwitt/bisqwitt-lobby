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

// Shared particle surface. Each destination uses the same two coordinates,
// so points travel continuously even when the user changes direction.
function mountSculpture(canvas){
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const {sin,cos,PI}=Math, tau=2*PI;
  const count=matchMedia('(pointer: coarse)').matches?6200:14500;
  const shapes=Array.from({length:5},()=>new Float32Array(count*3));
  for(let i=0;i<count;i++){
    const u=tau*i/count,v=tau*((i*.61803398875)%1);
    const r=.61+.2*cos(v)+.115*sin(3*u+v);
    shapes[0].set([r*cos(u),r*sin(u),.32*sin(3*u)+.21*sin(v)],3*i);
    const knot=.49+.19*cos(3*u)+.125*cos(v);
    shapes[1].set([knot*cos(2*u),knot*sin(2*u),.28*sin(3*u)+.13*sin(v)],3*i);
    const layer=Math.floor(i/count*9);
    const side=.53/Math.max(Math.abs(cos(v)),Math.abs(sin(v)))*Math.sqrt((i*.754877666)%1);
    shapes[2].set([side*cos(v),(layer-4)*.15,side*sin(v)],3*i);
    const x=1.56*i/count-.78;
    shapes[3].set([x,.35*sin(7*x+PI*(i%2))+.14*cos(v),.35*cos(7*x+PI*(i%2))+.14*sin(v)],3*i);
    shapes[4].set([.86*cos(u)*sin(v),.86*sin(u)*sin(v),.86*cos(v)],3*i);
  }
  const points=shapes[0].slice();
  let target=0,w=0,h=0,frame=0,last=0,time=0,dx=0,dy=0,px=0,py=0;
  function request(){
    if(w&&h&&!frame&&!document.hidden)frame=requestAnimationFrame(draw);
  }
  function draw(now){
    frame=0;
    if(!w||!h||document.hidden)return;
    const still=reduced.matches;
    if(!still&&now-last<30){request();return}
    const dt=Math.min(60,now-last);last=now;
    if(!still)time+=dt*.00024;
    const ease=still?1:1-Math.exp(-dt/155);
    dx+=(px-dx)*ease;dy+=(py-dy)*ease;
    const a=.52+dy*.68+.14*sin(time),b=-.38+dx*.85+.32*sin(time*.76);
    const ca=cos(a),sa=sin(a),cb=cos(b),sb=sin(b);
    const scale=Math.min(w,h)*.5;
    ctx.clearRect(0,0,w,h);
    ctx.globalCompositeOperation='lighter';
    const goal=shapes[target];
    for(let j=0;j<points.length;j+=3){
      for(let k=j;k<j+3;k++)points[k]+=(goal[k]-points[k])*ease;
      const x=points[j]*cb+points[j+2]*sb,z=points[j+2]*cb-points[j]*sb;
      const y=points[j+1]*ca-z*sa,depth=points[j+1]*sa+z*ca;
      const size=(1.24+depth*.72)*Math.min(1.2,scale/195);
      const zoom=scale*(1+depth*.12);
      ctx.fillStyle=depth>.32?'#ffe8d2':depth>-.12?'#ff8352':'#e54c26';
      ctx.globalAlpha=.48+depth*.37;
      ctx.fillRect(w/2+x*zoom,h/2+y*zoom,size,size);
    }
    if(!still)request();
  }
  new ResizeObserver(()=>{
    w=canvas.clientWidth;h=canvas.clientHeight;
    const ratio=Math.min(devicePixelRatio,2);
    canvas.width=w*ratio;canvas.height=h*ratio;
    ctx.setTransform(ratio,0,0,ratio,0,0);
    cancelAnimationFrame(frame);last=0;draw(Math.max(31,performance.now()));
  }).observe(canvas);
  const links=[...document.querySelectorAll('#dashboard .service,#dashboard .project-card')];
  function select(){
    const hover=links.find(el=>el.matches(':hover'));
    target=links.indexOf(hover||document.activeElement)+1;
    request();
  }
  for(const link of links){
    for(const event of ['pointerenter','pointerleave','focus','blur'])link.addEventListener(event,select);
  }
  canvas.addEventListener('pointermove',e=>{
    if(reduced.matches)return;
    px=e.offsetX/w-.5;py=e.offsetY/h-.5;
  });
  canvas.addEventListener('pointerleave',()=>{px=py=0});
  reduced.addEventListener('change',request);
  document.addEventListener('visibilitychange',request);
}
mountSculpture($('sculpture'));
