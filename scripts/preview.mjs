import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const root=process.env.MANKA_TEST_ASSETS ? pathToFileURL(process.env.MANKA_TEST_ASSETS+'/') : new URL('../app/src/main/assets/',import.meta.url);
const types={html:'text/html',css:'text/css',js:'text/javascript',svg:'image/svg+xml',txt:'text/plain'};
export function preview(port=0) {
  const server=http.createServer(async(req,res)=>{
    // The Android release uses a fixed native request. Give localhost the same
    // data during development without enabling external WebView connections.
    if(req.method==='GET' && req.url==='/rates.json'){
      try {
        const data=await fetch('https://api.exchangerate.fun/latest',{
          signal:AbortSignal.timeout(12000),redirect:'error',headers:{Accept:'application/json'},
        });
        if(!data.ok)throw new Error();
        const body=await data.text();
        if(Buffer.byteLength(body)>65536)throw new Error();
        res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
        res.end(body);
      }catch{res.writeHead(502);res.end();}
      return;
    }
    const path=req.url==='/'?'/index.html':req.url.split('?')[0];
    try {
      if(!/^\/[a-z0-9_/-]+\.(css|js|html|svg|txt)$/i.test(path))throw new Error();
      const content=await readFile(new URL(path.slice(1),root));
      res.writeHead(200,{'Content-Type':types[path.split('.').pop()]+'; charset=UTF-8','Cache-Control':'no-store'});
      res.end(path==='/index.html' ? content.toString().replace("connect-src 'none'","connect-src 'self'") : content);
    }catch{res.writeHead(404);res.end();}
  });
  return new Promise(resolve=>server.listen(port,'127.0.0.1',()=>resolve({server,url:'http://127.0.0.1:'+server.address().port})));
}
if(import.meta.url===pathToFileURL(process.argv[1]).href){
  const {url}=await preview(Number(process.argv[2]||4173));
  console.log(url);
}
