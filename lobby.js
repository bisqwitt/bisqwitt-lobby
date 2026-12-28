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


// Each glyph has a home on one wing and independent spring motion.
function mountButterfly(canvas){
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const links=[...document.querySelectorAll('#dashboard .service,#dashboard .project-card')];
  const {sin,cos,abs,hypot,exp}=Math;
  const upper=new Path2D('M 8 -10 C 42 -98 214 -188 294 -186 C 330 -183 258 -51 227 -19 Q 202 18 150 21 L 8 10 Z');
  const lower=new Path2D('M 8 12 Q 107 -9 198 15 Q 243 45 202 75 Q 211 96 174 110 Q 162 136 144 127 Q 140 139 117 139 L 99 183 L 98 140 Q 71 143 60 120 Q 21 118 8 12 Z');
  const palette=['#6a97c0','#88bfff','#a9e8f5','#ffb76a','#fff0cb'];
  const pointer={x:0,y:0,inside:false,held:false,speed:0,last:0};
  let w,h,size,cx,cy,scale,frame,last=0,t=0,turn=0,hover=-1,particles=[];
  const dust=Array.from({length:160},()=>[Math.random(),Math.random(),Math.random()*6]);
  function build(){
    particles=[];
    function pair(x,y,glyph,color){
      for(const side of [-1,1])particles.push({x,y,side,glyph,color,dx:0,dy:0,vx:0,vy:0});
    }
    const pitch=Math.max(6.5,size/scale);
    for(let y=-187;y<184;y+=pitch){
      for(let x=9;x<310;x+=pitch*.62){
        const top=ctx.isPointInPath(upper,x,y);
        if(!top&&!ctx.isPointInPath(lower,x,y))continue;
        const path=top?upper:lower;
        const edge=!ctx.isPointInPath(path,x+10,y)||!ctx.isPointInPath(path,x-9,y)||
          !ctx.isPointInPath(path,x,y+10)||!ctx.isPointInPath(path,x,y-10);
        const r=hypot(x,y),angle=Math.atan2(y,x);
        const vein=abs(sin(angle*(top?21:15)+r*.006));
        const eye=top?hypot((x-219)/35,(y+105)/26):hypot((x-113)/26,(y-83)/25);
        const band=abs(r-(top?251:154)-12*cos(angle*16));
        const tone=.5+.5*cos(r*.044+angle*4);
        if(edge)pair(x,y,'+',2);
        else if(eye<.42)pair(x,y,'@',4);
        else if(eye<.83)continue;
        else if(eye<1.15)pair(x,y,'O',3);
        else if(band<7)pair(x,y,'#',4);
        else if(band<16)pair(x,y,'*',3);
        else if(vein<.24)pair(x,y,'=',2);
        else if(r> (top?255:155))pair(x,y,vein>.89?'o':'.',vein>.89?4:0);
        else pair(x,y,'..:+x%#'[Math.floor(tone*6.99)],tone>.65?1:0);
      }
    }
    for(let y=-46;y<92;y+=pitch)pair(3,y,y<18?'#':':',4);
    for(let i=0;i<14;i++)pair(4+i*1.6+i*i*.25,-44-i*5,i===13?'o':'.',4);
  }
  function schedule(){
    if(!frame&&w&&h&&!document.hidden)frame=requestAnimationFrame(draw);
  }
  function draw(now){
    frame=0;
    if(!w||!h||document.hidden)return;
    const still=reduced.matches;
    if(!still&&now-last<16){schedule();return}
    const dt=Math.min(.04,Math.max(0,(now-last)/1000));last=now;
    if(!still)t+=dt;
    const mobile=w<=760,base=h*(mobile?.296:.398);
    const active=pointer.inside&&!still;
    const aim=hover<0?.5:(hover+.5)/links.length;
    const gain=pointer.held?.85:.22;
    const tx=w*(.5+(aim-.5)*.54)+(active?(pointer.x-w*.5)*gain:0);
    const ty=base+(active?(pointer.y-base)*gain*.66:0)+7*sin(t*1.4);
    const ease=still?1:1-exp(-dt*5);
    const margin=Math.min(w*.49,scale*330);
    cx+=(Math.max(margin,Math.min(w-margin,tx))-cx)*ease;
    const ceiling=Math.min(base,72+scale*212);
    cy+=(Math.max(ceiling,Math.min(base*1.17,ty))-cy)*ease;
    turn+=((active?(pointer.x/w-.5)*.22:0)-turn)*ease;
    const beat=.5+.5*sin(t*2.5+.72*sin(t*1.9));
    const flap=still?1:1-(pointer.held?.48:.22)*beat**3;
    ctx.fillStyle='#06080e';ctx.fillRect(0,0,w,h);
    ctx.fillStyle='#a6dfff';
    for(const [u,v,a] of dust){
      ctx.globalAlpha=.32+.23*sin(t+a);
      ctx.fillText(a>5?'+':'.',(u*w+8*t+a*6)%w,v*h*.72+7*cos(t+a));
    }
    ctx.globalAlpha=1;
    const c=cos(turn),s=sin(turn);
    for(const p of particles){
      const x=p.side*p.x*scale*flap,y=scale*(p.y-(1-flap)*p.x*.36);
      const homeX=cx+x*c-y*s,homeY=cy+y*c+x*s;
      if(still){p.dx=p.dy=p.vx=p.vy=0}
      else{
        const dx=homeX+p.dx-pointer.x,dy=homeY+p.dy-pointer.y;
        const d2=dx*dx+dy*dy;
        if(active&&d2<16000){
          const force=(1-d2/16000)**2*dt;
          const swirl=pointer.speed*145+(pointer.held?105:0);
          p.vx+=(dx*98-dy*swirl)*force;
          p.vy+=(dy*98+dx*swirl)*force;
        }
        p.vx-=(p.dx*34+p.vx*8)*dt;p.vy-=(p.dy*34+p.vy*8)*dt;
        p.dx+=p.vx*dt;p.dy+=p.vy*dt;
      }
      ctx.fillStyle=palette[p.color];
      ctx.fillText(p.glyph,homeX+p.dx,homeY+p.dy);
    }
    pointer.speed*=exp(-dt*5);
    if(!still)schedule();
  }
  new ResizeObserver(()=>{
    w=canvas.clientWidth;h=canvas.clientHeight;
    cancelAnimationFrame(frame);frame=0;
    if(!w||!h)return;
    const ratio=Math.min(devicePixelRatio,2);
    canvas.width=w*ratio;canvas.height=h*ratio;
    scale=Math.min(w/710,h/(w<=760?1100:700));
    size=Math.max(7,Math.min(12,scale*8));
    cx=w*.5;cy=h*(w<=760?.296:.398);
    build();
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.font=size+'px Consolas, monospace';ctx.textAlign='center';ctx.textBaseline='middle';
    last=0;draw(Math.max(16,performance.now()));
  }).observe(canvas);
  function move(e){
    if(!w||!h||reduced.matches)return;
    const now=performance.now();
    const distance=hypot(e.clientX-pointer.x,e.clientY-pointer.y);
    if(pointer.inside)pointer.speed=Math.max(pointer.speed,Math.min(2,distance/Math.max(8,now-pointer.last)));
    Object.assign(pointer,{inside:true,x:e.clientX,y:e.clientY,last:now});
  }
  window.addEventListener('pointermove',move);
  window.addEventListener('pointerdown',e=>{
    if(e.button!==0||e.target.closest('a,button')||!w||!h||reduced.matches)return;
    move(e);pointer.held=true;
    for(const p of particles){
      const a=Math.random()*Math.PI*2,force=250+Math.random()*780;
      p.vx+=cos(a)*force;p.vy+=sin(a)*force;
    }
  });
  function release(e){
    pointer.held=false;
    if(e.type!=='pointerup'||e.pointerType==='touch')pointer.inside=false;
  }
  for(const type of ['pointerup','pointercancel','blur'])window.addEventListener(type,release);
  document.addEventListener('pointerleave',release);
  for(const link of links){
    for(const event of ['pointerenter','pointerleave','focus','blur'])link.addEventListener(event,()=>{
      hover=links.findIndex(item=>item.matches(':hover,:focus-visible'));schedule();
    });
  }
  reduced.addEventListener('change',schedule);
  document.addEventListener('visibilitychange',schedule);
}
mountButterfly($('sculpture'));
