import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {createGiteaClient,pushEvent,hookUrl} from '../gitea-api.mjs';
import {createMacBuilds} from '../mac-builds.mjs';

const repo='bisqwitt/mise',branch='main',sha='a'.repeat(40),secret='test-only-webhook-secret';
test('Gitea creates private initialized repositories and installs a signed push hook',async()=>{
  const requests=[];
  const repository={full_name:repo,default_branch:branch,private:true,permissions:{push:true}};
  const git=createGiteaClient({token:'test-only-token',fetchApi:async(url,options)=>{
    requests.push({url,options});
    const data=url.endsWith('/hooks')&&options.method==='GET'?[]:repository;
    return new Response(JSON.stringify(data),{status:200});
  }});
  assert.equal((await git.create('mise')).fullName,repo);
  assert.deepEqual(JSON.parse(requests[0].options.body),{name:'mise',private:true,auto_init:true,default_branch:'main'});
  await git.ensureHook(repo,secret);
  assert.equal(requests[2].options.method,'POST');
  assert.deepEqual(JSON.parse(requests[2].options.body).config,{url:hookUrl,content_type:'json',secret});
  await assert.rejects(()=>git.create('../bad'),{status:400});
});
test('Gitea webhook checks raw signature, event and branch',()=>{
  const raw=Buffer.from(JSON.stringify({repository:{full_name:repo},ref:'refs/heads/main',after:sha}));
  const sig=createHmac('sha256',secret).update(raw).digest('hex');
  assert.deepEqual(pushEvent(raw,sig,'push',secret),{repo,branch,sha});
  assert.throws(()=>pushEvent(raw,'0'.repeat(64),'push',secret),{status:401});
  assert.equal(pushEvent(raw,sig,'create',secret),null);
});
test('linked Mac project queues signed commits while offline, deduplicates and requires uploaded IPA',()=>{
  let now=100000;const db=new DatabaseSync(':memory:');const mac=createMacBuilds(db,()=>now);
  mac.pair();const projects=[{id:'mise',name:'Mise',git:{repo,branch},ipa:true}];
  mac.poll({projects});
  assert.throws(()=>mac.link(repo,'other','mise'),{status:409});
  mac.link(repo,branch,'mise');now+=100000;
  assert.equal(mac.state().online,false);
  assert.equal(mac.enqueueAutomatic({repo,branch:'other',sha}).ignored,true);
  const {id}=mac.enqueueAutomatic({repo,branch,sha});
  assert.equal(mac.enqueueAutomatic({repo,branch,sha}).id,id);
  const {job}=mac.poll({projects});assert.equal(job.git_sha,sha);
  assert.throws(()=>mac.report({id,lease:job.lease,status:'done'}),{status:409});
  mac.report({id,lease:job.lease,status:'error'});
  mac.unlink('mise');assert.equal(mac.enqueueAutomatic({repo,branch,sha:'b'.repeat(40)}).ignored,true);
  db.close();
});


