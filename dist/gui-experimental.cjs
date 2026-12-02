"use strict";Object.defineProperties(exports,{__esModule:{value:!0},[Symbol.toStringTag]:{value:"Module"}});const t=require("solid-js/web"),i=require("solid-js"),H=require("@opencode/plugin/gui"),nt=require("@opencode/plugin/rpc"),ze={type:"object",properties:{sessionID:{type:"string"}},required:["sessionID"],additionalProperties:!1},V={type:"object",properties:{sessionID:{type:"string"},mode:{type:"string",enum:["auto","accept-edits","default","plan"]},codeModeEnabled:{type:"boolean"},starting:{type:"boolean"},acpSessionId:{anyOf:[{type:"string"},{type:"null"}]},connected:{type:"boolean"},busy:{type:"boolean"},modelCount:{type:"number"},relayedToolCount:{type:"number"},lastError:{anyOf:[{type:"string"},{type:"null"}]},cooldownUntil:{anyOf:[{type:"number"},{type:"null"}]}},required:["sessionID","mode","codeModeEnabled","starting","acpSessionId","connected","busy","modelCount","relayedToolCount","lastError","cooldownUntil"],additionalProperties:!1},it={type:"object",properties:{fetchedAt:{type:"number"},groups:{type:"array",items:{type:"object",properties:{name:{type:"string"},description:{type:"string"},buckets:{type:"array",items:{type:"object",properties:{id:{type:"string"},name:{type:"string"},window:{type:"string"},remainingFraction:{type:"number"},resetTime:{anyOf:[{type:"string"},{type:"null"}]},description:{type:"string"}},required:["id","name","window","remainingFraction","resetTime","description"],additionalProperties:!1}}},required:["name","description","buckets"],additionalProperties:!1}},error:{anyOf:[{type:"string"},{type:"null"}]}},required:["fetchedAt","groups","error"],additionalProperties:!1},ot=nt.Rpc.define({id:"antigravity-acp",methods:{getState:{input:ze,output:V},setMode:{input:{type:"object",properties:{sessionID:{type:"string"},mode:{type:"string",enum:["auto","accept-edits","default","plan"]}},required:["sessionID","mode"],additionalProperties:!1},output:V},setCodeMode:{input:{type:"object",properties:{sessionID:{type:"string"},codeModeEnabled:{type:"boolean"}},required:["sessionID","codeModeEnabled"],additionalProperties:!1},output:V},resetSession:{input:ze,output:V},warmSession:{input:{type:"object",properties:{sessionID:{type:"string"}},additionalProperties:!1},output:V},reloadModels:{input:{type:"object",properties:{},additionalProperties:!1},output:{type:"object",properties:{modelCount:{type:"number"}},required:["modelCount"],additionalProperties:!1}},getUsage:{input:{type:"object",properties:{force:{type:"boolean"}},additionalProperties:!1},output:it}},events:{}});var st=t.template("<div class=agy-pop><div class=agy-status><div class=agy-status-main><span class=agy-dot aria-hidden=true></span><span class=agy-status-text></span></div><div class=agy-meta-chips><span class=agy-chip></span></div></div><div class=agy-sec><div class=agy-sec-head><span class=agy-sec-title>Approval mode</span></div><div role=group class=agy-mode-grid></div><p class=agy-hint></p></div><div class=agy-sec><div class=agy-sec-head><span class=agy-sec-title>ACP mode</span><span class=agy-sec-badge></span></div><div role=group class=agy-bridge-seg><button type=button class=agy-bridge-btn><span>Pure ACP</span></button><button type=button class=agy-bridge-btn><span>+ Code Mode</span></button></div><p class=agy-hint></p></div><div class=agy-sec><div class=agy-sec-head><span class=agy-sec-title>Quota &amp; resets</span><button type=button class=agy-usage-refresh><span>Refresh</span></button></div><div class=agy-usage-card></div></div><div class=agy-actions>"),lt=t.template("<div role=alert class=agy-alert><span class=agy-alert-icon aria-hidden=true></span><span class=agy-alert-body>"),dt=t.template("<span class=agy-check-icon aria-hidden=true>"),ct=t.template("<button type=button class=agy-seg-btn><span>"),je=t.template("<p class=agy-hint>"),gt=t.template("<div class=agy-usage-group><span class=agy-usage-group-title>"),ut=t.template("<div class=agy-usage-bucket><div class=agy-usage-row><span class=agy-usage-label><span class=agy-usage-pct></span></span><span class=agy-usage-reset></span></div><div class=agy-usage-track><div class=agy-usage-fill>");const pt="antigravity-acp",qe=1e4,ft={auto:"Auto","accept-edits":"Accept edits",default:"Ask",plan:"Plan"},ge=[{id:"auto",label:"Auto",detail:"Approves edits and shell commands automatically."},{id:"accept-edits",label:"Accept edits",detail:"Approves file edits; prompts before shell commands."},{id:"default",label:"Ask",detail:"Prompts before file edits and shell commands."},{id:"plan",label:"Plan",detail:"Creates a plan before executing changes."}];function I(a){if(a instanceof Error)return a.message;if(typeof a=="string")return a;try{const c=JSON.stringify(a);return c===void 0?String(a):c}catch{return String(a)}}function Te(a,c){return a==="5h"?"5-hour":a==="weekly"?"Weekly":c}function Re(a,c){if(!a)return"";const C=Date.parse(a);if(!Number.isFinite(C))return"";const k=C-c,p=new Date(C),h=p.getFullYear()===new Date(c).getFullYear()&&p.getMonth()===new Date(c).getMonth()&&p.getDate()===new Date(c).getDate()?p.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}):p.toLocaleDateString([],{month:"short",day:"numeric"})+" "+p.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});if(k<=0)return`resets ${h}`;const $=Math.max(1,Math.round(k/6e4)),z=Math.floor($/1440),j=Math.floor($%1440/60),T=$%60,R=z>0?`${z}d ${j}h`:j>0?`${j}h ${T}m`:`${T}m`;return`resets ${h} (${R})`}function bt(a){return a<=.15?"low":a<=.4?"warn":"ok"}function yt(a,c){return a.error?a.error:a.groups.map(C=>{const k=C.buckets.map(p=>{const E=Math.round(p.remainingFraction*100),h=Re(p.resetTime,c);return`${Te(p.window,p.name)} ${E}%${h?` (${h})`:""}`});return`${C.name}: ${k.join(" · ")}`}).join(`
`)}const vt=`
.agy-pop {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 2px 4px 4px;
  box-sizing: border-box;
  color: var(--v2-text-text-base, #fafafa);
  font-family: var(--v2-font-family-sans, ui-sans-serif, system-ui, -apple-system, sans-serif);
  font-size: 13px;
  line-height: 18px;
  letter-spacing: -0.04px;
  font-variant-numeric: tabular-nums;
}

.agy-status {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 9px;
  border-radius: 7px;
  background: var(--v2-background-bg-base, #161616);
  border: 0.5px solid var(--v2-border-border-muted, rgba(255, 255, 255, 0.08));
}

.agy-status-main {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.agy-dot {
  width: 7px;
  height: 7px;
  flex-shrink: 0;
  border-radius: 999px;
  background: var(--v2-text-text-faint, #777777);
}
.agy-dot[data-state="connected"] { background: var(--v2-state-fg-success, #4ade80); }
.agy-dot[data-state="busy"] {
  background: var(--v2-state-fg-info, #60a5fa);
  animation: agy-pulse 1.5s ease-in-out infinite;
}
.agy-dot[data-state="cooldown"] { background: var(--v2-state-fg-warning, #f59e0b); }
.agy-dot[data-state="error"] { background: var(--v2-state-fg-danger, #f87171); }

@keyframes agy-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.42; }
}
:root[data-motion="reduce"] .agy-dot[data-state="busy"] { animation: none; }
@media (prefers-reduced-motion: reduce) {
  .agy-dot[data-state="busy"] { animation: none; }
}

.agy-status-text {
  font-size: 12.5px;
  font-weight: 530;
  color: var(--v2-text-text-base, #fafafa);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.agy-meta-chips {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.agy-chip {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--v2-background-bg-layer-02, #2e2e2e);
  color: var(--v2-text-text-muted, #aeaeae);
  font-size: 11px;
  font-weight: 500;
  line-height: 16px;
  white-space: nowrap;
}

.agy-alert {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 7px 9px;
  border-radius: 7px;
  font-size: 12px;
  line-height: 16px;
  word-break: break-word;
  border: 0.5px solid var(--v2-state-border-danger, rgba(248, 113, 113, 0.3));
  background: var(--v2-state-bg-danger, rgba(127, 29, 29, 0.35));
  color: var(--v2-state-fg-danger, #fca5a5);
}
.agy-alert[data-tone="warning"] {
  border-color: var(--v2-state-border-warning, rgba(245, 158, 11, 0.35));
  background: var(--v2-state-bg-warning, rgba(120, 53, 15, 0.35));
  color: var(--v2-state-fg-warning, #fcd34d);
}
.agy-alert-icon {
  flex-shrink: 0;
  margin-top: 1px;
}
.agy-alert-body {
  min-width: 0;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.agy-sec {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.agy-sec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.agy-sec-title {
  font-size: 11px;
  font-weight: 530;
  line-height: 15px;
  color: var(--v2-text-text-faint, #888888);
  user-select: none;
}

.agy-sec-badge {
  font-size: 11px;
  font-weight: 500;
  line-height: 15px;
  color: var(--v2-text-text-muted, #aeaeae);
}

.agy-mode-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 5px;
}

.agy-seg-btn {
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-block-size: 30px;
  padding: 5px 9px;
  border-radius: 6px;
  border: 0.5px solid var(--v2-border-border-muted, rgba(255, 255, 255, 0.08));
  background: var(--v2-background-bg-base, #161616);
  color: var(--v2-text-text-muted, #aeaeae);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 480;
  line-height: 16px;
  text-align: left;
  cursor: pointer;
  transition: background-color 100ms ease, border-color 100ms ease, color 100ms ease;
}
.agy-seg-btn:hover:not(:disabled, [aria-pressed="true"]) {
  background: var(--v2-overlay-simple-overlay-hover, rgba(255, 255, 255, 0.06));
  color: var(--v2-text-text-base, #fafafa);
}
.agy-seg-btn[aria-pressed="true"] {
  background: var(--v2-background-bg-layer-02, #2e2e2e);
  border-color: var(--v2-border-border-strong, rgba(255, 255, 255, 0.2));
  color: var(--v2-text-text-base, #fafafa);
  font-weight: 540;
}
.agy-seg-btn[aria-pressed="true"] .agy-check-icon {
  color: var(--v2-state-fg-success, #4ade80);
}
.agy-seg-btn:focus-visible {
  outline: 2px solid var(--v2-border-border-focus, #3b82f6);
  outline-offset: 1px;
}
.agy-seg-btn:disabled {
  opacity: 0.6;
  cursor: default;
}

.agy-bridge-seg {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 3px;
  padding: 3px;
  border-radius: 7px;
  background: var(--v2-background-bg-base, #161616);
  border: 0.5px solid var(--v2-border-border-muted, rgba(255, 255, 255, 0.08));
}

.agy-bridge-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-block-size: 28px;
  padding: 4px 8px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--v2-text-text-muted, #aeaeae);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 500;
  line-height: 16px;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 100ms ease, color 100ms ease;
}
.agy-bridge-btn:hover:not(:disabled, [aria-pressed="true"]) {
  background: var(--v2-overlay-simple-overlay-hover, rgba(255, 255, 255, 0.06));
  color: var(--v2-text-text-base, #fafafa);
}
.agy-bridge-btn[aria-pressed="true"] {
  background: var(--v2-background-bg-layer-02, #2e2e2e);
  color: var(--v2-text-text-base, #fafafa);
  box-shadow: var(--v2-elevation-elements, inset 0 0 0 0.5px rgba(255, 255, 255, 0.14));
  font-weight: 540;
}
.agy-bridge-btn:focus-visible {
  outline: 2px solid var(--v2-border-border-focus, #3b82f6);
  outline-offset: 1px;
}
.agy-bridge-btn:disabled {
  opacity: 0.6;
  cursor: default;
}

.agy-hint {
  margin: 0;
  font-size: 11.5px;
  line-height: 15px;
  color: var(--v2-text-text-muted, #9a9a9a);
}

.agy-actions {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 6px;
  padding-top: 8px;
  border-top: 0.5px solid var(--v2-border-border-muted, rgba(255, 255, 255, 0.08));
}

.agy-action-btn {
  width: 100%;
  min-width: 0;
  justify-content: center;
}

.agy-usage-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 9px;
  border-radius: 7px;
  background: var(--v2-background-bg-base, #161616);
  border: 0.5px solid var(--v2-border-border-muted, rgba(255, 255, 255, 0.08));
}

.agy-usage-refresh {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 6px;
  border-radius: 5px;
  border: 0.5px solid var(--v2-border-border-muted, rgba(255, 255, 255, 0.08));
  background: transparent;
  color: var(--v2-text-text-muted, #aeaeae);
  font-family: inherit;
  font-size: 11px;
  line-height: 15px;
  cursor: pointer;
}
.agy-usage-refresh:hover:not(:disabled) {
  background: var(--v2-overlay-simple-overlay-hover, rgba(255, 255, 255, 0.06));
  color: var(--v2-text-text-base, #fafafa);
}
.agy-usage-refresh:disabled {
  opacity: 0.6;
  cursor: default;
}

.agy-usage-group {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.agy-usage-group + .agy-usage-group {
  padding-top: 7px;
  border-top: 0.5px solid var(--v2-border-border-muted, rgba(255, 255, 255, 0.08));
}

.agy-usage-group-title {
  font-size: 11.5px;
  font-weight: 540;
  line-height: 15px;
  color: var(--v2-text-text-base, #fafafa);
}

.agy-usage-bucket {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.agy-usage-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  font-size: 11.5px;
  line-height: 15px;
}

.agy-usage-label {
  color: var(--v2-text-text-muted, #aeaeae);
  white-space: nowrap;
}
.agy-usage-pct {
  font-weight: 560;
  color: var(--v2-text-text-base, #fafafa);
  margin-left: 5px;
}
.agy-usage-reset {
  font-size: 11px;
  color: var(--v2-text-text-faint, #888888);
  text-align: right;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.agy-usage-track {
  width: 100%;
  height: 4px;
  border-radius: 999px;
  background: var(--v2-background-bg-layer-02, #2e2e2e);
  overflow: hidden;
}

.agy-usage-fill {
  height: 100%;
  border-radius: 999px;
  transition: width 160ms ease;
}
.agy-usage-fill[data-tone="ok"] { background: var(--v2-state-fg-success, #4ade80); }
.agy-usage-fill[data-tone="warn"] { background: var(--v2-state-fg-warning, #f59e0b); }
.agy-usage-fill[data-tone="low"] { background: var(--v2-state-fg-danger, #f87171); }
`,mt=H.Plugin.define({setup(a){a.add(H.Style,vt);const c=()=>a.client.rpc(ot),C=new Map,k=new Set,p=new Set,E=new Map,h=new Set,$=new Map,z=new Map,j=new Map,T=new Map,R=new Map,G=e=>{const n=(j.get(e)??0)+1;return j.set(e,n),n},O=e=>{let n=C.get(e);return n||(n=i.createSignal(void 0),C.set(e,n)),n},A=e=>({...e?{location:{directory:e}}:{},signal:a.signal}),Q=(e,n,l)=>{if(l!==void 0){const M=T.get(e)??0;if(l<M)return;T.set(e,l)}else T.set(e,j.get(e)??0);const[g,v]=O(e),d=i.untrack(g);k.add(e),E.delete(e),v(n),d?.starting&&!n.starting&&!n.connected&&h.delete(e),n.starting||z.delete(e),n.starting&&!a.signal.aborted&&i.untrack(()=>ee(e,void 0))},J=(e,n,l=!1)=>{if(!e||a.signal.aborted)return Promise.resolve();if(!l){if(k.has(e)||p.has(e))return Promise.resolve();const d=E.get(e);if(d!==void 0&&Date.now()-d<qe)return Promise.resolve()}const g=G(e);p.add(e);const v=c().getState({sessionID:e},A(n)).then(d=>{a.signal.aborted||Q(e,d,g)}).catch(()=>{E.set(e,Date.now())}).finally(()=>{p.delete(e)});return R.set(e,v),v.finally(()=>{R.get(e)===v&&R.delete(e)}),v},Fe=(e,n)=>{if(!e||k.has(e)||p.has(e))return;const l=E.get(e);l!==void 0&&Date.now()-l<qe||queueMicrotask(()=>{i.untrack(()=>J(e,n,!1))})},Oe=(e,n)=>{if(!e||a.signal.aborted)return;if(h.has(e)){const g=i.untrack(()=>O(e)[0]());if(g?.connected||g?.starting)return;h.delete(e)}h.add(e);const l=G(e);c().warmSession({sessionID:e},A(n)).then(g=>{a.signal.aborted||(!g.starting&&!g.connected&&h.delete(e),Q(e,g,l))}).catch(()=>{h.delete(e)})},ee=(e,n)=>{if(!e||a.signal.aborted||$.has(e))return;const l=z.get(e)??0;z.set(e,l+1);const g=Math.min(1500*Math.pow(2,l),12e3);$.set(e,setTimeout(()=>{if($.delete(e),a.signal.aborted)return;if(!i.untrack(()=>O(e)[0]())?.starting){z.delete(e);return}const d=()=>J(e,n,!0),M=R.get(e);(M?M.then(d,d):d()).finally(()=>{if(a.signal.aborted)return;i.untrack(()=>O(e)[0]())?.starting&&i.untrack(()=>ee(e,n))})},g))};function Ue(e){const n=i.createUniqueId(),[l,g]=i.createSignal(null),[v,d]=i.createSignal(!1),[M,W]=i.createSignal(!1),[X,q]=i.createSignal(void 0),[x,ue]=i.createSignal(!1),[Le,U]=i.createSignal(null),[pe,ae]=i.createSignal(Date.now()),Y=()=>e.session.id,K=()=>e.session.directory,_=()=>O(Y())[0](),fe=async(r=!1)=>{if(!x()){ue(!0);try{const o=await c().getUsage({force:r},A(K()));a.signal.aborted||(q(o),ae(Date.now()))}catch(o){a.signal.aborted||q({fetchedAt:Date.now(),groups:[],error:I(o)})}finally{ue(!1)}}};i.createEffect(()=>{const r=Y(),o=K();i.untrack(()=>{J(r,o,!0),fe(!1)})}),i.createEffect(()=>{const r=_()?.cooldownUntil;if(!r||r<=Date.now())return;ae(Date.now());const o=setInterval(()=>{const u=Date.now();ae(u),u>=r&&clearInterval(o)},1e3);i.onCleanup(()=>clearInterval(o))});const re=()=>_()?.mode??"auto",L=()=>_()?.codeModeEnabled??!0,Be=()=>ge.find(r=>r.id===re())??ge[0],ne=()=>{const r=_()?.cooldownUntil;if(!r)return 0;const o=r-pe();return o>0?Math.ceil(o/1e3):0},Ne=()=>{const r=_();return r?.busy||r?.starting?"busy":ne()>0?"cooldown":r?.lastError?"error":r?.connected?"connected":"idle"},He=()=>{const r=_();if(r?.busy)return"Running";if(r?.starting)return"Starting...";const o=ne();return o>0?`Cooldown · ${o}s`:r?.lastError?"Error":r?.connected?"Connected":"Standby"},Ge=()=>{const r=Le();if(r)return{tone:"danger",text:r};const o=ne(),u=_();if(o>0)return{tone:"warning",text:`Circuit breaker paused requests for ${o}s after upstream API error${u?.lastError?`: ${u.lastError}`:"."}`};if(u?.lastError)return{tone:"danger",text:u.lastError}},be=()=>{const r=_();return r?r.codeModeEnabled?r.relayedToolCount>0?`Code Mode (${r.relayedToolCount})`:"Code Mode":"Pure ACP":"Code Mode"},Qe=async r=>{if(l()!==null||re()===r)return;const o=Y(),u=K();U(null),g(r);const B=G(o);try{const P=await c().setMode({sessionID:o,mode:r},A(u));Q(o,P,B)}catch(P){U(I(P))}finally{g(null)}},ye=async r=>{if(v()||L()===r)return;const o=Y(),u=K();U(null),d(!0);const B=G(o);try{const P=await c().setCodeMode({sessionID:o,codeModeEnabled:r},A(u));Q(o,P,B),a.toast.show({title:"ACP mode updated",description:r?"Code Mode MCP attached (single 'oc' server, switching reconnects with a plain-text handoff of conversation context)":"Pure ACP — 100% native agy acp, zero bridged MCPs (switching reconnects with a plain-text handoff of conversation context)",variant:"success"})}catch(P){U(I(P))}finally{d(!1)}},Je=async()=>{if(M())return;const r=Y(),o=K();U(null),W(!0);try{const u=await c().reloadModels({},A(o));J(r,o,!0),a.toast.show({title:"Antigravity models refreshed",description:`${u.modelCount} models available`,variant:"success"})}catch(u){U(I(u))}finally{W(!1)}},ve=`${n}-mode`,me=`${n}-mode-hint`,he=`${n}-bridge`,ie=`${n}-bridge-hint`;return(()=>{var r=st(),o=r.firstChild,u=o.firstChild,B=u.firstChild,P=B.nextSibling,We=u.nextSibling,Ye=We.firstChild,oe=o.nextSibling,xe=oe.firstChild,Ke=xe.firstChild,se=xe.nextSibling,we=se.nextSibling,Ce=oe.nextSibling,Se=Ce.firstChild,ke=Se.firstChild,Ve=ke.nextSibling,le=Se.nextSibling,F=le.firstChild,Xe=F.firstChild,N=F.nextSibling,Ze=N.firstChild,$e=le.nextSibling,Ae=Ce.nextSibling,Me=Ae.firstChild,De=Me.firstChild,Z=De.nextSibling,Ie=Z.firstChild,et=Me.nextSibling,tt=Ae.nextSibling;return t.insert(P,He),t.insert(Ye,be),t.insert(r,t.createComponent(i.Show,{get when(){return Ge()},children:s=>(()=>{var f=lt(),w=f.firstChild,m=w.nextSibling;return t.insert(w,t.createComponent(a.ui.Icon,{get name(){return s().tone==="warning"?"warning":"circle-exclamation"},size:"small"})),t.insert(m,()=>s().text),t.effect(b=>{var y=s().tone,S=s().text;return y!==b.e&&t.setAttribute(f,"data-tone",b.e=y),S!==b.t&&t.setAttribute(f,"title",b.t=S),b},{e:void 0,t:void 0}),f})()}),oe),t.setAttribute(Ke,"id",ve),t.setAttribute(se,"aria-labelledby",ve),t.insert(se,t.createComponent(i.For,{each:ge,children:s=>{const f=()=>re()===s.id,w=()=>l()===s.id;return(()=>{var m=ct(),b=m.firstChild;return m.$$click=()=>{Qe(s.id)},t.setAttribute(m,"aria-describedby",me),t.insert(b,()=>s.label),t.insert(m,t.createComponent(i.Show,{get when(){return!w()},get fallback(){return t.createComponent(a.ui.Loader,{size:"small"})},get children(){return t.createComponent(i.Show,{get when(){return f()},get children(){var y=dt();return t.insert(y,t.createComponent(a.ui.Icon,{name:"check-small",size:"small"})),y}})}}),null),t.effect(y=>{var S=f(),D=l()!==null;return S!==y.e&&t.setAttribute(m,"aria-pressed",y.e=S),D!==y.t&&(m.disabled=y.t=D),y},{e:void 0,t:void 0}),m})()}})),t.setAttribute(we,"id",me),t.insert(we,()=>Be().detail),t.setAttribute(ke,"id",he),t.insert(Ve,be),t.setAttribute(le,"aria-labelledby",he),F.$$click=()=>{ye(!1)},t.setAttribute(F,"aria-describedby",ie),t.insert(F,t.createComponent(i.Show,{get when(){return t.memo(()=>!!v())()&&L()},get children(){return t.createComponent(a.ui.Loader,{size:"small"})}}),Xe),N.$$click=()=>{ye(!0)},t.setAttribute(N,"aria-describedby",ie),t.insert(N,t.createComponent(i.Show,{get when(){return t.memo(()=>!!v())()&&!L()},get children(){return t.createComponent(a.ui.Loader,{size:"small"})}}),Ze),t.setAttribute($e,"id",ie),t.insert($e,()=>L()?"Code Mode default: attaches only the single 'oc' Code Mode MCP server (zero prompt injection; switching reconnects with a plain-text handoff of conversation context).":"Pure ACP opt-out: mcpServers [], zero bridged MCPs, 100% native agy acp (switching reconnects with a plain-text handoff of conversation context)."),Z.$$click=()=>{fe(!0)},t.insert(Z,t.createComponent(i.Show,{get when(){return x()},get fallback(){return t.createComponent(a.ui.Icon,{name:"refresh",size:"small"})},get children(){return t.createComponent(a.ui.Loader,{size:"small"})}}),Ie),t.insert(et,t.createComponent(i.Show,{get when(){return X()},get fallback(){return(()=>{var s=je();return t.insert(s,()=>x()?"Loading quota...":"Click Refresh to load quota."),s})()},children:s=>t.createComponent(i.Show,{get when(){return t.memo(()=>!s().error)()&&s().groups.length>0},get fallback(){return(()=>{var f=je();return t.insert(f,()=>s().error??"No quota data available."),f})()},get children(){return t.createComponent(i.For,{get each(){return s().groups},children:f=>(()=>{var w=gt(),m=w.firstChild;return t.insert(m,()=>f.name),t.insert(w,t.createComponent(i.For,{get each(){return f.buckets},children:b=>{const y=Math.round(b.remainingFraction*100),S=bt(b.remainingFraction),D=()=>Re(b.resetTime,pe());return(()=>{var de=ut(),_e=de.firstChild,ce=_e.firstChild,Pe=ce.firstChild,at=ce.nextSibling,rt=_e.nextSibling,Ee=rt.firstChild;return t.insert(ce,()=>Te(b.window,b.name),Pe),t.insert(Pe,`${y}%`),t.insert(at,D),t.setAttribute(Ee,"data-tone",S),t.setStyleProperty(Ee,"width",`${y}%`),t.effect(()=>t.setAttribute(de,"title",b.description)),de})()}}),null),t.effect(()=>t.setAttribute(m,"title",f.description)),w})()})}})})),t.insert(tt,t.createComponent(a.ui.Button,{size:"small",variant:"neutral",icon:"refresh",get busy(){return M()},class:"agy-action-btn",onClick:()=>{Je()},get children(){return`Models (${_()?.modelCount??9})`}})),t.effect(s=>{var f=Ne(),w=!L(),m=v(),b=L(),y=v(),S=x();return f!==s.e&&t.setAttribute(B,"data-state",s.e=f),w!==s.t&&t.setAttribute(F,"aria-pressed",s.t=w),m!==s.a&&(F.disabled=s.a=m),b!==s.o&&t.setAttribute(N,"aria-pressed",s.o=b),y!==s.i&&(N.disabled=s.i=y),S!==s.n&&(Z.disabled=s.n=S),s},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0,n:void 0}),r})()}a.add(H.ComposerPill,{id:"controls",order:1e3,show(e){if(e.screen.composer.model()?.providerID!==pt)return;const l=e.session.id,g=e.session.directory,[v]=i.untrack(()=>O(l));Fe(l,g),i.untrack(()=>Oe(l,g));const d=v(),M=d?.mode??"auto",W=!!(d?.cooldownUntil&&d.cooldownUntil>Date.now());d?.starting&&i.untrack(()=>ee(l,g));const X=ft[M];let q,x="Standby";return d?.busy?(q="success",x="Running"):d?.starting?x="Starting...":W?(q="warning",x="Cooldown"):d?.lastError?(q="danger",x="Error"):d?.connected&&(q="success",x="Connected"),{icon:"brain",label:X,title:`Antigravity ACP — ${x}`,tone:q}},menu:e=>Ue(e)});const te=()=>{const e=a.sessions.current();if(!e)return;const n=e.directory??e.location?.directory;return{sessionID:e.id,directory:n}};return a.add(H.Command,()=>({id:"reset",title:"Antigravity ACP: Reset Session",section:"session",slash:{name:"agy-reset"},run:async()=>{const e=te();if(!e)return;const n=G(e.sessionID),l=await c().resetSession({sessionID:e.sessionID},A(e.directory));Q(e.sessionID,l,n),a.toast.show({title:"Antigravity ACP session reset",variant:"success"})}})),a.add(H.Command,()=>({id:"reload",title:"Antigravity ACP: Reload Models",section:"model",slash:{name:"agy-reload"},run:async()=>{const e=te(),n=await c().reloadModels({},A(e?.directory));e&&J(e.sessionID,e.directory,!0),a.toast.show({title:"Antigravity models refreshed",description:`${n.modelCount} models available`,variant:"success"})}})),a.add(H.Command,()=>({id:"usage",title:"Antigravity ACP: Show Quota & Resets",section:"session",slash:{name:"agy-usage"},run:async()=>{const e=te(),n=await c().getUsage({force:!0},A(e?.directory));a.toast.show({title:n.error?"Antigravity quota error":"Antigravity Quota & Resets",description:yt(n,Date.now()),variant:n.error?"error":"default",duration:1e4})}})),()=>{C.clear(),k.clear(),p.clear(),E.clear(),h.clear(),j.clear(),T.clear(),R.clear();for(const e of $.values())clearTimeout(e);$.clear(),z.clear()}}});t.delegateEvents(["click"]);exports.default=mt;
