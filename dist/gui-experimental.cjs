"use strict";Object.defineProperties(exports,{__esModule:{value:!0},[Symbol.toStringTag]:{value:"Module"}});const e=require("solid-js/web"),n=require("solid-js"),te=require("@opencode/plugin/gui"),Rt=require("@opencode/plugin/rpc");function Ot(r){const u=(()=>Date.now()),W=new Set,q=new Map,N=new Map,H=f=>!!f&&(f.starting||f.warmed||f.connected),X=f=>{const w=Math.min((N.get(f)?.ms??3e4)*2,9e5);N.set(f,{until:u()+w,ms:w}),q.delete(f)};return{shouldRequest(f,w){if(W.has(f)||w?.starting||w?.connected)return!1;const ie=u();return w?.warmed&&(q.get(f)??0)>ie||(N.get(f)?.until??0)>ie?!1:(W.add(f),!0)},reply(f,w){if(W.delete(f),!H(w))return X(f);N.delete(f),q.set(f,u()+3e5)},fail(f){W.delete(f),X(f)},update(f,w){H(w)||q.delete(f)},clear(){W.clear(),q.clear(),N.clear()}}}const vt={type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"}},required:["sessionID"],additionalProperties:!1},ke={type:"object",properties:{sessionID:{type:"string"},mode:{type:"string",enum:["auto","accept-edits","default","plan"]},codeModeEnabled:{type:"boolean"},starting:{type:"boolean"},acpSessionId:{anyOf:[{type:"string"},{type:"null"}]},connected:{type:"boolean"},warmed:{type:"boolean"},busy:{type:"boolean"},modelCount:{type:"number"},relayedToolCount:{type:"number"},lastError:{anyOf:[{type:"string"},{type:"null"}]},cooldownUntil:{anyOf:[{type:"number"},{type:"null"}]}},required:["sessionID","mode","codeModeEnabled","starting","acpSessionId","connected","warmed","busy","modelCount","relayedToolCount","lastError","cooldownUntil"],additionalProperties:!1},Le={type:"object",properties:{id:{type:"string"},name:{type:"string"},runnerType:{type:"string",enum:["native","wsl"]},distro:{anyOf:[{type:"string"},{type:"null"}]},binaryPath:{anyOf:[{type:"string"},{type:"null"}]},source:{type:"string",enum:["builtin","option","registry"]},removable:{type:"boolean"},modelCount:{type:"number"}},required:["id","name","runnerType","distro","binaryPath","source","removable","modelCount"],additionalProperties:!1},ht={type:"object",properties:{fetchedAt:{type:"number"},groups:{type:"array",items:{type:"object",properties:{name:{type:"string"},description:{type:"string"},buckets:{type:"array",items:{type:"object",properties:{id:{type:"string"},name:{type:"string"},window:{type:"string"},remainingFraction:{type:"number"},resetTime:{anyOf:[{type:"string"},{type:"null"}]},description:{type:"string"}},required:["id","name","window","remainingFraction","resetTime","description"],additionalProperties:!1}}},required:["name","description","buckets"],additionalProperties:!1}},error:{anyOf:[{type:"string"},{type:"null"}]}},required:["fetchedAt","groups","error"],additionalProperties:!1},Wt=Rt.Rpc.define({id:"antigravity-acp",methods:{getState:{input:vt,output:ke},setMode:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"},mode:{type:"string",enum:["auto","accept-edits","default","plan"]}},required:["sessionID","mode"],additionalProperties:!1},output:ke},setCodeMode:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"},codeModeEnabled:{type:"boolean"}},required:["sessionID","codeModeEnabled"],additionalProperties:!1},output:ke},resetSession:{input:vt,output:ke},warmSession:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"}},additionalProperties:!1},output:ke},reloadModels:{input:{type:"object",properties:{profileId:{type:"string"}},additionalProperties:!1},output:{type:"object",properties:{modelCount:{type:"number"}},required:["modelCount"],additionalProperties:!1}},getUsage:{input:{type:"object",properties:{force:{type:"boolean"},profileId:{type:"string"}},additionalProperties:!1},output:ht},listProfiles:{input:{type:"object",properties:{},additionalProperties:!1},output:{type:"object",properties:{profiles:{type:"array",items:Le},platform:{type:"string"},wslSupported:{type:"boolean"},wslDistros:{type:"array",items:{type:"string"}}},required:["profiles","platform","wslSupported","wslDistros"],additionalProperties:!1}},checkWslDistro:{input:{type:"object",properties:{distro:{type:"string"},binaryPath:{type:"string"}},required:["distro"],additionalProperties:!1},output:{type:"object",properties:{installed:{type:"boolean"},resolvedPath:{anyOf:[{type:"string"},{type:"null"}]},error:{anyOf:[{type:"string"},{type:"null"}]}},required:["installed","resolvedPath","error"],additionalProperties:!1}},addProfile:{input:{type:"object",properties:{name:{type:"string"},id:{type:"string"},distro:{type:"string"},binaryPath:{type:"string"}},required:["name","distro"],additionalProperties:!1},output:{type:"object",properties:{profile:Le,profiles:{type:"array",items:Le},agyInstalled:{type:"boolean"},agyPath:{anyOf:[{type:"string"},{type:"null"}]},warning:{anyOf:[{type:"string"},{type:"null"}]}},required:["profile","profiles","agyInstalled","agyPath","warning"],additionalProperties:!1}},removeProfile:{input:{type:"object",properties:{profileId:{type:"string"}},required:["profileId"],additionalProperties:!1},output:{type:"object",properties:{removedId:{type:"string"},profiles:{type:"array",items:Le}},required:["removedId","profiles"],additionalProperties:!1}}},events:{usageChanged:{schema:{type:"object",properties:{profileId:{type:"string"},usage:ht},required:["profileId","usage"],additionalProperties:!1}}}});var Ft=e.template("<div role=alert class=agy-alert data-tone=warning><span class=agy-alert-body>Adding a WSL2 Antigravity profile is currently supported on Windows only."),Bt=e.template("<div class=agy-sec><span class=agy-sec-title>Detected WSL2 distributions</span><div class=agy-distro-chips>"),Nt=e.template('<div class=agy-dialog-body><label class=agy-field><span class=agy-field-label>Display name</span><input type=text class=agy-input placeholder="Antigravity 2 (WSL)"></label><label class=agy-field><span class=agy-field-label>Profile ID</span><input type=text class=agy-input><span class=agy-field-hint></span></label><label class=agy-field><span class=agy-field-label>WSL2 distribution</span><input type=text class=agy-input placeholder=Ubuntu></label><div class=agy-actions-row></div><div class=agy-dialog-footer>'),wt=e.template("<div role=alert class=agy-alert data-tone=danger><span class=agy-alert-body>"),Gt=e.template("<button type=button class=agy-distro-chip>"),Qt=e.template('<div class=agy-alert data-tone=warning style="background:rgba(74, 222, 128, 0.12);border-color:rgba(74, 222, 128, 0.3);color:#86efac"><span class=agy-alert-body>'),Ht=e.template("<div class=agy-sec><div role=alert class=agy-alert data-tone=warning><span class=agy-alert-body></span></div><div class=agy-cmd-box><span>"),Jt=e.template("<div class=agy-dialog-body><div class=agy-profile-list></div><div class=agy-dialog-footer>"),Kt=e.template("<div class=agy-profile-row><div class=agy-profile-meta><div class=agy-profile-title><span></span><span class=agy-chip></span></div><span class=agy-profile-sub></span></div><div class=agy-profile-actions>"),Vt=e.template("<span class=agy-chip>"),Yt=e.template("<div class=agy-pop><div class=agy-status><div class=agy-status-main><span class=agy-dot aria-hidden=true></span><span class=agy-status-text></span></div><div class=agy-meta-chips><span class=agy-chip></span></div></div><div class=agy-sec><div class=agy-sec-head><span class=agy-sec-title>Approval mode</span></div><div role=group class=agy-mode-grid></div><p class=agy-hint></p></div><div class=agy-sec><div class=agy-sec-head><span class=agy-sec-title>ACP mode</span><span class=agy-sec-badge></span></div><div role=group class=agy-bridge-seg><button type=button class=agy-bridge-btn><span>Pure ACP</span></button><button type=button class=agy-bridge-btn><span>+ Code Mode</span></button></div><p class=agy-hint></p></div><div class=agy-sec><div class=agy-sec-head><span class=agy-sec-title>Quota &amp; resets</span><button type=button class=agy-usage-refresh><span>Refresh</span></button></div><div class=agy-usage-card></div></div><div class=agy-actions></div><div class=agy-actions-row>"),Zt=e.template("<div role=alert class=agy-alert><span class=agy-alert-icon aria-hidden=true></span><span class=agy-alert-body>"),Xt=e.template("<span class=agy-check-icon aria-hidden=true>"),er=e.template("<button type=button class=agy-seg-btn><span>"),xt=e.template("<p class=agy-hint>"),tr=e.template("<div class=agy-usage-group><span class=agy-usage-group-title>"),rr=e.template("<div class=agy-usage-bucket><div class=agy-usage-row><span class=agy-usage-label><span class=agy-usage-pct></span></span><span class=agy-usage-reset></span></div><div class=agy-usage-track><div class=agy-usage-fill>");const re="antigravity-acp",Ct=1e4,ar={auto:"Auto","accept-edits":"Accept edits",default:"Ask",plan:"Plan"},Ze=[{id:"auto",label:"Auto",detail:"Approves edits and shell commands automatically."},{id:"accept-edits",label:"Accept edits",detail:"Approves file edits; prompts before shell commands."},{id:"default",label:"Ask",detail:"Prompts before file edits and shell commands."},{id:"plan",label:"Plan",detail:"Creates a plan before executing changes."}];function ne(r){if(r instanceof Error)return r.message;if(typeof r=="string")return r;if(r&&typeof r=="object"&&typeof r.message=="string")return r.message;try{const u=JSON.stringify(r);return u===void 0?String(r):u}catch{return String(r)}}function nr(r){const u=r.trim().toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").replace(/-{2,}/g,"-");return u?u===re||u.startsWith(`${re}-`)?u.slice(0,48).replace(/-+$/,""):`${re}-${u}`.slice(0,48).replace(/-+$/,""):""}function $t(r,u){return r==="5h"?"5-hour":r==="weekly"?"Weekly":u}function St(r,u){if(!r)return"";const C=Date.parse(r);if(!Number.isFinite(C))return"";const y=C-u,h=new Date(C),q=h.getFullYear()===new Date(u).getFullYear()&&h.getMonth()===new Date(u).getMonth()&&h.getDate()===new Date(u).getDate()?h.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}):h.toLocaleDateString([],{month:"short",day:"numeric"})+" "+h.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});if(y<=0)return`resets ${q}`;const N=Math.max(1,Math.round(y/6e4)),H=Math.floor(N/1440),X=Math.floor(N%1440/60),f=N%60,w=H>0?`${H}d ${X}h`:X>0?`${X}h ${f}m`:`${f}m`;return`resets ${q} (${w})`}const _e=5;function ir(r){const u='<circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.5"/>';if(r<=0)return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${u}</svg>`;if(r>=100)return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${u}<circle cx="8" cy="8" r="4.75" fill="currentColor"/></svg>`;const C=2.375,y=2*Math.PI*C,h=(r/100*y).toFixed(3);return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${u}<circle cx="8" cy="8" r="${C}" fill="none" stroke="currentColor" stroke-width="${2*C}" stroke-dasharray="${h} ${y.toFixed(3)}" transform="rotate(-90 8 8)"/></svg>`}const sr=Object.fromEntries(Array.from({length:100/_e+1},(r,u)=>[`quota${u*_e}`,ir(u*_e)]));function Xe(r){return Math.max(0,Math.min(100,Math.ceil((1-r.remainingFraction)*100-1e-9)))}function or(r,u){const C=(u??"").toLowerCase(),y=C.includes("claude")||C.includes("gpt")?/claude|gpt/i:C.includes("gemini")||C.includes("orchestrator")?/gemini|orchestrator/i:null;if(y)return r.find(h=>y.test(h.name))??r.find(h=>y.test(h.description))}function lr(r){return r>=90?"low":r>=75?"warn":"ok"}function dr(r,u){return r.error?r.error:r.groups.map(C=>{const y=C.buckets.map(h=>{const W=Xe(h),q=St(h.resetTime,u);return`${$t(h.window,h.name)} ${W}% used${q?` (${q})`:""}`});return`${C.name}: ${y.join(" · ")}`}).join(`
`)}const cr=`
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

.agy-actions-row {
  display: flex;
  gap: 6px;
}

.agy-actions-row > * {
  flex: 1;
}

.agy-dialog-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 4px 0;
  font-family: var(--v2-font-family-sans, ui-sans-serif, system-ui, -apple-system, sans-serif);
  font-size: 13px;
  color: var(--v2-text-text-base, #fafafa);
}

.agy-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.agy-field-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--v2-text-text-base, #fafafa);
}

.agy-field-hint {
  font-size: 11px;
  color: var(--v2-text-text-muted, rgba(255, 255, 255, 0.55));
}

.agy-input {
  width: 100%;
  box-sizing: border-box;
  padding: 7px 9px;
  border-radius: 6px;
  border: 0.5px solid var(--v2-border-border-muted, rgba(255, 255, 255, 0.14));
  background: var(--v2-background-bg-base, #141414);
  color: var(--v2-text-text-base, #fafafa);
  font-size: 13px;
  font-family: inherit;
  outline: none;
}

.agy-input:focus {
  border-color: var(--v2-state-fg-info, #60a5fa);
}

.agy-distro-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.agy-distro-chip {
  padding: 4px 10px;
  border-radius: 6px;
  border: 0.5px solid var(--v2-border-border-muted, rgba(255, 255, 255, 0.14));
  background: var(--v2-background-bg-layer-01, #222);
  color: var(--v2-text-text-base, #fafafa);
  font-size: 12px;
  cursor: pointer;
}

.agy-distro-chip[aria-pressed="true"] {
  border-color: var(--v2-state-fg-info, #60a5fa);
  background: rgba(96, 165, 250, 0.16);
}

.agy-cmd-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 9px;
  border-radius: 6px;
  background: var(--v2-background-bg-base, #141414);
  border: 0.5px solid var(--v2-border-border-muted, rgba(255, 255, 255, 0.1));
  font-family: var(--v2-font-family-mono, ui-monospace, monospace);
  font-size: 11px;
  word-break: break-all;
}

.agy-profile-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.agy-profile-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 11px;
  border-radius: 7px;
  background: var(--v2-background-bg-base, #161616);
  border: 0.5px solid var(--v2-border-border-muted, rgba(255, 255, 255, 0.08));
}

.agy-profile-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.agy-profile-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 500;
}

.agy-profile-sub {
  font-size: 11px;
  color: var(--v2-text-text-muted, rgba(255, 255, 255, 0.55));
}

.agy-profile-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.agy-dialog-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 4px;
}
`,gr=te.Plugin.define({icons:sr,setup(r){r.add(te.Style,cr);const u=n.getOwner(),C=(t,a)=>n.runWithOwner(u,()=>r.dialogs.open(t,a)),y=()=>r.client.rpc(Wt),[h,W]=n.createSignal([{id:re,name:"Antigravity (ACP)",runnerType:"native",distro:null,binaryPath:null,source:"builtin",removable:!1,modelCount:9}]),[q,N]=n.createSignal(!0),[H,X]=n.createSignal([]),f=t=>t?t===re||t.startsWith(`${re}-`)?!0:h().some(a=>a.id===t):!1,w=(t,a)=>`${a}:${t}`,ie=new Map,Pe=new Set,pe=new Set,ue=new Map,fe=Ot(),ye=new Map,be=new Map,Ae=new Map,Me=new Map,me=new Map,ve=t=>{const a=(Ae.get(t)??0)+1;return Ae.set(t,a),a},se=t=>{let a=ie.get(t);return a||(a=n.createSignal(void 0),ie.set(t,a)),a},j=t=>({...t?{location:{directory:t}}:{},signal:r.signal}),Re=async t=>{if(!r.signal.aborted)try{const a=await y().listProfiles({},j(t));return r.signal.aborted||(W(a.profiles),N(a.wslSupported),X(a.wslDistros)),a}catch{return}};Re();const he=(t,a,s,l)=>{const o=w(t,a);if(l!==void 0){const p=Me.get(o)??0;if(l<p)return;Me.set(o,l)}else Me.set(o,Ae.get(o)??0);const[S,$]=se(o);n.untrack(S),Pe.add(o),ue.delete(o),$(s),fe.update(o,s),s.starting||be.delete(o),s.starting&&!r.signal.aborted&&n.untrack(()=>Be(t,a,void 0))},we=(t,a,s,l=!1)=>{if(!t||r.signal.aborted)return Promise.resolve();const o=w(t,a);if(!l){if(Pe.has(o)||pe.has(o))return Promise.resolve();const p=ue.get(o);if(p!==void 0&&Date.now()-p<Ct)return Promise.resolve()}const S=ve(o);pe.add(o);const $=y().getState({sessionID:t,profileId:a},j(s)).then(p=>{r.signal.aborted||he(t,a,p,S)}).catch(()=>{ue.set(o,Date.now())}).finally(()=>{pe.delete(o)});return me.set(o,$),$.finally(()=>{me.get(o)===$&&me.delete(o)}),$},Oe=new Map,De=new Set,We=new Set,Ie=new Map,et=new Map,tt=t=>{let a=Oe.get(t);return a||(a=n.createSignal(void 0),Oe.set(t,a)),a},Fe=(t,a)=>{if(a.error||a.groups.length===0||a.fetchedAt<(et.get(t)??0))return;const[s,l]=tt(t);(!s()||a.fetchedAt>=s().fetchedAt)&&l(a)},kt=(t,a)=>{if(De.has(t)||r.signal.aborted)return;De.add(t);const s=Ie.get(t)??0,l=()=>(Ie.get(t)??0)===s;queueMicrotask(()=>{y().getUsage({force:!1,profileId:t},j(a)).then(o=>{!r.signal.aborted&&l()&&Fe(t,o)}).catch(()=>{}).finally(()=>{l()&&De.delete(t)})})},rt=y().events;rt?.on&&rt.on("usageChanged",t=>{const a=t?.data;a?.profileId&&a.usage&&Fe(a.profileId,a.usage)},{signal:r.signal});const _t=t=>{Ie.set(t,(Ie.get(t)??0)+1),et.set(t,Date.now()),De.delete(t),Oe.get(t)?.[1](void 0),We.delete(t)},Pt=(t,a,s)=>{const l=w(t,a);if(!t||Pe.has(l)||pe.has(l))return;const o=ue.get(l);o!==void 0&&Date.now()-o<Ct||queueMicrotask(()=>{n.untrack(()=>we(t,a,s,!1))})},At=(t,a,s)=>{if(!t||r.signal.aborted)return;const l=w(t,a);if(!fe.shouldRequest(l,n.untrack(()=>se(l)[0]())))return;const o=ve(l);y().warmSession({sessionID:t,profileId:a},j(s)).then(S=>{fe.reply(l,S),!r.signal.aborted&&he(t,a,S,o)}).catch(()=>{fe.fail(l)})},Be=(t,a,s)=>{const l=w(t,a);if(!t||r.signal.aborted||ye.has(l))return;const o=be.get(l)??0;be.set(l,o+1);const S=Math.min(1500*Math.pow(2,o),12e3);ye.set(l,setTimeout(()=>{if(ye.delete(l),r.signal.aborted)return;if(!n.untrack(()=>se(l)[0]())?.starting){be.delete(l);return}const p=()=>we(t,a,s,!0),m=me.get(l);(m?m.then(p,p):p()).finally(()=>{if(r.signal.aborted)return;n.untrack(()=>se(l)[0]())?.starting&&n.untrack(()=>Be(t,a,s))})},S))},xe=()=>{const t=r.sessions.current();if(!t)return;const a=t.directory??t.location?.directory;return{sessionID:t.id,directory:a}},at=t=>{const a=r.screen.current();if(!a?.composer?.setModel)return!1;const s=["gemini-4-neon","gemini-4-argon","claude-sonnet-5-5","claude-opus-5-5"];for(const l of s)if(a.composer.setModel({providerID:t,modelID:l}))return!0;return!1},Ne=()=>{const a=r.screen.current()?.composer?.model()?.providerID;return f(a)?a:re},Ge=t=>{const a=xe();Re(a?.directory),C(s=>{const l=t?.trim()||"Antigravity 2 (WSL)",[o,S]=n.createSignal(l),[$,p]=n.createSignal(""),[m,F]=n.createSignal(H()[0]??"Ubuntu"),[v,_]=n.createSignal(!0),[A,R]=n.createSignal(!1),[J,B]=n.createSignal(null),[T,M]=n.createSignal(!1),[D,U]=n.createSignal(null),[O,Y]=n.createSignal(!1);n.createEffect(()=>{const b=H();b.length>0&&!m().trim()&&F(b[0])});const Z=()=>$().trim()||nr(o()),oe=()=>`wsl -d ${/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(m().trim())?m().trim():"Ubuntu"} -- bash -lc "curl -fsSL https://antigravity.google/cli/install.sh | bash && agy acp --login"`,ee=async()=>{const b=m().trim();if(!(!b||A())){R(!0),U(null);try{const G=await y().checkWslDistro({distro:b},j(a?.directory));B(G)}catch(G){B({installed:!1,resolvedPath:null,error:ne(G)})}finally{R(!1)}}},Qe=async()=>{try{await r.system.copy(oe()),Y(!0),setTimeout(()=>Y(!1),2e3)}catch{}},Ce=async()=>{if(!T()){U(null),M(!0);try{const b=await y().addProfile({name:o().trim(),...$().trim()?{id:$().trim()}:{},distro:m().trim()},j(a?.directory));W(b.profiles),v()&&setTimeout(()=>{at(b.profile.id)},150),r.toast.show({title:`Added ${b.profile.name}`,description:b.warning?b.warning:`WSL2 (${b.profile.distro}) profile ready and hot-reloaded.`,variant:b.warning?"default":"success",duration:b.warning?12e3:5e3}),s.close()}catch(b){U(ne(b))}finally{M(!1)}}};return e.createComponent(r.ui.Dialog,{title:"Add Antigravity Profile (WSL2)",description:"Run a second isolated Antigravity account concurrently inside WSL2 on Windows.",size:"normal",get children(){var b=Nt(),G=b.firstChild,He=G.firstChild,$e=He.nextSibling,ze=G.nextSibling,qe=ze.firstChild,le=qe.nextSibling,Ee=le.nextSibling,de=ze.nextSibling,je=de.firstChild,ce=je.nextSibling,i=de.nextSibling,c=i.nextSibling;return e.insert(b,e.createComponent(n.Show,{get when(){return!q()},get children(){return Ft()}}),G),e.insert(b,e.createComponent(n.Show,{get when(){return D()},children:d=>(()=>{var x=wt(),L=x.firstChild;return e.insert(L,d),x})()}),G),$e.$$input=d=>S(d.currentTarget.value),le.$$input=d=>p(d.currentTarget.value),e.insert(Ee,()=>`Provider ID: ${Z()||"(enter a name)"}`),e.insert(b,e.createComponent(n.Show,{get when(){return H().length>0},get children(){var d=Bt(),x=d.firstChild,L=x.nextSibling;return e.insert(L,e.createComponent(n.For,{get each(){return H()},children:I=>(()=>{var K=Gt();return K.$$click=()=>{F(I),B(null)},e.insert(K,I),e.effect(()=>e.setAttribute(K,"aria-pressed",m()===I)),K})()})),d}}),de),ce.$$input=d=>{F(d.currentTarget.value),B(null)},e.insert(i,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",get busy(){return A()},get disabled(){return!q()||!m().trim()},onClick:()=>{ee()},children:"Check WSL agy"})),e.insert(b,e.createComponent(n.Show,{get when(){return J()},children:d=>e.createComponent(n.Show,{get when(){return d().installed},get fallback(){return(()=>{var x=Ht(),L=x.firstChild,I=L.firstChild,K=L.nextSibling,Se=K.firstChild;return e.insert(I,()=>d().error||"agy not found in this WSL2 distro. Install and sign in first:"),e.insert(Se,oe),e.insert(K,e.createComponent(r.ui.Button,{size:"small",variant:"ghost",onClick:()=>{Qe()},get children(){return O()?"Copied":"Copy"}}),null),x})()},get children(){var x=Qt(),L=x.firstChild;return e.insert(L,()=>`Found agy in WSL2: ${d().resolvedPath}`),x}})}),c),e.insert(b,e.createComponent(r.ui.Switch,{label:"Select in current composer",description:"Switch the active session's model selector to this profile after creating it.",get checked(){return v()},onChange:_}),c),e.insert(c,e.createComponent(r.ui.Button,{size:"small",variant:"ghost",onClick:()=>s.close(),children:"Cancel"}),null),e.insert(c,e.createComponent(r.ui.Button,{size:"small",variant:"contrast",get busy(){return T()},get disabled(){return!q()||!o().trim()||!m().trim()},onClick:()=>{Ce()},children:"Add profile"}),null),e.effect(()=>e.setAttribute(le,"placeholder",Z()||"antigravity-acp-2")),e.effect(()=>$e.value=o()),e.effect(()=>le.value=$()),e.effect(()=>ce.value=m()),b}})})},nt=()=>{const t=xe();Re(t?.directory),C(a=>{const[s,l]=n.createSignal(null),[o,S]=n.createSignal(null),$=async p=>{if(!s()){S(null),l(p.id);try{const m=await y().removeProfile({profileId:p.id},j(t?.directory));W(m.profiles),_t(p.id),r.toast.show({title:`Removed ${p.name}`,variant:"success"})}catch(m){S(ne(m))}finally{l(null)}}};return e.createComponent(r.ui.Dialog,{title:"Manage Antigravity Profiles",description:"Switch between or manage isolated Antigravity ACP profiles.",size:"normal",get children(){var p=Jt(),m=p.firstChild,F=m.nextSibling;return e.insert(p,e.createComponent(n.Show,{get when(){return o()},children:v=>(()=>{var _=wt(),A=_.firstChild;return e.insert(A,v),_})()}),m),e.insert(m,e.createComponent(n.For,{get each(){return h()},children:v=>(()=>{var _=Kt(),A=_.firstChild,R=A.firstChild,J=R.firstChild,B=J.nextSibling,T=R.nextSibling,M=A.nextSibling;return e.insert(J,()=>v.name),e.insert(B,(()=>{var D=e.memo(()=>v.runnerType==="wsl");return()=>D()?`WSL2 · ${v.distro}`:"Native"})()),e.insert(T,()=>`${v.id} · ${v.modelCount} models`),e.insert(M,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",onClick:()=>{at(v.id),a.close()},children:"Use"}),null),e.insert(M,e.createComponent(n.Show,{get when(){return v.removable},get children(){return e.createComponent(r.ui.Button,{size:"small",variant:"ghost",get busy(){return s()===v.id},onClick:()=>{$(v)},children:"Remove"})}}),null),_})()})),e.insert(F,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",onClick:()=>{a.close(),Ge()},children:"+ Add profile"}),null),e.insert(F,e.createComponent(r.ui.Button,{size:"small",variant:"contrast",onClick:()=>a.close(),children:"Done"}),null),p}})})};function Mt(t){const a=n.createUniqueId(),[s,l]=n.createSignal(null),[o,S]=n.createSignal(!1),[$,p]=n.createSignal(!1),[m,F]=n.createSignal(void 0),[v,_]=n.createSignal(!1),[A,R]=n.createSignal(null),[J,B]=n.createSignal(Date.now()),T=()=>t.session.id,M=()=>t.session.directory,D=()=>{const i=t.screen.composer.model()?.providerID;return f(i)?i:re},U=()=>h().find(i=>i.id===D()),O=()=>se(w(T(),D()))[0]();let Y;const Z=async(i=!1)=>{const c=D();if(!(v()&&Y===c)){Y=c,_(!0);try{const d=await y().getUsage({force:i,profileId:c},j(M()));if(!r.signal.aborted){if(Fe(c,d),D()!==c)return;F(d),B(Date.now())}}catch(d){!r.signal.aborted&&D()===c&&F({fetchedAt:Date.now(),groups:[],error:ne(d)})}finally{Y===c&&(Y=void 0,_(!1))}}};n.createEffect(()=>{const i=T(),c=D(),d=M();n.untrack(()=>{we(i,c,d,!0),Z(!1)})}),n.createEffect(()=>{const i=O()?.cooldownUntil;if(!i||i<=Date.now())return;B(Date.now());const c=setInterval(()=>{const d=Date.now();B(d),d>=i&&clearInterval(c)},1e3);n.onCleanup(()=>clearInterval(c))});const oe=()=>O()?.mode??"auto",ee=()=>O()?.codeModeEnabled??!0,Qe=()=>Ze.find(i=>i.id===oe())??Ze[0],Ce=()=>{const i=O()?.cooldownUntil;if(!i)return 0;const c=i-J();return c>0?Math.ceil(c/1e3):0},b=()=>{const i=O();return i?.busy||i?.starting?"busy":Ce()>0?"cooldown":i?.lastError?"error":i?.connected?"connected":"idle"},G=()=>{const i=O();if(i?.busy)return"Running";if(i?.starting)return"Starting...";const c=Ce();return c>0?`Cooldown · ${c}s`:i?.lastError?"Error":i?.connected?"Connected":"Standby"},He=()=>{const i=A();if(i)return{tone:"danger",text:i};const c=Ce(),d=O();if(c>0)return{tone:"warning",text:`Circuit breaker paused requests for ${c}s after upstream API error${d?.lastError?`: ${d.lastError}`:"."}`};if(d?.lastError)return{tone:"danger",text:d.lastError}},$e=()=>{const i=O();return i?i.codeModeEnabled?i.relayedToolCount>0?`Code Mode (${i.relayedToolCount})`:"Code Mode":"Pure ACP":"Code Mode"},ze=async i=>{if(s()!==null||oe()===i)return;const c=T(),d=D(),x=M();R(null),l(i);const L=ve(w(c,d));try{const I=await y().setMode({sessionID:c,profileId:d,mode:i},j(x));he(c,d,I,L)}catch(I){R(ne(I))}finally{l(null)}},qe=async i=>{if(o()||ee()===i)return;const c=T(),d=D(),x=M();R(null),S(!0);const L=ve(w(c,d));try{const I=await y().setCodeMode({sessionID:c,profileId:d,codeModeEnabled:i},j(x));he(c,d,I,L),r.toast.show({title:"ACP mode updated",description:i?"Code Mode MCP attached (single 'oc' server, switching reconnects with a plain-text handoff of conversation context)":"Pure ACP — 100% native agy acp, zero bridged MCPs (switching reconnects with a plain-text handoff of conversation context)",variant:"success"})}catch(I){R(ne(I))}finally{S(!1)}},le=async()=>{if($())return;const i=T(),c=D(),d=M();R(null),p(!0);try{const x=await y().reloadModels({profileId:c},j(d));we(i,c,d,!0),r.toast.show({title:"Antigravity models refreshed",description:`${x.modelCount} models available`,variant:"success"})}catch(x){R(ne(x))}finally{p(!1)}},Ee=`${a}-mode`,de=`${a}-mode-hint`,je=`${a}-bridge`,ce=`${a}-bridge-hint`;return(()=>{var i=Yt(),c=i.firstChild,d=c.firstChild,x=d.firstChild,L=x.nextSibling,I=d.nextSibling,K=I.firstChild,Se=c.nextSibling,it=Se.firstChild,Dt=it.firstChild,Je=it.nextSibling,st=Je.nextSibling,ot=Se.nextSibling,lt=ot.firstChild,dt=lt.firstChild,It=dt.nextSibling,Ke=lt.nextSibling,ae=Ke.firstChild,zt=ae.firstChild,ge=ae.nextSibling,qt=ge.firstChild,ct=Ke.nextSibling,gt=ot.nextSibling,pt=gt.firstChild,Et=pt.firstChild,Te=Et.nextSibling,jt=Te.firstChild,Tt=pt.nextSibling,ut=gt.nextSibling,ft=ut.nextSibling;return e.insert(L,(()=>{var g=e.memo(()=>U()?.runnerType==="wsl");return()=>g()?`${U().name} · ${G()}`:G()})()),e.insert(I,e.createComponent(n.Show,{get when(){return U()?.runnerType==="wsl"},get children(){var g=Vt();return e.insert(g,()=>`WSL2 · ${U().distro}`),g}}),K),e.insert(K,$e),e.insert(i,e.createComponent(n.Show,{get when(){return He()},children:g=>(()=>{var P=Zt(),Q=P.firstChild,E=Q.nextSibling;return e.insert(Q,e.createComponent(r.ui.Icon,{get name(){return g().tone==="warning"?"warning":"circle-exclamation"},size:"small"})),e.insert(E,()=>g().text),e.effect(z=>{var k=g().tone,V=g().text;return k!==z.e&&e.setAttribute(P,"data-tone",z.e=k),V!==z.t&&e.setAttribute(P,"title",z.t=V),z},{e:void 0,t:void 0}),P})()}),Se),e.setAttribute(Dt,"id",Ee),e.setAttribute(Je,"aria-labelledby",Ee),e.insert(Je,e.createComponent(n.For,{each:Ze,children:g=>{const P=()=>oe()===g.id,Q=()=>s()===g.id;return(()=>{var E=er(),z=E.firstChild;return E.$$click=()=>{ze(g.id)},e.setAttribute(E,"aria-describedby",de),e.insert(z,()=>g.label),e.insert(E,e.createComponent(n.Show,{get when(){return!Q()},get fallback(){return e.createComponent(r.ui.Loader,{size:"small"})},get children(){return e.createComponent(n.Show,{get when(){return P()},get children(){var k=Xt();return e.insert(k,e.createComponent(r.ui.Icon,{name:"check-small",size:"small"})),k}})}}),null),e.effect(k=>{var V=P(),Ue=s()!==null;return V!==k.e&&e.setAttribute(E,"aria-pressed",k.e=V),Ue!==k.t&&(E.disabled=k.t=Ue),k},{e:void 0,t:void 0}),E})()}})),e.setAttribute(st,"id",de),e.insert(st,()=>Qe().detail),e.setAttribute(dt,"id",je),e.insert(It,$e),e.setAttribute(Ke,"aria-labelledby",je),ae.$$click=()=>{qe(!1)},e.setAttribute(ae,"aria-describedby",ce),e.insert(ae,e.createComponent(n.Show,{get when(){return e.memo(()=>!!o())()&&ee()},get children(){return e.createComponent(r.ui.Loader,{size:"small"})}}),zt),ge.$$click=()=>{qe(!0)},e.setAttribute(ge,"aria-describedby",ce),e.insert(ge,e.createComponent(n.Show,{get when(){return e.memo(()=>!!o())()&&!ee()},get children(){return e.createComponent(r.ui.Loader,{size:"small"})}}),qt),e.setAttribute(ct,"id",ce),e.insert(ct,()=>ee()?"Code Mode default: attaches only the single 'oc' Code Mode MCP server (zero prompt injection; switching reconnects with a plain-text handoff of conversation context).":"Pure ACP opt-out: mcpServers [], zero bridged MCPs, 100% native agy acp (switching reconnects with a plain-text handoff of conversation context)."),Te.$$click=()=>{Z(!0)},e.insert(Te,e.createComponent(n.Show,{get when(){return v()},get fallback(){return e.createComponent(r.ui.Icon,{name:"refresh",size:"small"})},get children(){return e.createComponent(r.ui.Loader,{size:"small"})}}),jt),e.insert(Tt,e.createComponent(n.Show,{get when(){return m()},get fallback(){return(()=>{var g=xt();return e.insert(g,()=>v()?"Loading quota...":"Click Refresh to load quota."),g})()},children:g=>e.createComponent(n.Show,{get when(){return e.memo(()=>!g().error)()&&g().groups.length>0},get fallback(){return(()=>{var P=xt();return e.insert(P,()=>g().error??"No quota data available."),P})()},get children(){return e.createComponent(n.For,{get each(){return g().groups},children:P=>(()=>{var Q=tr(),E=Q.firstChild;return e.insert(E,()=>P.name),e.insert(Q,e.createComponent(n.For,{get each(){return P.buckets},children:z=>{const k=Xe(z),V=lr(k),Ue=()=>St(z.resetTime,J());return(()=>{var Ve=rr(),yt=Ve.firstChild,Ye=yt.firstChild,bt=Ye.firstChild,Ut=Ye.nextSibling,Lt=yt.nextSibling,mt=Lt.firstChild;return e.insert(Ye,()=>$t(z.window,z.name),bt),e.insert(bt,`${k}% used`),e.insert(Ut,Ue),e.setAttribute(mt,"data-tone",V),e.setStyleProperty(mt,"width",`${k}%`),e.effect(()=>e.setAttribute(Ve,"title",z.description)),Ve})()}}),null),e.effect(()=>e.setAttribute(E,"title",P.description)),Q})()})}})})),e.insert(ut,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",icon:"refresh",get busy(){return $()},class:"agy-action-btn",onClick:()=>{le()},get children(){return`Models (${O()?.modelCount??9})`}})),e.insert(ft,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",icon:"plus",onClick:()=>Ge(),children:"Add profile"}),null),e.insert(ft,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",onClick:()=>nt(),children:"Manage"}),null),e.effect(g=>{var P=b(),Q=!ee(),E=o(),z=ee(),k=o(),V=v();return P!==g.e&&e.setAttribute(x,"data-state",g.e=P),Q!==g.t&&e.setAttribute(ae,"aria-pressed",g.t=Q),E!==g.a&&(ae.disabled=g.a=E),z!==g.o&&e.setAttribute(ge,"aria-pressed",g.o=z),k!==g.i&&(ge.disabled=g.i=k),V!==g.n&&(Te.disabled=g.n=V),g},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0,n:void 0}),i})()}return r.add(te.ComposerPill,{id:"controls",order:1e3,show(t){const a=t.screen.composer.model();if(!f(a?.providerID))return;const s=a.providerID,l=t.session.id,o=t.session.directory,S=w(l,s),[$]=n.untrack(()=>se(S));Pt(l,s,o),n.untrack(()=>At(l,s,o));const p=$(),m=p?.mode??"auto",F=!!(p?.cooldownUntil&&p.cooldownUntil>Date.now());p?.starting&&n.untrack(()=>Be(l,s,o));const v=ar[m];let _,A="Standby";p?.busy?(_="success",A="Running"):p?.starting?A="Starting...":F?(_="warning",A="Cooldown"):p?.lastError?(_="danger",A="Error"):p?.connected&&(_="success",A="Connected");const J=`${h().find(Z=>Z.id===s)?.name??"Antigravity ACP"} — ${A}`;We.has(s)||(We.add(s),n.untrack(()=>kt(s,o)));const[B]=n.untrack(()=>tt(s)),T=B(),M=T?or(T.groups,a?.modelID):void 0,D=M?M.buckets:(T?.groups??[]).flatMap(Z=>Z.buckets);if(D.length===0)return{icon:"brain",label:v,title:J,tone:_};const U=Math.max(...D.map(Xe)),O=Math.min(100,Math.max(0,Math.round(U/_e)*_e)),Y=U>=90?"danger":U>=75?"warning":void 0;return{icon:r.icons[`quota${O}`]??"brain",label:U>=75?`${U}% · ${v}`:v,title:`${J}${M?` (${M.name})`:""}`,tone:Y??_}},menu:t=>Mt(t)}),r.add(te.Command,()=>({id:"add-profile",title:"Antigravity ACP: Add Profile",description:"Add a second isolated Antigravity account via WSL2 (Windows)",keywords:"antigravity agy profile wsl account add new setup",section:"model",slash:{name:"agy-add-profile",arguments:!0},run:t=>{Ge(typeof t=="string"?t:void 0)}})),r.add(te.Command,()=>({id:"profiles",title:"Antigravity ACP: Manage Profiles",description:"View, switch, or remove Antigravity ACP profiles",keywords:"antigravity agy profiles accounts manage wsl remove",section:"model",slash:{name:"agy-profiles"},run:()=>{nt()}})),r.add(te.Command,()=>({id:"reset",title:"Antigravity ACP: Reset Session",section:"session",slash:{name:"agy-reset"},run:async()=>{const t=xe();if(!t)return;const a=Ne(),s=ve(w(t.sessionID,a)),l=await y().resetSession({sessionID:t.sessionID,profileId:a},j(t.directory));he(t.sessionID,a,l,s),r.toast.show({title:"Antigravity ACP session reset",variant:"success"})}})),r.add(te.Command,()=>({id:"reload",title:"Antigravity ACP: Reload Models",section:"model",slash:{name:"agy-reload"},run:async()=>{const t=xe(),a=Ne(),s=await y().reloadModels({profileId:a},j(t?.directory));t&&we(t.sessionID,a,t.directory,!0),r.toast.show({title:"Antigravity models refreshed",description:`${s.modelCount} models available`,variant:"success"})}})),r.add(te.Command,()=>({id:"usage",title:"Antigravity ACP: Show Quota & Resets",section:"session",slash:{name:"agy-usage"},run:async()=>{const t=xe(),a=Ne(),s=await y().getUsage({force:!0,profileId:a},j(t?.directory));r.toast.show({title:s.error?"Antigravity quota error":"Antigravity Quota & Resets",description:dr(s,Date.now()),variant:s.error?"error":"default",duration:1e4})}})),()=>{ie.clear(),Pe.clear(),pe.clear(),ue.clear(),fe.clear(),Ae.clear(),Me.clear(),me.clear();for(const t of ye.values())clearTimeout(t);ye.clear(),be.clear()}}});e.delegateEvents(["input","click"]);exports.default=gr;
