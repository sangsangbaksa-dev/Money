// 별도 출력 폴더에만 쓴다. 현재 주소·운영 계정·기존 앱의 파일은 바꾸지 않는다.
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
import { packClient } from './pack.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const oldSite='suneungsiljeon.vercel.app';

function destination(url) {
  const site=new URL(url);
  if (site.protocol!=='https:' || site.port || site.origin+'/'!==site.href ||
      site.hostname===oldSite || !/^(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$/.test(site.hostname) ||
      /(^|\.)vercel\.app$/.test(site.hostname))throw Error('새 사이트의 HTTPS 기본 주소를 확인하세요.');
  const link=site.origin+'/2028.html?'+new URLSearchParams({range:'fourth',start:'08:40'});
  if (Buffer.byteLength(link)>84)throw Error('시간표 QR에 들어가도록 사이트 주소를 줄여 주세요.');
  return site.hostname;
}

// 새 호스팅에는 브라우저에 공개할 수 있는 키 형식만 허용한다. 비밀키는 읽거나 복사하지 않는다.
function publishable(value,project) {
  if(typeof value!=='string' || value.length>1024)return false;
  if(/^sb_publishable_[a-zA-Z0-9_-]{10,}$/.test(value))return true;
  if(!/^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(value))return false;
  try {
    const claims=JSON.parse(Buffer.from(value.split('.')[1],'base64url').toString('utf8'));
    return claims.role==='anon' && claims.ref===project;
  } catch { return false; }
}

export function netlifyPages({url,account,publicKey,local=false}) {
  const host=destination(url);
  let config={};
  if(!local) {
    const project=/^https:\/\/([a-z0-9]+)\.supabase\.co\/?$/.exec(account || '')?.[1];
    if(!project || !publishable(publicKey,project))throw Error('계정 서버와 공개용 키를 함께 확인하세요.');
    config={SUPABASE_URL:account.replace(/\/$/,''),SUPABASE_ANON_KEY:publicKey,CHECKOUT_URL:'',PORTAL_URL:'',PRICE_LABEL:''};
  }
  return (file,source)=>{
    if(file==='js/config.js') return 'export const CONFIG = '+JSON.stringify(config)+';\n';
    let result=source.replaceAll(oldSite,host);
    if(file==='privacy.html') result=result.replaceAll('Vercel(웹사이트 운영)','Netlify(웹사이트 운영)');
    if(file==='academy.html') result=result.replaceAll('Vercel이 맡으며','Netlify가 맡으며');
    return result;
  };
}

export async function buildSite(provider,output,env={}) {
  const source=path.join(root,'public');
  if (provider==='vercel')return packClient({source,output,version:'web'});
  if (provider==='preview')return packClient({source,output,version:'preview',
    transform:netlifyPages({url:'https://practice.invalid',local:true})});
  if (provider!=='netlify' || env.MD_NETLIFY_RELEASE!=='1' || env.CONTEXT!=='production') {
    throw Error('아직 공개할 준비가 되지 않았습니다. 로컬 확인에는 preview를 사용하세요.');
  }
  const transform=netlifyPages({url:env.URL,account:env.SUPABASE_URL,publicKey:env.SUPABASE_ANON_KEY});
  return packClient({source,output,version:'netlify',transform});
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [provider,dir]=process.argv.slice(2);
  try {
    if(!dir)throw Error();
    const stats=await buildSite(provider,path.resolve(dir),process.env);
    console.log('Client build OK',stats);
  } catch {
    console.error('앱을 묶지 못했습니다. 빌드 의존성, 새 출력 경로, 배포 대상과 공개 설정을 확인하세요.');
    process.exitCode=1;
  }
}
