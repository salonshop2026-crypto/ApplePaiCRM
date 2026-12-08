import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const reset=html.match(/<script id="development-cache-reset">([\s\S]*?)<\/script>/)[1];
async function runReset(dev,controlled){
  const actions=[];
  const registration=path=>({active:{scriptURL:'http://localhost:3000'+path},unregister:async()=>actions.push('unregister:'+path)});
  const caches={keys:async()=>['applepai-shell-v12','unrelated-cache'],delete:async key=>actions.push('delete:'+key)};
  const window={caches,location:{reload:()=>actions.push('reload')}};
  vm.runInNewContext(reset.replaceAll('%DEV%',String(dev)),{window,caches,URL,console,navigator:{serviceWorker:{controller:controlled?{scriptURL:'http://localhost:3000'+(controlled==='other'?'/other-worker.js':'/sw.js')}:null,getRegistrations:async()=>[registration('/sw.js'),registration('/other-worker.js')]}}});
  await new Promise(resolve=>setImmediate(resolve));return actions;
}
assert.deepEqual(await runReset(true,true),['unregister:/sw.js','delete:applepai-shell-v12','reload']);
assert.deepEqual(await runReset(true,false),['unregister:/sw.js','delete:applepai-shell-v12']);
assert.deepEqual(await runReset(false,true),[]);
assert.deepEqual(await runReset(true,'other'),['unregister:/sw.js','delete:applepai-shell-v12']);
assert.ok(html.includes("'%PROD%' === 'true' && 'serviceWorker' in navigator"));
assert.ok(fs.readFileSync(new URL('../src/main.tsx',import.meta.url),'utf8').includes("import.meta.env.PROD && 'serviceWorker' in navigator"));
const handlers={};
vm.runInNewContext(fs.readFileSync(new URL('../public/sw.js',import.meta.url),'utf8'),{self:{addEventListener:(name,handler)=>handlers[name]=handler},URL});
for(const path of ['/@react-refresh','/@vite/client','/src/App.tsx','/node_modules/.vite/deps/react.js']){
  let intercepted=false;
  handlers.fetch({request:{method:'GET',url:'http://localhost:3000'+path},respondWith:()=>{intercepted=true;}});
  assert.equal(intercepted,false,'Worker must not intercept '+path);
}
console.log('Development refresh checks passed: stale-worker reset, scoped cache cleanup, production guard and 4 uncached development routes.');
