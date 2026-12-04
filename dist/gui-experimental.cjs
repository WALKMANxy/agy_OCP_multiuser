"use strict";Object.defineProperties(exports,{__esModule:{value:!0},[Symbol.toStringTag]:{value:"Module"}});const e=require("solid-js/web"),n=require("solid-js"),Y=require("@opencode/plugin/gui"),Et=require("@opencode/plugin/rpc"),ft={type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"}},required:["sessionID"],additionalProperties:!1},Se={type:"object",properties:{sessionID:{type:"string"},mode:{type:"string",enum:["auto","accept-edits","default","plan"]},codeModeEnabled:{type:"boolean"},starting:{type:"boolean"},acpSessionId:{anyOf:[{type:"string"},{type:"null"}]},connected:{type:"boolean"},busy:{type:"boolean"},modelCount:{type:"number"},relayedToolCount:{type:"number"},lastError:{anyOf:[{type:"string"},{type:"null"}]},cooldownUntil:{anyOf:[{type:"number"},{type:"null"}]}},required:["sessionID","mode","codeModeEnabled","starting","acpSessionId","connected","busy","modelCount","relayedToolCount","lastError","cooldownUntil"],additionalProperties:!1},Te={type:"object",properties:{id:{type:"string"},name:{type:"string"},runnerType:{type:"string",enum:["native","wsl"]},distro:{anyOf:[{type:"string"},{type:"null"}]},binaryPath:{anyOf:[{type:"string"},{type:"null"}]},source:{type:"string",enum:["builtin","option","registry"]},removable:{type:"boolean"},modelCount:{type:"number"}},required:["id","name","runnerType","distro","binaryPath","source","removable","modelCount"],additionalProperties:!1},qt={type:"object",properties:{fetchedAt:{type:"number"},groups:{type:"array",items:{type:"object",properties:{name:{type:"string"},description:{type:"string"},buckets:{type:"array",items:{type:"object",properties:{id:{type:"string"},name:{type:"string"},window:{type:"string"},remainingFraction:{type:"number"},resetTime:{anyOf:[{type:"string"},{type:"null"}]},description:{type:"string"}},required:["id","name","window","remainingFraction","resetTime","description"],additionalProperties:!1}}},required:["name","description","buckets"],additionalProperties:!1}},error:{anyOf:[{type:"string"},{type:"null"}]}},required:["fetchedAt","groups","error"],additionalProperties:!1},Tt=Et.Rpc.define({id:"antigravity-acp",methods:{getState:{input:ft,output:Se},setMode:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"},mode:{type:"string",enum:["auto","accept-edits","default","plan"]}},required:["sessionID","mode"],additionalProperties:!1},output:Se},setCodeMode:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"},codeModeEnabled:{type:"boolean"}},required:["sessionID","codeModeEnabled"],additionalProperties:!1},output:Se},resetSession:{input:ft,output:Se},warmSession:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"}},additionalProperties:!1},output:Se},reloadModels:{input:{type:"object",properties:{profileId:{type:"string"}},additionalProperties:!1},output:{type:"object",properties:{modelCount:{type:"number"}},required:["modelCount"],additionalProperties:!1}},getUsage:{input:{type:"object",properties:{force:{type:"boolean"},profileId:{type:"string"}},additionalProperties:!1},output:qt},listProfiles:{input:{type:"object",properties:{},additionalProperties:!1},output:{type:"object",properties:{profiles:{type:"array",items:Te},platform:{type:"string"},wslSupported:{type:"boolean"},wslDistros:{type:"array",items:{type:"string"}}},required:["profiles","platform","wslSupported","wslDistros"],additionalProperties:!1}},checkWslDistro:{input:{type:"object",properties:{distro:{type:"string"},binaryPath:{type:"string"}},required:["distro"],additionalProperties:!1},output:{type:"object",properties:{installed:{type:"boolean"},resolvedPath:{anyOf:[{type:"string"},{type:"null"}]},error:{anyOf:[{type:"string"},{type:"null"}]}},required:["installed","resolvedPath","error"],additionalProperties:!1}},addProfile:{input:{type:"object",properties:{name:{type:"string"},id:{type:"string"},distro:{type:"string"},binaryPath:{type:"string"}},required:["name","distro"],additionalProperties:!1},output:{type:"object",properties:{profile:Te,profiles:{type:"array",items:Te},agyInstalled:{type:"boolean"},agyPath:{anyOf:[{type:"string"},{type:"null"}]},warning:{anyOf:[{type:"string"},{type:"null"}]}},required:["profile","profiles","agyInstalled","agyPath","warning"],additionalProperties:!1}},removeProfile:{input:{type:"object",properties:{profileId:{type:"string"}},required:["profileId"],additionalProperties:!1},output:{type:"object",properties:{removedId:{type:"string"},profiles:{type:"array",items:Te}},required:["removedId","profiles"],additionalProperties:!1}}},events:{}});var jt=e.template("<div role=alert class=agy-alert data-tone=warning><span class=agy-alert-body>Adding a WSL2 Antigravity profile is currently supported on Windows only."),Lt=e.template("<div class=agy-sec><span class=agy-sec-title>Detected WSL2 distributions</span><div class=agy-distro-chips>"),Ut=e.template('<div class=agy-dialog-body><label class=agy-field><span class=agy-field-label>Display name</span><input type=text class=agy-input placeholder="Antigravity 2 (WSL)"></label><label class=agy-field><span class=agy-field-label>Profile ID</span><input type=text class=agy-input><span class=agy-field-hint></span></label><label class=agy-field><span class=agy-field-label>WSL2 distribution</span><input type=text class=agy-input placeholder=Ubuntu></label><div class=agy-actions-row></div><div class=agy-dialog-footer>'),yt=e.template("<div role=alert class=agy-alert data-tone=danger><span class=agy-alert-body>"),Ot=e.template("<button type=button class=agy-distro-chip>"),Ft=e.template('<div class=agy-alert data-tone=warning style="background:rgba(74, 222, 128, 0.12);border-color:rgba(74, 222, 128, 0.3);color:#86efac"><span class=agy-alert-body>'),Rt=e.template("<div class=agy-sec><div role=alert class=agy-alert data-tone=warning><span class=agy-alert-body></span></div><div class=agy-cmd-box><span>"),Wt=e.template("<div class=agy-dialog-body><div class=agy-profile-list></div><div class=agy-dialog-footer>"),Bt=e.template("<div class=agy-profile-row><div class=agy-profile-meta><div class=agy-profile-title><span></span><span class=agy-chip></span></div><span class=agy-profile-sub></span></div><div class=agy-profile-actions>"),Nt=e.template("<span class=agy-chip>"),Qt=e.template("<div class=agy-pop><div class=agy-status><div class=agy-status-main><span class=agy-dot aria-hidden=true></span><span class=agy-status-text></span></div><div class=agy-meta-chips><span class=agy-chip></span></div></div><div class=agy-sec><div class=agy-sec-head><span class=agy-sec-title>Approval mode</span></div><div role=group class=agy-mode-grid></div><p class=agy-hint></p></div><div class=agy-sec><div class=agy-sec-head><span class=agy-sec-title>ACP mode</span><span class=agy-sec-badge></span></div><div role=group class=agy-bridge-seg><button type=button class=agy-bridge-btn><span>Pure ACP</span></button><button type=button class=agy-bridge-btn><span>+ Code Mode</span></button></div><p class=agy-hint></p></div><div class=agy-sec><div class=agy-sec-head><span class=agy-sec-title>Quota &amp; resets</span><button type=button class=agy-usage-refresh><span>Refresh</span></button></div><div class=agy-usage-card></div></div><div class=agy-actions></div><div class=agy-actions-row>"),Gt=e.template("<div role=alert class=agy-alert><span class=agy-alert-icon aria-hidden=true></span><span class=agy-alert-body>"),Ht=e.template("<span class=agy-check-icon aria-hidden=true>"),Jt=e.template("<button type=button class=agy-seg-btn><span>"),bt=e.template("<p class=agy-hint>"),Kt=e.template("<div class=agy-usage-group><span class=agy-usage-group-title>"),Vt=e.template("<div class=agy-usage-bucket><div class=agy-usage-row><span class=agy-usage-label><span class=agy-usage-pct></span></span><span class=agy-usage-reset></span></div><div class=agy-usage-track><div class=agy-usage-fill>");const X="antigravity-acp",mt=1e4,Yt={auto:"Auto","accept-edits":"Accept edits",default:"Ask",plan:"Plan"},Je=[{id:"auto",label:"Auto",detail:"Approves edits and shell commands automatically."},{id:"accept-edits",label:"Accept edits",detail:"Approves file edits; prompts before shell commands."},{id:"default",label:"Ask",detail:"Prompts before file edits and shell commands."},{id:"plan",label:"Plan",detail:"Creates a plan before executing changes."}];function ne(t){if(t instanceof Error)return t.message;if(typeof t=="string")return t;if(t&&typeof t=="object"&&typeof t.message=="string")return t.message;try{const p=JSON.stringify(t);return p===void 0?String(t):p}catch{return String(t)}}function Xt(t){const p=t.trim().toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").replace(/-{2,}/g,"-");return p?p===X||p.startsWith(`${X}-`)?p.slice(0,48).replace(/-+$/,""):`${X}-${p}`.slice(0,48).replace(/-+$/,""):""}function vt(t,p){return t==="5h"?"5-hour":t==="weekly"?"Weekly":p}function ht(t,p){if(!t)return"";const C=Date.parse(t);if(!Number.isFinite(C))return"";const y=C-p,w=new Date(C),J=w.getFullYear()===new Date(p).getFullYear()&&w.getMonth()===new Date(p).getMonth()&&w.getDate()===new Date(p).getDate()?w.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}):w.toLocaleDateString([],{month:"short",day:"numeric"})+" "+w.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});if(y<=0)return`resets ${J}`;const ce=Math.max(1,Math.round(y/6e4)),Z=Math.floor(ce/1440),ge=Math.floor(ce%1440/60),se=ce%60,U=Z>0?`${Z}d ${ge}h`:ge>0?`${ge}h ${se}m`:`${se}m`;return`resets ${J} (${U})`}const ke=5;function Zt(t){const p='<circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.5"/>';if(t<=0)return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${p}</svg>`;if(t>=100)return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${p}<circle cx="8" cy="8" r="4.75" fill="currentColor"/></svg>`;const C=2.375,y=2*Math.PI*C,w=(t/100*y).toFixed(3);return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${p}<circle cx="8" cy="8" r="${C}" fill="none" stroke="currentColor" stroke-width="${2*C}" stroke-dasharray="${w} ${y.toFixed(3)}" transform="rotate(-90 8 8)"/></svg>`}const er=Object.fromEntries(Array.from({length:100/ke+1},(t,p)=>[`quota${p*ke}`,Zt(p*ke)]));function tr(t){return Math.max(0,Math.min(100,Math.ceil((1-t.remainingFraction)*100-1e-9)))}function rr(t,p){const C=(p??"").toLowerCase(),y=C.includes("claude")||C.includes("gpt")?/claude|gpt/i:C.includes("gemini")||C.includes("orchestrator")?/gemini|orchestrator/i:null;if(y)return t.find(w=>y.test(w.name))??t.find(w=>y.test(w.description))}function ar(t){return t<=.15?"low":t<=.4?"warn":"ok"}function nr(t,p){return t.error?t.error:t.groups.map(C=>{const y=C.buckets.map(w=>{const ie=Math.round(w.remainingFraction*100),J=ht(w.resetTime,p);return`${vt(w.window,w.name)} ${ie}%${J?` (${J})`:""}`});return`${C.name}: ${y.join(" · ")}`}).join(`
`)}const ir=`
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
`,sr=Y.Plugin.define({icons:er,setup(t){t.add(Y.Style,ir);const p=n.getOwner(),C=(r,a)=>n.runWithOwner(p,()=>t.dialogs.open(r,a)),y=()=>t.client.rpc(Tt),[w,ie]=n.createSignal([{id:X,name:"Antigravity (ACP)",runnerType:"native",distro:null,binaryPath:null,source:"builtin",removable:!1,modelCount:9}]),[J,ce]=n.createSignal(!0),[Z,ge]=n.createSignal([]),se=r=>r?r===X||r.startsWith(`${X}-`)?!0:w().some(a=>a.id===r):!1,U=(r,a)=>`${a}:${r}`,je=new Map,_e=new Set,pe=new Set,ue=new Map,ee=new Set,fe=new Map,ye=new Map,Pe=new Map,Ae=new Map,be=new Map,me=r=>{const a=(Pe.get(r)??0)+1;return Pe.set(r,a),a},oe=r=>{let a=je.get(r);return a||(a=n.createSignal(void 0),je.set(r,a)),a},z=r=>({...r?{location:{directory:r}}:{},signal:t.signal}),Le=async r=>{if(!t.signal.aborted)try{const a=await y().listProfiles({},z(r));return t.signal.aborted||(ie(a.profiles),ce(a.wslSupported),ge(a.wslDistros)),a}catch{return}};Le();const ve=(r,a,s,o)=>{const l=U(r,a);if(o!==void 0){const b=Ae.get(l)??0;if(o<b)return;Ae.set(l,o)}else Ae.set(l,Pe.get(l)??0);const[v,x]=oe(l),g=n.untrack(v);_e.add(l),ue.delete(l),x(s),g?.starting&&!s.starting&&!s.connected&&ee.delete(l),s.starting||ye.delete(l),s.starting&&!t.signal.aborted&&n.untrack(()=>Oe(r,a,void 0))},he=(r,a,s,o=!1)=>{if(!r||t.signal.aborted)return Promise.resolve();const l=U(r,a);if(!o){if(_e.has(l)||pe.has(l))return Promise.resolve();const g=ue.get(l);if(g!==void 0&&Date.now()-g<mt)return Promise.resolve()}const v=me(l);pe.add(l);const x=y().getState({sessionID:r,profileId:a},z(s)).then(g=>{t.signal.aborted||ve(r,a,g,v)}).catch(()=>{ue.set(l,Date.now())}).finally(()=>{pe.delete(l)});return be.set(l,x),x.finally(()=>{be.get(l)===x&&be.delete(l)}),x},Ke=new Map,Ue=new Set,Ve=new Set,Ye=new Map,Xe=r=>{let a=Ke.get(r);return a||(a=n.createSignal(void 0),Ke.set(r,a)),a},Ze=(r,a)=>{if(a.error||a.groups.length===0)return;const[s,o]=Xe(r);(!s()||a.fetchedAt>=s().fetchedAt)&&o(a)},wt=(r,a)=>{Ue.has(r)||t.signal.aborted||(Ue.add(r),queueMicrotask(()=>{y().getUsage({force:!1,profileId:r},z(a)).then(s=>{t.signal.aborted||Ze(r,s)}).catch(()=>{}).finally(()=>Ue.delete(r))}))},xt=(r,a,s)=>{const o=U(r,a);if(!r||_e.has(o)||pe.has(o))return;const l=ue.get(o);l!==void 0&&Date.now()-l<mt||queueMicrotask(()=>{n.untrack(()=>he(r,a,s,!1))})},$t=(r,a,s)=>{if(!r||t.signal.aborted)return;const o=U(r,a);if(ee.has(o)){const v=n.untrack(()=>oe(o)[0]());if(v?.connected||v?.starting)return;ee.delete(o)}ee.add(o);const l=me(o);y().warmSession({sessionID:r,profileId:a},z(s)).then(v=>{t.signal.aborted||(!v.starting&&!v.connected&&ee.delete(o),ve(r,a,v,l))}).catch(()=>{ee.delete(o)})},Oe=(r,a,s)=>{const o=U(r,a);if(!r||t.signal.aborted||fe.has(o))return;const l=ye.get(o)??0;ye.set(o,l+1);const v=Math.min(1500*Math.pow(2,l),12e3);fe.set(o,setTimeout(()=>{if(fe.delete(o),t.signal.aborted)return;if(!n.untrack(()=>oe(o)[0]())?.starting){ye.delete(o);return}const g=()=>he(r,a,s,!0),b=be.get(o);(b?b.then(g,g):g()).finally(()=>{if(t.signal.aborted)return;n.untrack(()=>oe(o)[0]())?.starting&&n.untrack(()=>Oe(r,a,s))})},v))},we=()=>{const r=t.sessions.current();if(!r)return;const a=r.directory??r.location?.directory;return{sessionID:r.id,directory:a}},et=r=>{const a=t.screen.current();if(!a?.composer?.setModel)return!1;const s=["gemini-4-neon","gemini-4-argon","claude-sonnet-5-5","claude-opus-5-5"];for(const o of s)if(a.composer.setModel({providerID:r,modelID:o}))return!0;return!1},Fe=()=>{const a=t.screen.current()?.composer?.model()?.providerID;return se(a)?a:X},Re=r=>{const a=we();Le(a?.directory),C(s=>{const o=r?.trim()||"Antigravity 2 (WSL)",[l,v]=n.createSignal(o),[x,g]=n.createSignal(""),[b,O]=n.createSignal(Z()[0]??"Ubuntu"),[h,S]=n.createSignal(!0),[A,q]=n.createSignal(!1),[Q,T]=n.createSignal(null),[F,j]=n.createSignal(!1),[M,L]=n.createSignal(null),[E,R]=n.createSignal(!1);n.createEffect(()=>{const f=Z();f.length>0&&!b().trim()&&O(f[0])});const K=()=>x().trim()||Xt(l()),W=()=>`wsl -d ${b().trim()||"Ubuntu"} -- bash -lc "curl -fsSL https://antigravity.google/cli/install.sh | bash && agy acp --login"`,te=async()=>{const f=b().trim();if(!(!f||A())){q(!0),L(null);try{const G=await y().checkWslDistro({distro:f},z(a?.directory));T(G)}catch(G){T({installed:!1,resolvedPath:null,error:ne(G)})}finally{q(!1)}}},xe=async()=>{try{await t.system.copy(W()),R(!0),setTimeout(()=>R(!1),2e3)}catch{}},We=async()=>{if(!F()){L(null),j(!0);try{const f=await y().addProfile({name:l().trim(),...x().trim()?{id:x().trim()}:{},distro:b().trim()},z(a?.directory));ie(f.profiles),h()&&setTimeout(()=>{et(f.profile.id)},150),t.toast.show({title:`Added ${f.profile.name}`,description:f.warning?f.warning:`WSL2 (${f.profile.distro}) profile ready and hot-reloaded.`,variant:f.warning?"default":"success",duration:f.warning?12e3:5e3}),s.close()}catch(f){L(ne(f))}finally{j(!1)}}};return e.createComponent(t.ui.Dialog,{title:"Add Antigravity Profile (WSL2)",description:"Run a second isolated Antigravity account concurrently inside WSL2 on Windows.",size:"normal",get children(){var f=Ut(),G=f.firstChild,Me=G.firstChild,Ie=Me.nextSibling,$e=G.nextSibling,Be=$e.firstChild,re=Be.nextSibling,De=re.nextSibling,le=$e.nextSibling,Ce=le.firstChild,i=Ce.nextSibling,c=le.nextSibling,u=c.nextSibling;return e.insert(f,e.createComponent(n.Show,{get when(){return!J()},get children(){return jt()}}),G),e.insert(f,e.createComponent(n.Show,{get when(){return M()},children:m=>(()=>{var I=yt(),$=I.firstChild;return e.insert($,m),I})()}),G),Ie.$$input=m=>v(m.currentTarget.value),re.$$input=m=>g(m.currentTarget.value),e.insert(De,()=>`Provider ID: ${K()||"(enter a name)"}`),e.insert(f,e.createComponent(n.Show,{get when(){return Z().length>0},get children(){var m=Lt(),I=m.firstChild,$=I.nextSibling;return e.insert($,e.createComponent(n.For,{get each(){return Z()},children:V=>(()=>{var B=Ot();return B.$$click=()=>{O(V),T(null)},e.insert(B,V),e.effect(()=>e.setAttribute(B,"aria-pressed",b()===V)),B})()})),m}}),le),i.$$input=m=>{O(m.currentTarget.value),T(null)},e.insert(c,e.createComponent(t.ui.Button,{size:"small",variant:"neutral",get busy(){return A()},get disabled(){return!J()||!b().trim()},onClick:()=>{te()},children:"Check WSL agy"})),e.insert(f,e.createComponent(n.Show,{get when(){return Q()},children:m=>e.createComponent(n.Show,{get when(){return m().installed},get fallback(){return(()=>{var I=Rt(),$=I.firstChild,V=$.firstChild,B=$.nextSibling,ze=B.firstChild;return e.insert(V,()=>m().error||"agy not found in this WSL2 distro. Install and sign in first:"),e.insert(ze,W),e.insert(B,e.createComponent(t.ui.Button,{size:"small",variant:"ghost",onClick:()=>{xe()},get children(){return E()?"Copied":"Copy"}}),null),I})()},get children(){var I=Ft(),$=I.firstChild;return e.insert($,()=>`Found agy in WSL2: ${m().resolvedPath}`),I}})}),u),e.insert(f,e.createComponent(t.ui.Switch,{label:"Select in current composer",description:"Switch the active session's model selector to this profile after creating it.",get checked(){return h()},onChange:S}),u),e.insert(u,e.createComponent(t.ui.Button,{size:"small",variant:"ghost",onClick:()=>s.close(),children:"Cancel"}),null),e.insert(u,e.createComponent(t.ui.Button,{size:"small",variant:"contrast",get busy(){return F()},get disabled(){return!J()||!l().trim()||!b().trim()},onClick:()=>{We()},children:"Add profile"}),null),e.effect(()=>e.setAttribute(re,"placeholder",K()||"antigravity-acp-2")),e.effect(()=>Ie.value=l()),e.effect(()=>re.value=x()),e.effect(()=>i.value=b()),f}})})},tt=()=>{const r=we();Le(r?.directory),C(a=>{const[s,o]=n.createSignal(null),[l,v]=n.createSignal(null),x=async g=>{if(!s()){v(null),o(g.id);try{const b=await y().removeProfile({profileId:g.id},z(r?.directory));ie(b.profiles),t.toast.show({title:`Removed ${g.name}`,variant:"success"})}catch(b){v(ne(b))}finally{o(null)}}};return e.createComponent(t.ui.Dialog,{title:"Manage Antigravity Profiles",description:"Switch between or manage isolated Antigravity ACP profiles.",size:"normal",get children(){var g=Wt(),b=g.firstChild,O=b.nextSibling;return e.insert(g,e.createComponent(n.Show,{get when(){return l()},children:h=>(()=>{var S=yt(),A=S.firstChild;return e.insert(A,h),S})()}),b),e.insert(b,e.createComponent(n.For,{get each(){return w()},children:h=>(()=>{var S=Bt(),A=S.firstChild,q=A.firstChild,Q=q.firstChild,T=Q.nextSibling,F=q.nextSibling,j=A.nextSibling;return e.insert(Q,()=>h.name),e.insert(T,(()=>{var M=e.memo(()=>h.runnerType==="wsl");return()=>M()?`WSL2 · ${h.distro}`:"Native"})()),e.insert(F,()=>`${h.id} · ${h.modelCount} models`),e.insert(j,e.createComponent(t.ui.Button,{size:"small",variant:"neutral",onClick:()=>{et(h.id),a.close()},children:"Use"}),null),e.insert(j,e.createComponent(n.Show,{get when(){return h.removable},get children(){return e.createComponent(t.ui.Button,{size:"small",variant:"ghost",get busy(){return s()===h.id},onClick:()=>{x(h)},children:"Remove"})}}),null),S})()})),e.insert(O,e.createComponent(t.ui.Button,{size:"small",variant:"neutral",onClick:()=>{a.close(),Re()},children:"+ Add profile"}),null),e.insert(O,e.createComponent(t.ui.Button,{size:"small",variant:"contrast",onClick:()=>a.close(),children:"Done"}),null),g}})})};function Ct(r){const a=n.createUniqueId(),[s,o]=n.createSignal(null),[l,v]=n.createSignal(!1),[x,g]=n.createSignal(!1),[b,O]=n.createSignal(void 0),[h,S]=n.createSignal(!1),[A,q]=n.createSignal(null),[Q,T]=n.createSignal(Date.now()),F=()=>r.session.id,j=()=>r.session.directory,M=()=>{const i=r.screen.composer.model()?.providerID;return se(i)?i:X},L=()=>w().find(i=>i.id===M()),E=()=>oe(U(F(),M()))[0](),R=async(i=!1)=>{if(!h()){S(!0);try{const c=await y().getUsage({force:i,profileId:M()},z(j()));t.signal.aborted||(O(c),Ze(M(),c),T(Date.now()))}catch(c){t.signal.aborted||O({fetchedAt:Date.now(),groups:[],error:ne(c)})}finally{S(!1)}}};n.createEffect(()=>{const i=F(),c=M(),u=j();n.untrack(()=>{he(i,c,u,!0),R(!1)})}),n.createEffect(()=>{const i=E()?.cooldownUntil;if(!i||i<=Date.now())return;T(Date.now());const c=setInterval(()=>{const u=Date.now();T(u),u>=i&&clearInterval(c)},1e3);n.onCleanup(()=>clearInterval(c))});const K=()=>E()?.mode??"auto",W=()=>E()?.codeModeEnabled??!0,te=()=>Je.find(i=>i.id===K())??Je[0],xe=()=>{const i=E()?.cooldownUntil;if(!i)return 0;const c=i-Q();return c>0?Math.ceil(c/1e3):0},We=()=>{const i=E();return i?.busy||i?.starting?"busy":xe()>0?"cooldown":i?.lastError?"error":i?.connected?"connected":"idle"},f=()=>{const i=E();if(i?.busy)return"Running";if(i?.starting)return"Starting...";const c=xe();return c>0?`Cooldown · ${c}s`:i?.lastError?"Error":i?.connected?"Connected":"Standby"},G=()=>{const i=A();if(i)return{tone:"danger",text:i};const c=xe(),u=E();if(c>0)return{tone:"warning",text:`Circuit breaker paused requests for ${c}s after upstream API error${u?.lastError?`: ${u.lastError}`:"."}`};if(u?.lastError)return{tone:"danger",text:u.lastError}},Me=()=>{const i=E();return i?i.codeModeEnabled?i.relayedToolCount>0?`Code Mode (${i.relayedToolCount})`:"Code Mode":"Pure ACP":"Code Mode"},Ie=async i=>{if(s()!==null||K()===i)return;const c=F(),u=M(),m=j();q(null),o(i);const I=me(U(c,u));try{const $=await y().setMode({sessionID:c,profileId:u,mode:i},z(m));ve(c,u,$,I)}catch($){q(ne($))}finally{o(null)}},$e=async i=>{if(l()||W()===i)return;const c=F(),u=M(),m=j();q(null),v(!0);const I=me(U(c,u));try{const $=await y().setCodeMode({sessionID:c,profileId:u,codeModeEnabled:i},z(m));ve(c,u,$,I),t.toast.show({title:"ACP mode updated",description:i?"Code Mode MCP attached (single 'oc' server, switching reconnects with a plain-text handoff of conversation context)":"Pure ACP — 100% native agy acp, zero bridged MCPs (switching reconnects with a plain-text handoff of conversation context)",variant:"success"})}catch($){q(ne($))}finally{v(!1)}},Be=async()=>{if(x())return;const i=F(),c=M(),u=j();q(null),g(!0);try{const m=await y().reloadModels({profileId:c},z(u));he(i,c,u,!0),t.toast.show({title:"Antigravity models refreshed",description:`${m.modelCount} models available`,variant:"success"})}catch(m){q(ne(m))}finally{g(!1)}},re=`${a}-mode`,De=`${a}-mode-hint`,le=`${a}-bridge`,Ce=`${a}-bridge-hint`;return(()=>{var i=Qt(),c=i.firstChild,u=c.firstChild,m=u.firstChild,I=m.nextSibling,$=u.nextSibling,V=$.firstChild,B=c.nextSibling,ze=B.firstChild,St=ze.firstChild,Ne=ze.nextSibling,rt=Ne.nextSibling,at=B.nextSibling,nt=at.firstChild,it=nt.firstChild,kt=it.nextSibling,Qe=nt.nextSibling,ae=Qe.firstChild,_t=ae.firstChild,de=ae.nextSibling,Pt=de.firstChild,st=Qe.nextSibling,ot=at.nextSibling,lt=ot.firstChild,At=lt.firstChild,Ee=At.nextSibling,Mt=Ee.firstChild,It=lt.nextSibling,dt=ot.nextSibling,ct=dt.nextSibling;return e.insert(I,(()=>{var d=e.memo(()=>L()?.runnerType==="wsl");return()=>d()?`${L().name} · ${f()}`:f()})()),e.insert($,e.createComponent(n.Show,{get when(){return L()?.runnerType==="wsl"},get children(){var d=Nt();return e.insert(d,()=>`WSL2 · ${L().distro}`),d}}),V),e.insert(V,Me),e.insert(i,e.createComponent(n.Show,{get when(){return G()},children:d=>(()=>{var k=Gt(),N=k.firstChild,D=N.nextSibling;return e.insert(N,e.createComponent(t.ui.Icon,{get name(){return d().tone==="warning"?"warning":"circle-exclamation"},size:"small"})),e.insert(D,()=>d().text),e.effect(_=>{var P=d().tone,H=d().text;return P!==_.e&&e.setAttribute(k,"data-tone",_.e=P),H!==_.t&&e.setAttribute(k,"title",_.t=H),_},{e:void 0,t:void 0}),k})()}),B),e.setAttribute(St,"id",re),e.setAttribute(Ne,"aria-labelledby",re),e.insert(Ne,e.createComponent(n.For,{each:Je,children:d=>{const k=()=>K()===d.id,N=()=>s()===d.id;return(()=>{var D=Jt(),_=D.firstChild;return D.$$click=()=>{Ie(d.id)},e.setAttribute(D,"aria-describedby",De),e.insert(_,()=>d.label),e.insert(D,e.createComponent(n.Show,{get when(){return!N()},get fallback(){return e.createComponent(t.ui.Loader,{size:"small"})},get children(){return e.createComponent(n.Show,{get when(){return k()},get children(){var P=Ht();return e.insert(P,e.createComponent(t.ui.Icon,{name:"check-small",size:"small"})),P}})}}),null),e.effect(P=>{var H=k(),qe=s()!==null;return H!==P.e&&e.setAttribute(D,"aria-pressed",P.e=H),qe!==P.t&&(D.disabled=P.t=qe),P},{e:void 0,t:void 0}),D})()}})),e.setAttribute(rt,"id",De),e.insert(rt,()=>te().detail),e.setAttribute(it,"id",le),e.insert(kt,Me),e.setAttribute(Qe,"aria-labelledby",le),ae.$$click=()=>{$e(!1)},e.setAttribute(ae,"aria-describedby",Ce),e.insert(ae,e.createComponent(n.Show,{get when(){return e.memo(()=>!!l())()&&W()},get children(){return e.createComponent(t.ui.Loader,{size:"small"})}}),_t),de.$$click=()=>{$e(!0)},e.setAttribute(de,"aria-describedby",Ce),e.insert(de,e.createComponent(n.Show,{get when(){return e.memo(()=>!!l())()&&!W()},get children(){return e.createComponent(t.ui.Loader,{size:"small"})}}),Pt),e.setAttribute(st,"id",Ce),e.insert(st,()=>W()?"Code Mode default: attaches only the single 'oc' Code Mode MCP server (zero prompt injection; switching reconnects with a plain-text handoff of conversation context).":"Pure ACP opt-out: mcpServers [], zero bridged MCPs, 100% native agy acp (switching reconnects with a plain-text handoff of conversation context)."),Ee.$$click=()=>{R(!0)},e.insert(Ee,e.createComponent(n.Show,{get when(){return h()},get fallback(){return e.createComponent(t.ui.Icon,{name:"refresh",size:"small"})},get children(){return e.createComponent(t.ui.Loader,{size:"small"})}}),Mt),e.insert(It,e.createComponent(n.Show,{get when(){return b()},get fallback(){return(()=>{var d=bt();return e.insert(d,()=>h()?"Loading quota...":"Click Refresh to load quota."),d})()},children:d=>e.createComponent(n.Show,{get when(){return e.memo(()=>!d().error)()&&d().groups.length>0},get fallback(){return(()=>{var k=bt();return e.insert(k,()=>d().error??"No quota data available."),k})()},get children(){return e.createComponent(n.For,{get each(){return d().groups},children:k=>(()=>{var N=Kt(),D=N.firstChild;return e.insert(D,()=>k.name),e.insert(N,e.createComponent(n.For,{get each(){return k.buckets},children:_=>{const P=Math.round(_.remainingFraction*100),H=ar(_.remainingFraction),qe=()=>ht(_.resetTime,Q());return(()=>{var Ge=Vt(),gt=Ge.firstChild,He=gt.firstChild,pt=He.firstChild,Dt=He.nextSibling,zt=gt.nextSibling,ut=zt.firstChild;return e.insert(He,()=>vt(_.window,_.name),pt),e.insert(pt,`${P}%`),e.insert(Dt,qe),e.setAttribute(ut,"data-tone",H),e.setStyleProperty(ut,"width",`${P}%`),e.effect(()=>e.setAttribute(Ge,"title",_.description)),Ge})()}}),null),e.effect(()=>e.setAttribute(D,"title",k.description)),N})()})}})})),e.insert(dt,e.createComponent(t.ui.Button,{size:"small",variant:"neutral",icon:"refresh",get busy(){return x()},class:"agy-action-btn",onClick:()=>{Be()},get children(){return`Models (${E()?.modelCount??9})`}})),e.insert(ct,e.createComponent(t.ui.Button,{size:"small",variant:"neutral",icon:"plus",onClick:()=>Re(),children:"Add profile"}),null),e.insert(ct,e.createComponent(t.ui.Button,{size:"small",variant:"neutral",onClick:()=>tt(),children:"Manage"}),null),e.effect(d=>{var k=We(),N=!W(),D=l(),_=W(),P=l(),H=h();return k!==d.e&&e.setAttribute(m,"data-state",d.e=k),N!==d.t&&e.setAttribute(ae,"aria-pressed",d.t=N),D!==d.a&&(ae.disabled=d.a=D),_!==d.o&&e.setAttribute(de,"aria-pressed",d.o=_),P!==d.i&&(de.disabled=d.i=P),H!==d.n&&(Ee.disabled=d.n=H),d},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0,n:void 0}),i})()}return t.add(Y.ComposerPill,{id:"controls",order:1e3,show(r){const a=r.screen.composer.model();if(!se(a?.providerID))return;const s=a.providerID,o=r.session.id,l=r.session.directory,v=U(o,s),[x]=n.untrack(()=>oe(v));xt(o,s,l),n.untrack(()=>$t(o,s,l));const g=x(),b=g?.mode??"auto",O=!!(g?.cooldownUntil&&g.cooldownUntil>Date.now());g?.starting&&n.untrack(()=>Oe(o,s,l));const h=Yt[b];let S,A="Standby";g?.busy?(S="success",A="Running"):g?.starting?A="Starting...":O?(S="warning",A="Cooldown"):g?.lastError?(S="danger",A="Error"):g?.connected&&(S="success",A="Connected");const Q=`${w().find(te=>te.id===s)?.name??"Antigravity ACP"} — ${A}`,T=!!g?.busy,F=Ye.get(v);Ye.set(v,T),(!Ve.has(s)||F&&!T)&&(Ve.add(s),n.untrack(()=>wt(s,l)));const[j]=n.untrack(()=>Xe(s)),M=j(),L=M?rr(M.groups,a?.modelID):void 0,E=L?L.buckets:(M?.groups??[]).flatMap(te=>te.buckets);if(E.length===0)return{icon:"brain",label:h,title:Q,tone:S};const R=Math.max(...E.map(tr)),K=Math.min(100,Math.max(0,Math.round(R/ke)*ke)),W=R>=90?"danger":R>=75?"warning":void 0;return{icon:t.icons[`quota${K}`]??"brain",label:R>=75?`${R}% · ${h}`:h,title:`${Q}${L?` (${L.name})`:""}`,tone:W??S}},menu:r=>Ct(r)}),t.add(Y.Command,()=>({id:"add-profile",title:"Antigravity ACP: Add Profile",description:"Add a second isolated Antigravity account via WSL2 (Windows)",keywords:"antigravity agy profile wsl account add new setup",section:"model",slash:{name:"agy-add-profile",arguments:!0},run:r=>{Re(typeof r=="string"?r:void 0)}})),t.add(Y.Command,()=>({id:"profiles",title:"Antigravity ACP: Manage Profiles",description:"View, switch, or remove Antigravity ACP profiles",keywords:"antigravity agy profiles accounts manage wsl remove",section:"model",slash:{name:"agy-profiles"},run:()=>{tt()}})),t.add(Y.Command,()=>({id:"reset",title:"Antigravity ACP: Reset Session",section:"session",slash:{name:"agy-reset"},run:async()=>{const r=we();if(!r)return;const a=Fe(),s=me(U(r.sessionID,a)),o=await y().resetSession({sessionID:r.sessionID,profileId:a},z(r.directory));ve(r.sessionID,a,o,s),t.toast.show({title:"Antigravity ACP session reset",variant:"success"})}})),t.add(Y.Command,()=>({id:"reload",title:"Antigravity ACP: Reload Models",section:"model",slash:{name:"agy-reload"},run:async()=>{const r=we(),a=Fe(),s=await y().reloadModels({profileId:a},z(r?.directory));r&&he(r.sessionID,a,r.directory,!0),t.toast.show({title:"Antigravity models refreshed",description:`${s.modelCount} models available`,variant:"success"})}})),t.add(Y.Command,()=>({id:"usage",title:"Antigravity ACP: Show Quota & Resets",section:"session",slash:{name:"agy-usage"},run:async()=>{const r=we(),a=Fe(),s=await y().getUsage({force:!0,profileId:a},z(r?.directory));t.toast.show({title:s.error?"Antigravity quota error":"Antigravity Quota & Resets",description:nr(s,Date.now()),variant:s.error?"error":"default",duration:1e4})}})),()=>{je.clear(),_e.clear(),pe.clear(),ue.clear(),ee.clear(),Pe.clear(),Ae.clear(),be.clear();for(const r of fe.values())clearTimeout(r);fe.clear(),ye.clear()}}});e.delegateEvents(["input","click"]);exports.default=sr;
