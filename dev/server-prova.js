// Replica di AvviaTotoBar.cs per i test: stesse API, dati ESPN dai campioni registrati.
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto'),zlib=require('zlib');
const root=process.argv[2],data=process.argv[3],samples=process.argv[4],port=8765,TOKEN='codice-di-prova-123456';
let finals=false;const peers=new Set();fs.mkdirSync(data,{recursive:true});
const ver=()=>{try{return Number(fs.readFileSync(path.join(data,'stato.versione'),'utf8'))}catch{return 0}};
const map={'ita.1':{'20261219':'ita1-oggi.json','20261220':'ita1-20261220.json','20261214':'ita1-20261214.json'},'ita.2':{'20261220':'ita2-20261220.json'},'eng.1':{'20261220':'eng1-20261220.json'}};
function broadcast(from,obj){const pl=Buffer.from(JSON.stringify(obj));for(const p of peers)if(p!==from)p.write(frame(pl))}
function frame(pl){const h=pl.length<126?Buffer.from([129,pl.length]):pl.length<65536?Buffer.from([129,126,pl.length>>8,pl.length&255]):(()=>{const b=Buffer.alloc(10);b[0]=129;b[1]=127;b.writeBigUInt64BE(BigInt(pl.length),2);return b})();return Buffer.concat([h,pl])}
const srv=http.createServer((req,res)=>{const u=new URL(req.url,'http://x');const p=decodeURIComponent(u.pathname);
 const send=(s,t,b,h={})=>{res.writeHead(s,Object.assign({'Content-Type':t,'Cache-Control':'no-store'},h));res.end(b)};
 if(p==='/mock/final'){finals=u.searchParams.get('on')==='1';return send(200,'text/plain','ok')}
 if(p.startsWith('/api/')){const tok=req.headers['x-totobar-codice']||u.searchParams.get('t');const phone=!!tok;if(phone&&tok!==TOKEN)return send(403,'text/plain','no');const admin=!phone;
  if(p==='/api/session')return send(200,'application/json',JSON.stringify({admin,host:'192.0.2.2',port,...(admin?{token:TOKEN}:{}),version:ver()}));
  if(p==='/api/state'&&req.method==='GET'){const f=path.join(data,'stato.json');return send(200,'application/json',fs.existsSync(f)?fs.readFileSync(f):'null',{'X-Versione':String(ver())})}
  if(p==='/api/state'&&req.method==='POST'){if(!admin||req.headers['x-totobar']!=='1')return send(403,'text/plain','solo PC');let b=[];req.on('data',c=>b.push(c));req.on('end',()=>{const base=Number(req.headers['x-versione-base']);if(base!==ver())return send(409,'application/json',JSON.stringify({version:ver()}));const v=ver()+1;fs.writeFileSync(path.join(data,'stato.json'),Buffer.concat(b));fs.writeFileSync(path.join(data,'stato.versione'),String(v));send(200,'application/json',JSON.stringify({version:v}),{'X-Versione':String(v)});broadcast(null,{type:'state-changed',version:v})});return}
  if(p==='/api/sport'){const lg=u.searchParams.get('league'),d=u.searchParams.get('dates');const fn=map[lg]&&map[lg][d];let j={events:[]};if(fn)j=JSON.parse(fs.readFileSync(path.join(samples,fn),'utf8'));
   if(finals&&d==='20261220'){j.events.forEach((e,i)=>{const c=e.competitions[0];c.status.type={name:'STATUS_FULL_TIME',state:'post',completed:true,shortDetail:'FT'};c.competitors.forEach((x,k)=>x.score=String((i*(k+2)+k)%4))})}
   return send(200,'application/json',JSON.stringify(j),{'X-Dati':'online'})}
  return send(404,'text/plain','')}
 const f=path.join(root,p==='/'?'index.html':p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory())return send(404,'text/plain','');
 const ext=path.extname(f);send(200,{'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.ico':'image/x-icon'}[ext]||'application/octet-stream',fs.readFileSync(f))});
srv.on('upgrade',(req,sock)=>{const k=req.headers['sec-websocket-key'];const acc=crypto.createHash('sha1').update(k+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+acc+'\r\n\r\n');peers.add(sock);let buf=Buffer.alloc(0),msg=[];
 sock.on('data',d=>{buf=Buffer.concat([buf,d]);while(buf.length>=2){const buf0=buf[0],op=buf[0]&15,m=buf[1]&128;let len=buf[1]&127,o=2;if(len===126){if(buf.length<4)return;len=buf.readUInt16BE(2);o=4}else if(len===127){if(buf.length<10)return;len=Number(buf.readBigUInt64BE(2));o=10}const need=o+(m?4:0)+len;if(buf.length<need)return;let pl=buf.slice(o+(m?4:0),need);if(m){const mk=buf.slice(o,o+4);pl=Buffer.from(pl.map((b,i)=>b^mk[i%4]))}buf=buf.slice(need);if(op===8){sock.end();return}if(op===1)msg=[pl];else if(op===0&&msg.length)msg.push(pl);else continue;if(!(buf0&128))continue;const whole=Buffer.concat(msg);msg=[];for(const p of peers)if(p!==sock)p.write(frame(whole))}});
 sock.on('close',()=>peers.delete(sock));sock.on('error',()=>peers.delete(sock))});
srv.listen(port,'0.0.0.0',()=>console.log('up'));
