// One HTML response per launch. The phone needs neither ESM loading nor secondary
// WebView requests to draw the first frame, open dialogs, or restore old backups.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const web=path.join(root,'web');
const out=path.join(root,'app/src/main/assets/index.html');
const read=file=>readFileSync(file,'utf8').replace(/\r\n?/g,'\n');
const source=name=>read(path.join(web,name));
const bytes64=value=>Buffer.from(value).toString('base64');
const svg=name=>'data:image/svg+xml;base64,'+bytes64(source(name));

const files=readdirSync(web,{recursive:true,withFileTypes:true})
  .filter(e=>e.isFile()).map(e=>path.relative(web,path.join(e.parentPath,e.name)).replaceAll('\\','/')).sort();
const hash=createHash('sha256').update(read(fileURLToPath(import.meta.url)));
for(const name of files)hash.update('\0'+name+'\0'+source(name));
const stamp='<!-- manka-source '+hash.digest('hex')+' -->';
const digest=script=>createHash('sha256').update(script).digest('base64');
function verify(page) {
  const tags=[...page.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  return page.endsWith(stamp+'\n') && tags.length===1 &&
    page.includes("'sha256-"+digest(tags[0][1])+"'") && !/<script\s+[^>]*src=/.test(page) &&
    !page.includes('./data:image/') && !page.includes('wallet.svg') && !page.includes('globe.svg');
}
if(existsSync(out) && verify(read(out)) && !process.argv.includes('--force')){
  console.log('Packaged WebView assets are up to date.');
} else {
  const {buildSync}=await import('esbuild').catch(()=>{
    throw new Error('Web sources changed. Run npm install before rebuilding the WebView bundle.');
  });
  const result=buildSync({
    entryPoints:[path.join(web,'app.js')],target:'chrome58',format:'iife',
    write:false,bundle:true,platform:'browser',treeShaking:true,metafile:true,charset:'utf8',
    minifySyntax:true,minifyWhitespace:false,legalComments:'none',loader:{'.txt':'text'},
  });
  if(result.outputFiles.length!==1 || Object.values(result.metafile.outputs).some(o=>o.imports.length)) {
    throw new Error('Unexpected runtime dependency in the WebView bundle');
  }
  const script=`try {
${result.outputFiles[0].text}
} catch (error) {
  var stage = document.documentElement.getAttribute('data-boot') || 'script';
  var message = stage === 'read' ? '本机数据暂时无法读取。请解锁设备后重试。' : '界面初始化遇到问题，未修改卡包数据。';
  document.getElementById('tabs').hidden=true;
  document.getElementById('view').innerHTML='<div class="surface fatal"><h2>暂时无法打开漫卡</h2><p></p><button class="primary">重新打开</button></div>';
  document.querySelector('.fatal p').textContent=message+' ('+stage+')';
  document.querySelector('.fatal button').onclick=function(){ location.reload(); };
  document.documentElement.setAttribute('data-boot','error');
  console.error('Manka startup failed',stage,error.name);
}`.replaceAll('wallet.svg',svg('wallet.svg')).replace(/\r\n?/g,'\n');
  const css=source('app.css').replaceAll('globe.svg',svg('globe.svg'))+'\n'+source('flags/flags.css');
  const html=source('index.html')
    .replace('/* APP_CSS */',()=>css)
    .replace('/* APP_JS */',()=>script)
    .replace('__DIGEST__',()=>digest(script))+stamp+'\n';
  if(!verify(html))throw new Error('Invalid packaged HTML or script hash');
  mkdirSync(path.dirname(out),{recursive:true});
  writeFileSync(out,html);
  console.log('Bundled '+Object.keys(result.metafile.inputs).length+' modules into '+Buffer.byteLength(html)+' bytes.');
}
