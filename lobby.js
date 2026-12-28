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


// A moonlit valley drawn entirely with fixed-width characters.
function mountValley(canvas){
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const links=[...document.querySelectorAll('#dashboard .service,#dashboard .project-card')];
  const {sin,cos,abs,exp}=Math;
  // Stable positions keep the sky continuous across resizes and tab changes.
  const stars=Array.from({length:480},(_,i)=>({
    u:Math.random(),v:Math.random(),phase:Math.random()*2*Math.PI,
    layer:i%3, glyph: ['.', "'", '+', '*', ':', 'x', '.'][i%7]
  }));
  const ramp=' .:;!+*oO8#@';
  let w,h,frame,last=0,t=0,x=.5,y=.4,mx=.5,my=.4,focus=.5,step,row;
  let vx=0,vy=0,inside=false,lastMove=-Infinity,pull=0;
  const waves=[];
  function schedule(){
    if(!frame&&w&&h&&!document.hidden)frame=requestAnimationFrame(draw);
  }
  function draw(now){
    frame=0;
    if(!w||!h||document.hidden)return;
    const still=reduced.matches;
    if(!still&&now-last<(now-lastMove<900||waves.length?16:60)){schedule();return}
    const dt=Math.min(90,now-last);last=now;
    const ease=still?1:1-Math.exp(-dt/320);
    if(!still)t+=dt*.001;
    // Spring in small time steps to stay stable after a slow frame.
    if(still){
      x=.5;y=.4;vx=vy=pull=0;waves.length=0;
    }else{
      for(let remaining=dt;remaining>0;remaining-=8){
        const delta=Math.min(8,remaining)/1000;
        vx+=((mx-x)*190-vx*21)*delta;
        vy+=((my-y)*190-vy*21)*delta;
        x+=vx*delta;y+=vy*delta;
      }
      pull+=((inside?1:0)-pull)*(1-exp(-dt/110));
      while(waves.length&&t-waves[0].start>1.15)waves.shift();
    }
    const active=links.findIndex(link=>link.matches(':hover,:focus-visible'));
    focus+=((active<0?.5:(active+.5)/links.length)-focus)*ease;
    const mobile=w<=760;
    const horizon=h*(mobile?.398:.562);
    const radius=Math.min(w*.145,h*(mobile?.092:.13));
    const moonX=w*(.5+(x-.5)*.31+(focus-.5)*.39);
    const moonY=h*(mobile?.272:.366)+(y-.4)*radius*.72;
    ctx.fillStyle='#06080e';ctx.fillRect(0,0,w,h);
    const density=Math.min(stars.length,Math.ceil(w*horizon/1900));
    const skyline=new Float32Array(Math.ceil(w/step));
    for(let i=0;i*step<w;i++){
      const px=(i+.5)*step,u=px/w,dx=(px-moonX)/radius;
      const ridges=[];
      for(let k=0;k<3;k++){
        const a=u+(x-.5)*.064*(k+1)+k*1.8+.005*sin(t*.28+k);
        const noise=.039*sin(14*a)+.021*cos(31*a)+.009*sin(81*a)+.004*cos(181*a);
        ridges.push(horizon-(y-.4)*radius*.12*(k+1)-h*(mobile?.6:1)*(.035+.32*abs(u-.5)+noise-.046*k));
      }
      skyline[i]=Math.min(...ridges);
      for(let j=0;j*row<horizon+h*.21;j++){
        const py=(j+.5)*row,v=py/h,dy=(py-moonY)/radius;
        const hash=(Math.imul(i,374761393)+Math.imul(j,668265263))|0;
        const grain=(Math.imul(hash^(hash>>>13),1274126177)>>>0)/4294967296;
        let intensity=0,color='#9ecbff',symbol='';
        if(py<horizon){
          const d=Math.sqrt(dx*dx+dy*dy);
          if(d<1){
            intensity=.86+.09*sin(dx*7+sin(dy*6+t*.22))+.11*grain;
            color='#fff0d2';
          }else if(d<1.65){
            intensity=.32*exp(-4*(d-1))+.065*grain;
            color='#f4dab2';
          }
          for(let k=0;k<3;k++){
            const depth=(py-ridges[k])/h;
            if(depth<0)continue;
            symbol='';
            color=['#aecfff','#7ea7dc','#6284ae'][k];
            intensity=(.79-k*.13)*exp(-depth*17)*(.63+.37*grain)+.055;
          }
        }else{
          const depth=(py-horizon)/h;
          let wake=0;
          for(const wave of waves){
            const age=t-wave.start;
            const offset=px-wave.u*w;
            if(abs(offset)>age*200+46)continue;
            const dy=(py-wave.v*h)*2.5;
            const ring=Math.sqrt(offset*offset+dy*dy)-age*200;
            if(abs(ring)<46)wake+=cos(ring*.14)*exp(-ring*ring/760)*(1-age/1.15);
          }
          const ripple=wake*2.1+sin(i*.46+j*7+t*1.5)+.55*cos(i*.21-j*4+t);
          const shine=exp(-abs(dx+ripple*.24)*(2.1+depth*6));
          intensity=(.16+.12*ripple+.78*shine+.15*grain)*Math.max(0,1-depth/(mobile?.125:.207));
          color=shine>.35?'#ffe6c2':'#94b9e9';
          symbol='  ..--~=+*#'[Math.min(10,Math.max(0,Math.floor(intensity*11)))];
        }
        if(intensity<.08)continue;
        ctx.globalAlpha=Math.min(1,intensity*1.5)*Math.min(1,Math.max(0,(v-.08)*14));
        ctx.fillStyle=color;
        ctx.fillText(symbol||ramp[Math.min(ramp.length-1,Math.floor(intensity*ramp.length))],px,py);
      }
    }
    ctx.fillStyle='#c9e3ff';
    for(let layer=0;layer<3;layer++){
      const speed=[3,7,14][layer];
      ctx.font=(row+layer)+'px Consolas, monospace';
      for(let i=layer;i<density;i+=3){
        const {u,v,phase,glyph}=stars[i];
        let sx=(u*w+t*speed+(x-.5)*speed*8+w) % w;
        let sy=v*horizon+sin(t*.36+phase)*speed+(y-.4)*speed*5;
        const dx=sx-x*w,dy=sy-y*h;
        const push=pull*(.8+layer*.4)*exp(-(dx*dx+dy*dy)/9400);
        sx+=dx*push;sy+=dy*push;
        if(sx<0||sx>=w)continue;
        const edge=skyline[Math.floor(sx/step)]-sy;
        const distance=Math.hypot(sx-moonX,sy-moonY)-radius;
        const fade=Math.min(1,edge/24,distance/30,(sy-48)/48);
        if(fade<=0)continue;
        ctx.globalAlpha=fade*(.46+.14*layer+.21*sin(t*(1+layer*.4)+phase));
        ctx.fillText(glyph,sx,sy);
      }
    }
    ctx.font=row+'px Consolas, monospace';
    ctx.globalAlpha=1;
    if(!still)schedule();
  }
  new ResizeObserver(()=>{
    w=canvas.clientWidth;h=canvas.clientHeight;
    cancelAnimationFrame(frame);frame=0;
    if(!w||!h)return;
    const ratio=Math.min(devicePixelRatio,2);
    canvas.width=w*ratio;canvas.height=h*ratio;
    ctx.setTransform(ratio,0,0,ratio,0,0);
    row=Math.max(7,Math.min(11,w/145));step=row*.62;
    ctx.font=row+'px Consolas, monospace';ctx.textAlign='center';ctx.textBaseline='middle';
    last=0;draw(Math.max(60,performance.now()));
  }).observe(canvas);
  for(const link of links){
    for(const event of ['pointerenter','pointerleave','focus','blur'])link.addEventListener(event,schedule);
  }
  window.addEventListener('pointermove',e=>{
    if(reduced.matches||!w||!h)return;
    mx=e.clientX/w;my=e.clientY/h;inside=true;lastMove=performance.now();
    const water=w<=760?.398:.562;
    if(my>=water&&my<water+(w<=760?.125:.207)&&t-(waves.at(-1)?.start??-1)>.12){
      waves.push({u:mx,v:my,start:t});
    }
  });
  function resetPointer(){inside=false;mx=.5;my=.4}
  document.addEventListener('pointerleave',resetPointer);
  window.addEventListener('blur',resetPointer);
  window.addEventListener('pointerup',e=>{if(e.pointerType==='touch')resetPointer()});
  reduced.addEventListener('change',schedule);
  document.addEventListener('visibilitychange',schedule);
}
mountValley($('sculpture'));
