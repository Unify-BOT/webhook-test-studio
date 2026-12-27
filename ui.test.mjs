// CI専用。実サービスや認証済みブラウザに触れない、自己完結のローカル実画面試験。
import test from "node:test";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {createHmac} from "node:crypto";
import {mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawn,spawnSync} from "node:child_process";
import {once} from "node:events";
const src=new URL(".",import.meta.url),delay=ms=>new Promise(r=>setTimeout(r,ms));
const allowed={"/":"index.html","/index.html":"index.html","/style.css":"style.css","/app.mjs":"app.mjs","/core.mjs":"core.mjs","/favicon.svg":"favicon.svg"};
const mime={"index.html":"text/html;charset=utf-8","style.css":"text/css;charset=utf-8","app.mjs":"text/javascript;charset=utf-8","core.mjs":"text/javascript;charset=utf-8","favicon.svg":"image/svg+xml"};
async function until(fn,limit=6000){const stop=Date.now()+limit;while(Date.now()<stop){try{const r=await fn();if(r)return r;}catch{}await delay(70);}throw new Error("ブラウザ試験が時間内に完了しませんでした");}
test("実Chromium: 1280・390・320px、メッセージ・署名・模擬応答", {timeout:90000},async()=>{
 const chrome=process.env.CHROME_BIN||["google-chrome","google-chrome-stable","chromium"].find(x=>spawnSync(x,["--version"],{stdio:"ignore"}).status===0);
 assert.ok(chrome,"Chrome/Chromiumが必要です（CIには事前導入済み）");
 const temp=await mkdtemp(join(tmpdir(),"webhook-ui-"));let proc,ws,server;const requests=[],errors=[];
 try{
  server=createServer(async(req,res)=>{try{const name=allowed[new URL(req.url,"http://localhost").pathname];if(!name){res.writeHead(404).end();return;}const b=await readFile(new URL(name,src));res.writeHead(200,{"Content-Type":mime[name],"Cache-Control":"no-store"}).end(b);}catch{res.writeHead(500).end();}});
  server.listen(0,"127.0.0.1");await once(server,"listening");const origin="http://127.0.0.1:"+server.address().port;
  proc=spawn(chrome,["--headless=new","--remote-debugging-port=0","--remote-debugging-address=127.0.0.1","--user-data-dir="+join(temp,"profile"),"--disable-extensions","--disable-background-networking","--disable-component-update","--no-first-run","--no-default-browser-check","--disable-gpu","about:blank"],{stdio:["ignore","ignore","ignore"]});
  const port=await until(async()=>{const x=await readFile(join(temp,"profile","DevToolsActivePort"),"utf8");return Number(x.split("\n")[0]);},15000);
  const page=await until(async()=>{const list=await(await fetch("http://127.0.0.1:"+port+"/json/list")).json();return list.find(x=>x.type==="page");});
  ws=new WebSocket(page.webSocketDebuggerUrl);
  await Promise.race([once(ws,"open"),delay(5000).then(()=>{throw new Error("CDP接続失敗");})]);
  let id=0;const calls=new Map();
  ws.addEventListener("message",e=>{const m=JSON.parse(e.data);
    if(m.id&&calls.has(m.id)){const {resolve,reject,timer}=calls.get(m.id);clearTimeout(timer);calls.delete(m.id);m.error?reject(new Error("ブラウザコマンド失敗："+m.error.message)):resolve(m.result);}
    if(m.method==="Network.requestWillBeSent")requests.push(m.params.request.url);
    if(m.method==="Runtime.exceptionThrown")errors.push(m.params.exceptionDetails.text||"JS例外");
  });
  const cdp=(method,params={})=>new Promise((resolve,reject)=>{const n=++id,timer=setTimeout(()=>{calls.delete(n);reject(new Error("CDP応答なし："+method));},8000);calls.set(n,{resolve,reject,timer});ws.send(JSON.stringify({id:n,method,params}));});
  const run=async expression=>{const r=await cdp("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error("画面試験スクリプト例外");return r.result.value;};
  await cdp("Page.enable");await cdp("Runtime.enable");await cdp("Network.enable");
  for(const width of [1280,390,320]){
    await cdp("Emulation.setDeviceMetricsOverride",{width,height:900,deviceScaleFactor:1,mobile:width<500});
    await cdp("Page.navigate",{url:origin+"/"});
    await until(()=>run("document.readyState==='complete' && !!document.querySelector('#preview .rich-card')"));
    assert.equal(await run("innerWidth"),width);assert.ok(await run("document.documentElement.scrollWidth<=innerWidth+1"),"横スクロール：メッセージ "+width);
    assert.ok(await run("document.querySelector('#validationBadge').textContent==='形式OK'"));
    for(const target of ["preview-card","output-card","editor-start"]){
      await run("document.querySelector('.jump-nav a[href=\"#"+target+"\"]').click();true");
      await until(()=>run("location.hash==='#"+target+"'"));
    }
    assert.ok(await run("document.querySelector('.jump-nav').getBoundingClientRect().width<=innerWidth"));

    const p=await run("JSON.parse(document.querySelector('#outputJson').value)");assert.deepEqual(p.allowed_mentions.parse,[]);
    await run(`(()=>{const i=document.getElementById('importJson');i.value=JSON.stringify({content:'@everyone <literal> <img src="https://example.invalid/nonfetch.png">',embeds:[{title:'架空',image:{url:'https://example.invalid/placeholder.png'}}],allowed_mentions:{parse:['everyone']}});document.getElementById('importBtn').click();return true})()`);
    assert.ok(await run("document.querySelector('#preview').textContent.includes('<img src=') && document.querySelector('#preview img')===null"));
    assert.ok(await run("JSON.parse(document.querySelector('#outputJson').value).allowed_mentions.parse.length===0"));
    assert.ok(await run("document.querySelector('#preview .image-placeholder').textContent.includes('読込なし')"));
    await run("document.getElementById('addEmbed').click();true");assert.ok(await run("document.getElementById('copyJson').disabled"));
    await run("document.getElementById('loadSample').click();document.getElementById('tab-signature').click();true");
    assert.ok(await run("document.documentElement.scrollWidth<=innerWidth+1"),"横スクロール：署名 "+width);
    await run("document.getElementById('sigSample').click();true");await until(()=>run("!!document.getElementById('secret').value && !!document.getElementById('sigHeader').value"));
    await run("document.getElementById('verifyBtn').click();true");await until(()=>run("document.getElementById('signatureResult').classList.contains('success')"));
    assert.ok(await run("document.getElementById('secret').value===''"));
    if(width===390){
      // 原文ファイルは架空のUTF-8 CRLFデータ。実ユーザーのファイルを使わない。
      const raw=Buffer.from('{"sample":"日本語"}\r\n'),path=join(temp,"raw.txt"),key="CI-SYNTHETIC";
      await writeFile(path,raw);const header=createHmac("sha256",key).update(raw).digest("hex");
      await run("document.getElementById('clearSignature').click();true");
      const root=await cdp("DOM.getDocument"),node=await cdp("DOM.querySelector",{nodeId:root.root.nodeId,selector:"#sigFile"});
      await cdp("DOM.setFileInputFiles",{nodeId:node.nodeId,files:[path]});
      await until(()=>run("document.getElementById('sigBody').readOnly"));
      await run(`(()=>{document.getElementById('secret').value=${JSON.stringify(key)};document.getElementById('sigHeader').value='sha256='+${JSON.stringify(header)};document.getElementById('verifyBtn').click();return true})()`);
      await until(()=>run("document.getElementById('signatureResult').classList.contains('success')"));
      assert.ok(await run("document.getElementById('bodyInfo').textContent.includes('バイト保持')"));
    }
    await run("document.getElementById('tab-mock').click();document.getElementById('mockStatus').value='429';document.getElementById('runMock').click();true");
    assert.ok(await run("document.documentElement.scrollWidth<=innerWidth+1"),"横スクロール：模擬 "+width);
    assert.ok(await run("document.getElementById('mockResponse').textContent.includes('Retry-After: 5') && document.querySelectorAll('#history .history-row').length===1"));
    await run("document.getElementById('clearHistory').click();true");assert.ok(await run("document.querySelectorAll('#history .history-row').length===0"));
  }
  assert.equal(errors.length,0,"画面のJavaScript例外");
  assert.ok(requests.every(u=>u.startsWith(origin+"/")||u.startsWith("blob:")||u==="about:blank"),"外部URLへのリクエストが発生しました");
 }finally{if(ws)ws.close();if(proc&&!proc.killed){proc.kill();await Promise.race([once(proc,"exit").catch(()=>{}),delay(2000)]);}if(server)await new Promise(r=>server.close(r));await rm(temp,{recursive:true,force:true}).catch(()=>{});}
});
