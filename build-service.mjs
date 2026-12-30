import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {createMacBuilds} from './mac-builds.mjs';
import {createMacDeploy} from './mac-deploy.mjs';
import {createGiteaClient,pushEvent} from './gitea-api.mjs';
import {requireValue as check} from './validation.mjs';

async function read(req,maxSize=300000){
  check(req.headers['content-type']?.split(';')[0]==='application/json','JSON erwartet.',415);
  const parts=[];let size=0;
  for await(const b of req){size+=b.length;check(size<=maxSize,'Zu gross.',413);parts.push(b)}
  try{const value=JSON.parse(Buffer.concat(parts));if(value&&typeof value==='object'&&!Array.isArray(value))return value}catch{}
  check(false,'Ungültige Anfrage.');
}

export function createBuildService({directory,gitToken,storageToken,internalToken,migrationToken,fetchApi=fetch,hookSecret}={}){
  if(directory)fs.mkdirSync(directory,{recursive:true,mode:0o700});
  const db=new DatabaseSync(directory?path.join(directory,'builds.sqlite'):':memory:');
  const mac=createMacBuilds(db);
  const macDeploy=createMacDeploy({secret:storageToken,fetchApi});
  const gitea=gitToken?createGiteaClient({token:gitToken,fetchApi}):null;
  db.exec('CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL)');
  db.prepare("INSERT OR IGNORE INTO settings VALUES('hook',?)").run(randomBytes(32).toString('hex'));
  const giteaWebhookSecret=hookSecret||db.prepare("SELECT value FROM settings WHERE key='hook'").get().value;
  let cached,expires=0,pending;
  async function projects(){
    if(!gitea)return [];
    if(cached&&Date.now()<expires)return cached;
    pending??=gitea.repositories().then(rows=>{
      cached=rows.filter(r=>!r.archived&&r.canPush!==false).map(r=>({project_id:r.fullName,full_name:r.fullName,branch:r.branch}));
      expires=Date.now()+60000;
      return cached;
    }).finally(()=>{pending=null});
    return pending;
  }
  async function project(id){
    check(typeof id==='string'&&id.length<=201,'Git-Projekt erforderlich.');
    const p=(await projects()).find(p=>p.project_id===id);
    check(p,'Git-Projekt fehlt.',404);
    return p;
  }
  async function setup(repo,branch,scheme,container){
    check(gitea&&macDeploy,'Git/IPA-Verteilung nicht konfiguriert.',503);
    mac.validateSetup(repo,branch,scheme,container);
    await gitea.ensureHook(repo,giteaWebhookSecret);
    return mac.enqueueSetup(repo,branch,scheme,container);
  }
  async function handle(req,res,reply,owner,origin){
    const url=new URL(req.url,origin).pathname,post=req.method==='POST';
      if(post&&url==='/gitea/webhook'){
        check(giteaWebhookSecret,'Webhook nicht konfiguriert.',503);
        const parts=[];let size=0;for await(const chunk of req){size+=chunk.length;check(size<=2000000,'Webhook zu gross.',413);parts.push(chunk)}
        const event=pushEvent(Buffer.concat(parts),req.headers['x-gitea-signature'],req.headers['x-gitea-event'],giteaWebhookSecret);
        return reply(event?mac.enqueueAutomatic(event):{ignored:true});
      }
      if(!post&&(url.startsWith('/mac-install/')||url.startsWith('/mac-manifest/'))){
        check(macDeploy,'IPA-Verteilung nicht konfiguriert.',503);
        const token=url.split('/').at(-1),id=macDeploy.verify(token),a=mac.artifact(id);
        if(url.startsWith('/mac-install/')){
          res.setHeader('Content-Type','text/html; charset=utf-8');
          return res.end(macDeploy.page(token,a));
        }
        const manifest=await macDeploy.manifest(id,a);
        res.setHeader('Content-Type','application/xml; charset=utf-8');
        return res.end(manifest);
      }
      if(url.startsWith('/mac-worker/')){
        mac.authenticate(req.headers.authorization);
        check(post,'Methode nicht erlaubt.',405);
        const body=await read(req);
        mac.authenticate(req.headers.authorization);
        if(url==='/mac-worker/poll')return reply(mac.poll(body));
        if(url==='/mac-worker/report')return reply(mac.report(body));
        if(url==='/mac-worker/prepare-ipa'){
          check(macDeploy,'IPA-Verteilung nicht konfiguriert.',503);
          const a=mac.prepareArtifact(body);
          return reply(await macDeploy.prepare(body.id,a.size));
        }
        if(url==='/mac-worker/confirm-ipa'){
          check(macDeploy,'IPA-Verteilung nicht konfiguriert.',503);
          const a=mac.pendingArtifact(body);
          await macDeploy.confirm(body.id,a.size);
          mac.authenticate(req.headers.authorization);
          mac.confirmArtifact(body);
          return reply({ok:true});
        }
        check(false,'Unbekannter Pfad.',404);
      }
    if(post&&url==='/internal/builds/import'){
      const auth=req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
      check(auth&&/^[a-f0-9]{64}$/.test(migrationToken)&&migrationToken!==internalToken&&timingSafeEqual(Buffer.from(auth),Buffer.from(migrationToken)),'Nicht autorisiert.',401);
      const snapshot=await read(req,32*1024*1024);
      const tables=['mac_build_worker','mac_build_jobs','mac_build_links'];
      check(tables.every(t=>Array.isArray(snapshot[t]))&&!snapshot.mac_build_jobs.some(j=>j.status==='running'),'Ungültige oder aktive Builds.',409);
      db.exec('BEGIN IMMEDIATE');
      try{
        check(!db.prepare("SELECT 1 FROM settings WHERE key='imported'").get(),'Bereits importiert.',409);
        for(const table of tables){
          check(!db.prepare('SELECT 1 FROM '+table+' LIMIT 1').get(),'Die Build-Datenbank ist nicht leer.',409);
          const columns=db.prepare('PRAGMA table_info('+table+')').all().map(c=>c.name);
          const insert=db.prepare('INSERT INTO '+table+' ('+columns.join(',')+') VALUES ('+columns.map(()=>'?').join(',')+')');
          for(const row of snapshot[table])insert.run(...columns.map(c=>row[c]));
        }
        db.exec("INSERT INTO settings VALUES('imported','1'); COMMIT");
      }catch(e){db.exec('ROLLBACK');throw e}
      return reply({ok:true});
    }
    if(url.startsWith('/internal/builds/')){
      const auth=req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
      check(post&&auth&&/^[a-f0-9]{64}$/.test(internalToken)&&timingSafeEqual(Buffer.from(auth),Buffer.from(internalToken)),'Nicht autorisiert.',401);
      const b=await read(req);
      if(url==='/internal/builds/status')return reply(mac.statusFor(b.repo,b.sha));
      if(url==='/internal/builds/push')return reply(mac.enqueueAutomatic(b));
      if(url==='/internal/builds/setup'){
        check(gitea,'Git fehlt.',503);
        const info=await gitea.repository(b.repo);
        check(info.fullName===b.repo&&info.branch===b.branch&&!info.archived&&info.canPush!==false,'Git-Projekt stimmt nicht überein.',409);
        expires=0;
        return reply(await setup(b.repo,b.branch,b.scheme,b.container),202);
      }
      check(false,'Unbekannter Pfad.',404);
    }
    check(owner!==undefined,'Anmeldung erforderlich.',401);
    check(owner,'Nur der Owner darf Builds verwalten.',403);
    if(post)check(req.headers.origin===origin,'Ungültige Herkunft.',403);
    if(post&&url==='/mac-builds/hooks'){
      await read(req);
      check(gitea,'Git fehlt.',503);
      const repos=db.prepare("SELECT repo FROM mac_build_links UNION SELECT git_repo AS repo FROM mac_build_jobs WHERE kind='setup' AND status IN ('queued','running')").all();
      for(const {repo} of repos)await gitea.ensureHook(repo,giteaWebhookSecret);
      return reply({count:repos.length});
    }
    if(!post&&url==='/mac-builds/state'){
      let gitProjects=[],gitError='';
      try{gitProjects=await projects()}catch{gitError='Git ist vorübergehend nicht erreichbar.'}
      return reply({...mac.state(),distributionEnabled:!!macDeploy,gitEnabled:!!gitea&&!gitError,gitProjects,gitError});
    }
      if(post&&url==='/mac-builds/setup'){
        const b=await read(req);check(gitea&&giteaWebhookSecret&&macDeploy,'Git/IPA-Verteilung nicht konfiguriert.',503);
        check(b.confirm===true,'Ausfuehrung des Repository-Codes bestaetigen.',400);
        const p=await project(b.project);
        return reply(await setup(p.full_name,p.branch,b.scheme,b.container),202);
      }
      if(post&&url==='/mac-builds/link'){const b=await read(req);check(gitea&&giteaWebhookSecret,'Git Webhook nicht konfiguriert.',503);const p=await project(b.project);mac.validateLink(p.full_name,p.branch,b.macProject);await gitea.ensureHook(p.full_name,giteaWebhookSecret);return reply(mac.link(p.full_name,p.branch,b.macProject));}
      if(post&&url==='/mac-builds/unlink'){const b=await read(req);return reply(mac.unlink(b.macProject));}
      if(post&&url==='/mac-builds/pair'){await read(req);return reply(mac.pair(),201)}
      if(post&&url==='/mac-builds/install'){
        check(macDeploy,'IPA-Verteilung nicht konfiguriert.',503);
        const b=await read(req);mac.artifact(b.id);return reply(macDeploy.issue(b.id));
      }
      if(post&&url==='/mac-builds/start'){const b=await read(req);return reply(mac.enqueue(b.project),202)}
    check(false,'Unbekannter Pfad.',404);
  }
  return {handle,close:()=>db.close()};
}
