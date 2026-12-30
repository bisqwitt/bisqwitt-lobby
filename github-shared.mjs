import path from 'node:path';
export function repositoryName(value){
  if(typeof value!=='string'||!/^([A-Za-z0-9][A-Za-z0-9-]{0,99})\/([A-Za-z0-9_.-]{1,100})$/.test(value))
    throw Error('GitHub Repository ungueltig.');
  const [owner,repo]=value.split('/');
  if(repo==='.'||repo==='..'||repo.toLowerCase()==='.git')throw Error('GitHub Repository ungueltig.');
  return owner+'/'+repo;
}
export function repositoryBranch(value){
  if(typeof value!=='string'||value.length>200||!(/^[A-Za-z0-9_][A-Za-z0-9_.\/-]*$/.test(value))||
      value.includes('..')||value.includes('//')||value.endsWith('/')||value.endsWith('.')||
      value.split('/').some(part=>part.startsWith('.')||part.endsWith('.lock')))
    throw Error('GitHub Branch wird nicht unterstuetzt.');
  return value;
}
export function repositoryFolder(repo,root='/data/projects/github',paths=path.posix){
  return paths.join(root,...repositoryName(repo).toLowerCase().split('/'));
}
export const providerRoot=provider=>provider==='gitea'?'/data/projects/gitea':'/data/projects/github';
export const gitTaskKinds=new Set(['github-import','github-review','github-pull','github-push']);
