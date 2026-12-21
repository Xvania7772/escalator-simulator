const {chromium}=require('playwright');const http=require('http'),fs=require('fs'),path=require('path');const d=process.argv[2];
const T={'.html':'text/html','.js':'text/javascript','.wasm':'application/wasm'};
const s=http.createServer((q,r)=>{const f=path.join(d,q.url.split('?')[0]);if(!fs.existsSync(f)){r.writeHead(404);return r.end()}r.writeHead(200,{'Content-Type':T[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r)}).listen(0,async()=>{
const b=await chromium.launch();const p=await b.newPage({viewport:{width:1280,height:720}});const t=Date.now();let ok;const done=new Promise(r=>ok=r);
p.on('console',m=>{console.log(m.type(),m.text().slice(0,200));if(m.text().includes('ANIM Death_A'))ok()});p.on('pageerror',e=>console.log('PAGEERR',e.message));
await p.goto(`http://localhost:${s.address().port}/index.html`);await Promise.race([done,new Promise(r=>setTimeout(r,50000))]);await p.waitForTimeout(6000);await p.screenshot({path:process.argv[3]});console.log('t',Date.now()-t);await b.close();s.close()})
