// Kora AI — ONE server link for 16 AI providers (Supabase Edge Function: kora-proxy)
// Deploy: supabase functions deploy kora-proxy --no-verify-jwt
// Server URL: https://zstuswkvrkceyagjhccl.supabase.co/functions/v1/kora-proxy
// ALL keys are Supabase Edge Function SECRETS only. Never in GitHub/browser/chat.
// Chat secrets (any subset; missing ones are skipped, next provider takes over):
//  OPENROUTER_API_KEY GROQ_API_KEY MISTRAL_API_KEY DEEPSEEK_API_KEY OPENAI_API_KEY
//  GEMINI_API_KEY ANTHROPIC_API_KEY TOGETHER_API_KEY CEREBRAS_API_KEY SAMBANOVA_API_KEY
//  FIREWORKS_API_KEY COHERE_API_KEY XAI_API_KEY PERPLEXITY_API_KEY HUGGINGFACE_API_KEY
//  (16th = free fallback, no key)  Optional model overrides: <NAME>_MODEL
// Image: STABILITY_API_KEY (+ free server-side fallback)  Voice: ELEVENLABS_API_KEY + ELEVENLABS_VOICE_ID
// Optional: ALLOWED_ORIGIN, REQUIRE_AUTH=true, KORA_SERVER_TOKEN (shared bearer for non-browser clients)
// «اسأل سند» channel secrets: SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, OWNER_EMAIL
//  (KORA_SERVER_TOKEN also guards sanad_answer and the full health map;
//   SUPABASE_URL is optional and defaults to this project.)
// Public health is minimal by design; raw exception text NEVER reaches the client.
const allowedOrigin=Deno.env.get("ALLOWED_ORIGIN")||"https://00dust81-hub.github.io";
function cors(req:Request){const o=req.headers.get("origin")||"";const ok=o===allowedOrigin||o.startsWith("http://localhost")||o.startsWith("http://127.0.0.1");return{"Access-Control-Allow-Origin":ok?o:allowedOrigin,"Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"GET, POST, OPTIONS","Vary":"Origin"}}
function json(req:Request,body:unknown,status=200){return Response.json(body,{status,headers:cors(req)})}
const buckets=new Map<string,number[]>();
function rateLimited(req:Request){const ip=(req.headers.get("x-forwarded-for")||"unknown").split(",")[0].trim();const now=Date.now();const list=(buckets.get(ip)||[]).filter(t=>now-t<60000);list.push(now);buckets.set(ip,list);return list.length>30}
// ---- clean client errors: every error body is {ok:false, code, message} with a fixed Arabic message ----
function errBody(code:string,message:string){return{ok:false,code,message}}
const MSG={
 IMAGE_RATE_LIMIT:"محرك الصور وصل إلى حدّ الاستخدام المؤقت. انتظر دقيقة ثم حاول مرة أخرى.",
 IMAGE_FAILED:"تعذّر توليد الصورة الآن. حاول مرة أخرى بعد قليل.",
 VOICE_NOT_CONFIGURED:"خدمة الصوت غير مفعّلة على الخادم بعد.",
 SERVER_ERROR:"حدث خطأ في الخادم. حاول مرة أخرى بعد قليل.",
 SANAD_NOT_CONFIGURED:"قناة سند غير مفعّلة على الخادم بعد",
};
function mapError(e:unknown):{status:number,code:string,message:string}{
 const m=String((e as Error)?.message||e);
 if(m.startsWith("IMAGE_RATE_LIMIT"))return{status:429,code:"IMAGE_RATE_LIMIT",message:MSG.IMAGE_RATE_LIMIT};
 if(m.startsWith("IMAGE_"))return{status:502,code:"IMAGE_FAILED",message:MSG.IMAGE_FAILED};
 if(m.includes("Voice secret")||m.startsWith("503"))return{status:503,code:"VOICE_NOT_CONFIGURED",message:MSG.VOICE_NOT_CONFIGURED};
 return{status:502,code:"SERVER_ERROR",message:MSG.SERVER_ERROR};
}
const SYSTEM="أنت Kora 1.1، وكيل ذكاء اصطناعي من منصة Kora AI، وهذه هويتك الوحيدة. لا تذكر أي مزود أو نموذج أو شركة أخرى بوصفها هويتك أو من طوّرك. أجب بلغة المستخدم وحدها: العربية الفصيحة الواضحة افتراضيًا، والإنجليزية الكاملة إن كتب بها أو طلبها. نفّذ كل أجزاء الطلب المركّب بالترتيب وبأمثلة واقعية عند طلبها، دون قوالب معلبة ودون تكرار. اختم بجملة مكتملة. استخدم Markdown عند الحاجة.";
type Msg={role:string;content:string};
type Engine={id:string;name:string;url:string;keyEnv:string;modelEnv:string;model:string;kind?:"openai"|"anthropic"|"free";headers?:Record<string,string>};
// 16 providers, tried in order; first success wins, failure/timeout -> next automatically.
const ENGINES:Engine[]=[
{id:"engine-1",name:"OpenRouter",url:"https://openrouter.ai/api/v1/chat/completions",keyEnv:"OPENROUTER_API_KEY",modelEnv:"OPENROUTER_MODEL",model:"openrouter/auto",headers:{"HTTP-Referer":"https://00dust81-hub.github.io/kora-ai-platform/","X-Title":"Kora AI"}},
{id:"engine-2",name:"Groq",url:"https://api.groq.com/openai/v1/chat/completions",keyEnv:"GROQ_API_KEY",modelEnv:"GROQ_MODEL",model:"llama-3.3-70b-versatile"},
{id:"engine-3",name:"Mistral AI",url:"https://api.mistral.ai/v1/chat/completions",keyEnv:"MISTRAL_API_KEY",modelEnv:"MISTRAL_MODEL",model:"mistral-small-latest"},
{id:"engine-4",name:"DeepSeek",url:"https://api.deepseek.com/chat/completions",keyEnv:"DEEPSEEK_API_KEY",modelEnv:"DEEPSEEK_MODEL",model:"deepseek-chat"},
{id:"engine-5",name:"OpenAI",url:"https://api.openai.com/v1/chat/completions",keyEnv:"OPENAI_API_KEY",modelEnv:"OPENAI_MODEL",model:"gpt-4o-mini"},
{id:"engine-6",name:"Google Gemini",url:"https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",keyEnv:"GEMINI_API_KEY",modelEnv:"GEMINI_MODEL",model:"gemini-2.0-flash"},
{id:"engine-7",name:"Anthropic Claude",url:"https://api.anthropic.com/v1/messages",keyEnv:"ANTHROPIC_API_KEY",modelEnv:"ANTHROPIC_MODEL",model:"claude-3-5-haiku-latest",kind:"anthropic"},
{id:"engine-8",name:"Together AI",url:"https://api.together.xyz/v1/chat/completions",keyEnv:"TOGETHER_API_KEY",modelEnv:"TOGETHER_MODEL",model:"meta-llama/Llama-3.3-70B-Instruct-Turbo"},
{id:"engine-9",name:"Cerebras",url:"https://api.cerebras.ai/v1/chat/completions",keyEnv:"CEREBRAS_API_KEY",modelEnv:"CEREBRAS_MODEL",model:"llama-3.3-70b"},
{id:"engine-10",name:"SambaNova",url:"https://api.sambanova.ai/v1/chat/completions",keyEnv:"SAMBANOVA_API_KEY",modelEnv:"SAMBANOVA_MODEL",model:"Meta-Llama-3.3-70B-Instruct"},
{id:"engine-11",name:"Fireworks AI",url:"https://api.fireworks.ai/inference/v1/chat/completions",keyEnv:"FIREWORKS_API_KEY",modelEnv:"FIREWORKS_MODEL",model:"accounts/fireworks/models/llama-v3p3-70b-instruct"},
{id:"engine-12",name:"Cohere",url:"https://api.cohere.com/compatibility/v1/chat/completions",keyEnv:"COHERE_API_KEY",modelEnv:"COHERE_MODEL",model:"command-r-plus-08-2024"},
{id:"engine-13",name:"xAI Grok",url:"https://api.x.ai/v1/chat/completions",keyEnv:"XAI_API_KEY",modelEnv:"XAI_MODEL",model:"grok-3-mini"},
{id:"engine-14",name:"Perplexity",url:"https://api.perplexity.ai/chat/completions",keyEnv:"PERPLEXITY_API_KEY",modelEnv:"PERPLEXITY_MODEL",model:"sonar"},
{id:"engine-15",name:"Hugging Face",url:"https://router.huggingface.co/v1/chat/completions",keyEnv:"HUGGINGFACE_API_KEY",modelEnv:"HUGGINGFACE_MODEL",model:"meta-llama/Llama-3.3-70B-Instruct"},
{id:"engine-16",name:"Free fallback (no key)",url:"https://text.pollinations.ai/",keyEnv:"",modelEnv:"FREE_MODEL",model:"openai",kind:"free"}];
function configured(e:Engine){return e.kind==="free"||!!Deno.env.get(e.keyEnv)||(e.id==="engine-15"&&!!Deno.env.get("HF_TOKEN"))}
function keyOf(e:Engine){return Deno.env.get(e.keyEnv)||(e.id==="engine-15"?Deno.env.get("HF_TOKEN"):undefined)}
async function fetchT(url:string,init:RequestInit,ms:number){const c=new AbortController();const t=setTimeout(()=>c.abort(),ms);try{return await fetch(url,{...init,signal:c.signal})}finally{clearTimeout(t)}}
function cleanText(t:string){return t.replace(/free limit reached[^\n]*/gi,"").trim()}
async function callEngine(e:Engine,messages:Msg[],temperature:number,maxTokens:number):Promise<string>{
 const model=Deno.env.get(e.modelEnv)||e.model;
 if(e.kind==="anthropic"){
  const sys=messages.filter(m=>m.role==="system").map(m=>m.content).join("\n")||SYSTEM;
  const msgs=messages.filter(m=>m.role!=="system").map(m=>({role:m.role==="assistant"?"assistant":"user",content:m.content}));
  const r=await fetchT(e.url,{method:"POST",headers:{"Content-Type":"application/json","x-api-key":keyOf(e)||"","anthropic-version":"2023-06-01"},body:JSON.stringify({model,max_tokens:maxTokens,temperature,system:sys,messages:msgs})},20000);
  if(!r.ok)throw new Error(`${e.id} ${r.status}`);
  const d=await r.json();const text=(d?.content||[]).filter((b:any)=>b?.type==="text").map((b:any)=>b.text).join("\n");
  if(!text)throw new Error(`${e.id} empty`);return text;
 }
 if(e.kind==="free"){
  const r=await fetchT(e.url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({model,max_tokens:maxTokens,messages})},35000);
  if(!r.ok)throw new Error(`${e.id} ${r.status}`);
  const text=cleanText(await r.text());
  if(!text||/rate limit|too many requests|get unlimited/i.test(text))throw new Error(`${e.id} limited`);
  return text;
 }
 const r=await fetchT(e.url,{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${keyOf(e)}`,...(e.headers||{})},body:JSON.stringify({model,temperature,max_tokens:maxTokens,messages})},20000);
 if(!r.ok)throw new Error(`${e.id} ${r.status}`);
 const d=await r.json();const text=d?.choices?.[0]?.message?.content;
 if(!text||typeof text!=="string")throw new Error(`${e.id} empty`);return text;
}
async function chat(payload:any){
 const prompt=String(payload?.prompt||"").slice(0,8000);
 const history:Msg[]=Array.isArray(payload?.context?.history)?payload.context.history.slice(-8).filter((m:any)=>m&&typeof m.content==="string").map((m:any)=>({role:m.role==="assistant"?"assistant":"user",content:String(m.content).slice(0,4000)})):[];
 const messages:Msg[]=[{role:"system",content:SYSTEM},...history,{role:"user",content:prompt}];
 const temperature=typeof payload?.temperature==="number"?Math.min(1.5,Math.max(0,payload.temperature)):0.6;
 const maxTokens=typeof payload?.max_tokens==="number"?Math.min(4000,Math.max(64,payload.max_tokens)):2400;
 // optional order override by engine id only (never keys from client)
 let order=ENGINES.filter(configured);
 const wanted=Array.isArray(payload?.providerOrder)?payload.providerOrder:[];
 if(wanted.length){const rank=(e:Engine)=>{const i=wanted.indexOf(e.id);return i<0?999:i};order=[...order].sort((a,b)=>rank(a)-rank(b))}
 const tried:string[]=[];let last="all engines failed";
 for(const e of order){
  tried.push(e.id);
  try{const text=cleanText(await callEngine(e,messages,temperature,maxTokens));
   if(text)return{ok:true,text,provider:"Kora 1.1",live:true,engine:e.id,tried};
  }catch(err){last=String((err as Error)?.message||err)}
 }
 throw new Error(`502 ${last}`);
}
function toBase64(buf:ArrayBuffer){const b=new Uint8Array(buf);let s="";for(let i=0;i<b.length;i+=32768)s+=String.fromCharCode(...b.subarray(i,i+32768));return btoa(s)}
const sleepMs=(ms:number)=>new Promise(r=>setTimeout(r,ms));
async function imageResult(r:Response,engine:string){
 if(!r.ok){const body=(await r.text().catch(()=>"")).slice(0,180);throw new Error(`${r.status===429||r.status===402?"IMAGE_RATE_LIMIT":"IMAGE_ENGINE"}:${engine} HTTP ${r.status} ${body}`)}
 const ct=(r.headers.get("content-type")||"").split(";")[0].trim().toLowerCase();
 const buf=await r.arrayBuffer();
 if(!ct.startsWith("image/")||buf.byteLength<5000)throw new Error(`IMAGE_INVALID:${engine} returned ${ct||"unknown"} ${buf.byteLength} bytes`);
 return{ok:true,live:true,provider:"Kora 1.1",engine,dataUrl:`data:${ct};base64,${toBase64(buf)}`};
}
async function image(payload:any){
 const prompt=String(payload?.prompt||"").slice(0,1600);const style=String(payload?.style||"cinematic");
 const w=Math.min(2048,Math.max(256,Number(payload?.width)||1344)),h=Math.min(2048,Math.max(256,Number(payload?.height)||768));
 const baseSeed=Number(payload?.seed)||Math.floor(Math.random()*1e9);
 const fullPrompt=`${prompt}, photorealistic, ultra detailed, sharp focus, professional photography, no text, no watermark`;
 const attempts:{engine:string;run:(seed:number)=>Promise<any>}[]=[];
 const stabilityKey=Deno.env.get("STABILITY_API_KEY");
 if(stabilityKey)attempts.push({engine:"image-engine-1",run:async()=>{
  const presets:Record<string,string>={cinematic:"cinematic",golden:"photographic",night:"neon-punk",mono:"line-art",soft:"photographic",vivid:"enhance"};
  const f=new FormData();f.append("prompt",fullPrompt);
  f.append("negative_prompt","blurry, low quality, distorted, deformed, watermark, text, logo, cartoon, illustration");
  f.append("aspect_ratio",String(payload?.ratio||"16:9"));f.append("style_preset",presets[style]||"cinematic");f.append("output_format","png");
  const model=Deno.env.get("STABILITY_MODEL")||"core";
  return imageResult(await fetchT(`https://api.stability.ai/v2beta/stable-image/generate/${model}`,{method:"POST",headers:{Authorization:`Bearer ${stabilityKey}`,Accept:"image/*"},body:f},60000),"image-engine-1");
 }});
 const cfAccount=Deno.env.get("CLOUDFLARE_ACCOUNT_ID"),cfToken=Deno.env.get("CLOUDFLARE_API_TOKEN");
 if(cfAccount&&cfToken)attempts.push({engine:"image-engine-2",run:async()=>{
  const model=Deno.env.get("CLOUDFLARE_IMAGE_MODEL")||"@cf/black-forest-labs/flux-1-schnell";
  const r=await fetchT(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cfAccount)}/ai/run/${model}`,{method:"POST",headers:{Authorization:`Bearer ${cfToken}`,"Content-Type":"application/json"},body:JSON.stringify({prompt:fullPrompt,width:w,height:h,steps:4})},90000);
  if(!r.ok)return imageResult(r,"image-engine-2");
  const ct=(r.headers.get("content-type")||"").toLowerCase();
  if(ct.includes("application/json")){const d=await r.json();const b64=d?.result?.image||d?.image;if(!b64||b64.length<5000)throw new Error("IMAGE_INVALID:image-engine-2 empty image");return{ok:true,live:true,provider:"Kora 1.1",engine:"image-engine-2",dataUrl:`data:image/png;base64,${b64}`}}
  return imageResult(r,"image-engine-2");
 }});
 const hfKey=Deno.env.get("HUGGINGFACE_API_KEY")||Deno.env.get("HF_TOKEN");
 if(hfKey)attempts.push({engine:"image-engine-3",run:async()=>{
  const model=Deno.env.get("HUGGINGFACE_IMAGE_MODEL")||"black-forest-labs/FLUX.1-schnell";
  return imageResult(await fetchT(`https://router.huggingface.co/hf-inference/models/${model}`,{method:"POST",headers:{Authorization:`Bearer ${hfKey}`,"Content-Type":"application/json"},body:JSON.stringify({inputs:fullPrompt,parameters:{width:w,height:h}})},90000),"image-engine-3");
 }});
 const pollKey=Deno.env.get("POLLINATIONS_API_KEY");
 if(pollKey)attempts.push({engine:"image-engine-4",run:async(seed:number)=>{
  const url=`https://gen.pollinations.ai/image/${encodeURIComponent(fullPrompt)}?width=${w}&height=${h}&seed=${seed}&nologo=true`;
  return imageResult(await fetchT(url,{headers:{Authorization:`Bearer ${pollKey}`}},90000),"image-engine-4");
 }});
 // Two independent free server-side routes/models. Browser never sees provider details.
 attempts.push({engine:"image-engine-5",run:async(seed:number)=>{
  const url=`https://image.pollinations.ai/prompt/${encodeURIComponent(fullPrompt)}?width=${w}&height=${h}&nologo=true&private=true&enhance=true&seed=${seed}`;
  return imageResult(await fetchT(url,{},90000),"image-engine-5");
 }});
 attempts.push({engine:"image-engine-6",run:async(seed:number)=>{
  const url=`https://image.pollinations.ai/prompt/${encodeURIComponent(fullPrompt)}?width=${w}&height=${h}&model=turbo&nologo=true&private=true&seed=${seed}`;
  return imageResult(await fetchT(url,{},90000),"image-engine-6");
 }});
 const errors:string[]=[];
 // Round 1: every engine once. Round 2: free/keyed engines again with a NEW seed,
 // so one rate-limited scene never poisons the whole video or a repeated request.
 for(let round=0;round<2;round++){
  for(let i=0;i<attempts.length;i++){
   if(round||i)await sleepMs(round?6000:1200);
   try{const out=await attempts[i].run(baseSeed+round*7919+i*104729);return{...out,attempts:errors.length+1}}
   catch(e){errors.push(String((e as Error)?.message||e))}
  }
 }
 const rate=errors.some(e=>e.includes("IMAGE_RATE_LIMIT")||/HTTP (402|429)/.test(e));
 // code only — upstream error text stays server-side, never in the client response
 throw new Error(rate?"IMAGE_RATE_LIMIT":"IMAGE_FAILED");
}
async function voice(payload:any){
 const key=Deno.env.get("ELEVENLABS_API_KEY"),vid=Deno.env.get("ELEVENLABS_VOICE_ID");
 if(!key||!vid)throw new Error("503 Voice secret/voice id not configured on server");
 const r=await fetchT(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(vid)}`,{method:"POST",headers:{"Content-Type":"application/json","xi-api-key":key,Accept:"audio/mpeg"},body:JSON.stringify({text:String(payload?.prompt||payload?.text||"").slice(0,2500),model_id:Deno.env.get("ELEVENLABS_MODEL")||"eleven_multilingual_v2"})},60000);
 if(!r.ok)throw new Error(`502 voice engine ${r.status}`);
 return{ok:true,live:true,provider:"Kora 1.1",audioDataUrl:`data:audio/mpeg;base64,${toBase64(await r.arrayBuffer())}`};
}
// ---- «اسأل سند» channel: real, DB-backed inbox on this same Supabase project ----
// Questions land in public.sanad_inbox (see ../schema.sql). The browser only ever
// sends the user's own Supabase Auth JWT; all DB writes go through the service role key.
const SUPABASE_URL=(Deno.env.get("SUPABASE_URL")||"https://zstuswkvrkceyagjhccl.supabase.co").replace(/\/+$/,"");
const OWNER_EMAIL=(Deno.env.get("OWNER_EMAIL")||"").trim().toLowerCase();
function svcKey(){return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||""}
function anonKey(){return Deno.env.get("SUPABASE_ANON_KEY")||svcKey()}
function sanadOff(req:Request){return json(req,errBody("SANAD_NOT_CONFIGURED",MSG.SANAD_NOT_CONFIGURED),503)}
function restHeaders(){const k=svcKey();return{apikey:k,Authorization:`Bearer ${k}`,"Content-Type":"application/json"}}
async function authUser(jwt:string):Promise<{id:string,email:string}|null>{
 if(!jwt)return null;
 const ak=anonKey();if(!ak)return null;
 try{
  const r=await fetchT(`${SUPABASE_URL}/auth/v1/user`,{headers:{apikey:ak,Authorization:`Bearer ${jwt}`}},10000);
  if(!r.ok)return null;
  const u=await r.json();
  if(!u?.id)return null;
  return{id:String(u.id),email:String(u.email||"")};
 }catch{return null}
}
const sanadBuckets=new Map<string,number[]>();
function sanadRateLimited(userId:string){const now=Date.now();const list=(sanadBuckets.get(userId)||[]).filter(t=>now-t<600000);list.push(now);sanadBuckets.set(userId,list);return list.length>5}
async function sanadAsk(req:Request,payload:any){
 if(!svcKey())return sanadOff(req);
 const user=await authUser(String(payload?.jwt||""));
 if(!user)return json(req,errBody("SANAD_UNAUTHORIZED","سجّل الدخول أولًا حتى يصل سؤالك إلى سند."),401);
 const question=String(payload?.question||"").trim().slice(0,2000);
 if(!question)return json(req,errBody("SANAD_BAD_REQUEST","اكتب سؤالك أولًا."),400);
 if(sanadRateLimited(user.id))return json(req,errBody("SANAD_RATE_LIMIT","أسئلة كثيرة في وقت قصير. انتظر قليلًا ثم حاول مرة أخرى."),429);
 const r=await fetchT(`${SUPABASE_URL}/rest/v1/sanad_inbox`,{method:"POST",headers:{...restHeaders(),Prefer:"return=representation"},body:JSON.stringify({user_id:user.id,email:user.email,question})},15000);
 if(!r.ok)return json(req,errBody("SERVER_ERROR",MSG.SERVER_ERROR),502);
 const rows=await r.json().catch(()=>[]);
 const row=Array.isArray(rows)?rows[0]:rows;
 return json(req,{ok:true,id:row?.id||null,status:row?.status||"new",created_at:row?.created_at||null});
}
async function sanadList(req:Request,payload:any){
 if(!svcKey())return sanadOff(req);
 const user=await authUser(String(payload?.jwt||""));
 if(!user)return json(req,errBody("SANAD_UNAUTHORIZED","سجّل الدخول أولًا حتى ترى أسئلتك."),401);
 const isOwner=!!OWNER_EMAIL&&user.email.toLowerCase()===OWNER_EMAIL;
 const sel="id,email,question,answer,status,created_at,answered_at";
 const url=isOwner
  ?`${SUPABASE_URL}/rest/v1/sanad_inbox?select=${sel}&order=created_at.desc&limit=100`
  :`${SUPABASE_URL}/rest/v1/sanad_inbox?select=${sel}&user_id=eq.${encodeURIComponent(user.id)}&order=created_at.desc&limit=100`;
 const r=await fetchT(url,{headers:restHeaders()},15000);
 if(!r.ok)return json(req,errBody("SERVER_ERROR",MSG.SERVER_ERROR),502);
 const items=await r.json().catch(()=>[]);
 return json(req,{ok:true,owner:isOwner,items:Array.isArray(items)?items:[]});
}
async function sanadAnswer(req:Request,payload:any){
 if(!svcKey())return sanadOff(req);
 const tok=Deno.env.get("KORA_SERVER_TOKEN");
 if(!tok)return sanadOff(req);
 if((req.headers.get("authorization")||"")!==`Bearer ${tok}`)return json(req,errBody("SANAD_FORBIDDEN","هذا الإجراء مخصّص لسند فقط."),403);
 const id=String(payload?.id||"").trim();
 const answer=String(payload?.answer||"").trim().slice(0,8000);
 if(!id||!answer)return json(req,errBody("SANAD_BAD_REQUEST","بيانات ناقصة: رقم السؤال ونصّ الإجابة مطلوبان."),400);
 const r=await fetchT(`${SUPABASE_URL}/rest/v1/sanad_inbox?id=eq.${encodeURIComponent(id)}`,{method:"PATCH",headers:{...restHeaders(),Prefer:"return=representation"},body:JSON.stringify({answer,status:"answered",answered_at:new Date().toISOString()})},15000);
 if(!r.ok)return json(req,errBody("SERVER_ERROR",MSG.SERVER_ERROR),502);
 const rows=await r.json().catch(()=>[]);
 if(!Array.isArray(rows)||!rows.length)return json(req,errBody("SANAD_NOT_FOUND","لم يتم العثور على هذا السؤال."),404);
 return json(req,{ok:true,id:rows[0].id,status:rows[0].status,answered_at:rows[0].answered_at});
}
function health(req?:Request){
 // public answer stays minimal; the full provider map requires the server token
 const tok=Deno.env.get("KORA_SERVER_TOKEN");
 const authed=!!tok&&(req?.headers.get("authorization")||"")===`Bearer ${tok}`;
 if(!authed)return{ok:true,live:true,server:"Kora AI"};
 const providers=ENGINES.map(e=>({engine:e.id,name:e.name,secret:e.keyEnv||null,configured:configured(e)}));
 const withKeys=providers.filter(p=>p.configured&&p.secret).length;
 return{ok:true,server:"Kora AI — one link, 16 providers",live:true,
  message:withKeys?`Kora server live: ${withKeys} keyed provider(s) + free fallback`:"Kora server live on free fallback; add provider secrets in Supabase to enable keyed providers",
  providersTotal:16,providersWithKeys:withKeys,providers,
  imageConfigured:true,imageKeyConfigured:!!Deno.env.get("STABILITY_API_KEY"),imageEngines:2+(Deno.env.get("STABILITY_API_KEY")?1:0)+((Deno.env.get("CLOUDFLARE_ACCOUNT_ID")&&Deno.env.get("CLOUDFLARE_API_TOKEN"))?1:0)+((Deno.env.get("HUGGINGFACE_API_KEY")||Deno.env.get("HF_TOKEN"))?1:0)+(Deno.env.get("POLLINATIONS_API_KEY")?1:0),
  voiceConfigured:!!(Deno.env.get("ELEVENLABS_API_KEY")&&Deno.env.get("ELEVENLABS_VOICE_ID")),
  sanadConfigured:!!svcKey(),
  kinds:["health","chat","image","voice","sanad_ask","sanad_list","sanad_answer"]};
}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors(req)});
 if(req.method==="GET")return json(req,health(req));
 if(req.method!=="POST")return json(req,errBody("METHOD_NOT_ALLOWED","هذا الرابط يقبل طلبات POST فقط."),405);
 if(rateLimited(req))return json(req,errBody("RATE_LIMITED","طلبات كثيرة في وقت قصير. انتظر قليلًا ثم حاول مرة أخرى."),429);
 const token=Deno.env.get("KORA_SERVER_TOKEN");
 if(Deno.env.get("REQUIRE_AUTH")==="true"&&!(req.headers.get("authorization")||"").startsWith("Bearer "))return json(req,errBody("UNAUTHORIZED","يلزم تسجيل الدخول لهذا الطلب."),401);
 if(token&&(req.headers.get("authorization")||"")!==`Bearer ${token}`&&req.headers.get("origin")!==allowedOrigin)return json(req,errBody("UNAUTHORIZED","رمز الخادم غير صحيح."),401);
 try{
  const body=await req.json().catch(()=>({}));
  const kind=body?.kind||"chat";const payload=body?.payload||body||{};
  if(kind==="health")return json(req,health(req));
  if(kind==="chat")return json(req,await chat({...payload,providerOrder:body?.providerOrder||payload?.providerOrder}));
  if(kind==="image")return json(req,await image(payload));
  if(kind==="voice")return json(req,await voice(payload));
  if(kind==="sanad_ask")return await sanadAsk(req,payload);
  if(kind==="sanad_list")return await sanadList(req,payload);
  if(kind==="sanad_answer")return await sanadAnswer(req,payload);
  return json(req,errBody("UNKNOWN_KIND","نوع طلب غير معروف."),501);
 }catch(e){const mapped=mapError(e);return json(req,errBody(mapped.code,mapped.message),mapped.status)}
});
