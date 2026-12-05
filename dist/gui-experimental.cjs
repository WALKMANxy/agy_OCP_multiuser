"use strict";Object.defineProperties(exports,{__esModule:{value:!0},[Symbol.toStringTag]:{value:"Module"}});const e=require("solid-js/web"),n=require("solid-js"),V=require("@opencode/plugin/gui"),Rt=require("@opencode/plugin/rpc");function Ot(){const r=new Set,u=y=>!!y&&(y.starting||y.warmed||y.connected);return{shouldRequest(y,f){return r.has(y)&&u(f)?!1:(r.add(y),!0)},update(y,f){u(f)||r.delete(y)},fail(y){r.delete(y)},clear(){r.clear()}}}const vt={type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"}},required:["sessionID"],additionalProperties:!1},Se={type:"object",properties:{sessionID:{type:"string"},mode:{type:"string",enum:["auto","accept-edits","default","plan"]},codeModeEnabled:{type:"boolean"},starting:{type:"boolean"},acpSessionId:{anyOf:[{type:"string"},{type:"null"}]},connected:{type:"boolean"},warmed:{type:"boolean"},busy:{type:"boolean"},modelCount:{type:"number"},relayedToolCount:{type:"number"},lastError:{anyOf:[{type:"string"},{type:"null"}]},cooldownUntil:{anyOf:[{type:"number"},{type:"null"}]}},required:["sessionID","mode","codeModeEnabled","starting","acpSessionId","connected","warmed","busy","modelCount","relayedToolCount","lastError","cooldownUntil"],additionalProperties:!1},Ue={type:"object",properties:{id:{type:"string"},name:{type:"string"},runnerType:{type:"string",enum:["native","wsl"]},distro:{anyOf:[{type:"string"},{type:"null"}]},binaryPath:{anyOf:[{type:"string"},{type:"null"}]},source:{type:"string",enum:["builtin","option","registry"]},removable:{type:"boolean"},modelCount:{type:"number"}},required:["id","name","runnerType","distro","binaryPath","source","removable","modelCount"],additionalProperties:!1},ht={type:"object",properties:{fetchedAt:{type:"number"},groups:{type:"array",items:{type:"object",properties:{name:{type:"string"},description:{type:"string"},buckets:{type:"array",items:{type:"object",properties:{id:{type:"string"},name:{type:"string"},window:{type:"string"},remainingFraction:{type:"number"},resetTime:{anyOf:[{type:"string"},{type:"null"}]},description:{type:"string"}},required:["id","name","window","remainingFraction","resetTime","description"],additionalProperties:!1}}},required:["name","description","buckets"],additionalProperties:!1}},error:{anyOf:[{type:"string"},{type:"null"}]}},required:["fetchedAt","groups","error"],additionalProperties:!1},Wt=Rt.Rpc.define({id:"antigravity-acp",methods:{getState:{input:vt,output:Se},setMode:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"},mode:{type:"string",enum:["auto","accept-edits","default","plan"]}},required:["sessionID","mode"],additionalProperties:!1},output:Se},setCodeMode:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"},codeModeEnabled:{type:"boolean"}},required:["sessionID","codeModeEnabled"],additionalProperties:!1},output:Se},resetSession:{input:vt,output:Se},warmSession:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"}},additionalProperties:!1},output:Se},reloadModels:{input:{type:"object",properties:{profileId:{type:"string"}},additionalProperties:!1},output:{type:"object",properties:{modelCount:{type:"number"}},required:["modelCount"],additionalProperties:!1}},getUsage:{input:{type:"object",properties:{force:{type:"boolean"},profileId:{type:"string"}},additionalProperties:!1},output:ht},listProfiles:{input:{type:"object",properties:{},additionalProperties:!1},output:{type:"object",properties:{profiles:{type:"array",items:Ue},platform:{type:"string"},wslSupported:{type:"boolean"},wslDistros:{type:"array",items:{type:"string"}}},required:["profiles","platform","wslSupported","wslDistros"],additionalProperties:!1}},checkWslDistro:{input:{type:"object",properties:{distro:{type:"string"},binaryPath:{type:"string"}},required:["distro"],additionalProperties:!1},output:{type:"object",properties:{installed:{type:"boolean"},resolvedPath:{anyOf:[{type:"string"},{type:"null"}]},error:{anyOf:[{type:"string"},{type:"null"}]}},required:["installed","resolvedPath","error"],additionalProperties:!1}},addProfile:{input:{type:"object",properties:{name:{type:"string"},id:{type:"string"},distro:{type:"string"},binaryPath:{type:"string"}},required:["name","distro"],additionalProperties:!1},output:{type:"object",properties:{profile:Ue,profiles:{type:"array",items:Ue},agyInstalled:{type:"boolean"},agyPath:{anyOf:[{type:"string"},{type:"null"}]},warning:{anyOf:[{type:"string"},{type:"null"}]}},required:["profile","profiles","agyInstalled","agyPath","warning"],additionalProperties:!1}},removeProfile:{input:{type:"object",properties:{profileId:{type:"string"}},required:["profileId"],additionalProperties:!1},output:{type:"object",properties:{removedId:{type:"string"},profiles:{type:"array",items:Ue}},required:["removedId","profiles"],additionalProperties:!1}}},events:{usageChanged:{schema:{type:"object",properties:{profileId:{type:"string"},usage:ht},required:["profileId","usage"],additionalProperties:!1}}}});var Ft=e.template("<div role=alert class=agy-alert data-tone=warning><span class=agy-alert-body>Adding a WSL2 Antigravity profile is currently supported on Windows only."),Bt=e.template("<div class=agy-sec><span class=agy-sec-title>Detected WSL2 distributions</span><div class=agy-distro-chips>"),Nt=e.template('<div class=agy-dialog-body><label class=agy-field><span class=agy-field-label>Display name</span><input type=text class=agy-input placeholder="Antigravity 2 (WSL)"></label><label class=agy-field><span class=agy-field-label>Profile ID</span><input type=text class=agy-input><span class=agy-field-hint></span></label><label class=agy-field><span class=agy-field-label>WSL2 distribution</span><input type=text class=agy-input placeholder=Ubuntu></label><div class=agy-actions-row></div><div class=agy-dialog-footer>'),wt=e.template("<div role=alert class=agy-alert data-tone=danger><span class=agy-alert-body>"),Gt=e.template("<button type=button class=agy-distro-chip>"),Qt=e.template('<div class=agy-alert data-tone=warning style="background:rgba(74, 222, 128, 0.12);border-color:rgba(74, 222, 128, 0.3);color:#86efac"><span class=agy-alert-body>'),Ht=e.template("<div class=agy-sec><div role=alert class=agy-alert data-tone=warning><span class=agy-alert-body></span></div><div class=agy-cmd-box><span>"),Jt=e.template("<div class=agy-dialog-body><div class=agy-profile-list></div><div class=agy-dialog-footer>"),Kt=e.template("<div class=agy-profile-row><div class=agy-profile-meta><div class=agy-profile-title><span></span><span class=agy-chip></span></div><span class=agy-profile-sub></span></div><div class=agy-profile-actions>"),Vt=e.template("<span class=agy-chip>"),Yt=e.template("<div class=agy-pop><div class=agy-status><div class=agy-status-main><span class=agy-dot aria-hidden=true></span><span class=agy-status-text></span></div><div class=agy-meta-chips><span class=agy-chip></span></div></div><div class=agy-sec><div class=agy-sec-head><span class=agy-sec-title>Approval mode</span></div><div role=group class=agy-mode-grid></div><p class=agy-hint></p></div><div class=agy-sec><div class=agy-sec-head><span class=agy-sec-title>ACP mode</span><span class=agy-sec-badge></span></div><div role=group class=agy-bridge-seg><button type=button class=agy-bridge-btn><span>Pure ACP</span></button><button type=button class=agy-bridge-btn><span>+ Code Mode</span></button></div><p class=agy-hint></p></div><div class=agy-sec><div class=agy-sec-head><span class=agy-sec-title>Quota &amp; resets</span><button type=button class=agy-usage-refresh><span>Refresh</span></button></div><div class=agy-usage-card></div></div><div class=agy-actions></div><div class=agy-actions-row>"),Zt=e.template("<div role=alert class=agy-alert><span class=agy-alert-icon aria-hidden=true></span><span class=agy-alert-body>"),Xt=e.template("<span class=agy-check-icon aria-hidden=true>"),er=e.template("<button type=button class=agy-seg-btn><span>"),xt=e.template("<p class=agy-hint>"),tr=e.template("<div class=agy-usage-group><span class=agy-usage-group-title>"),rr=e.template("<div class=agy-usage-bucket><div class=agy-usage-row><span class=agy-usage-label><span class=agy-usage-pct></span></span><span class=agy-usage-reset></span></div><div class=agy-usage-track><div class=agy-usage-fill>");const Y="antigravity-acp",Ct=1e4,ar={auto:"Auto","accept-edits":"Accept edits",default:"Ask",plan:"Plan"},Ze=[{id:"auto",label:"Auto",detail:"Approves edits and shell commands automatically."},{id:"accept-edits",label:"Accept edits",detail:"Approves file edits; prompts before shell commands."},{id:"default",label:"Ask",detail:"Prompts before file edits and shell commands."},{id:"plan",label:"Plan",detail:"Creates a plan before executing changes."}];function ee(r){if(r instanceof Error)return r.message;if(typeof r=="string")return r;if(r&&typeof r=="object"&&typeof r.message=="string")return r.message;try{const u=JSON.stringify(r);return u===void 0?String(r):u}catch{return String(r)}}function nr(r){const u=r.trim().toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").replace(/-{2,}/g,"-");return u?u===Y||u.startsWith(`${Y}-`)?u.slice(0,48).replace(/-+$/,""):`${Y}-${u}`.slice(0,48).replace(/-+$/,""):""}function $t(r,u){return r==="5h"?"5-hour":r==="weekly"?"Weekly":u}function St(r,u){if(!r)return"";const y=Date.parse(r);if(!Number.isFinite(y))return"";const f=y-u,h=new Date(y),Q=h.getFullYear()===new Date(u).getFullYear()&&h.getMonth()===new Date(u).getMonth()&&h.getDate()===new Date(u).getDate()?h.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}):h.toLocaleDateString([],{month:"short",day:"numeric"})+" "+h.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});if(f<=0)return`resets ${Q}`;const de=Math.max(1,Math.round(f/6e4)),Z=Math.floor(de/1440),ce=Math.floor(de%1440/60),re=de%60,L=Z>0?`${Z}d ${ce}h`:ce>0?`${ce}h ${re}m`:`${re}m`;return`resets ${Q} (${L})`}const ke=5;function ir(r){const u='<circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.5"/>';if(r<=0)return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${u}</svg>`;if(r>=100)return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${u}<circle cx="8" cy="8" r="4.75" fill="currentColor"/></svg>`;const y=2.375,f=2*Math.PI*y,h=(r/100*f).toFixed(3);return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${u}<circle cx="8" cy="8" r="${y}" fill="none" stroke="currentColor" stroke-width="${2*y}" stroke-dasharray="${h} ${f.toFixed(3)}" transform="rotate(-90 8 8)"/></svg>`}const sr=Object.fromEntries(Array.from({length:100/ke+1},(r,u)=>[`quota${u*ke}`,ir(u*ke)]));function Xe(r){return Math.max(0,Math.min(100,Math.ceil((1-r.remainingFraction)*100-1e-9)))}function or(r,u){const y=(u??"").toLowerCase(),f=y.includes("claude")||y.includes("gpt")?/claude|gpt/i:y.includes("gemini")||y.includes("orchestrator")?/gemini|orchestrator/i:null;if(f)return r.find(h=>f.test(h.name))??r.find(h=>f.test(h.description))}function lr(r){return r>=90?"low":r>=75?"warn":"ok"}function dr(r,u){return r.error?r.error:r.groups.map(y=>{const f=y.buckets.map(h=>{const te=Xe(h),Q=St(h.resetTime,u);return`${$t(h.window,h.name)} ${te}% used${Q?` (${Q})`:""}`});return`${y.name}: ${f.join(" · ")}`}).join(`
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
`,gr=V.Plugin.define({icons:sr,setup(r){r.add(V.Style,cr);const u=n.getOwner(),y=(t,a)=>n.runWithOwner(u,()=>r.dialogs.open(t,a)),f=()=>r.client.rpc(Wt),[h,te]=n.createSignal([{id:Y,name:"Antigravity (ACP)",runnerType:"native",distro:null,binaryPath:null,source:"builtin",removable:!1,modelCount:9}]),[Q,de]=n.createSignal(!0),[Z,ce]=n.createSignal([]),re=t=>t?t===Y||t.startsWith(`${Y}-`)?!0:h().some(a=>a.id===t):!1,L=(t,a)=>`${a}:${t}`,Le=new Map,_e=new Set,ge=new Set,pe=new Map,ue=Ot(),fe=new Map,ye=new Map,Pe=new Map,Ae=new Map,be=new Map,me=t=>{const a=(Pe.get(t)??0)+1;return Pe.set(t,a),a},ae=t=>{let a=Le.get(t);return a||(a=n.createSignal(void 0),Le.set(t,a)),a},z=t=>({...t?{location:{directory:t}}:{},signal:r.signal}),Re=async t=>{if(!r.signal.aborted)try{const a=await f().listProfiles({},z(t));return r.signal.aborted||(te(a.profiles),de(a.wslSupported),ce(a.wslDistros)),a}catch{return}};Re();const ve=(t,a,s,l)=>{const o=L(t,a);if(l!==void 0){const b=Ae.get(o)??0;if(l<b)return;Ae.set(o,l)}else Ae.set(o,Pe.get(o)??0);const[C,x]=ae(o),p=n.untrack(C);_e.add(o),pe.delete(o),x(s),p?.starting&&ue.update(o,s),s.starting||ye.delete(o),s.starting&&!r.signal.aborted&&n.untrack(()=>Be(t,a,void 0))},he=(t,a,s,l=!1)=>{if(!t||r.signal.aborted)return Promise.resolve();const o=L(t,a);if(!l){if(_e.has(o)||ge.has(o))return Promise.resolve();const p=pe.get(o);if(p!==void 0&&Date.now()-p<Ct)return Promise.resolve()}const C=me(o);ge.add(o);const x=f().getState({sessionID:t,profileId:a},z(s)).then(p=>{r.signal.aborted||ve(t,a,p,C)}).catch(()=>{pe.set(o,Date.now())}).finally(()=>{ge.delete(o)});return be.set(o,x),x.finally(()=>{be.get(o)===x&&be.delete(o)}),x},Oe=new Map,Me=new Set,We=new Set,De=new Map,et=new Map,tt=t=>{let a=Oe.get(t);return a||(a=n.createSignal(void 0),Oe.set(t,a)),a},Fe=(t,a)=>{if(a.error||a.groups.length===0||a.fetchedAt<(et.get(t)??0))return;const[s,l]=tt(t);(!s()||a.fetchedAt>=s().fetchedAt)&&l(a)},kt=(t,a)=>{if(Me.has(t)||r.signal.aborted)return;Me.add(t);const s=De.get(t)??0,l=()=>(De.get(t)??0)===s;queueMicrotask(()=>{f().getUsage({force:!1,profileId:t},z(a)).then(o=>{!r.signal.aborted&&l()&&Fe(t,o)}).catch(()=>{}).finally(()=>{l()&&Me.delete(t)})})},rt=f().events;rt?.on&&rt.on("usageChanged",t=>{const a=t?.data;a?.profileId&&a.usage&&Fe(a.profileId,a.usage)},{signal:r.signal});const _t=t=>{De.set(t,(De.get(t)??0)+1),et.set(t,Date.now()),Me.delete(t),Oe.get(t)?.[1](void 0),We.delete(t)},Pt=(t,a,s)=>{const l=L(t,a);if(!t||_e.has(l)||ge.has(l))return;const o=pe.get(l);o!==void 0&&Date.now()-o<Ct||queueMicrotask(()=>{n.untrack(()=>he(t,a,s,!1))})},At=(t,a,s)=>{if(!t||r.signal.aborted)return;const l=L(t,a);if(!ue.shouldRequest(l,n.untrack(()=>ae(l)[0]())))return;const o=me(l);f().warmSession({sessionID:t,profileId:a},z(s)).then(C=>{r.signal.aborted||(ue.update(l,C),ve(t,a,C,o))}).catch(()=>{ue.fail(l)})},Be=(t,a,s)=>{const l=L(t,a);if(!t||r.signal.aborted||fe.has(l))return;const o=ye.get(l)??0;ye.set(l,o+1);const C=Math.min(1500*Math.pow(2,o),12e3);fe.set(l,setTimeout(()=>{if(fe.delete(l),r.signal.aborted)return;if(!n.untrack(()=>ae(l)[0]())?.starting){ye.delete(l);return}const p=()=>he(t,a,s,!0),b=be.get(l);(b?b.then(p,p):p()).finally(()=>{if(r.signal.aborted)return;n.untrack(()=>ae(l)[0]())?.starting&&n.untrack(()=>Be(t,a,s))})},C))},we=()=>{const t=r.sessions.current();if(!t)return;const a=t.directory??t.location?.directory;return{sessionID:t.id,directory:a}},at=t=>{const a=r.screen.current();if(!a?.composer?.setModel)return!1;const s=["gemini-4-neon","gemini-4-argon","claude-sonnet-5-5","claude-opus-5-5"];for(const l of s)if(a.composer.setModel({providerID:t,modelID:l}))return!0;return!1},Ne=()=>{const a=r.screen.current()?.composer?.model()?.providerID;return re(a)?a:Y},Ge=t=>{const a=we();Re(a?.directory),y(s=>{const l=t?.trim()||"Antigravity 2 (WSL)",[o,C]=n.createSignal(l),[x,p]=n.createSignal(""),[b,R]=n.createSignal(Z()[0]??"Ubuntu"),[v,S]=n.createSignal(!0),[_,T]=n.createSignal(!1),[B,O]=n.createSignal(null),[q,P]=n.createSignal(!1),[A,E]=n.createSignal(null),[U,H]=n.createSignal(!1);n.createEffect(()=>{const m=Z();m.length>0&&!b().trim()&&R(m[0])});const J=()=>x().trim()||nr(o()),ne=()=>`wsl -d ${/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(b().trim())?b().trim():"Ubuntu"} -- bash -lc "curl -fsSL https://antigravity.google/cli/install.sh | bash && agy acp --login"`,K=async()=>{const m=b().trim();if(!(!m||_())){T(!0),E(null);try{const W=await f().checkWslDistro({distro:m},z(a?.directory));O(W)}catch(W){O({installed:!1,resolvedPath:null,error:ee(W)})}finally{T(!1)}}},Qe=async()=>{try{await r.system.copy(ne()),H(!0),setTimeout(()=>H(!1),2e3)}catch{}},xe=async()=>{if(!q()){E(null),P(!0);try{const m=await f().addProfile({name:o().trim(),...x().trim()?{id:x().trim()}:{},distro:b().trim()},z(a?.directory));te(m.profiles),v()&&setTimeout(()=>{at(m.profile.id)},150),r.toast.show({title:`Added ${m.profile.name}`,description:m.warning?m.warning:`WSL2 (${m.profile.distro}) profile ready and hot-reloaded.`,variant:m.warning?"default":"success",duration:m.warning?12e3:5e3}),s.close()}catch(m){E(ee(m))}finally{P(!1)}}};return e.createComponent(r.ui.Dialog,{title:"Add Antigravity Profile (WSL2)",description:"Run a second isolated Antigravity account concurrently inside WSL2 on Windows.",size:"normal",get children(){var m=Nt(),W=m.firstChild,He=W.firstChild,Ce=He.nextSibling,Ie=W.nextSibling,ze=Ie.firstChild,ie=ze.nextSibling,qe=ie.nextSibling,se=Ie.nextSibling,Ee=se.firstChild,oe=Ee.nextSibling,i=se.nextSibling,c=i.nextSibling;return e.insert(m,e.createComponent(n.Show,{get when(){return!Q()},get children(){return Ft()}}),W),e.insert(m,e.createComponent(n.Show,{get when(){return A()},children:d=>(()=>{var w=wt(),j=w.firstChild;return e.insert(j,d),w})()}),W),Ce.$$input=d=>C(d.currentTarget.value),ie.$$input=d=>p(d.currentTarget.value),e.insert(qe,()=>`Provider ID: ${J()||"(enter a name)"}`),e.insert(m,e.createComponent(n.Show,{get when(){return Z().length>0},get children(){var d=Bt(),w=d.firstChild,j=w.nextSibling;return e.insert(j,e.createComponent(n.For,{get each(){return Z()},children:M=>(()=>{var N=Gt();return N.$$click=()=>{R(M),O(null)},e.insert(N,M),e.effect(()=>e.setAttribute(N,"aria-pressed",b()===M)),N})()})),d}}),se),oe.$$input=d=>{R(d.currentTarget.value),O(null)},e.insert(i,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",get busy(){return _()},get disabled(){return!Q()||!b().trim()},onClick:()=>{K()},children:"Check WSL agy"})),e.insert(m,e.createComponent(n.Show,{get when(){return B()},children:d=>e.createComponent(n.Show,{get when(){return d().installed},get fallback(){return(()=>{var w=Ht(),j=w.firstChild,M=j.firstChild,N=j.nextSibling,$e=N.firstChild;return e.insert(M,()=>d().error||"agy not found in this WSL2 distro. Install and sign in first:"),e.insert($e,ne),e.insert(N,e.createComponent(r.ui.Button,{size:"small",variant:"ghost",onClick:()=>{Qe()},get children(){return U()?"Copied":"Copy"}}),null),w})()},get children(){var w=Qt(),j=w.firstChild;return e.insert(j,()=>`Found agy in WSL2: ${d().resolvedPath}`),w}})}),c),e.insert(m,e.createComponent(r.ui.Switch,{label:"Select in current composer",description:"Switch the active session's model selector to this profile after creating it.",get checked(){return v()},onChange:S}),c),e.insert(c,e.createComponent(r.ui.Button,{size:"small",variant:"ghost",onClick:()=>s.close(),children:"Cancel"}),null),e.insert(c,e.createComponent(r.ui.Button,{size:"small",variant:"contrast",get busy(){return q()},get disabled(){return!Q()||!o().trim()||!b().trim()},onClick:()=>{xe()},children:"Add profile"}),null),e.effect(()=>e.setAttribute(ie,"placeholder",J()||"antigravity-acp-2")),e.effect(()=>Ce.value=o()),e.effect(()=>ie.value=x()),e.effect(()=>oe.value=b()),m}})})},nt=()=>{const t=we();Re(t?.directory),y(a=>{const[s,l]=n.createSignal(null),[o,C]=n.createSignal(null),x=async p=>{if(!s()){C(null),l(p.id);try{const b=await f().removeProfile({profileId:p.id},z(t?.directory));te(b.profiles),_t(p.id),r.toast.show({title:`Removed ${p.name}`,variant:"success"})}catch(b){C(ee(b))}finally{l(null)}}};return e.createComponent(r.ui.Dialog,{title:"Manage Antigravity Profiles",description:"Switch between or manage isolated Antigravity ACP profiles.",size:"normal",get children(){var p=Jt(),b=p.firstChild,R=b.nextSibling;return e.insert(p,e.createComponent(n.Show,{get when(){return o()},children:v=>(()=>{var S=wt(),_=S.firstChild;return e.insert(_,v),S})()}),b),e.insert(b,e.createComponent(n.For,{get each(){return h()},children:v=>(()=>{var S=Kt(),_=S.firstChild,T=_.firstChild,B=T.firstChild,O=B.nextSibling,q=T.nextSibling,P=_.nextSibling;return e.insert(B,()=>v.name),e.insert(O,(()=>{var A=e.memo(()=>v.runnerType==="wsl");return()=>A()?`WSL2 · ${v.distro}`:"Native"})()),e.insert(q,()=>`${v.id} · ${v.modelCount} models`),e.insert(P,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",onClick:()=>{at(v.id),a.close()},children:"Use"}),null),e.insert(P,e.createComponent(n.Show,{get when(){return v.removable},get children(){return e.createComponent(r.ui.Button,{size:"small",variant:"ghost",get busy(){return s()===v.id},onClick:()=>{x(v)},children:"Remove"})}}),null),S})()})),e.insert(R,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",onClick:()=>{a.close(),Ge()},children:"+ Add profile"}),null),e.insert(R,e.createComponent(r.ui.Button,{size:"small",variant:"contrast",onClick:()=>a.close(),children:"Done"}),null),p}})})};function Mt(t){const a=n.createUniqueId(),[s,l]=n.createSignal(null),[o,C]=n.createSignal(!1),[x,p]=n.createSignal(!1),[b,R]=n.createSignal(void 0),[v,S]=n.createSignal(!1),[_,T]=n.createSignal(null),[B,O]=n.createSignal(Date.now()),q=()=>t.session.id,P=()=>t.session.directory,A=()=>{const i=t.screen.composer.model()?.providerID;return re(i)?i:Y},E=()=>h().find(i=>i.id===A()),U=()=>ae(L(q(),A()))[0]();let H;const J=async(i=!1)=>{const c=A();if(!(v()&&H===c)){H=c,S(!0);try{const d=await f().getUsage({force:i,profileId:c},z(P()));if(!r.signal.aborted){if(Fe(c,d),A()!==c)return;R(d),O(Date.now())}}catch(d){!r.signal.aborted&&A()===c&&R({fetchedAt:Date.now(),groups:[],error:ee(d)})}finally{H===c&&(H=void 0,S(!1))}}};n.createEffect(()=>{const i=q(),c=A(),d=P();n.untrack(()=>{he(i,c,d,!0),J(!1)})}),n.createEffect(()=>{const i=U()?.cooldownUntil;if(!i||i<=Date.now())return;O(Date.now());const c=setInterval(()=>{const d=Date.now();O(d),d>=i&&clearInterval(c)},1e3);n.onCleanup(()=>clearInterval(c))});const ne=()=>U()?.mode??"auto",K=()=>U()?.codeModeEnabled??!0,Qe=()=>Ze.find(i=>i.id===ne())??Ze[0],xe=()=>{const i=U()?.cooldownUntil;if(!i)return 0;const c=i-B();return c>0?Math.ceil(c/1e3):0},m=()=>{const i=U();return i?.busy||i?.starting?"busy":xe()>0?"cooldown":i?.lastError?"error":i?.connected?"connected":"idle"},W=()=>{const i=U();if(i?.busy)return"Running";if(i?.starting)return"Starting...";const c=xe();return c>0?`Cooldown · ${c}s`:i?.lastError?"Error":i?.connected?"Connected":"Standby"},He=()=>{const i=_();if(i)return{tone:"danger",text:i};const c=xe(),d=U();if(c>0)return{tone:"warning",text:`Circuit breaker paused requests for ${c}s after upstream API error${d?.lastError?`: ${d.lastError}`:"."}`};if(d?.lastError)return{tone:"danger",text:d.lastError}},Ce=()=>{const i=U();return i?i.codeModeEnabled?i.relayedToolCount>0?`Code Mode (${i.relayedToolCount})`:"Code Mode":"Pure ACP":"Code Mode"},Ie=async i=>{if(s()!==null||ne()===i)return;const c=q(),d=A(),w=P();T(null),l(i);const j=me(L(c,d));try{const M=await f().setMode({sessionID:c,profileId:d,mode:i},z(w));ve(c,d,M,j)}catch(M){T(ee(M))}finally{l(null)}},ze=async i=>{if(o()||K()===i)return;const c=q(),d=A(),w=P();T(null),C(!0);const j=me(L(c,d));try{const M=await f().setCodeMode({sessionID:c,profileId:d,codeModeEnabled:i},z(w));ve(c,d,M,j),r.toast.show({title:"ACP mode updated",description:i?"Code Mode MCP attached (single 'oc' server, switching reconnects with a plain-text handoff of conversation context)":"Pure ACP — 100% native agy acp, zero bridged MCPs (switching reconnects with a plain-text handoff of conversation context)",variant:"success"})}catch(M){T(ee(M))}finally{C(!1)}},ie=async()=>{if(x())return;const i=q(),c=A(),d=P();T(null),p(!0);try{const w=await f().reloadModels({profileId:c},z(d));he(i,c,d,!0),r.toast.show({title:"Antigravity models refreshed",description:`${w.modelCount} models available`,variant:"success"})}catch(w){T(ee(w))}finally{p(!1)}},qe=`${a}-mode`,se=`${a}-mode-hint`,Ee=`${a}-bridge`,oe=`${a}-bridge-hint`;return(()=>{var i=Yt(),c=i.firstChild,d=c.firstChild,w=d.firstChild,j=w.nextSibling,M=d.nextSibling,N=M.firstChild,$e=c.nextSibling,it=$e.firstChild,Dt=it.firstChild,Je=it.nextSibling,st=Je.nextSibling,ot=$e.nextSibling,lt=ot.firstChild,dt=lt.firstChild,It=dt.nextSibling,Ke=lt.nextSibling,X=Ke.firstChild,zt=X.firstChild,le=X.nextSibling,qt=le.firstChild,ct=Ke.nextSibling,gt=ot.nextSibling,pt=gt.firstChild,Et=pt.firstChild,je=Et.nextSibling,jt=je.firstChild,Tt=pt.nextSibling,ut=gt.nextSibling,ft=ut.nextSibling;return e.insert(j,(()=>{var g=e.memo(()=>E()?.runnerType==="wsl");return()=>g()?`${E().name} · ${W()}`:W()})()),e.insert(M,e.createComponent(n.Show,{get when(){return E()?.runnerType==="wsl"},get children(){var g=Vt();return e.insert(g,()=>`WSL2 · ${E().distro}`),g}}),N),e.insert(N,Ce),e.insert(i,e.createComponent(n.Show,{get when(){return He()},children:g=>(()=>{var k=Zt(),F=k.firstChild,I=F.nextSibling;return e.insert(F,e.createComponent(r.ui.Icon,{get name(){return g().tone==="warning"?"warning":"circle-exclamation"},size:"small"})),e.insert(I,()=>g().text),e.effect(D=>{var $=g().tone,G=g().text;return $!==D.e&&e.setAttribute(k,"data-tone",D.e=$),G!==D.t&&e.setAttribute(k,"title",D.t=G),D},{e:void 0,t:void 0}),k})()}),$e),e.setAttribute(Dt,"id",qe),e.setAttribute(Je,"aria-labelledby",qe),e.insert(Je,e.createComponent(n.For,{each:Ze,children:g=>{const k=()=>ne()===g.id,F=()=>s()===g.id;return(()=>{var I=er(),D=I.firstChild;return I.$$click=()=>{Ie(g.id)},e.setAttribute(I,"aria-describedby",se),e.insert(D,()=>g.label),e.insert(I,e.createComponent(n.Show,{get when(){return!F()},get fallback(){return e.createComponent(r.ui.Loader,{size:"small"})},get children(){return e.createComponent(n.Show,{get when(){return k()},get children(){var $=Xt();return e.insert($,e.createComponent(r.ui.Icon,{name:"check-small",size:"small"})),$}})}}),null),e.effect($=>{var G=k(),Te=s()!==null;return G!==$.e&&e.setAttribute(I,"aria-pressed",$.e=G),Te!==$.t&&(I.disabled=$.t=Te),$},{e:void 0,t:void 0}),I})()}})),e.setAttribute(st,"id",se),e.insert(st,()=>Qe().detail),e.setAttribute(dt,"id",Ee),e.insert(It,Ce),e.setAttribute(Ke,"aria-labelledby",Ee),X.$$click=()=>{ze(!1)},e.setAttribute(X,"aria-describedby",oe),e.insert(X,e.createComponent(n.Show,{get when(){return e.memo(()=>!!o())()&&K()},get children(){return e.createComponent(r.ui.Loader,{size:"small"})}}),zt),le.$$click=()=>{ze(!0)},e.setAttribute(le,"aria-describedby",oe),e.insert(le,e.createComponent(n.Show,{get when(){return e.memo(()=>!!o())()&&!K()},get children(){return e.createComponent(r.ui.Loader,{size:"small"})}}),qt),e.setAttribute(ct,"id",oe),e.insert(ct,()=>K()?"Code Mode default: attaches only the single 'oc' Code Mode MCP server (zero prompt injection; switching reconnects with a plain-text handoff of conversation context).":"Pure ACP opt-out: mcpServers [], zero bridged MCPs, 100% native agy acp (switching reconnects with a plain-text handoff of conversation context)."),je.$$click=()=>{J(!0)},e.insert(je,e.createComponent(n.Show,{get when(){return v()},get fallback(){return e.createComponent(r.ui.Icon,{name:"refresh",size:"small"})},get children(){return e.createComponent(r.ui.Loader,{size:"small"})}}),jt),e.insert(Tt,e.createComponent(n.Show,{get when(){return b()},get fallback(){return(()=>{var g=xt();return e.insert(g,()=>v()?"Loading quota...":"Click Refresh to load quota."),g})()},children:g=>e.createComponent(n.Show,{get when(){return e.memo(()=>!g().error)()&&g().groups.length>0},get fallback(){return(()=>{var k=xt();return e.insert(k,()=>g().error??"No quota data available."),k})()},get children(){return e.createComponent(n.For,{get each(){return g().groups},children:k=>(()=>{var F=tr(),I=F.firstChild;return e.insert(I,()=>k.name),e.insert(F,e.createComponent(n.For,{get each(){return k.buckets},children:D=>{const $=Xe(D),G=lr($),Te=()=>St(D.resetTime,B());return(()=>{var Ve=rr(),yt=Ve.firstChild,Ye=yt.firstChild,bt=Ye.firstChild,Ut=Ye.nextSibling,Lt=yt.nextSibling,mt=Lt.firstChild;return e.insert(Ye,()=>$t(D.window,D.name),bt),e.insert(bt,`${$}% used`),e.insert(Ut,Te),e.setAttribute(mt,"data-tone",G),e.setStyleProperty(mt,"width",`${$}%`),e.effect(()=>e.setAttribute(Ve,"title",D.description)),Ve})()}}),null),e.effect(()=>e.setAttribute(I,"title",k.description)),F})()})}})})),e.insert(ut,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",icon:"refresh",get busy(){return x()},class:"agy-action-btn",onClick:()=>{ie()},get children(){return`Models (${U()?.modelCount??9})`}})),e.insert(ft,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",icon:"plus",onClick:()=>Ge(),children:"Add profile"}),null),e.insert(ft,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",onClick:()=>nt(),children:"Manage"}),null),e.effect(g=>{var k=m(),F=!K(),I=o(),D=K(),$=o(),G=v();return k!==g.e&&e.setAttribute(w,"data-state",g.e=k),F!==g.t&&e.setAttribute(X,"aria-pressed",g.t=F),I!==g.a&&(X.disabled=g.a=I),D!==g.o&&e.setAttribute(le,"aria-pressed",g.o=D),$!==g.i&&(le.disabled=g.i=$),G!==g.n&&(je.disabled=g.n=G),g},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0,n:void 0}),i})()}return r.add(V.ComposerPill,{id:"controls",order:1e3,show(t){const a=t.screen.composer.model();if(!re(a?.providerID))return;const s=a.providerID,l=t.session.id,o=t.session.directory,C=L(l,s),[x]=n.untrack(()=>ae(C));Pt(l,s,o),n.untrack(()=>At(l,s,o));const p=x(),b=p?.mode??"auto",R=!!(p?.cooldownUntil&&p.cooldownUntil>Date.now());p?.starting&&n.untrack(()=>Be(l,s,o));const v=ar[b];let S,_="Standby";p?.busy?(S="success",_="Running"):p?.starting?_="Starting...":R?(S="warning",_="Cooldown"):p?.lastError?(S="danger",_="Error"):p?.connected&&(S="success",_="Connected");const B=`${h().find(J=>J.id===s)?.name??"Antigravity ACP"} — ${_}`;We.has(s)||(We.add(s),n.untrack(()=>kt(s,o)));const[O]=n.untrack(()=>tt(s)),q=O(),P=q?or(q.groups,a?.modelID):void 0,A=P?P.buckets:(q?.groups??[]).flatMap(J=>J.buckets);if(A.length===0)return{icon:"brain",label:v,title:B,tone:S};const E=Math.max(...A.map(Xe)),U=Math.min(100,Math.max(0,Math.round(E/ke)*ke)),H=E>=90?"danger":E>=75?"warning":void 0;return{icon:r.icons[`quota${U}`]??"brain",label:E>=75?`${E}% · ${v}`:v,title:`${B}${P?` (${P.name})`:""}`,tone:H??S}},menu:t=>Mt(t)}),r.add(V.Command,()=>({id:"add-profile",title:"Antigravity ACP: Add Profile",description:"Add a second isolated Antigravity account via WSL2 (Windows)",keywords:"antigravity agy profile wsl account add new setup",section:"model",slash:{name:"agy-add-profile",arguments:!0},run:t=>{Ge(typeof t=="string"?t:void 0)}})),r.add(V.Command,()=>({id:"profiles",title:"Antigravity ACP: Manage Profiles",description:"View, switch, or remove Antigravity ACP profiles",keywords:"antigravity agy profiles accounts manage wsl remove",section:"model",slash:{name:"agy-profiles"},run:()=>{nt()}})),r.add(V.Command,()=>({id:"reset",title:"Antigravity ACP: Reset Session",section:"session",slash:{name:"agy-reset"},run:async()=>{const t=we();if(!t)return;const a=Ne(),s=me(L(t.sessionID,a)),l=await f().resetSession({sessionID:t.sessionID,profileId:a},z(t.directory));ve(t.sessionID,a,l,s),r.toast.show({title:"Antigravity ACP session reset",variant:"success"})}})),r.add(V.Command,()=>({id:"reload",title:"Antigravity ACP: Reload Models",section:"model",slash:{name:"agy-reload"},run:async()=>{const t=we(),a=Ne(),s=await f().reloadModels({profileId:a},z(t?.directory));t&&he(t.sessionID,a,t.directory,!0),r.toast.show({title:"Antigravity models refreshed",description:`${s.modelCount} models available`,variant:"success"})}})),r.add(V.Command,()=>({id:"usage",title:"Antigravity ACP: Show Quota & Resets",section:"session",slash:{name:"agy-usage"},run:async()=>{const t=we(),a=Ne(),s=await f().getUsage({force:!0,profileId:a},z(t?.directory));r.toast.show({title:s.error?"Antigravity quota error":"Antigravity Quota & Resets",description:dr(s,Date.now()),variant:s.error?"error":"default",duration:1e4})}})),()=>{Le.clear(),_e.clear(),ge.clear(),pe.clear(),ue.clear(),Pe.clear(),Ae.clear(),be.clear();for(const t of fe.values())clearTimeout(t);fe.clear(),ye.clear()}}});e.delegateEvents(["input","click"]);exports.default=gr;
