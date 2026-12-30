import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';

// Only repository-relative, real Xcode containers are accepted.
export function xcodeContainer(root,requested){
  const realRoot=fs.realpathSync(root);
  function verify(relative){
    if(typeof relative!=='string'||path.isAbsolute(relative)||relative.split('/').some(s=>!s||s==='.'||s==='..')||!(/\.(xcodeproj|xcworkspace)$/.test(relative)))throw Error('Ungueltiger relativer Xcode-Pfad.');
    const full=path.resolve(realRoot,relative);
    if(!fs.existsSync(full)||!fs.statSync(full).isDirectory()||fs.realpathSync(full)!==full||!full.startsWith(realRoot+path.sep))throw Error('Xcode-Projektpfad existiert nicht oder liegt ausserhalb des Repositorys.');
    return relative;
  }
  if(requested)return verify(requested);
  const found=[];
  function scan(dir,depth){
    for(const item of fs.readdirSync(path.join(realRoot,dir),{withFileTypes:true})){
      if(!item.isDirectory()||item.name.startsWith('.')||['node_modules','Pods','build','DerivedData','vendor','Carthage'].includes(item.name))continue;
      const rel=dir?dir+'/'+item.name:item.name;
      if(/\.(xcodeproj|xcworkspace)$/.test(item.name))found.push(rel);
      else if(depth<2)scan(rel,depth+1);
    }
  }
  scan('',0);
  if(found.length===1)return verify(found[0]);
  const workspaces=found.filter(p=>p.endsWith('.xcworkspace'));
  if(workspaces.length===1)return verify(workspaces[0]);
  throw Error(found.length?'Mehrere Xcode-Projekte gefunden. Relativen Xcode-Pfad angeben.':'Kein Xcode-Projekt im Repository gefunden.');
}
export function isIOSApp(settings){
  return Array.isArray(settings)&&settings.some(({buildSettings:b})=>b&&b.WRAPPER_EXTENSION==='app'&&String(b.SUPPORTED_PLATFORMS||b.SDKROOT||'').toLowerCase().includes('iphoneos'));
}

function validManaged(id,repo,branch){
  return typeof id==='string'&&/^ios-[a-f0-9]{24}$/.test(id)&&typeof repo==='string'&&/^[A-Za-z0-9][A-Za-z0-9-]{0,99}\/[A-Za-z0-9_.-]{1,100}$/.test(repo)&&!['.','..','.git'].includes(repo.split('/')[1].toLowerCase())&&typeof branch==='string'&&/^[A-Za-z0-9_][A-Za-z0-9_.\/-]{0,199}$/.test(branch)&&!branch.includes('..')&&!branch.includes('//')&&!branch.endsWith('/')&&!branch.endsWith('.')&&branch.split('/').every(p=>!p.startsWith('.')&&!p.endsWith('.lock'));
}
export function safeScheme(value){return typeof value==='string'&&value.length>0&&value.length<=120&&!value.startsWith('-')&&!/[\x00-\x1f]/.test(value)}

async function main(){
const configFile=path.resolve(process.argv[2]||path.join(os.homedir(),'.bisqwitt-mac-worker','config.json'));
const tokenFile=path.join(path.dirname(configFile),'token');
const config=JSON.parse(fs.readFileSync(configFile,'utf8'));
const token=fs.readFileSync(tokenFile,'utf8').trim();
const origin='https://bisqwitt.dev';
if(process.platform!=='darwin')throw Error('This worker is intended for macOS.');
if(!/^mac_[a-f0-9]{64}$/.test(token))throw Error('Invalid worker token.');
if(!Array.isArray(config.projects)||config.projects.length>50)throw Error('Invalid projects.');
const projects=new Map();
for(const p of config.projects){
  if(!p||!(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/).test(p.id)||projects.has(p.id)||
    typeof p.name!=='string'||!p.name||p.name.length>100||typeof p.directory!=='string'||!path.isAbsolute(p.directory)||
    !Array.isArray(p.commands)||!p.commands.length||p.commands.some(c=>!Array.isArray(c)||!c.length||c.some(a=>typeof a!=='string'||a.includes('\0'))||!path.isAbsolute(c[0])))
    throw Error('Invalid project configuration.');
  if(p.ipa!==undefined&&(typeof p.ipa!=='string'||!p.ipa.endsWith('.ipa')))throw Error('Invalid IPA path.');
  if(p.git&&(!p.ipa||!(/^[A-Za-z0-9-]+\/[A-Za-z0-9_.-]+$/).test(p.git.repo)||!(/^[A-Za-z0-9_][A-Za-z0-9_.\/-]*$/).test(p.git.branch)||p.git.branch.includes('..')||!(/^[A-Za-z0-9][A-Za-z0-9_-]*$/).test(p.git.remote||'')))throw Error('Invalid Git configuration.');
  projects.set(p.id,p);
}
const managedRoot=path.join(fs.realpathSync(path.dirname(configFile)),'managed');
fs.mkdirSync(managedRoot,{recursive:true,mode:0o700});
if(fs.realpathSync(managedRoot)!==managedRoot)throw Error('Invalid managed directory.');
const managedFile=path.join(managedRoot,'projects.json');
let managed=fs.existsSync(managedFile)?JSON.parse(fs.readFileSync(managedFile,'utf8')):[];
function managedProject(m){
  if(!validManaged(m.id,m.repo,m.branch)||!safeScheme(m.scheme))throw Error('Invalid managed configuration.');
  const base=path.join(managedRoot,m.id),directory=path.join(base,'repo');
  if(fs.realpathSync(directory)!==directory)throw Error('Invalid managed checkout.');
  xcodeContainer(directory,m.container);
  return {id:m.id,name:m.scheme,directory,ipa:path.join(base,'App.ipa'),git:{repo:m.repo,branch:m.branch,remote:'origin'},managed:m};
}
for(const m of managed){try{const p=managedProject(m);if(projects.has(p.id))throw Error('Duplicate managed project.');projects.set(p.id,p)}catch(e){console.error('Managed project:',e.message)}}
function capture(args,cwd,timeoutMs=120000){
  return new Promise((resolve,reject)=>{
    const child=spawn(args[0],args.slice(1),{cwd,stdio:['ignore','pipe','pipe'],shell:false,env:{...process.env,GIT_TERMINAL_PROMPT:'0'}});
    let output='',size=0,expired=false;
    const timer=setTimeout(()=>{expired=true;child.kill('SIGKILL')},timeoutMs);
    child.stdout.on('data',b=>{size+=b.length;if(size<=8*1024*1024)output+=b;else{expired=true;child.kill('SIGKILL')}});
    child.stderr.on('data',b=>process.stderr.write(b));
    child.once('error',e=>{clearTimeout(timer);reject(e)});
    child.once('close',code=>{clearTimeout(timer);if(code===0&&!expired)resolve(output.trim());else reject(Error(path.basename(args[0])+' fehlgeschlagen. Worker-Log pruefen.'))});
  });
}
const managedGit=(cwd,...args)=>capture(['/usr/bin/git','-c','core.hooksPath=/dev/null','-c','http.followRedirects=false','-c','credential.helper=','-c','credential.helper=osxkeychain',...args],cwd,120000);
const xcodeArgs=(cwd,container)=>{const rel=xcodeContainer(cwd,container);return [rel.endsWith('.xcworkspace')?'-workspace':'-project',path.join(cwd,rel)]};
async function managedSync(p,sha){
  const cwd=p.directory,remote=new URL(await managedGit(cwd,'remote','get-url','origin'));
  if(remote.origin!=='https://git.bisqwitt.dev'||remote.password||remote.search||remote.hash||remote.pathname.toLowerCase()!=='/'+p.git.repo.toLowerCase()+'.git')throw Error('Git Remote stimmt nicht ueberein.');
  if(await managedGit(cwd,'branch','--show-current')!==p.git.branch||await managedGit(cwd,'status','--porcelain','--untracked-files=no'))throw Error('Managed Git Checkout ist nicht sauber oder falscher Branch.');
  await managedGit(cwd,'fetch','--no-tags','origin','refs/heads/'+p.git.branch);
  const head=await managedGit(cwd,'rev-parse','FETCH_HEAD');
  if(sha&&head!==sha)throw Error('Push durch neueren Commit ersetzt.');
  await managedGit(cwd,'merge','--ff-only',head);
  if(await managedGit(cwd,'rev-parse','HEAD')!==head)throw Error('Git Checkout stimmt nicht ueberein.');
}
async function setupProject(job,progress){
  const {project:id,git_repo:repo,git_branch:branch,setup_scheme:requested,setup_path:containerHint}=job;
  if(!validManaged(id,repo,branch)||requested&&!safeScheme(requested)||projects.has(id)&&!projects.get(id).managed)throw Error('Ungueltiger Einrichtungsauftrag.');
  const base=path.join(managedRoot,id),cwd=path.join(base,'repo');
  fs.mkdirSync(base,{recursive:true,mode:0o700});
  if(fs.realpathSync(base)!==base)throw Error('Ungueltiges Projektverzeichnis.');
  await progress('Git-Repository wird synchronisiert');
  if(!fs.existsSync(cwd))await managedGit(base,'clone','--no-recurse-submodules','--single-branch','--branch',branch,'--','https://bisqwitt@git.bisqwitt.dev/'+repo+'.git',cwd);
  if(fs.realpathSync(cwd)!==cwd)throw Error('Ungueltiger Git Checkout.');
  await managedSync({directory:cwd,git:{repo,branch}});
  const container=xcodeContainer(cwd,containerHint);
  await progress('Xcode-Projekt und iOS-Schemes werden erkannt');
  const args=xcodeArgs(cwd,container);
  const listing=JSON.parse(await capture(['/usr/bin/xcodebuild',...args,'-list','-json'],cwd));
  const available=(listing.project?.schemes||listing.workspace?.schemes||[]).filter(safeScheme);
  const candidates=requested?[requested]:available;
  if(requested&&!available.includes(requested))throw Error('Xcode-Scheme nicht gefunden: '+requested);
  if(!candidates.length||candidates.length>15)throw Error('Bitte das iOS-Scheme explizit angeben.');
  const apps=[];
  for(const scheme of candidates){
    try{const settings=JSON.parse(await capture(['/usr/bin/xcodebuild',...args,'-scheme',scheme,'-configuration','Release','-destination','generic/platform=iOS','-showBuildSettings','-json'],cwd));if(isIOSApp(settings))apps.push(scheme)}catch{if(requested)throw Error('Xcode-Scheme kann nicht fuer iOS gebaut werden.')}
  }
  if(apps.length!==1)throw Error(apps.length?'Mehrere iOS-Schemes: '+apps.join(', ')+'. Bitte eines angeben.':'Kein iOS-App-Scheme erkannt. Signierung und Xcode-Projekt pruefen.');
  const m={id,repo,branch,container,scheme:apps[0]},p=managedProject(m);
  const next=[...managed.filter(x=>x.id!==id),m],temp=managedFile+'.tmp';
  fs.writeFileSync(temp,JSON.stringify(next,null,2),{mode:0o600});fs.renameSync(temp,managedFile);managed=next;projects.set(id,p);
}
async function managedBuild(p){
  const work=fs.mkdtempSync(path.join(os.tmpdir(),'bisqwitt-ios-'));
  try{
    const archive=path.join(work,'App.xcarchive'),options=path.join(work,'ExportOptions.plist'),out=path.join(work,'export');
    fs.writeFileSync(options,'<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>method</key><string>release-testing</string><key>signingStyle</key><string>automatic</string></dict></plist>');
    await command(['/usr/bin/xcodebuild',...xcodeArgs(p.directory,p.managed.container),'-scheme',p.managed.scheme,'-configuration','Release','-destination','generic/platform=iOS','-archivePath',archive,'-allowProvisioningUpdates','archive'],p.directory);
    await command(['/usr/bin/xcodebuild','-exportArchive','-archivePath',archive,'-exportOptionsPlist',options,'-exportPath',out,'-allowProvisioningUpdates'],p.directory);
    const ipas=fs.readdirSync(out).filter(n=>n.endsWith('.ipa'));
    if(ipas.length!==1)throw Error('Genau eine IPA erwartet.');
    fs.copyFileSync(path.join(out,ipas[0]),p.ipa);
  }finally{fs.rmSync(work,{recursive:true,force:true})}
}
async function api(route,body){
  const response=await fetch(origin+'/mac-worker/'+route,{method:'POST',redirect:'error',signal:AbortSignal.timeout(45000),
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!response.ok)throw Error('Hub HTTP '+response.status);
  return response.json();
}
function command(args,cwd){
  return new Promise((resolve,reject)=>{
    const child=spawn(args[0],args.slice(1),{cwd,stdio:['ignore','inherit','inherit'],shell:false});
    const timeout=setTimeout(()=>child.kill('SIGTERM'),30*60*1000);
    child.once('error',e=>{clearTimeout(timeout);reject(e)});
    child.once('exit',(code,signal)=>{clearTimeout(timeout);if(code===0&&!signal)resolve();else reject(Error('Command failed ('+(code??signal)+')'));});
  });
}
function syncGit(job,p,cwd){
  if(!p.git||p.git.repo.toLowerCase()!==job.git_repo?.toLowerCase()||p.git.branch!==job.git_branch||!(/^[a-f0-9]{40,64}$/).test(job.git_sha))throw Error('Git mapping mismatch.');
  const git=(...args)=>execFileSync('/usr/bin/git',['-c','core.hooksPath=/dev/null',...args],{cwd,encoding:'utf8',timeout:45000,env:{...process.env,GIT_TERMINAL_PROMPT:'0'},stdio:['ignore','pipe','pipe']}).trim();
  const remote=new URL(git('remote','get-url',p.git.remote));
  if(remote.origin!=='https://git.bisqwitt.dev'||remote.password||remote.search||remote.hash||remote.pathname.toLowerCase()!=='/'+p.git.repo.toLowerCase()+'.git')throw Error('Git remote mismatch.');
  if(git('branch','--show-current')!==p.git.branch||git('status','--porcelain','--untracked-files=no'))throw Error('Git checkout must be clean and on configured branch.');
  git('fetch','--no-tags',p.git.remote,'refs/heads/'+p.git.branch);
  if(git('rev-parse','FETCH_HEAD')!==job.git_sha)throw Error('Push superseded by another commit.');
  git('merge','--ff-only',job.git_sha);
  if(git('rev-parse','HEAD')!==job.git_sha)throw Error('Incorrect checkout.');
}
async function publishIpa(job,p,cwd){
  const file=fs.realpathSync(path.resolve(cwd,p.ipa));
  const size=fs.statSync(file).size;
  const script=[
    'import sys, zipfile, plistlib, json',
    'with zipfile.ZipFile(sys.argv[1]) as z:',
    '    name=next(n for n in z.namelist() if n.startswith("Payload/") and n.endswith(".app/Info.plist") and n.count("/")==2)',
    '    i=plistlib.loads(z.read(name))',
    '    print(json.dumps({"bundleId":i["CFBundleIdentifier"],"version":str(i["CFBundleVersion"]),"title":i.get("CFBundleDisplayName") or i.get("CFBundleName") or "iOS App"}))'
  ].join('\n');
  const metadata=JSON.parse(execFileSync('/usr/bin/python3',['-c',script,file],{encoding:'utf8',timeout:15000,maxBuffer:8192}));
  const {url,fields}=await api('prepare-ipa',{id:job.id,lease:job.lease,artifact:{...metadata,size}});
  const destination=new URL(url);
  if(destination.protocol!=='https:'||destination.username||destination.password||!fields||typeof fields!=='object')throw Error('Invalid upload destination.');
  const form=new FormData();
  for(const [key,value] of Object.entries(fields))form.append(key,String(value));
  form.append('file',await fs.openAsBlob(file,{type:'application/octet-stream'}),path.basename(file));
  const upload=await fetch(destination,{method:'POST',body:form,redirect:'error',signal:AbortSignal.timeout(240000)});
  if(!upload.ok)throw Error('IPA upload failed (HTTP '+upload.status+')');
  await api('confirm-ipa',{id:job.id,lease:job.lease});
}
async function build(job){
  const p=projects.get(job.project);
  let detail='Build gestartet',status='running',reporting=false;
  async function report(){
    if(reporting)return;
    reporting=true;
    try{await api('report',{id:job.id,lease:job.lease,status,detail})}
    catch(e){console.error('Report:',e.message)}
    finally{reporting=false}
  }
  const timer=setInterval(report,10000);
  try{
    if(job.kind==='setup'){
      await setupProject(job,async text=>{detail=text;await report()});
      status='done';detail='iOS-Projekt eingerichtet.';return;
    }
    if(!p)throw Error('Project not configured.');
    const cwd=fs.realpathSync(p.directory);
    if(p.managed){detail='Git-Commit wird synchronisiert';await report();await managedSync(p,job.git_sha);}
    else if(job.git_sha){detail='Git-Commit wird synchronisiert';await report();syncGit(job,p,cwd);}
    const started=Date.now();
    if(p.managed){detail='Xcode baut und exportiert die iOS-App';await report();await managedBuild(p);}
    else for(let i=0;i<p.commands.length;i++){
      detail='Schritt '+(i+1)+'/'+p.commands.length;
      await report();
      await command(p.commands[i],cwd);
    }
    if(p.ipa){
      if(job.git_sha&&fs.statSync(path.resolve(cwd,p.ipa)).mtimeMs<started-1000)throw Error('Build did not produce a fresh IPA.');
      detail='IPA wird in Bisqwitt Storage hochgeladen';
      await report();
      await publishIpa(job,p,cwd);
    }
    status='done';detail=p.ipa?'IPA bereit zur Installation.':'Alle konfigurierten Build-Schritte erfolgreich.';
  }catch(e){console.error(e.message);status='error';detail=job.kind==='setup'?String(e.message).slice(0,400):'Build fehlgeschlagen. Lokale Worker-Ausgabe pruefen.'}
  finally{clearInterval(timer);while(reporting)await delay(100);await report();}
}
console.log('Bisqwitt Mac Worker active, '+projects.size+' configured projects.');
for(;;){
  try{
    const {job}=await api('poll',{managedSetup:true,projects:[...projects.values()].map(({id,name,git,ipa,managed})=>({id,name,...(git?{git:{repo:git.repo,branch:git.branch},ipa:!!ipa,managed:!!managed}:{})}))});
    if(job)await build(job);
  }catch(e){console.error('Worker:',e.message)}
  await delay(5000);
}
}
if(process.argv[1]&&path.resolve(process.argv[1])===import.meta.filename)await main();
