"use strict";Object.defineProperties(exports,{__esModule:{value:!0},[Symbol.toStringTag]:{value:"Module"}});const e=require("solid-js/web"),n=require("solid-js"),V=require("@opencode/plugin/gui"),jt=require("@opencode/plugin/rpc"),ft={type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"}},required:["sessionID"],additionalProperties:!1},$e={type:"object",properties:{sessionID:{type:"string"},mode:{type:"string",enum:["auto","accept-edits","default","plan"]},codeModeEnabled:{type:"boolean"},starting:{type:"boolean"},acpSessionId:{anyOf:[{type:"string"},{type:"null"}]},connected:{type:"boolean"},busy:{type:"boolean"},modelCount:{type:"number"},relayedToolCount:{type:"number"},lastError:{anyOf:[{type:"string"},{type:"null"}]},cooldownUntil:{anyOf:[{type:"number"},{type:"null"}]}},required:["sessionID","mode","codeModeEnabled","starting","acpSessionId","connected","busy","modelCount","relayedToolCount","lastError","cooldownUntil"],additionalProperties:!1},Ee={type:"object",properties:{id:{type:"string"},name:{type:"string"},runnerType:{type:"string",enum:["native","wsl"]},distro:{anyOf:[{type:"string"},{type:"null"}]},binaryPath:{anyOf:[{type:"string"},{type:"null"}]},source:{type:"string",enum:["builtin","option","registry"]},removable:{type:"boolean"},modelCount:{type:"number"}},required:["id","name","runnerType","distro","binaryPath","source","removable","modelCount"],additionalProperties:!1},yt={type:"object",properties:{fetchedAt:{type:"number"},groups:{type:"array",items:{type:"object",properties:{name:{type:"string"},description:{type:"string"},buckets:{type:"array",items:{type:"object",properties:{id:{type:"string"},name:{type:"string"},window:{type:"string"},remainingFraction:{type:"number"},resetTime:{anyOf:[{type:"string"},{type:"null"}]},description:{type:"string"}},required:["id","name","window","remainingFraction","resetTime","description"],additionalProperties:!1}}},required:["name","description","buckets"],additionalProperties:!1}},error:{anyOf:[{type:"string"},{type:"null"}]}},required:["fetchedAt","groups","error"],additionalProperties:!1},Tt=jt.Rpc.define({id:"antigravity-acp",methods:{getState:{input:ft,output:$e},setMode:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"},mode:{type:"string",enum:["auto","accept-edits","default","plan"]}},required:["sessionID","mode"],additionalProperties:!1},output:$e},setCodeMode:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"},codeModeEnabled:{type:"boolean"}},required:["sessionID","codeModeEnabled"],additionalProperties:!1},output:$e},resetSession:{input:ft,output:$e},warmSession:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"}},additionalProperties:!1},output:$e},reloadModels:{input:{type:"object",properties:{profileId:{type:"string"}},additionalProperties:!1},output:{type:"object",properties:{modelCount:{type:"number"}},required:["modelCount"],additionalProperties:!1}},getUsage:{input:{type:"object",properties:{force:{type:"boolean"},profileId:{type:"string"}},additionalProperties:!1},output:yt},listProfiles:{input:{type:"object",properties:{},additionalProperties:!1},output:{type:"object",properties:{profiles:{type:"array",items:Ee},platform:{type:"string"},wslSupported:{type:"boolean"},wslDistros:{type:"array",items:{type:"string"}}},required:["profiles","platform","wslSupported","wslDistros"],additionalProperties:!1}},checkWslDistro:{input:{type:"object",properties:{distro:{type:"string"},binaryPath:{type:"string"}},required:["distro"],additionalProperties:!1},output:{type:"object",properties:{installed:{type:"boolean"},resolvedPath:{anyOf:[{type:"string"},{type:"null"}]},error:{anyOf:[{type:"string"},{type:"null"}]}},required:["installed","resolvedPath","error"],additionalProperties:!1}},addProfile:{input:{type:"object",properties:{name:{type:"string"},id:{type:"string"},distro:{type:"string"},binaryPath:{type:"string"}},required:["name","distro"],additionalProperties:!1},output:{type:"object",properties:{profile:Ee,profiles:{type:"array",items:Ee},agyInstalled:{type:"boolean"},agyPath:{anyOf:[{type:"string"},{type:"null"}]},warning:{anyOf:[{type:"string"},{type:"null"}]}},required:["profile","profiles","agyInstalled","agyPath","warning"],additionalProperties:!1}},removeProfile:{input:{type:"object",properties:{profileId:{type:"string"}},required:["profileId"],additionalProperties:!1},output:{type:"object",properties:{removedId:{type:"string"},profiles:{type:"array",items:Ee}},required:["removedId","profiles"],additionalProperties:!1}}},events:{usageChanged:{schema:{type:"object",properties:{profileId:{type:"string"},usage:yt},required:["profileId","usage"],additionalProperties:!1}}}});var Lt=e.template("<div role=alert class=agy-alert data-tone=warning><span class=agy-alert-body>Adding a WSL2 Antigravity profile is currently supported on Windows only."),Ut=e.template("<div class=agy-sec><span class=agy-sec-title>Detected WSL2 distributions</span><div class=agy-distro-chips>"),Ot=e.template('<div class=agy-dialog-body><label class=agy-field><span class=agy-field-label>Display name</span><input type=text class=agy-input placeholder="Antigravity 2 (WSL)"></label><label class=agy-field><span class=agy-field-label>Profile ID</span><input type=text class=agy-input><span class=agy-field-hint></span></label><label class=agy-field><span class=agy-field-label>WSL2 distribution</span><input type=text class=agy-input placeholder=Ubuntu></label><div class=agy-actions-row></div><div class=agy-dialog-footer>'),bt=e.template("<div role=alert class=agy-alert data-tone=danger><span class=agy-alert-body>"),Ft=e.template("<button type=button class=agy-distro-chip>"),Rt=e.template('<div class=agy-alert data-tone=warning style="background:rgba(74, 222, 128, 0.12);border-color:rgba(74, 222, 128, 0.3);color:#86efac"><span class=agy-alert-body>'),Wt=e.template("<div class=agy-sec><div role=alert class=agy-alert data-tone=warning><span class=agy-alert-body></span></div><div class=agy-cmd-box><span>"),Bt=e.template("<div class=agy-dialog-body><div class=agy-profile-list></div><div class=agy-dialog-footer>"),Nt=e.template("<div class=agy-profile-row><div class=agy-profile-meta><div class=agy-profile-title><span></span><span class=agy-chip></span></div><span class=agy-profile-sub></span></div><div class=agy-profile-actions>"),Qt=e.template("<span class=agy-chip>"),Gt=e.template("<div class=agy-pop><div class=agy-status><div class=agy-status-main><span class=agy-dot aria-hidden=true></span><span class=agy-status-text></span></div><div class=agy-meta-chips><span class=agy-chip></span></div></div><div class=agy-sec><div class=agy-sec-head><span class=agy-sec-title>Approval mode</span></div><div role=group class=agy-mode-grid></div><p class=agy-hint></p></div><div class=agy-sec><div class=agy-sec-head><span class=agy-sec-title>ACP mode</span><span class=agy-sec-badge></span></div><div role=group class=agy-bridge-seg><button type=button class=agy-bridge-btn><span>Pure ACP</span></button><button type=button class=agy-bridge-btn><span>+ Code Mode</span></button></div><p class=agy-hint></p></div><div class=agy-sec><div class=agy-sec-head><span class=agy-sec-title>Quota &amp; resets</span><button type=button class=agy-usage-refresh><span>Refresh</span></button></div><div class=agy-usage-card></div></div><div class=agy-actions></div><div class=agy-actions-row>"),Ht=e.template("<div role=alert class=agy-alert><span class=agy-alert-icon aria-hidden=true></span><span class=agy-alert-body>"),Jt=e.template("<span class=agy-check-icon aria-hidden=true>"),Kt=e.template("<button type=button class=agy-seg-btn><span>"),mt=e.template("<p class=agy-hint>"),Vt=e.template("<div class=agy-usage-group><span class=agy-usage-group-title>"),Yt=e.template("<div class=agy-usage-bucket><div class=agy-usage-row><span class=agy-usage-label><span class=agy-usage-pct></span></span><span class=agy-usage-reset></span></div><div class=agy-usage-track><div class=agy-usage-fill>");const Y="antigravity-acp",vt=1e4,Xt={auto:"Auto","accept-edits":"Accept edits",default:"Ask",plan:"Plan"},Ye=[{id:"auto",label:"Auto",detail:"Approves edits and shell commands automatically."},{id:"accept-edits",label:"Accept edits",detail:"Approves file edits; prompts before shell commands."},{id:"default",label:"Ask",detail:"Prompts before file edits and shell commands."},{id:"plan",label:"Plan",detail:"Creates a plan before executing changes."}];function ae(r){if(r instanceof Error)return r.message;if(typeof r=="string")return r;if(r&&typeof r=="object"&&typeof r.message=="string")return r.message;try{const u=JSON.stringify(r);return u===void 0?String(r):u}catch{return String(r)}}function Zt(r){const u=r.trim().toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").replace(/-{2,}/g,"-");return u?u===Y||u.startsWith(`${Y}-`)?u.slice(0,48).replace(/-+$/,""):`${Y}-${u}`.slice(0,48).replace(/-+$/,""):""}function ht(r,u){return r==="5h"?"5-hour":r==="weekly"?"Weekly":u}function wt(r,u){if(!r)return"";const $=Date.parse(r);if(!Number.isFinite($))return"";const f=$-u,h=new Date($),H=h.getFullYear()===new Date(u).getFullYear()&&h.getMonth()===new Date(u).getMonth()&&h.getDate()===new Date(u).getDate()?h.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}):h.toLocaleDateString([],{month:"short",day:"numeric"})+" "+h.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});if(f<=0)return`resets ${H}`;const de=Math.max(1,Math.round(f/6e4)),X=Math.floor(de/1440),ce=Math.floor(de%1440/60),ie=de%60,U=X>0?`${X}d ${ce}h`:ce>0?`${ce}h ${ie}m`:`${ie}m`;return`resets ${H} (${U})`}const Se=5;function er(r){const u='<circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.5"/>';if(r<=0)return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${u}</svg>`;if(r>=100)return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${u}<circle cx="8" cy="8" r="4.75" fill="currentColor"/></svg>`;const $=2.375,f=2*Math.PI*$,h=(r/100*f).toFixed(3);return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${u}<circle cx="8" cy="8" r="${$}" fill="none" stroke="currentColor" stroke-width="${2*$}" stroke-dasharray="${h} ${f.toFixed(3)}" transform="rotate(-90 8 8)"/></svg>`}const tr=Object.fromEntries(Array.from({length:100/Se+1},(r,u)=>[`quota${u*Se}`,er(u*Se)]));function rr(r){return Math.max(0,Math.min(100,Math.ceil((1-r.remainingFraction)*100-1e-9)))}function ar(r,u){const $=(u??"").toLowerCase(),f=$.includes("claude")||$.includes("gpt")?/claude|gpt/i:$.includes("gemini")||$.includes("orchestrator")?/gemini|orchestrator/i:null;if(f)return r.find(h=>f.test(h.name))??r.find(h=>f.test(h.description))}function nr(r){return r<=.15?"low":r<=.4?"warn":"ok"}function ir(r,u){return r.error?r.error:r.groups.map($=>{const f=$.buckets.map(h=>{const ne=Math.round(h.remainingFraction*100),H=wt(h.resetTime,u);return`${ht(h.window,h.name)} ${ne}%${H?` (${H})`:""}`});return`${$.name}: ${f.join(" · ")}`}).join(`
`)}const sr=`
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
`,or=V.Plugin.define({icons:tr,setup(r){r.add(V.Style,sr);const u=n.getOwner(),$=(t,a)=>n.runWithOwner(u,()=>r.dialogs.open(t,a)),f=()=>r.client.rpc(Tt),[h,ne]=n.createSignal([{id:Y,name:"Antigravity (ACP)",runnerType:"native",distro:null,binaryPath:null,source:"builtin",removable:!1,modelCount:9}]),[H,de]=n.createSignal(!0),[X,ce]=n.createSignal([]),ie=t=>t?t===Y||t.startsWith(`${Y}-`)?!0:h().some(a=>a.id===t):!1,U=(t,a)=>`${a}:${t}`,je=new Map,ke=new Set,ge=new Set,pe=new Map,Z=new Set,ue=new Map,fe=new Map,_e=new Map,Pe=new Map,ye=new Map,be=t=>{const a=(_e.get(t)??0)+1;return _e.set(t,a),a},se=t=>{let a=je.get(t);return a||(a=n.createSignal(void 0),je.set(t,a)),a},q=t=>({...t?{location:{directory:t}}:{},signal:r.signal}),Te=async t=>{if(!r.signal.aborted)try{const a=await f().listProfiles({},q(t));return r.signal.aborted||(ne(a.profiles),de(a.wslSupported),ce(a.wslDistros)),a}catch{return}};Te();const me=(t,a,s,o)=>{const l=U(t,a);if(o!==void 0){const b=Pe.get(l)??0;if(o<b)return;Pe.set(l,o)}else Pe.set(l,_e.get(l)??0);const[w,x]=se(l),g=n.untrack(w);ke.add(l),pe.delete(l),x(s),g?.starting&&!s.starting&&!s.connected&&Z.delete(l),s.starting||fe.delete(l),s.starting&&!r.signal.aborted&&n.untrack(()=>Re(t,a,void 0))},ve=(t,a,s,o=!1)=>{if(!t||r.signal.aborted)return Promise.resolve();const l=U(t,a);if(!o){if(ke.has(l)||ge.has(l))return Promise.resolve();const g=pe.get(l);if(g!==void 0&&Date.now()-g<vt)return Promise.resolve()}const w=be(l);ge.add(l);const x=f().getState({sessionID:t,profileId:a},q(s)).then(g=>{r.signal.aborted||me(t,a,g,w)}).catch(()=>{pe.set(l,Date.now())}).finally(()=>{ge.delete(l)});return ye.set(l,x),x.finally(()=>{ye.get(l)===x&&ye.delete(l)}),x},Le=new Map,Ue=new Set,Oe=new Set,Xe=t=>{let a=Le.get(t);return a||(a=n.createSignal(void 0),Le.set(t,a)),a},Fe=(t,a)=>{if(a.error||a.groups.length===0)return;const[s,o]=Xe(t);(!s()||a.fetchedAt>=s().fetchedAt)&&o(a)},xt=(t,a)=>{Ue.has(t)||r.signal.aborted||(Ue.add(t),queueMicrotask(()=>{f().getUsage({force:!1,profileId:t},q(a)).then(s=>{r.signal.aborted||Fe(t,s)}).catch(()=>{}).finally(()=>Ue.delete(t))}))},Ze=f().events;Ze?.on&&Ze.on("usageChanged",t=>{const a=t?.data;a?.profileId&&a.usage&&Fe(a.profileId,a.usage)},{signal:r.signal});const Ct=t=>{Le.get(t)?.[1](void 0),Oe.delete(t)},$t=(t,a,s)=>{const o=U(t,a);if(!t||ke.has(o)||ge.has(o))return;const l=pe.get(o);l!==void 0&&Date.now()-l<vt||queueMicrotask(()=>{n.untrack(()=>ve(t,a,s,!1))})},St=(t,a,s)=>{if(!t||r.signal.aborted)return;const o=U(t,a);if(Z.has(o)){const w=n.untrack(()=>se(o)[0]());if(w?.connected||w?.starting)return;Z.delete(o)}Z.add(o);const l=be(o);f().warmSession({sessionID:t,profileId:a},q(s)).then(w=>{r.signal.aborted||(!w.starting&&!w.connected&&Z.delete(o),me(t,a,w,l))}).catch(()=>{Z.delete(o)})},Re=(t,a,s)=>{const o=U(t,a);if(!t||r.signal.aborted||ue.has(o))return;const l=fe.get(o)??0;fe.set(o,l+1);const w=Math.min(1500*Math.pow(2,l),12e3);ue.set(o,setTimeout(()=>{if(ue.delete(o),r.signal.aborted)return;if(!n.untrack(()=>se(o)[0]())?.starting){fe.delete(o);return}const g=()=>ve(t,a,s,!0),b=ye.get(o);(b?b.then(g,g):g()).finally(()=>{if(r.signal.aborted)return;n.untrack(()=>se(o)[0]())?.starting&&n.untrack(()=>Re(t,a,s))})},w))},he=()=>{const t=r.sessions.current();if(!t)return;const a=t.directory??t.location?.directory;return{sessionID:t.id,directory:a}},et=t=>{const a=r.screen.current();if(!a?.composer?.setModel)return!1;const s=["gemini-4-neon","gemini-4-argon","claude-sonnet-5-5","claude-opus-5-5"];for(const o of s)if(a.composer.setModel({providerID:t,modelID:o}))return!0;return!1},We=()=>{const a=r.screen.current()?.composer?.model()?.providerID;return ie(a)?a:Y},Be=t=>{const a=he();Te(a?.directory),$(s=>{const o=t?.trim()||"Antigravity 2 (WSL)",[l,w]=n.createSignal(o),[x,g]=n.createSignal(""),[b,O]=n.createSignal(X()[0]??"Ubuntu"),[v,S]=n.createSignal(!0),[A,T]=n.createSignal(!1),[B,F]=n.createSignal(null),[E,M]=n.createSignal(!1),[D,j]=n.createSignal(null),[L,ee]=n.createSignal(!1);n.createEffect(()=>{const y=X();y.length>0&&!b().trim()&&O(y[0])});const N=()=>x().trim()||Zt(l()),J=()=>`wsl -d ${b().trim()||"Ubuntu"} -- bash -lc "curl -fsSL https://antigravity.google/cli/install.sh | bash && agy acp --login"`,Ne=async()=>{const y=b().trim();if(!(!y||A())){T(!0),j(null);try{const Q=await f().checkWslDistro({distro:y},q(a?.directory));F(Q)}catch(Q){F({installed:!1,resolvedPath:null,error:ae(Q)})}finally{T(!1)}}},we=async()=>{try{await r.system.copy(J()),ee(!0),setTimeout(()=>ee(!1),2e3)}catch{}},Qe=async()=>{if(!E()){j(null),M(!0);try{const y=await f().addProfile({name:l().trim(),...x().trim()?{id:x().trim()}:{},distro:b().trim()},q(a?.directory));ne(y.profiles),v()&&setTimeout(()=>{et(y.profile.id)},150),r.toast.show({title:`Added ${y.profile.name}`,description:y.warning?y.warning:`WSL2 (${y.profile.distro}) profile ready and hot-reloaded.`,variant:y.warning?"default":"success",duration:y.warning?12e3:5e3}),s.close()}catch(y){j(ae(y))}finally{M(!1)}}};return e.createComponent(r.ui.Dialog,{title:"Add Antigravity Profile (WSL2)",description:"Run a second isolated Antigravity account concurrently inside WSL2 on Windows.",size:"normal",get children(){var y=Ot(),Q=y.firstChild,Ae=Q.firstChild,Me=Ae.nextSibling,xe=Q.nextSibling,Ge=xe.firstChild,te=Ge.nextSibling,Ie=te.nextSibling,oe=xe.nextSibling,Ce=oe.firstChild,i=Ce.nextSibling,c=oe.nextSibling,p=c.nextSibling;return e.insert(y,e.createComponent(n.Show,{get when(){return!H()},get children(){return Lt()}}),Q),e.insert(y,e.createComponent(n.Show,{get when(){return D()},children:m=>(()=>{var I=bt(),C=I.firstChild;return e.insert(C,m),I})()}),Q),Me.$$input=m=>w(m.currentTarget.value),te.$$input=m=>g(m.currentTarget.value),e.insert(Ie,()=>`Provider ID: ${N()||"(enter a name)"}`),e.insert(y,e.createComponent(n.Show,{get when(){return X().length>0},get children(){var m=Ut(),I=m.firstChild,C=I.nextSibling;return e.insert(C,e.createComponent(n.For,{get each(){return X()},children:K=>(()=>{var R=Ft();return R.$$click=()=>{O(K),F(null)},e.insert(R,K),e.effect(()=>e.setAttribute(R,"aria-pressed",b()===K)),R})()})),m}}),oe),i.$$input=m=>{O(m.currentTarget.value),F(null)},e.insert(c,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",get busy(){return A()},get disabled(){return!H()||!b().trim()},onClick:()=>{Ne()},children:"Check WSL agy"})),e.insert(y,e.createComponent(n.Show,{get when(){return B()},children:m=>e.createComponent(n.Show,{get when(){return m().installed},get fallback(){return(()=>{var I=Wt(),C=I.firstChild,K=C.firstChild,R=C.nextSibling,De=R.firstChild;return e.insert(K,()=>m().error||"agy not found in this WSL2 distro. Install and sign in first:"),e.insert(De,J),e.insert(R,e.createComponent(r.ui.Button,{size:"small",variant:"ghost",onClick:()=>{we()},get children(){return L()?"Copied":"Copy"}}),null),I})()},get children(){var I=Rt(),C=I.firstChild;return e.insert(C,()=>`Found agy in WSL2: ${m().resolvedPath}`),I}})}),p),e.insert(y,e.createComponent(r.ui.Switch,{label:"Select in current composer",description:"Switch the active session's model selector to this profile after creating it.",get checked(){return v()},onChange:S}),p),e.insert(p,e.createComponent(r.ui.Button,{size:"small",variant:"ghost",onClick:()=>s.close(),children:"Cancel"}),null),e.insert(p,e.createComponent(r.ui.Button,{size:"small",variant:"contrast",get busy(){return E()},get disabled(){return!H()||!l().trim()||!b().trim()},onClick:()=>{Qe()},children:"Add profile"}),null),e.effect(()=>e.setAttribute(te,"placeholder",N()||"antigravity-acp-2")),e.effect(()=>Me.value=l()),e.effect(()=>te.value=x()),e.effect(()=>i.value=b()),y}})})},tt=()=>{const t=he();Te(t?.directory),$(a=>{const[s,o]=n.createSignal(null),[l,w]=n.createSignal(null),x=async g=>{if(!s()){w(null),o(g.id);try{const b=await f().removeProfile({profileId:g.id},q(t?.directory));ne(b.profiles),Ct(g.id),r.toast.show({title:`Removed ${g.name}`,variant:"success"})}catch(b){w(ae(b))}finally{o(null)}}};return e.createComponent(r.ui.Dialog,{title:"Manage Antigravity Profiles",description:"Switch between or manage isolated Antigravity ACP profiles.",size:"normal",get children(){var g=Bt(),b=g.firstChild,O=b.nextSibling;return e.insert(g,e.createComponent(n.Show,{get when(){return l()},children:v=>(()=>{var S=bt(),A=S.firstChild;return e.insert(A,v),S})()}),b),e.insert(b,e.createComponent(n.For,{get each(){return h()},children:v=>(()=>{var S=Nt(),A=S.firstChild,T=A.firstChild,B=T.firstChild,F=B.nextSibling,E=T.nextSibling,M=A.nextSibling;return e.insert(B,()=>v.name),e.insert(F,(()=>{var D=e.memo(()=>v.runnerType==="wsl");return()=>D()?`WSL2 · ${v.distro}`:"Native"})()),e.insert(E,()=>`${v.id} · ${v.modelCount} models`),e.insert(M,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",onClick:()=>{et(v.id),a.close()},children:"Use"}),null),e.insert(M,e.createComponent(n.Show,{get when(){return v.removable},get children(){return e.createComponent(r.ui.Button,{size:"small",variant:"ghost",get busy(){return s()===v.id},onClick:()=>{x(v)},children:"Remove"})}}),null),S})()})),e.insert(O,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",onClick:()=>{a.close(),Be()},children:"+ Add profile"}),null),e.insert(O,e.createComponent(r.ui.Button,{size:"small",variant:"contrast",onClick:()=>a.close(),children:"Done"}),null),g}})})};function kt(t){const a=n.createUniqueId(),[s,o]=n.createSignal(null),[l,w]=n.createSignal(!1),[x,g]=n.createSignal(!1),[b,O]=n.createSignal(void 0),[v,S]=n.createSignal(!1),[A,T]=n.createSignal(null),[B,F]=n.createSignal(Date.now()),E=()=>t.session.id,M=()=>t.session.directory,D=()=>{const i=t.screen.composer.model()?.providerID;return ie(i)?i:Y},j=()=>h().find(i=>i.id===D()),L=()=>se(U(E(),D()))[0](),ee=async(i=!1)=>{if(v())return;S(!0);const c=D();try{const p=await f().getUsage({force:i,profileId:c},q(M()));if(!r.signal.aborted){if(Fe(c,p),D()!==c)return;O(p),F(Date.now())}}catch(p){r.signal.aborted||O({fetchedAt:Date.now(),groups:[],error:ae(p)})}finally{S(!1)}};n.createEffect(()=>{const i=E(),c=D(),p=M();n.untrack(()=>{ve(i,c,p,!0),ee(!1)})}),n.createEffect(()=>{const i=L()?.cooldownUntil;if(!i||i<=Date.now())return;F(Date.now());const c=setInterval(()=>{const p=Date.now();F(p),p>=i&&clearInterval(c)},1e3);n.onCleanup(()=>clearInterval(c))});const N=()=>L()?.mode??"auto",J=()=>L()?.codeModeEnabled??!0,Ne=()=>Ye.find(i=>i.id===N())??Ye[0],we=()=>{const i=L()?.cooldownUntil;if(!i)return 0;const c=i-B();return c>0?Math.ceil(c/1e3):0},Qe=()=>{const i=L();return i?.busy||i?.starting?"busy":we()>0?"cooldown":i?.lastError?"error":i?.connected?"connected":"idle"},y=()=>{const i=L();if(i?.busy)return"Running";if(i?.starting)return"Starting...";const c=we();return c>0?`Cooldown · ${c}s`:i?.lastError?"Error":i?.connected?"Connected":"Standby"},Q=()=>{const i=A();if(i)return{tone:"danger",text:i};const c=we(),p=L();if(c>0)return{tone:"warning",text:`Circuit breaker paused requests for ${c}s after upstream API error${p?.lastError?`: ${p.lastError}`:"."}`};if(p?.lastError)return{tone:"danger",text:p.lastError}},Ae=()=>{const i=L();return i?i.codeModeEnabled?i.relayedToolCount>0?`Code Mode (${i.relayedToolCount})`:"Code Mode":"Pure ACP":"Code Mode"},Me=async i=>{if(s()!==null||N()===i)return;const c=E(),p=D(),m=M();T(null),o(i);const I=be(U(c,p));try{const C=await f().setMode({sessionID:c,profileId:p,mode:i},q(m));me(c,p,C,I)}catch(C){T(ae(C))}finally{o(null)}},xe=async i=>{if(l()||J()===i)return;const c=E(),p=D(),m=M();T(null),w(!0);const I=be(U(c,p));try{const C=await f().setCodeMode({sessionID:c,profileId:p,codeModeEnabled:i},q(m));me(c,p,C,I),r.toast.show({title:"ACP mode updated",description:i?"Code Mode MCP attached (single 'oc' server, switching reconnects with a plain-text handoff of conversation context)":"Pure ACP — 100% native agy acp, zero bridged MCPs (switching reconnects with a plain-text handoff of conversation context)",variant:"success"})}catch(C){T(ae(C))}finally{w(!1)}},Ge=async()=>{if(x())return;const i=E(),c=D(),p=M();T(null),g(!0);try{const m=await f().reloadModels({profileId:c},q(p));ve(i,c,p,!0),r.toast.show({title:"Antigravity models refreshed",description:`${m.modelCount} models available`,variant:"success"})}catch(m){T(ae(m))}finally{g(!1)}},te=`${a}-mode`,Ie=`${a}-mode-hint`,oe=`${a}-bridge`,Ce=`${a}-bridge-hint`;return(()=>{var i=Gt(),c=i.firstChild,p=c.firstChild,m=p.firstChild,I=m.nextSibling,C=p.nextSibling,K=C.firstChild,R=c.nextSibling,De=R.firstChild,_t=De.firstChild,He=De.nextSibling,rt=He.nextSibling,at=R.nextSibling,nt=at.firstChild,it=nt.firstChild,Pt=it.nextSibling,Je=nt.nextSibling,re=Je.firstChild,At=re.firstChild,le=re.nextSibling,Mt=le.firstChild,st=Je.nextSibling,ot=at.nextSibling,lt=ot.firstChild,It=lt.firstChild,ze=It.nextSibling,Dt=ze.firstChild,zt=lt.nextSibling,dt=ot.nextSibling,ct=dt.nextSibling;return e.insert(I,(()=>{var d=e.memo(()=>j()?.runnerType==="wsl");return()=>d()?`${j().name} · ${y()}`:y()})()),e.insert(C,e.createComponent(n.Show,{get when(){return j()?.runnerType==="wsl"},get children(){var d=Qt();return e.insert(d,()=>`WSL2 · ${j().distro}`),d}}),K),e.insert(K,Ae),e.insert(i,e.createComponent(n.Show,{get when(){return Q()},children:d=>(()=>{var k=Ht(),W=k.firstChild,z=W.nextSibling;return e.insert(W,e.createComponent(r.ui.Icon,{get name(){return d().tone==="warning"?"warning":"circle-exclamation"},size:"small"})),e.insert(z,()=>d().text),e.effect(_=>{var P=d().tone,G=d().text;return P!==_.e&&e.setAttribute(k,"data-tone",_.e=P),G!==_.t&&e.setAttribute(k,"title",_.t=G),_},{e:void 0,t:void 0}),k})()}),R),e.setAttribute(_t,"id",te),e.setAttribute(He,"aria-labelledby",te),e.insert(He,e.createComponent(n.For,{each:Ye,children:d=>{const k=()=>N()===d.id,W=()=>s()===d.id;return(()=>{var z=Kt(),_=z.firstChild;return z.$$click=()=>{Me(d.id)},e.setAttribute(z,"aria-describedby",Ie),e.insert(_,()=>d.label),e.insert(z,e.createComponent(n.Show,{get when(){return!W()},get fallback(){return e.createComponent(r.ui.Loader,{size:"small"})},get children(){return e.createComponent(n.Show,{get when(){return k()},get children(){var P=Jt();return e.insert(P,e.createComponent(r.ui.Icon,{name:"check-small",size:"small"})),P}})}}),null),e.effect(P=>{var G=k(),qe=s()!==null;return G!==P.e&&e.setAttribute(z,"aria-pressed",P.e=G),qe!==P.t&&(z.disabled=P.t=qe),P},{e:void 0,t:void 0}),z})()}})),e.setAttribute(rt,"id",Ie),e.insert(rt,()=>Ne().detail),e.setAttribute(it,"id",oe),e.insert(Pt,Ae),e.setAttribute(Je,"aria-labelledby",oe),re.$$click=()=>{xe(!1)},e.setAttribute(re,"aria-describedby",Ce),e.insert(re,e.createComponent(n.Show,{get when(){return e.memo(()=>!!l())()&&J()},get children(){return e.createComponent(r.ui.Loader,{size:"small"})}}),At),le.$$click=()=>{xe(!0)},e.setAttribute(le,"aria-describedby",Ce),e.insert(le,e.createComponent(n.Show,{get when(){return e.memo(()=>!!l())()&&!J()},get children(){return e.createComponent(r.ui.Loader,{size:"small"})}}),Mt),e.setAttribute(st,"id",Ce),e.insert(st,()=>J()?"Code Mode default: attaches only the single 'oc' Code Mode MCP server (zero prompt injection; switching reconnects with a plain-text handoff of conversation context).":"Pure ACP opt-out: mcpServers [], zero bridged MCPs, 100% native agy acp (switching reconnects with a plain-text handoff of conversation context)."),ze.$$click=()=>{ee(!0)},e.insert(ze,e.createComponent(n.Show,{get when(){return v()},get fallback(){return e.createComponent(r.ui.Icon,{name:"refresh",size:"small"})},get children(){return e.createComponent(r.ui.Loader,{size:"small"})}}),Dt),e.insert(zt,e.createComponent(n.Show,{get when(){return b()},get fallback(){return(()=>{var d=mt();return e.insert(d,()=>v()?"Loading quota...":"Click Refresh to load quota."),d})()},children:d=>e.createComponent(n.Show,{get when(){return e.memo(()=>!d().error)()&&d().groups.length>0},get fallback(){return(()=>{var k=mt();return e.insert(k,()=>d().error??"No quota data available."),k})()},get children(){return e.createComponent(n.For,{get each(){return d().groups},children:k=>(()=>{var W=Vt(),z=W.firstChild;return e.insert(z,()=>k.name),e.insert(W,e.createComponent(n.For,{get each(){return k.buckets},children:_=>{const P=Math.round(_.remainingFraction*100),G=nr(_.remainingFraction),qe=()=>wt(_.resetTime,B());return(()=>{var Ke=Yt(),gt=Ke.firstChild,Ve=gt.firstChild,pt=Ve.firstChild,qt=Ve.nextSibling,Et=gt.nextSibling,ut=Et.firstChild;return e.insert(Ve,()=>ht(_.window,_.name),pt),e.insert(pt,`${P}%`),e.insert(qt,qe),e.setAttribute(ut,"data-tone",G),e.setStyleProperty(ut,"width",`${P}%`),e.effect(()=>e.setAttribute(Ke,"title",_.description)),Ke})()}}),null),e.effect(()=>e.setAttribute(z,"title",k.description)),W})()})}})})),e.insert(dt,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",icon:"refresh",get busy(){return x()},class:"agy-action-btn",onClick:()=>{Ge()},get children(){return`Models (${L()?.modelCount??9})`}})),e.insert(ct,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",icon:"plus",onClick:()=>Be(),children:"Add profile"}),null),e.insert(ct,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",onClick:()=>tt(),children:"Manage"}),null),e.effect(d=>{var k=Qe(),W=!J(),z=l(),_=J(),P=l(),G=v();return k!==d.e&&e.setAttribute(m,"data-state",d.e=k),W!==d.t&&e.setAttribute(re,"aria-pressed",d.t=W),z!==d.a&&(re.disabled=d.a=z),_!==d.o&&e.setAttribute(le,"aria-pressed",d.o=_),P!==d.i&&(le.disabled=d.i=P),G!==d.n&&(ze.disabled=d.n=G),d},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0,n:void 0}),i})()}return r.add(V.ComposerPill,{id:"controls",order:1e3,show(t){const a=t.screen.composer.model();if(!ie(a?.providerID))return;const s=a.providerID,o=t.session.id,l=t.session.directory,w=U(o,s),[x]=n.untrack(()=>se(w));$t(o,s,l),n.untrack(()=>St(o,s,l));const g=x(),b=g?.mode??"auto",O=!!(g?.cooldownUntil&&g.cooldownUntil>Date.now());g?.starting&&n.untrack(()=>Re(o,s,l));const v=Xt[b];let S,A="Standby";g?.busy?(S="success",A="Running"):g?.starting?A="Starting...":O?(S="warning",A="Cooldown"):g?.lastError?(S="danger",A="Error"):g?.connected&&(S="success",A="Connected");const B=`${h().find(N=>N.id===s)?.name??"Antigravity ACP"} — ${A}`;Oe.has(s)||(Oe.add(s),n.untrack(()=>xt(s,l)));const[F]=n.untrack(()=>Xe(s)),E=F(),M=E?ar(E.groups,a?.modelID):void 0,D=M?M.buckets:(E?.groups??[]).flatMap(N=>N.buckets);if(D.length===0)return{icon:"brain",label:v,title:B,tone:S};const j=Math.max(...D.map(rr)),L=Math.min(100,Math.max(0,Math.round(j/Se)*Se)),ee=j>=90?"danger":j>=75?"warning":void 0;return{icon:r.icons[`quota${L}`]??"brain",label:j>=75?`${j}% · ${v}`:v,title:`${B}${M?` (${M.name})`:""}`,tone:ee??S}},menu:t=>kt(t)}),r.add(V.Command,()=>({id:"add-profile",title:"Antigravity ACP: Add Profile",description:"Add a second isolated Antigravity account via WSL2 (Windows)",keywords:"antigravity agy profile wsl account add new setup",section:"model",slash:{name:"agy-add-profile",arguments:!0},run:t=>{Be(typeof t=="string"?t:void 0)}})),r.add(V.Command,()=>({id:"profiles",title:"Antigravity ACP: Manage Profiles",description:"View, switch, or remove Antigravity ACP profiles",keywords:"antigravity agy profiles accounts manage wsl remove",section:"model",slash:{name:"agy-profiles"},run:()=>{tt()}})),r.add(V.Command,()=>({id:"reset",title:"Antigravity ACP: Reset Session",section:"session",slash:{name:"agy-reset"},run:async()=>{const t=he();if(!t)return;const a=We(),s=be(U(t.sessionID,a)),o=await f().resetSession({sessionID:t.sessionID,profileId:a},q(t.directory));me(t.sessionID,a,o,s),r.toast.show({title:"Antigravity ACP session reset",variant:"success"})}})),r.add(V.Command,()=>({id:"reload",title:"Antigravity ACP: Reload Models",section:"model",slash:{name:"agy-reload"},run:async()=>{const t=he(),a=We(),s=await f().reloadModels({profileId:a},q(t?.directory));t&&ve(t.sessionID,a,t.directory,!0),r.toast.show({title:"Antigravity models refreshed",description:`${s.modelCount} models available`,variant:"success"})}})),r.add(V.Command,()=>({id:"usage",title:"Antigravity ACP: Show Quota & Resets",section:"session",slash:{name:"agy-usage"},run:async()=>{const t=he(),a=We(),s=await f().getUsage({force:!0,profileId:a},q(t?.directory));r.toast.show({title:s.error?"Antigravity quota error":"Antigravity Quota & Resets",description:ir(s,Date.now()),variant:s.error?"error":"default",duration:1e4})}})),()=>{je.clear(),ke.clear(),ge.clear(),pe.clear(),Z.clear(),_e.clear(),Pe.clear(),ye.clear();for(const t of ue.values())clearTimeout(t);ue.clear(),fe.clear()}}});e.delegateEvents(["input","click"]);exports.default=or;
