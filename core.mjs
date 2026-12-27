// Webhook検証スタジオ — ネットワーク処理を持たない検証ロジック
export const LIMITS=Object.freeze({json:128*1024,body:256*1024,secret:4096,header:4096,content:2000,embeds:10,embedTotal:6000,fields:25});
const enc=new TextEncoder(),own=(o,k)=>Object.hasOwn(o,k),isObject=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
export const utf8=s=>enc.encode(String(s));
export const byteLength=s=>utf8(s).length;
export const emptyEmbed=()=>({title:"",description:"",url:"",color:"#0f766e",author:{name:"",url:"",icon_url:""},footer:{text:"",icon_url:""},thumbnail:{url:""},image:{url:""},timestamp:"",fields:[]});
export const emptyDraft=()=>({username:"",avatar_url:"",content:"",embeds:[]});
export class StudioError extends Error{constructor(message,path=""){super(path?path+"："+message:message);this.name="StudioError";this.path=path;}}
function shape(o,allowed,path){if(!isObject(o))throw new StudioError("オブジェクトを指定してください",path);if(Object.keys(o).some(k=>!allowed.includes(k)))throw new StudioError("未対応の項目が含まれています（省略して変換しません）",path);}
function str(o,k,path){if(!own(o,k))return "";if(typeof o[k]!=="string"||o[k].length>32768)throw new StudioError("文字列を指定してください（32,768文字以内）",path+"."+k);return o[k];}
function group(o,k,keys,path){const v=own(o,k)?o[k]:{};shape(v,keys,path+"."+k);return Object.fromEntries(keys.map(x=>[x,str(v,x,path+"."+k)]));}
export function importDraft(text){
  if(typeof text!=="string"||byteLength(text)>LIMITS.json)throw new StudioError("JSONは128 KiB以内にしてください");
  let root;try{root=JSON.parse(text);}catch{throw new StudioError("JSONの文法が正しくありません。引用符・カンマ・括弧を確認してください。");}
  shape(root,["username","avatar_url","content","embeds","allowed_mentions"],"メッセージ");
  const d={username:str(root,"username","メッセージ"),avatar_url:str(root,"avatar_url","メッセージ"),content:str(root,"content","メッセージ"),embeds:[]};
  if(own(root,"embeds")){
    if(!Array.isArray(root.embeds)||root.embeds.length>12)throw new StudioError("Embedの配列（最大12件まで読み込み）を指定してください","embeds");
    d.embeds=root.embeds.map((e,i)=>{
      const p="embeds["+(i+1)+"]";shape(e,["title","description","url","color","author","footer","thumbnail","image","timestamp","fields"],p);
      const c=own(e,"color")?e.color:null;
      if(c!==null&&(!Number.isInteger(c)||c<0||c>0xffffff))throw new StudioError("色は0〜16777215の整数です",p+".color");
      const r={title:str(e,"title",p),description:str(e,"description",p),url:str(e,"url",p),color:c===null?"":"#"+c.toString(16).padStart(6,"0"),timestamp:str(e,"timestamp",p),author:group(e,"author",["name","url","icon_url"],p),footer:group(e,"footer",["text","icon_url"],p),thumbnail:group(e,"thumbnail",["url"],p),image:group(e,"image",["url"],p),fields:[]};
      if(own(e,"fields")){
        if(!Array.isArray(e.fields)||e.fields.length>30)throw new StudioError("フィールド配列（最大30件まで読み込み）を指定してください",p+".fields");
        r.fields=e.fields.map((f,j)=>{const fp=p+".fields["+(j+1)+"]";shape(f,["name","value","inline"],fp);
          if(own(f,"inline")&&typeof f.inline!=="boolean")throw new StudioError("inlineは真偽値です",fp);
          return {name:str(f,"name",fp),value:str(f,"value",fp),inline:f.inline===true};});
      }return r;
    });
  }
  return {draft:d,mentionsReplaced:own(root,"allowed_mentions")};
}
export function validHttps(value){
  if(!value)return true;
  if(value.length>2048||/[\u0000-\u0020\u007f]/u.test(value)||!/^https:\/\//i.test(value))return false;
  try{const u=new URL(value);return u.protocol==="https:"&&!!u.hostname&&!u.username&&!u.password;}catch{return false;}
}
export function validTimestamp(value){
  if(!value)return true;
  const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
  if(!m)return false;
  const [y,mo,d,h,mi,s]=m.slice(1).map(Number),leap=y%4===0&&(y%100!==0||y%400===0),days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
  if(y<1||mo<1||mo>12||d<1||d>days[mo-1]||h>23||mi>59||s>59)return false;
  return Number.isFinite(Date.parse(value));
}
const present=s=>typeof s==="string"&&s.trim().length>0;
export function measureDraft(d){
  const lengths=d.embeds.map(e=>[e.title,e.description,e.author.name,e.footer.text,...e.fields.flatMap(f=>[f.name,f.value])].reduce((n,s)=>n+s.trim().length,0));
  return {content:d.content.length,lengths,total:lengths.reduce((a,b)=>a+b,0),embeds:d.embeds.length};
}
export function validateDraft(d){
  const issues=[],add=(level,path,message)=>issues.push({level,path,message}),max=(v,n,path,trim=true)=>{if((trim?v.trim():v).length>n)add("error",path,n.toLocaleString("ja-JP")+"文字以内にしてください");},url=(v,path)=>{if(!validHttps(v))add("error",path,"認証情報を含まないHTTPS URL（2,048文字以内）を指定してください");};
  const measured=measureDraft(d);
  max(d.username,80,"送信者名");max(d.content,LIMITS.content,"本文",false);url(d.avatar_url,"アバターURL");
  if(!present(d.content)&&!d.embeds.length)add("error","メッセージ","本文またはEmbedを1件以上入力してください");
  if(d.embeds.length>LIMITS.embeds)add("error","Embed","最大10件です");
  if(measured.total>LIMITS.embedTotal)add("error","Embed合計","すべてのEmbedのテキストを合計6,000文字以内にしてください");
  if(/@everyone|@here|<@(?:[!&])?\d+>/u.test(d.content))add("warning","本文","メンションが含まれます。JSONには通知を抑止する設定を付けます");
  const links=new Set();
  d.embeds.forEach((e,i)=>{
    const p="Embed "+(i+1);
    max(e.title,256,p+"／タイトル");max(e.description,4096,p+"／説明");max(e.author.name,256,p+"／著者");max(e.footer.text,2048,p+"／フッター");
    url(e.url,p+"／リンク");url(e.thumbnail.url,p+"／サムネイル");url(e.image.url,p+"／画像");url(e.author.url,p+"／著者リンク");url(e.author.icon_url,p+"／著者アイコン");url(e.footer.icon_url,p+"／フッターアイコン");
    if(e.color&&!/^#[0-9a-f]{6}$/i.test(e.color))add("error",p+"／色","6桁の16進カラーを指定してください");
    if(e.timestamp&&!validTimestamp(e.timestamp))add("error",p+"／時刻","ISO 8601形式の実在する日時を指定してください（例：2026-12-27T09:00:00Z）");
    if(e.url&&!present(e.title))add("error",p+"／リンク","タイトルを入力してください");
    if((e.author.url||e.author.icon_url)&&!present(e.author.name))add("error",p+"／著者","著者名を入力してください");
    if(e.footer.icon_url&&!present(e.footer.text))add("error",p+"／フッター","フッター文字を入力してください");
    if(!present(e.title)&&!present(e.description)&&!present(e.author.name)&&!present(e.footer.text)&&!e.thumbnail.url&&!e.image.url&&!e.timestamp&&!e.fields.length)add("error",p,"表示内容を入力してください");
    if(e.fields.length>LIMITS.fields)add("error",p+"／フィールド","最大25件です");
    e.fields.forEach((f,j)=>{const fp=p+"／フィールド "+(j+1);if(!present(f.name)||!present(f.value))add("error",fp,"名前と値は両方必要です");max(f.name,256,fp+"／名前");max(f.value,1024,fp+"／値");});
    if(e.url){if(links.has(e.url))add("warning",p+"／リンク","同じURLのEmbedは配信先で重複表示されない場合があります");links.add(e.url);}
  });
  return {ok:!issues.some(i=>i.level==="error"),issues,measured};
}
// 明示的にサポートする項目だけで組み立てる。入力オブジェクトのマージはしない。
export function makePayload(d){
  const p={allowed_mentions:{parse:[],replied_user:false}};
  for(const k of ["username","avatar_url","content"])if(d[k])p[k]=d[k];
  if(d.embeds.length)p.embeds=d.embeds.map(e=>{
    const r={};for(const k of ["title","description","url","timestamp"])if(e[k])r[k]=e[k];
    if(/^#[0-9a-f]{6}$/i.test(e.color))r.color=parseInt(e.color.slice(1),16);
    if(e.author.name){r.author={name:e.author.name};if(e.author.url)r.author.url=e.author.url;if(e.author.icon_url)r.author.icon_url=e.author.icon_url;}
    if(e.footer.text){r.footer={text:e.footer.text};if(e.footer.icon_url)r.footer.icon_url=e.footer.icon_url;}
    for(const k of ["thumbnail","image"])if(e[k].url)r[k]={url:e[k].url};
    if(e.fields.length)r.fields=e.fields.map(f=>({name:f.name,value:f.value,inline:f.inline===true}));
    return r;
  });return p;
}
export function syntheticDraft(){
  return {username:"運用チーム（サンプル）",avatar_url:"",content:"本日の保守作業が完了しました。",embeds:[{...emptyEmbed(),title:"稼働状況のお知らせ",description:"架空のサービスで動作確認を実施しました。問題は検出されていません。",color:"#0f766e",fields:[{name:"稼働状況",value:"正常",inline:true},{name:"実行時間",value:"12秒",inline:true},{name:"補足",value:"テスト環境の結果です。",inline:false}],footer:{text:"検証用サンプル",icon_url:""}}]};
}
export const MOCK_STATUS=Object.freeze({
  200:{label:"200 OK",body:{message:"模擬受付に成功しました。",mock:true}},204:{label:"204 No Content",body:null},
  400:{label:"400 Bad Request",body:{message:"入力を再確認してください。",mock:true}},
  401:{label:"401 Unauthorized",body:{message:"認証失敗を模擬しています。",mock:true}},
  429:{label:"429 Too Many Requests",body:{message:"レート制限を模擬しています。",retry_after:5,mock:true}},
  500:{label:"500 Internal Server Error",body:{message:"受信側の障害を模擬しています。",mock:true}}
});
export function simulate(d,status=204){
  if(!Number.isInteger(status)||!own(MOCK_STATUS,status))throw new StudioError("未対応の模擬状態です");
  const checked=validateDraft(d),code=checked.ok?status:400,scenario=MOCK_STATUS[code];
  return {status:code,label:scenario.label,body:scenario.body,bytes:byteLength(JSON.stringify(makePayload(d))),valid:checked.ok,headers:code===429?{"Retry-After":"5"}:{}};
}
// Web Crypto の verify を使い、署名文字列そのものの比較を行わない。
function bodyBytes(body){const b=typeof body==="string"?utf8(body):body;if(!(b instanceof Uint8Array)||b.byteLength>LIMITS.body)throw new StudioError("原文は256 KiB以内にしてください");return b;}
function secretBytes(secret){if(typeof secret!=="string")throw new StudioError("署名用の秘密鍵を入力してください");const s=utf8(secret);if(!s.length||s.length>LIMITS.secret)throw new StudioError("署名用の秘密鍵は1〜4,096バイトです");return s;}
function hexBytes(s){if(!/^[0-9a-f]{64}$/i.test(s))throw new StudioError("SHA-256署名は64桁の16進数です");return Uint8Array.from(s.match(/../g).map(x=>parseInt(x,16)));}
function concat(a,b){const r=new Uint8Array(a.length+b.length);r.set(a);r.set(b,a.length);return r;}
export function parseSignatureHeader(kind,header){
  if(typeof header!=="string"||header.length>LIMITS.header)throw new StudioError("署名ヘッダーは4,096文字以内です");
  let h=header.trim();
  if(kind==="github"){h=h.replace(/^x-hub-signature-256:\s*/i,"");const m=/^sha256=([0-9a-f]{64})$/i.exec(h);if(!m)throw new StudioError("GitHubはsha256=に続く64桁の16進署名です");return {signatures:[hexBytes(m[1])],time:null};}
  if(kind==="hmac")return {signatures:[hexBytes(h)],time:null};
  if(kind!=="stripe")throw new StudioError("署名の形式を選択してください");
  h=h.replace(/^stripe-signature:\s*/i,"");let time=null,signatures=[];
  for(const part of h.split(",")){
    const m=/^([a-zA-Z0-9_]+)=([^\s,=]+)$/.exec(part.trim());if(!m)throw new StudioError("Stripeのヘッダーはt=時刻,v1=署名の形式です");
    if(m[1]==="t"){if(time!==null||!/^[1-9]\d{0,11}$/.test(m[2]))throw new StudioError("Stripeの時刻は一つのUNIX秒を指定してください");time=Number(m[2]);}
    else if(m[1]==="v1"){if(signatures.length>=8)throw new StudioError("v1署名は最大8件です");signatures.push(hexBytes(m[2]));}
  }
  if(time===null||!signatures.length)throw new StudioError("Stripeのtとv1の両方が必要です");return {time,signatures};
}
export async function verifySignature({kind,secret,header,body,now=Math.floor(Date.now()/1000),tolerance=300,subtle=globalThis.crypto?.subtle}){
  if(!subtle)throw new StudioError("Web Cryptoが利用できません。HTTPSで開いてください。");
  const raw=bodyBytes(body),parsed=parseSignatureHeader(kind,header),keyRaw=secretBytes(secret);
  let key;try{key=await subtle.importKey("raw",keyRaw,{name:"HMAC",hash:"SHA-256"},false,["verify"]);}finally{keyRaw.fill(0);}
  const signed=kind==="stripe"?concat(utf8(String(parsed.time)+"."),raw):raw;
  let found=false;for(const sig of parsed.signatures){const matched=await subtle.verify("HMAC",key,sig,signed);found=found||matched;}
  if(!found)return {ok:false,code:"mismatch",signatureMatched:false,age:null,bytes:raw.length};
  if(kind==="stripe"){
    if(!Number.isSafeInteger(now)||!Number.isInteger(tolerance)||tolerance<1||tolerance>3600)throw new StudioError("基準時刻・許容秒が正しくありません");
    const age=now-parsed.time;
    // 未来側もチェックする厳格なローカル診断。署名一致と時刻一致は別々に表示。
    return {ok:Math.abs(age)<=tolerance,code:Math.abs(age)<=tolerance?"matched":"timestamp",signatureMatched:true,age,bytes:raw.length,time:parsed.time,tolerance};
  }
  return {ok:true,code:"matched",signatureMatched:true,age:null,bytes:raw.length};
}
// 架空サンプルの署名生成専用。実入力の秘密鍵で署名を発行するUIは設けない。
export async function sampleSignature(kind,now=Math.floor(Date.now()/1000),subtle=globalThis.crypto?.subtle){
  if(!["hmac","github","stripe"].includes(kind)||!subtle)throw new StudioError("サンプルを生成できません");
  const secret="DEMO-ONLY-webhook-key",body='{"event":"demo","message":"架空の配信"}',payload=kind==="stripe"?String(now)+"."+body:body;
  const key=await subtle.importKey("raw",utf8(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const sig=Array.from(new Uint8Array(await subtle.sign("HMAC",key,utf8(payload)))).map(n=>n.toString(16).padStart(2,"0")).join("");
  return {secret,body,header:kind==="github"?"sha256="+sig:kind==="stripe"?"t="+now+",v1="+sig:sig};
}
