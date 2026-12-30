// 배포 옵션과 주소 교체 검사. 실제 계정·사이트·키를 쓰지 않는다.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { netlifyPages, buildSite } from '../hosting/build.mjs';

const source = f => readFile(new URL('../'+f,import.meta.url),'utf8');
const old='suneungsiljeon.vercel.app', host='trial.example.invalid';
const local=netlifyPages({url:'https://'+host,local:true});
for(const url of ['http://'+host,'https://'+old,'https://'+host+'/intro.html','https://'+host+'?scope=wrong',
  'https://example.invalid@'+host,'https://other.vercel.app','https://'+'x'.repeat(48)+'.invalid']) {
  assert.throws(()=>netlifyPages({url,local:true}));
}
const url='https://'+host, account='https://trial.supabase.co';
for (const publicKey of [undefined,'not-a-key','sb_'+'secret_'+'nope','eyJ.test.test']) {
  assert.throws(()=>netlifyPages({url,account,publicKey}));
}
const anonymous=role=>'eyJmb28iOjF9.'+Buffer.from(JSON.stringify({ref:'trial',role})).toString('base64url')+'.synthetic';
assert.throws(()=>netlifyPages({url,account,publicKey:anonymous('service_role')}));
assert.throws(()=>netlifyPages({url,account:'https://other.supabase.co',publicKey:anonymous('anon')}));
assert.equal(local('js/config.js','old browser configuration').trim(),'export const CONFIG = {};');
for(const key of [anonymous('anon'),['sb','publishable','placeholder-only'].join('_')]) {
  const transform=netlifyPages({url,account,publicKey:key});
  const js=transform('js/config.js','old browser configuration');
  assert.ok(!js.includes('old browser') && js.includes(key));
  const config=JSON.parse(js.slice(js.indexOf('{'),js.lastIndexOf('}')+1));
  assert.equal(config.CHECKOUT_URL,'');
  assert.equal(config.PORTAL_URL,'');
  assert.equal(config.PRICE_LABEL,'');
}
for (const name of ['index.html','intro.html','academy.html','2028.html','practice.html','paper-trial.html','privacy.html',
  'terms.html','js/lib/qr.js','js/lib/sharecard.js','js/core/origin-move.js','intro/plan.js','intro/plan-image.js',
  'intro/plan.css','intro/omr-sheet.js','sitemap.xml','robots.txt']) {
  const value=local(name,await source('public/'+name));
  assert.ok(!value.includes(old) && value.includes(host),name);
  if(['academy.html','privacy.html'].includes(name))assert.ok(value.includes('Netlify') && !value.includes('Vercel'));
}
await assert.rejects(buildSite('netlify','never-created',{}),/준비/);
await assert.rejects(buildSite('netlify','never-created',{MD_NETLIFY_RELEASE:'1',CONTEXT:'deploy-preview'}),/준비/);
const from=JSON.parse(await source('vercel.json'));
const wrapper=JSON.parse(await source('../markingday/vercel.json'));
for(const field of ['outputDirectory','headers','redirects'])assert.deepEqual(from[field],wrapper[field]);
assert.ok(wrapper.buildCommand.includes('node check-model.mjs') && wrapper.buildCommand.includes('hosting/build.mjs vercel public'));
const netlify=await source('netlify.toml');
for (const line of ['X-Frame-Options = "DENY"', 'X-Content-Type-Options = "nosniff"',
  'X-Robots-Tag = "noindex"','for = "/sw.js"','Cache-Control = "no-cache"','pretty_urls = false',
  'functions = "hosting/netlify/functions"','publish = "netlify-public"'])assert.ok(netlify.includes(line));
console.log('OK 두 배포 경로의 공개 링크, 계정 설정, 무료 운영, 헤더, 출시 대기 상태');
