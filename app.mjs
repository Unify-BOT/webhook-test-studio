import {LIMITS,StudioError,emptyDraft,emptyEmbed,syntheticDraft,importDraft,validateDraft,makePayload,validTimestamp,validHttps,byteLength,simulate,verifySignature,sampleSignature} from "./core.mjs";
const $=id=>document.getElementById(id), make=(tag,cls="",text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=String(text);return e;};
const fmt=n=>Number(n).toLocaleString("ja-JP"),size=n=>n<1024?fmt(n)+" B":(n/1024).toFixed(1)+" KiB";
let draft=syntheticDraft(),selectedEmbed=0,activePanel="compose",checked=null,json="",history=[],fileRaw=null,sigEpoch=0,verifyBusy=false;
function notice(el,text,kind=""){el.textContent=text;el.className="small-status"+(kind?" "+kind:"");}
function safeMsg(e,fallback){return e instanceof StudioError?e.message:fallback;}
function setPanel(name){
  if(!["compose","signature","mock"].includes(name))return;
  if(activePanel==="signature"&&name!=="signature"){sigEpoch++;$("secret").value="";verifyBusy=false;$("verifyBtn").disabled=false;}
  activePanel=name;
  for(const p of ["compose","signature","mock"]){$(p).hidden=p!==name;const button=$("tab-"+p);button.classList.toggle("active",p===name);button.setAttribute("aria-pressed",String(p===name));}
  if(name==="mock")refreshMockPayload();
}
for(const p of ["compose","signature","mock"])$("tab-"+p).addEventListener("click",()=>setPanel(p));
$("backCompose").addEventListener("click",()=>setPanel("compose"));
function button(text,cls,action,disabled=false){const b=make("button","button "+cls,text);b.type="button";b.disabled=disabled;b.addEventListener("click",action);return b;}
function field(label,value,onChange,{rows=0,max=4096,placeholder="",type="text",note=""}={}){
  const l=make("label","block-label",label);
  if(note)l.append(make("span","",note));
  const e=make(rows?"textarea":"input");if(rows)e.rows=rows;else e.type=type;
  e.value=value;e.maxLength=max;e.placeholder=placeholder;e.spellcheck=false;e.autocomplete="off";if(type==="url")e.inputMode="url";
  e.addEventListener("input",()=>{onChange(e.value);refresh();});l.append(e);return [l,e];
}
function pair(...elements){const group=make("div","form-grid");group.append(...elements);return group;}
function renderDraft(){
  $("username").value=draft.username;$("avatar").value=draft.avatar_url;$("content").value=draft.content;
  renderEmbedEditor();refresh();
}
$("username").addEventListener("input",e=>{draft.username=e.target.value;refresh();});
$("avatar").addEventListener("input",e=>{draft.avatar_url=e.target.value;refresh();});
$("content").addEventListener("input",e=>{draft.content=e.target.value;refresh();});
$("loadSample").addEventListener("click",()=>{draft=syntheticDraft();selectedEmbed=0;renderDraft();notice($("importStatus"),"架空サンプルに置き換えました。");});
$("clearDraft").addEventListener("click",()=>{draft=emptyDraft();selectedEmbed=0;renderDraft();notice($("importStatus"),"メッセージを初期化しました。");});
$("addEmbed").addEventListener("click",()=>{if(draft.embeds.length>=LIMITS.embeds)return;draft.embeds.push(emptyEmbed());selectedEmbed=draft.embeds.length-1;renderEmbedEditor();refresh();});
function renderEmbedEditor(){
  const tabs=$("embedTabs"),root=$("embedEditor");tabs.replaceChildren();root.replaceChildren();
  $("addEmbed").disabled=draft.embeds.length>=LIMITS.embeds;
  if(!draft.embeds.length){root.append(make("div","empty","Embedがありません。「＋ 追加」で作成できます。"));return;}
  selectedEmbed=Math.min(selectedEmbed,draft.embeds.length-1);
  draft.embeds.forEach((_,i)=>{const b=make("button","embed-tab"+(selectedEmbed===i?" active":""),"Embed "+(i+1));b.type="button";b.setAttribute("aria-pressed",String(selectedEmbed===i));b.addEventListener("click",()=>{selectedEmbed=i;renderEmbedEditor();});tabs.append(b);});
  const e=draft.embeds[selectedEmbed],header=make("div","editor-subhead"),right=make("div","button-row");
  right.append(button("複製","ghost tiny",()=>{if(draft.embeds.length>=LIMITS.embeds)return;draft.embeds.splice(selectedEmbed+1,0,structuredClone(e));selectedEmbed++;renderEmbedEditor();refresh();},draft.embeds.length>=LIMITS.embeds),
    button("削除","danger tiny",()=>{draft.embeds.splice(selectedEmbed,1);selectedEmbed=Math.max(0,selectedEmbed-1);renderEmbedEditor();refresh();}));
  header.append(make("strong","","Embed "+(selectedEmbed+1)+" を編集"),right);root.append(header);
  const title=field("タイトル",e.title,v=>e.title=v,{max:1024,placeholder:"例：稼働状況のお知らせ"})[0];
  const description=field("説明",e.description,v=>e.description=v,{rows:4,max:12000,placeholder:"詳細を入力"})[0];
  const link=field("タイトルのリンクURL",e.url,v=>e.url=v,{max:4096,placeholder:"https://...",note:"任意"})[0];
  const colorText=field("色（#RRGGBB）",e.color,v=>{e.color=v;if(/^#[0-9a-f]{6}$/i.test(v))colorPicker.value=v;},{max:7,placeholder:"#0f766e",note:"空欄は指定なし"});
  const colorLabel=make("label","block-label","カラーピッカー"),colorPicker=make("input");colorPicker.type="color";colorPicker.value=/^#[0-9a-f]{6}$/i.test(e.color)?e.color:"#0f766e";colorPicker.addEventListener("input",()=>{e.color=colorPicker.value;colorText[1].value=e.color;refresh();});colorLabel.append(colorPicker);
  root.append(title,description,link,pair(colorText[0],colorLabel));
  const details=make("details"),summary=make("summary","","著者・画像・フッター・時刻");details.append(summary);
  const extra=make("div");
  extra.append(pair(field("著者名",e.author.name,v=>e.author.name=v,{max:1024})[0],field("著者リンクURL",e.author.url,v=>e.author.url=v,{max:4096,placeholder:"https://..."})[0]),
    field("著者アイコンURL",e.author.icon_url,v=>e.author.icon_url=v,{max:4096,placeholder:"https://...",note:"未読込"})[0],
    pair(field("サムネイルURL",e.thumbnail.url,v=>e.thumbnail.url=v,{max:4096,note:"未読込",placeholder:"https://..."})[0],field("画像URL",e.image.url,v=>e.image.url=v,{max:4096,note:"未読込",placeholder:"https://..."})[0]),
    pair(field("フッター文字",e.footer.text,v=>e.footer.text=v,{max:4096})[0],field("フッターアイコンURL",e.footer.icon_url,v=>e.footer.icon_url=v,{max:4096,placeholder:"https://...",note:"未読込"})[0]));
  const stamp=field("タイムスタンプ（ISO 8601）",e.timestamp,v=>e.timestamp=v,{max:64,placeholder:"2026-12-27T09:00:00Z",note:"任意"});
  const timeActions=make("div","button-row");timeActions.append(button("現在時刻","ghost tiny",()=>{e.timestamp=new Date().toISOString();stamp[1].value=e.timestamp;refresh();}),button("時刻を消去","ghost tiny",()=>{e.timestamp="";stamp[1].value="";refresh();}));
  extra.append(stamp[0],timeActions);details.append(extra);root.append(details);
  if(e.author.name||e.author.url||e.author.icon_url||e.footer.text||e.footer.icon_url||e.thumbnail.url||e.image.url||e.timestamp)details.open=true;
  const fieldsHeader=make("div","editor-subhead");fieldsHeader.append(make("strong","","フィールド "+e.fields.length+" / 25"),button("＋ フィールド","ghost tiny",()=>{if(e.fields.length>=LIMITS.fields)return;e.fields.push({name:"",value:"",inline:false});renderEmbedEditor();refresh();},e.fields.length>=LIMITS.fields));root.append(fieldsHeader);
  const list=make("div","fields");
  if(!e.fields.length)list.append(make("div","empty","必要に応じて項目を追加できます。"));
  e.fields.forEach((f,i)=>{const box=make("div","field-box"),head=make("div","field-head");
    head.append(make("strong","","項目 "+(i+1)),button("削除","danger tiny",()=>{e.fields.splice(i,1);renderEmbedEditor();refresh();}));
    const name=field("名前",f.name,v=>f.name=v,{max:1024,placeholder:"例：稼働状況"})[0];
    const value=field("値",f.value,v=>f.value=v,{rows:2,max:4096,placeholder:"例：正常"})[0];
    const check=make("label","check"),c=make("input");c.type="checkbox";c.checked=f.inline;c.addEventListener("change",()=>{f.inline=c.checked;refresh();});check.append(c,make("span","","横並びにする"));
    box.append(head,name,value,check);list.append(box);
  });root.append(list);
}
function renderPreview(){
  const root=$("preview");root.replaceChildren();const layout=make("div","message-layout"),avatar=make("div","preview-avatar",(draft.username.trim()||"W").slice(0,1));avatar.setAttribute("aria-label","送信者の代替アイコン");
  const message=make("div"),sender=make("div","sender");sender.append(make("span","",draft.username||"Webhook"),make("span","bot-label","Webhook"),make("span","sender-time","プレビュー"));
  message.append(sender);if(draft.content)message.append(make("div","preview-content",draft.content));else if(!draft.embeds.length)message.append(make("p","preview-content","メッセージを入力すると表示されます。"));
  for(const e of draft.embeds){
    const card=make("div","rich-card");if(/^#[0-9a-f]{6}$/i.test(e.color))card.style.borderLeftColor=e.color;
    if(e.author.name)card.append(make("p","rich-author",e.author.name+(e.author.icon_url?"・アイコン設定済み":"")));
    if(e.title)card.append(make("h3","",e.title+(e.url?" ↗":"")));
    if(e.description)card.append(make("p","",e.description));
    if(e.thumbnail.url)card.append(make("div","image-placeholder thumb",validHttps(e.thumbnail.url)?"サムネイルURL設定済み（読込なし）":"無効なサムネイルURL"));
    if(e.fields.length){const fields=make("div","rich-fields");for(const f of e.fields){const box=make("div","rich-field"+(f.inline?" inline":""));box.append(make("strong","",f.name||"（項目名）"),make("span","",f.value||"（値）"));fields.append(box);}card.append(fields);}
    if(e.image.url)card.append(make("div","image-placeholder",validHttps(e.image.url)?"画像URL設定済み（読込なし）":"無効な画像URL"));
    const foot=[e.footer.text,e.timestamp&&validTimestamp(e.timestamp)?new Date(e.timestamp).toLocaleString("ja-JP"):""].filter(Boolean).join(" · ");if(foot)card.append(make("p","rich-foot",foot));
    if(!card.childElementCount)card.append(make("p","","Embedの内容を入力"));
    message.append(card);
  }
  layout.append(avatar,message);root.append(layout);
}
function refresh(){
  checked=validateDraft(draft);const m=checked.measured;
  $("contentCount").textContent=fmt(m.content)+" / 2,000";$("contentCount").classList.toggle("over",m.content>LIMITS.content);
  $("metricContent").textContent=fmt(m.content);$("metricEmbeds").textContent=fmt(m.embeds);$("metricTotal").textContent=fmt(m.total);
  const errors=checked.issues.filter(x=>x.level==="error").length,warnings=checked.issues.filter(x=>x.level==="warning").length;
  const badge=$("validationBadge");badge.className="badge"+(errors?" error":warnings?" warning":"");badge.textContent=errors?errors+"件の修正":warnings?"注意 "+warnings+"件":"形式OK";
  const issues=$("validationIssues");issues.replaceChildren();
  if(!checked.issues.length)issues.append(make("div","issue","基本項目の形式・文字数チェックに合格しました。実サービスでの送信は行っていません。"));
  else for(const issue of checked.issues){const row=make("div","issue "+issue.level);row.append(make("strong","",issue.path),make("span","",issue.message));issues.append(row);}
  json=JSON.stringify(makePayload(draft),null,2);$("outputJson").value=json;$("jsonSize").textContent=size(byteLength(json));
  $("copyJson").disabled=!checked.ok;$("saveJson").disabled=!checked.ok;
  notice($("jsonState"),checked.ok?"JSONをコピー・保存できます（実送信なし）。":"修正後にコピー・保存できます。",""+(checked.ok?"":"error"));
  renderPreview();if(activePanel==="mock")refreshMockPayload();
}
$("importBtn").addEventListener("click",()=>{try{const result=importDraft($("importJson").value);draft=result.draft;selectedEmbed=0;renderDraft();notice($("importStatus"),result.mentionsReplaced?"読み込みました。メンション設定は通知抑止に置き換えました。":"JSONを読み込みました。内容をご確認ください。","success");}catch(e){notice($("importStatus"),safeMsg(e,"読み込めませんでした。入力形式をご確認ください。"),"error");}});
$("clearImport").addEventListener("click",()=>{$("importJson").value="";notice($("importStatus"),"");});
$("copyJson").addEventListener("click",async()=>{if(!checked.ok)return;const value=json;try{await navigator.clipboard.writeText(value);notice($("jsonState"),"JSONをコピーしました。","success");}catch{$("outputJson").focus();$("outputJson").select();notice($("jsonState"),"JSONを選択しました。端末のコピー操作をご利用ください。");}});
$("saveJson").addEventListener("click",()=>{if(!checked.ok)return;const url=URL.createObjectURL(new Blob([json+"\n"],{type:"application/json;charset=utf-8"})),a=make("a");a.href=url;a.download="webhook-payload.json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);notice($("jsonState"),"JSONを保存しました。","success");});
function statusSig(kind,title,detail,items=[]){
  const box=$("signatureResult");box.className="result-box "+kind;box.replaceChildren(make("div","result-symbol",kind==="success"?"✓":kind==="neutral"?"–":"!"),make("strong","",title),make("p","",detail));
  const facts=$("signatureDetails");facts.replaceChildren();for(const [name,value]of items){const row=make("div","fact-row");row.append(make("span","",name),make("strong","",value));facts.append(row);}
}
function bodyInfo(){const n=fileRaw?fileRaw.byteLength:byteLength($("sigBody").value);$("bodyInfo").textContent=(fileRaw?"原文ファイル（バイト保持）":"テキスト入力")+" · "+size(n);}
function resetSigResult(){statusSig("neutral","まだ検証していません","原文と署名を入力して検証してください。");}
function invalidateSig(){sigEpoch++;verifyBusy=false;$("verifyBtn").disabled=false;resetSigResult();}
function releaseFile({clear=false}={}){fileRaw=null;$("sigBody").readOnly=false;$("releaseFile").hidden=true;$("sigFile").value="";if(clear)$("sigBody").value="";bodyInfo();}
function clearSignature(){invalidateSig();$("secret").value="";$("sigHeader").value="";$("referenceTime").value="";releaseFile({clear:true});}
function sigKindChanged(){$("stripeOptions").hidden=$("sigKind").value!=="stripe";$("sigHeader").placeholder=$("sigKind").value==="github"?"sha256=...":$("sigKind").value==="stripe"?"t=1700000000,v1=...":"64桁の16進数";invalidateSig();}
$("sigKind").addEventListener("change",sigKindChanged);$("clearSignature").addEventListener("click",clearSignature);
for(const k of ["secret","sigHeader","referenceTime","tolerance"])$(k).addEventListener("input",invalidateSig);
$("sigBody").addEventListener("input",()=>{if(!fileRaw){bodyInfo();invalidateSig();}});
$("releaseFile").addEventListener("click",()=>{invalidateSig();releaseFile({clear:false});});
$("sigFile").addEventListener("change",async e=>{
  const f=e.target.files?.[0];if(!f)return;invalidateSig();const epoch=sigEpoch;releaseFile({clear:true});
  try{if(f.size>LIMITS.body)throw new StudioError("原文ファイルは256 KiB以内にしてください。");
    const b=new Uint8Array(await f.arrayBuffer());if(epoch!==sigEpoch)return;fileRaw=b;
    let text;try{text=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(b);}catch{text="（UTF-8として表示できないファイル。元のバイト列で検証します。）";}
    $("sigBody").value=text;$("sigBody").readOnly=true;$("releaseFile").hidden=false;bodyInfo();statusSig("neutral","原文ファイルを読み込みました","元のバイト列を保持しています。秘密鍵と署名を入力してください。");
  }catch(err){if(epoch===sigEpoch)statusSig("failure","ファイルを読み込めません",safeMsg(err,"ファイルを確認してください。"));}
  finally{e.target.value="";}
});
$("sigSample").addEventListener("click",async()=>{clearSignature();const epoch=sigEpoch,kind=$("sigKind").value;try{const s=await sampleSignature(kind);if(epoch!==sigEpoch)return;$("secret").value=s.secret;$("sigHeader").value=s.header;$("sigBody").value=s.body;bodyInfo();statusSig("neutral","架空サンプルを設定しました","「署名を検証する」で照合できます。");}catch(e){if(epoch===sigEpoch)statusSig("failure","サンプルを作成できません",safeMsg(e,"HTTPS環境で開いてください。"));}});
$("verifyBtn").addEventListener("click",async()=>{
  if(verifyBusy)return;const epoch=++sigEpoch,kind=$("sigKind").value,tolerance=Number($("tolerance").value),ref=$("referenceTime").value.trim(),body=fileRaw||$("sigBody").value,header=$("sigHeader").value,secret=$("secret").value;
  $("secret").value="";verifyBusy=true;$("verifyBtn").disabled=true;
  try{
    if(kind==="stripe"&&ref&&!/^[1-9]\d{0,11}$/.test(ref))throw new StudioError("基準時刻にはUNIX秒を指定してください。");
    const now=kind==="stripe"&&ref?Number(ref):Math.floor(Date.now()/1000);
    const result=await verifySignature({kind,secret,header,body,now,tolerance});if(epoch!==sigEpoch)return;
    const facts=[["署名照合",result.signatureMatched?"一致":"不一致"],["検証した原文",size(result.bytes)],["形式",kind==="github"?"GitHub":kind==="stripe"?"Stripe v1":"HMAC-SHA256"]];
    if(kind==="stripe"&&result.signatureMatched){facts.push(["時刻差",fmt(result.age)+"秒（基準−署名時刻）"],["許容範囲","±"+result.tolerance+"秒"],["基準",ref?"指定時刻での模擬":"現在時刻"]);}
    if(result.ok)statusSig("success","署名が一致しました",kind==="stripe"?"署名と時刻の両方が基準内です。":"入力した原文と秘密鍵の署名が一致しています。",facts);
    else if(result.code==="timestamp")statusSig("warning","署名一致・時刻範囲外","再送や時計のずれを確認してください。この判定を成功扱いしないでください。",facts);
    else statusSig("failure","署名が一致しません","秘密鍵、原文、ヘッダーを確認してください。元の内容は表示しません。",facts);
  }catch(e){if(epoch===sigEpoch)statusSig("failure","検証できません",safeMsg(e,"署名形式または原文を確認してください。"));}
  finally{if(epoch===sigEpoch){verifyBusy=false;$("verifyBtn").disabled=false;}}
});
function refreshMockPayload(){$("mockPayload").value=json;$("mockSize").textContent=size(byteLength(JSON.stringify(makePayload(draft))));}
function badgeFor(code){return code<300?"badge":code===429?"badge warning":"badge error";}
function renderHistory(){
  const root=$("history");root.replaceChildren();
  if(!history.length){root.append(make("div","empty","模擬履歴はありません。"));return;}
  for(const entry of history){const row=make("div","history-row"),time=make("time","",entry.clock);row.append(time,make("span",badgeFor(entry.status),String(entry.status)),make("span","history-size",size(entry.bytes)));root.append(row);}
}
$("runMock").addEventListener("click",()=>{const r=simulate(draft,Number($("mockStatus").value)),badge=$("mockBadge");badge.className=badgeFor(r.status);badge.textContent=r.label;
  $("mockResponse").textContent=r.label+"\n"+Object.entries(r.headers).map(([k,v])=>k+": "+v+"\n").join("")+(r.body===null?"\n（応答本文なし）":"\n"+JSON.stringify(r.body,null,2));
  notice($("mockNote"),!r.valid?"入力チェックにエラーがあるため400を模擬しました。":(r.status===429?"レート制限の再試行待ち5秒を模擬しました。自動再送はしません。":"端末内での模擬応答です。外部通信は行っていません。"),r.status<300?"success":"");
  history.unshift({clock:new Date().toLocaleTimeString("ja-JP"),status:r.status,bytes:r.bytes});history=history.slice(0,12);renderHistory();
});
$("clearHistory").addEventListener("click",()=>{history=[];renderHistory();});
addEventListener("pagehide",()=>{clearSignature();$("importJson").value="";history=[];renderHistory();draft=emptyDraft();selectedEmbed=0;renderDraft();});
renderDraft();sigKindChanged();bodyInfo();renderHistory();refreshMockPayload();setPanel("compose");
