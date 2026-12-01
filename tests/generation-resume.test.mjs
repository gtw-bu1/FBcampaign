import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('服裝比對逾時後沿用原海報，只對未完成的步驟再次呼叫 AI', async () => {
  const source = readFileSync(new URL('../src/main.jsx', import.meta.url), 'utf8');
  const fn = source.slice(source.indexOf('async function generate(){'), source.indexOf('async function regenerateOpenings'));
  const calls = [];
  let timeout = true;
  const ui = Object.fromEntries('setNotice setBusy setCopy setConcept setPosterDesign setDrafts setPreviousPosters setPosters setGeneratedKey setTab'.split(' ').map(key => [key, () => {}]));
  const scope = {...ui, key:'activity', a:{}, accessCode:'', remembered:true, size:'1200x1200', generationCheckpoint:{current:null},
    validateActivity:()=>'', normalizePosterDesign:()=>({}), assetRefs:async()=>[{role:'角色'}], referenceFor:async()=>'ref',
    Image:class {width=800; height=800; async decode(){}}, document:{createElement:()=>({getContext:()=>({drawImage(){}}),toDataURL:()=>'jpeg'})},
    callAi:async ({action}) => {
      calls.push(action);
      if(action === 'prepare-copy') return {copy:'文案',concept:'構圖'};
      if(action === 'render-size') return {posterDataUrl:'海報'};
      if(timeout) { timeout=false; throw Error('逾時'); }
      return {verified:true};
    }};
  const generate = Function(...Object.keys(scope), fn + ';return generate;')(...Object.values(scope));
  await generate();
  assert.deepEqual(calls,['prepare-copy','render-size','verify-outfit']);
  await generate();
  assert.deepEqual(calls.slice(3),['verify-outfit','render-size','verify-outfit']);
  assert.equal(scope.generationCheckpoint.current,null);
});
