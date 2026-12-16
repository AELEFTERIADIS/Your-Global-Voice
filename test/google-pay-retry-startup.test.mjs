import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,symlink,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
test('Google Pay retry starts through both actual and symlinked worktree paths without accessing payment evidence',async t=>{
 const root=fileURLToPath(new URL('../',import.meta.url)),temp=await mkdtemp(join(tmpdir(),'ygv-google-startup-'));t.after(()=>rm(temp,{recursive:true,force:true}));const linked=join(temp,'linked-repository');await symlink(root,linked,'dir');
 for(const base of [root,linked]){
  // Invalid arguments must fail before any token, saved run, API, or Chrome access.
  const result=spawnSync(process.execPath,[resolve(base,'scripts/retry-google-pay.mjs'),'--invalid-startup-check'],{encoding:'utf8'});
  assert.equal(result.status,1);assert.match(result.stdout,/Resuming the isolated Google Pay sandbox retry/);assert.match(result.stderr,/Usage: retry-google-pay.mjs/);
 }
});
