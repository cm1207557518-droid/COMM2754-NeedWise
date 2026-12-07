import {test} from 'node:test';import assert from 'node:assert/strict';
import {predict,optimise,defaultPrefs,totals,choices} from '../docs/assets/engine.js';import {seedCategories,products} from '../docs/assets/data.js';
test('buy-by dates never round beyond the available stock or lead time',()=>{
  const category={...seedCategories[0],stock:1,daily:2,history:[]};
  assert.equal(predict(category,{...defaultPrefs,lead:0}).buyIn,0);
  assert.equal(predict({...category,stock:17},{...defaultPrefs,lead:3}).buyIn,5);
});
test('forecast uses stock, horizon, and exponential smoothing',()=>{const c={...seedCategories[0],stock:10,daily:2,history:[4]};const f=predict(c,{...defaultPrefs,horizon:10});assert.ok(Math.abs(f.rate-2.9)<1e-9);assert.equal(f.need,19);});
test('no purchase when inventory is sufficient',()=>{const c={...seedCategories[0],stock:10000};const [p]=optimise([c],products,defaultPrefs);assert.equal(p.choice.count,0);assert.equal(p.forecast.need,0);});
test('never exceeds budget or explicit product constraints',()=>{for(const budget of [0,100,500,1500,3500]){const p={...defaultPrefs,budget,fragranceFree:true};const plan=optimise(seedCategories,products,p);assert.ok(totals(plan).cost<=budget);assert.ok(plan.every(x=>!x.choice.product||x.choice.product.fragrance==='no'));}});
test('zero usage produces zero need',()=>{const c={...seedCategories[0],stock:0,daily:0,history:[]};assert.equal(predict(c,defaultPrefs).need,0);});
test('optimiser matches exhaustive search for small catalogue',()=>{const cats=seedCategories.slice(0,3);const p={...defaultPrefs,budget:1300};const groups=cats.map(c=>choices(predict(c,p),products,p));let best=-Infinity;for(const a of groups[0])for(const b of groups[1])for(const c of groups[2])if(a.cost+b.cost+c.cost<=p.budget)best=Math.max(best,a.score+b.score+c.score);const score=optimise(cats,products,p).reduce((s,x)=>s+x.choice.score,0);assert.ok(Math.abs(score-best)<1e-8);});
