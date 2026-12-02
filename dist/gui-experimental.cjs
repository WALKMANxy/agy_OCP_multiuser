"use strict";Object.defineProperties(exports,{__esModule:{value:!0},[Symbol.toStringTag]:{value:"Module"}});const e=require("solid-js/web"),n=require("solid-js"),K=require("@opencode/plugin/gui"),kt=require("@opencode/plugin/rpc"),ot={type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"}},required:["sessionID"],additionalProperties:!1},$e={type:"object",properties:{sessionID:{type:"string"},mode:{type:"string",enum:["auto","accept-edits","default","plan"]},codeModeEnabled:{type:"boolean"},starting:{type:"boolean"},acpSessionId:{anyOf:[{type:"string"},{type:"null"}]},connected:{type:"boolean"},busy:{type:"boolean"},modelCount:{type:"number"},relayedToolCount:{type:"number"},lastError:{anyOf:[{type:"string"},{type:"null"}]},cooldownUntil:{anyOf:[{type:"number"},{type:"null"}]}},required:["sessionID","mode","codeModeEnabled","starting","acpSessionId","connected","busy","modelCount","relayedToolCount","lastError","cooldownUntil"],additionalProperties:!1},Ee={type:"object",properties:{id:{type:"string"},name:{type:"string"},runnerType:{type:"string",enum:["native","wsl"]},distro:{anyOf:[{type:"string"},{type:"null"}]},binaryPath:{anyOf:[{type:"string"},{type:"null"}]},source:{type:"string",enum:["builtin","option","registry"]},removable:{type:"boolean"},modelCount:{type:"number"}},required:["id","name","runnerType","distro","binaryPath","source","removable","modelCount"],additionalProperties:!1},_t={type:"object",properties:{fetchedAt:{type:"number"},groups:{type:"array",items:{type:"object",properties:{name:{type:"string"},description:{type:"string"},buckets:{type:"array",items:{type:"object",properties:{id:{type:"string"},name:{type:"string"},window:{type:"string"},remainingFraction:{type:"number"},resetTime:{anyOf:[{type:"string"},{type:"null"}]},description:{type:"string"}},required:["id","name","window","remainingFraction","resetTime","description"],additionalProperties:!1}}},required:["name","description","buckets"],additionalProperties:!1}},error:{anyOf:[{type:"string"},{type:"null"}]}},required:["fetchedAt","groups","error"],additionalProperties:!1},Pt=kt.Rpc.define({id:"antigravity-acp",methods:{getState:{input:ot,output:$e},setMode:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"},mode:{type:"string",enum:["auto","accept-edits","default","plan"]}},required:["sessionID","mode"],additionalProperties:!1},output:$e},setCodeMode:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"},codeModeEnabled:{type:"boolean"}},required:["sessionID","codeModeEnabled"],additionalProperties:!1},output:$e},resetSession:{input:ot,output:$e},warmSession:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"}},additionalProperties:!1},output:$e},reloadModels:{input:{type:"object",properties:{profileId:{type:"string"}},additionalProperties:!1},output:{type:"object",properties:{modelCount:{type:"number"}},required:["modelCount"],additionalProperties:!1}},getUsage:{input:{type:"object",properties:{force:{type:"boolean"},profileId:{type:"string"}},additionalProperties:!1},output:_t},listProfiles:{input:{type:"object",properties:{},additionalProperties:!1},output:{type:"object",properties:{profiles:{type:"array",items:Ee},platform:{type:"string"},wslSupported:{type:"boolean"},wslDistros:{type:"array",items:{type:"string"}}},required:["profiles","platform","wslSupported","wslDistros"],additionalProperties:!1}},checkWslDistro:{input:{type:"object",properties:{distro:{type:"string"},binaryPath:{type:"string"}},required:["distro"],additionalProperties:!1},output:{type:"object",properties:{installed:{type:"boolean"},resolvedPath:{anyOf:[{type:"string"},{type:"null"}]},error:{anyOf:[{type:"string"},{type:"null"}]}},required:["installed","resolvedPath","error"],additionalProperties:!1}},addProfile:{input:{type:"object",properties:{name:{type:"string"},id:{type:"string"},distro:{type:"string"},binaryPath:{type:"string"}},required:["name","distro"],additionalProperties:!1},output:{type:"object",properties:{profile:Ee,profiles:{type:"array",items:Ee},agyInstalled:{type:"boolean"},agyPath:{anyOf:[{type:"string"},{type:"null"}]},warning:{anyOf:[{type:"string"},{type:"null"}]}},required:["profile","profiles","agyInstalled","agyPath","warning"],additionalProperties:!1}},removeProfile:{input:{type:"object",properties:{profileId:{type:"string"}},required:["profileId"],additionalProperties:!1},output:{type:"object",properties:{removedId:{type:"string"},profiles:{type:"array",items:Ee}},required:["removedId","profiles"],additionalProperties:!1}}},events:{}});var At=e.template("<div role=alert class=agy-alert data-tone=warning><span class=agy-alert-body>Adding a WSL2 Antigravity profile is currently supported on Windows only."),Mt=e.template("<div class=agy-sec><span class=agy-sec-title>Detected WSL2 distributions</span><div class=agy-distro-chips>"),It=e.template('<div class=agy-dialog-body><label class=agy-field><span class=agy-field-label>Display name</span><input type=text class=agy-input placeholder="Antigravity 2 (WSL)"></label><label class=agy-field><span class=agy-field-label>Profile ID</span><input type=text class=agy-input><span class=agy-field-hint></span></label><label class=agy-field><span class=agy-field-label>WSL2 distribution</span><input type=text class=agy-input placeholder=Ubuntu></label><div class=agy-actions-row></div><div class=agy-dialog-footer>'),lt=e.template("<div role=alert class=agy-alert data-tone=danger><span class=agy-alert-body>"),Dt=e.template("<button type=button class=agy-distro-chip>"),zt=e.template('<div class=agy-alert data-tone=warning style="background:rgba(74, 222, 128, 0.12);border-color:rgba(74, 222, 128, 0.3);color:#86efac"><span class=agy-alert-body>'),Et=e.template("<div class=agy-sec><div role=alert class=agy-alert data-tone=warning><span class=agy-alert-body></span></div><div class=agy-cmd-box><span>"),jt=e.template("<div class=agy-dialog-body><div class=agy-profile-list></div><div class=agy-dialog-footer>"),Tt=e.template("<div class=agy-profile-row><div class=agy-profile-meta><div class=agy-profile-title><span></span><span class=agy-chip></span></div><span class=agy-profile-sub></span></div><div class=agy-profile-actions>"),qt=e.template("<span class=agy-chip>"),Lt=e.template("<div class=agy-pop><div class=agy-status><div class=agy-status-main><span class=agy-dot aria-hidden=true></span><span class=agy-status-text></span></div><div class=agy-meta-chips><span class=agy-chip></span></div></div><div class=agy-sec><div class=agy-sec-head><span class=agy-sec-title>Approval mode</span></div><div role=group class=agy-mode-grid></div><p class=agy-hint></p></div><div class=agy-sec><div class=agy-sec-head><span class=agy-sec-title>ACP mode</span><span class=agy-sec-badge></span></div><div role=group class=agy-bridge-seg><button type=button class=agy-bridge-btn><span>Pure ACP</span></button><button type=button class=agy-bridge-btn><span>+ Code Mode</span></button></div><p class=agy-hint></p></div><div class=agy-sec><div class=agy-sec-head><span class=agy-sec-title>Quota &amp; resets</span><button type=button class=agy-usage-refresh><span>Refresh</span></button></div><div class=agy-usage-card></div></div><div class=agy-actions></div><div class=agy-actions-row>"),Rt=e.template("<div role=alert class=agy-alert><span class=agy-alert-icon aria-hidden=true></span><span class=agy-alert-body>"),Wt=e.template("<span class=agy-check-icon aria-hidden=true>"),Ot=e.template("<button type=button class=agy-seg-btn><span>"),dt=e.template("<p class=agy-hint>"),Ft=e.template("<div class=agy-usage-group><span class=agy-usage-group-title>"),Bt=e.template("<div class=agy-usage-bucket><div class=agy-usage-row><span class=agy-usage-label><span class=agy-usage-pct></span></span><span class=agy-usage-reset></span></div><div class=agy-usage-track><div class=agy-usage-fill>");const V="antigravity-acp",ct=1e4,Ut={auto:"Auto","accept-edits":"Accept edits",default:"Ask",plan:"Plan"},Ge=[{id:"auto",label:"Auto",detail:"Approves edits and shell commands automatically."},{id:"accept-edits",label:"Accept edits",detail:"Approves file edits; prompts before shell commands."},{id:"default",label:"Ask",detail:"Prompts before file edits and shell commands."},{id:"plan",label:"Plan",detail:"Creates a plan before executing changes."}];function te(r){if(r instanceof Error)return r.message;if(typeof r=="string")return r;if(r&&typeof r=="object"&&typeof r.message=="string")return r.message;try{const v=JSON.stringify(r);return v===void 0?String(r):v}catch{return String(r)}}function Nt(r){const v=r.trim().toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").replace(/-{2,}/g,"-");return v?v===V||v.startsWith(`${V}-`)?v.slice(0,48).replace(/-+$/,""):`${V}-${v}`.slice(0,48).replace(/-+$/,""):""}function gt(r,v){return r==="5h"?"5-hour":r==="weekly"?"Weekly":v}function pt(r,v){if(!r)return"";const U=Date.parse(r);if(!Number.isFinite(U))return"";const w=U-v,k=new Date(U),N=k.getFullYear()===new Date(v).getFullYear()&&k.getMonth()===new Date(v).getMonth()&&k.getDate()===new Date(v).getDate()?k.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}):k.toLocaleDateString([],{month:"short",day:"numeric"})+" "+k.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});if(w<=0)return`resets ${N}`;const le=Math.max(1,Math.round(w/6e4)),Y=Math.floor(le/1440),de=Math.floor(le%1440/60),ae=le%60,z=Y>0?`${Y}d ${de}h`:de>0?`${de}h ${ae}m`:`${ae}m`;return`resets ${N} (${z})`}function Ht(r){return r<=.15?"low":r<=.4?"warn":"ok"}function Gt(r,v){return r.error?r.error:r.groups.map(U=>{const w=U.buckets.map(k=>{const re=Math.round(k.remainingFraction*100),N=pt(k.resetTime,v);return`${gt(k.window,k.name)} ${re}%${N?` (${N})`:""}`});return`${U.name}: ${w.join(" · ")}`}).join(`
`)}const Qt=`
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
`,Jt=K.Plugin.define({setup(r){r.add(K.Style,Qt);const v=n.getOwner(),U=(t,a)=>n.runWithOwner(v,()=>r.dialogs.open(t,a)),w=()=>r.client.rpc(Pt),[k,re]=n.createSignal([{id:V,name:"Antigravity (ACP)",runnerType:"native",distro:null,binaryPath:null,source:"builtin",removable:!1,modelCount:9}]),[N,le]=n.createSignal(!0),[Y,de]=n.createSignal([]),ae=t=>t?t===V||t.startsWith(`${V}-`)?!0:k().some(a=>a.id===t):!1,z=(t,a)=>`${a}:${t}`,je=new Map,Se=new Set,ce=new Set,ge=new Map,X=new Set,pe=new Map,ue=new Map,ke=new Map,_e=new Map,fe=new Map,ye=t=>{const a=(ke.get(t)??0)+1;return ke.set(t,a),a},ne=t=>{let a=je.get(t);return a||(a=n.createSignal(void 0),je.set(t,a)),a},D=t=>({...t?{location:{directory:t}}:{},signal:r.signal}),Te=async t=>{if(!r.signal.aborted)try{const a=await w().listProfiles({},D(t));return r.signal.aborted||(re(a.profiles),le(a.wslSupported),de(a.wslDistros)),a}catch{return}};Te();const be=(t,a,l,o)=>{const s=z(t,a);if(o!==void 0){const f=_e.get(s)??0;if(o<f)return;_e.set(s,o)}else _e.set(s,ke.get(s)??0);const[b,h]=ne(s),g=n.untrack(b);Se.add(s),ge.delete(s),h(l),g?.starting&&!l.starting&&!l.connected&&X.delete(s),l.starting||ue.delete(s),l.starting&&!r.signal.aborted&&n.untrack(()=>qe(t,a,void 0))},me=(t,a,l,o=!1)=>{if(!t||r.signal.aborted)return Promise.resolve();const s=z(t,a);if(!o){if(Se.has(s)||ce.has(s))return Promise.resolve();const g=ge.get(s);if(g!==void 0&&Date.now()-g<ct)return Promise.resolve()}const b=ye(s);ce.add(s);const h=w().getState({sessionID:t,profileId:a},D(l)).then(g=>{r.signal.aborted||be(t,a,g,b)}).catch(()=>{ge.set(s,Date.now())}).finally(()=>{ce.delete(s)});return fe.set(s,h),h.finally(()=>{fe.get(s)===h&&fe.delete(s)}),h},ut=(t,a,l)=>{const o=z(t,a);if(!t||Se.has(o)||ce.has(o))return;const s=ge.get(o);s!==void 0&&Date.now()-s<ct||queueMicrotask(()=>{n.untrack(()=>me(t,a,l,!1))})},ft=(t,a,l)=>{if(!t||r.signal.aborted)return;const o=z(t,a);if(X.has(o)){const b=n.untrack(()=>ne(o)[0]());if(b?.connected||b?.starting)return;X.delete(o)}X.add(o);const s=ye(o);w().warmSession({sessionID:t,profileId:a},D(l)).then(b=>{r.signal.aborted||(!b.starting&&!b.connected&&X.delete(o),be(t,a,b,s))}).catch(()=>{X.delete(o)})},qe=(t,a,l)=>{const o=z(t,a);if(!t||r.signal.aborted||pe.has(o))return;const s=ue.get(o)??0;ue.set(o,s+1);const b=Math.min(1500*Math.pow(2,s),12e3);pe.set(o,setTimeout(()=>{if(pe.delete(o),r.signal.aborted)return;if(!n.untrack(()=>ne(o)[0]())?.starting){ue.delete(o);return}const g=()=>me(t,a,l,!0),f=fe.get(o);(f?f.then(g,g):g()).finally(()=>{if(r.signal.aborted)return;n.untrack(()=>ne(o)[0]())?.starting&&n.untrack(()=>qe(t,a,l))})},b))},ve=()=>{const t=r.sessions.current();if(!t)return;const a=t.directory??t.location?.directory;return{sessionID:t.id,directory:a}},Qe=t=>{const a=r.screen.current();if(!a?.composer?.setModel)return!1;const l=["gemini-4-neon","gemini-4-argon","claude-sonnet-5-5","claude-opus-5-5"];for(const o of l)if(a.composer.setModel({providerID:t,modelID:o}))return!0;return!1},Le=()=>{const a=r.screen.current()?.composer?.model()?.providerID;return ae(a)?a:V},Re=t=>{const a=ve();Te(a?.directory),U(l=>{const o=t?.trim()||"Antigravity 2 (WSL)",[s,b]=n.createSignal(o),[h,g]=n.createSignal(""),[f,E]=n.createSignal(Y()[0]??"Ubuntu"),[m,_]=n.createSignal(!0),[P,I]=n.createSignal(!1),[H,W]=n.createSignal(null),[O,j]=n.createSignal(!1),[T,Q]=n.createSignal(null),[q,he]=n.createSignal(!1);n.createEffect(()=>{const u=Y();u.length>0&&!f().trim()&&E(u[0])});const ie=()=>h().trim()||Nt(s()),G=()=>`wsl -d ${f().trim()||"Ubuntu"} -- bash -lc "curl -fsSL https://antigravity.google/cli/install.sh | bash && agy acp --login"`,We=async()=>{const u=f().trim();if(!(!u||P())){I(!0),Q(null);try{const F=await w().checkWslDistro({distro:u},D(a?.directory));W(F)}catch(F){W({installed:!1,resolvedPath:null,error:te(F)})}finally{I(!1)}}},xe=async()=>{try{await r.system.copy(G()),he(!0),setTimeout(()=>he(!1),2e3)}catch{}},Oe=async()=>{if(!O()){Q(null),j(!0);try{const u=await w().addProfile({name:s().trim(),...h().trim()?{id:h().trim()}:{},distro:f().trim()},D(a?.directory));re(u.profiles),m()&&setTimeout(()=>{Qe(u.profile.id)},150),r.toast.show({title:`Added ${u.profile.name}`,description:u.warning?u.warning:`WSL2 (${u.profile.distro}) profile ready and hot-reloaded.`,variant:u.warning?"default":"success",duration:u.warning?12e3:5e3}),l.close()}catch(u){Q(te(u))}finally{j(!1)}}};return e.createComponent(r.ui.Dialog,{title:"Add Antigravity Profile (WSL2)",description:"Run a second isolated Antigravity account concurrently inside WSL2 on Windows.",size:"normal",get children(){var u=It(),F=u.firstChild,Pe=F.firstChild,Ae=Pe.nextSibling,we=F.nextSibling,Fe=we.firstChild,Z=Fe.nextSibling,Me=Z.nextSibling,se=we.nextSibling,Ce=se.firstChild,i=Ce.nextSibling,c=se.nextSibling,p=c.nextSibling;return e.insert(u,e.createComponent(n.Show,{get when(){return!N()},get children(){return At()}}),F),e.insert(u,e.createComponent(n.Show,{get when(){return T()},children:y=>(()=>{var A=lt(),x=A.firstChild;return e.insert(x,y),A})()}),F),Ae.$$input=y=>b(y.currentTarget.value),Z.$$input=y=>g(y.currentTarget.value),e.insert(Me,()=>`Provider ID: ${ie()||"(enter a name)"}`),e.insert(u,e.createComponent(n.Show,{get when(){return Y().length>0},get children(){var y=Mt(),A=y.firstChild,x=A.nextSibling;return e.insert(x,e.createComponent(n.For,{get each(){return Y()},children:J=>(()=>{var L=Dt();return L.$$click=()=>{E(J),W(null)},e.insert(L,J),e.effect(()=>e.setAttribute(L,"aria-pressed",f()===J)),L})()})),y}}),se),i.$$input=y=>{E(y.currentTarget.value),W(null)},e.insert(c,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",get busy(){return P()},get disabled(){return!N()||!f().trim()},onClick:()=>{We()},children:"Check WSL agy"})),e.insert(u,e.createComponent(n.Show,{get when(){return H()},children:y=>e.createComponent(n.Show,{get when(){return y().installed},get fallback(){return(()=>{var A=Et(),x=A.firstChild,J=x.firstChild,L=x.nextSibling,Ie=L.firstChild;return e.insert(J,()=>y().error||"agy not found in this WSL2 distro. Install and sign in first:"),e.insert(Ie,G),e.insert(L,e.createComponent(r.ui.Button,{size:"small",variant:"ghost",onClick:()=>{xe()},get children(){return q()?"Copied":"Copy"}}),null),A})()},get children(){var A=zt(),x=A.firstChild;return e.insert(x,()=>`Found agy in WSL2: ${y().resolvedPath}`),A}})}),p),e.insert(u,e.createComponent(r.ui.Switch,{label:"Select in current composer",description:"Switch the active session's model selector to this profile after creating it.",get checked(){return m()},onChange:_}),p),e.insert(p,e.createComponent(r.ui.Button,{size:"small",variant:"ghost",onClick:()=>l.close(),children:"Cancel"}),null),e.insert(p,e.createComponent(r.ui.Button,{size:"small",variant:"contrast",get busy(){return O()},get disabled(){return!N()||!s().trim()||!f().trim()},onClick:()=>{Oe()},children:"Add profile"}),null),e.effect(()=>e.setAttribute(Z,"placeholder",ie()||"antigravity-acp-2")),e.effect(()=>Ae.value=s()),e.effect(()=>Z.value=h()),e.effect(()=>i.value=f()),u}})})},Je=()=>{const t=ve();Te(t?.directory),U(a=>{const[l,o]=n.createSignal(null),[s,b]=n.createSignal(null),h=async g=>{if(!l()){b(null),o(g.id);try{const f=await w().removeProfile({profileId:g.id},D(t?.directory));re(f.profiles),r.toast.show({title:`Removed ${g.name}`,variant:"success"})}catch(f){b(te(f))}finally{o(null)}}};return e.createComponent(r.ui.Dialog,{title:"Manage Antigravity Profiles",description:"Switch between or manage isolated Antigravity ACP profiles.",size:"normal",get children(){var g=jt(),f=g.firstChild,E=f.nextSibling;return e.insert(g,e.createComponent(n.Show,{get when(){return s()},children:m=>(()=>{var _=lt(),P=_.firstChild;return e.insert(P,m),_})()}),f),e.insert(f,e.createComponent(n.For,{get each(){return k()},children:m=>(()=>{var _=Tt(),P=_.firstChild,I=P.firstChild,H=I.firstChild,W=H.nextSibling,O=I.nextSibling,j=P.nextSibling;return e.insert(H,()=>m.name),e.insert(W,(()=>{var T=e.memo(()=>m.runnerType==="wsl");return()=>T()?`WSL2 · ${m.distro}`:"Native"})()),e.insert(O,()=>`${m.id} · ${m.modelCount} models`),e.insert(j,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",onClick:()=>{Qe(m.id),a.close()},children:"Use"}),null),e.insert(j,e.createComponent(n.Show,{get when(){return m.removable},get children(){return e.createComponent(r.ui.Button,{size:"small",variant:"ghost",get busy(){return l()===m.id},onClick:()=>{h(m)},children:"Remove"})}}),null),_})()})),e.insert(E,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",onClick:()=>{a.close(),Re()},children:"+ Add profile"}),null),e.insert(E,e.createComponent(r.ui.Button,{size:"small",variant:"contrast",onClick:()=>a.close(),children:"Done"}),null),g}})})};function yt(t){const a=n.createUniqueId(),[l,o]=n.createSignal(null),[s,b]=n.createSignal(!1),[h,g]=n.createSignal(!1),[f,E]=n.createSignal(void 0),[m,_]=n.createSignal(!1),[P,I]=n.createSignal(null),[H,W]=n.createSignal(Date.now()),O=()=>t.session.id,j=()=>t.session.directory,T=()=>{const i=t.screen.composer.model()?.providerID;return ae(i)?i:V},Q=()=>k().find(i=>i.id===T()),q=()=>ne(z(O(),T()))[0](),he=async(i=!1)=>{if(!m()){_(!0);try{const c=await w().getUsage({force:i,profileId:T()},D(j()));r.signal.aborted||(E(c),W(Date.now()))}catch(c){r.signal.aborted||E({fetchedAt:Date.now(),groups:[],error:te(c)})}finally{_(!1)}}};n.createEffect(()=>{const i=O(),c=T(),p=j();n.untrack(()=>{me(i,c,p,!0),he(!1)})}),n.createEffect(()=>{const i=q()?.cooldownUntil;if(!i||i<=Date.now())return;W(Date.now());const c=setInterval(()=>{const p=Date.now();W(p),p>=i&&clearInterval(c)},1e3);n.onCleanup(()=>clearInterval(c))});const ie=()=>q()?.mode??"auto",G=()=>q()?.codeModeEnabled??!0,We=()=>Ge.find(i=>i.id===ie())??Ge[0],xe=()=>{const i=q()?.cooldownUntil;if(!i)return 0;const c=i-H();return c>0?Math.ceil(c/1e3):0},Oe=()=>{const i=q();return i?.busy||i?.starting?"busy":xe()>0?"cooldown":i?.lastError?"error":i?.connected?"connected":"idle"},u=()=>{const i=q();if(i?.busy)return"Running";if(i?.starting)return"Starting...";const c=xe();return c>0?`Cooldown · ${c}s`:i?.lastError?"Error":i?.connected?"Connected":"Standby"},F=()=>{const i=P();if(i)return{tone:"danger",text:i};const c=xe(),p=q();if(c>0)return{tone:"warning",text:`Circuit breaker paused requests for ${c}s after upstream API error${p?.lastError?`: ${p.lastError}`:"."}`};if(p?.lastError)return{tone:"danger",text:p.lastError}},Pe=()=>{const i=q();return i?i.codeModeEnabled?i.relayedToolCount>0?`Code Mode (${i.relayedToolCount})`:"Code Mode":"Pure ACP":"Code Mode"},Ae=async i=>{if(l()!==null||ie()===i)return;const c=O(),p=T(),y=j();I(null),o(i);const A=ye(z(c,p));try{const x=await w().setMode({sessionID:c,profileId:p,mode:i},D(y));be(c,p,x,A)}catch(x){I(te(x))}finally{o(null)}},we=async i=>{if(s()||G()===i)return;const c=O(),p=T(),y=j();I(null),b(!0);const A=ye(z(c,p));try{const x=await w().setCodeMode({sessionID:c,profileId:p,codeModeEnabled:i},D(y));be(c,p,x,A),r.toast.show({title:"ACP mode updated",description:i?"Code Mode MCP attached (single 'oc' server, switching reconnects with a plain-text handoff of conversation context)":"Pure ACP — 100% native agy acp, zero bridged MCPs (switching reconnects with a plain-text handoff of conversation context)",variant:"success"})}catch(x){I(te(x))}finally{b(!1)}},Fe=async()=>{if(h())return;const i=O(),c=T(),p=j();I(null),g(!0);try{const y=await w().reloadModels({profileId:c},D(p));me(i,c,p,!0),r.toast.show({title:"Antigravity models refreshed",description:`${y.modelCount} models available`,variant:"success"})}catch(y){I(te(y))}finally{g(!1)}},Z=`${a}-mode`,Me=`${a}-mode-hint`,se=`${a}-bridge`,Ce=`${a}-bridge-hint`;return(()=>{var i=Lt(),c=i.firstChild,p=c.firstChild,y=p.firstChild,A=y.nextSibling,x=p.nextSibling,J=x.firstChild,L=c.nextSibling,Ie=L.firstChild,bt=Ie.firstChild,Be=Ie.nextSibling,Ke=Be.nextSibling,Ve=L.nextSibling,Ye=Ve.firstChild,Xe=Ye.firstChild,mt=Xe.nextSibling,Ue=Ye.nextSibling,ee=Ue.firstChild,vt=ee.firstChild,oe=ee.nextSibling,ht=oe.firstChild,Ze=Ue.nextSibling,et=Ve.nextSibling,tt=et.firstChild,xt=tt.firstChild,De=xt.nextSibling,wt=De.firstChild,Ct=tt.nextSibling,rt=et.nextSibling,at=rt.nextSibling;return e.insert(A,(()=>{var d=e.memo(()=>Q()?.runnerType==="wsl");return()=>d()?`${Q().name} · ${u()}`:u()})()),e.insert(x,e.createComponent(n.Show,{get when(){return Q()?.runnerType==="wsl"},get children(){var d=qt();return e.insert(d,()=>`WSL2 · ${Q().distro}`),d}}),J),e.insert(J,Pe),e.insert(i,e.createComponent(n.Show,{get when(){return F()},children:d=>(()=>{var C=Rt(),R=C.firstChild,M=R.nextSibling;return e.insert(R,e.createComponent(r.ui.Icon,{get name(){return d().tone==="warning"?"warning":"circle-exclamation"},size:"small"})),e.insert(M,()=>d().text),e.effect($=>{var S=d().tone,B=d().text;return S!==$.e&&e.setAttribute(C,"data-tone",$.e=S),B!==$.t&&e.setAttribute(C,"title",$.t=B),$},{e:void 0,t:void 0}),C})()}),L),e.setAttribute(bt,"id",Z),e.setAttribute(Be,"aria-labelledby",Z),e.insert(Be,e.createComponent(n.For,{each:Ge,children:d=>{const C=()=>ie()===d.id,R=()=>l()===d.id;return(()=>{var M=Ot(),$=M.firstChild;return M.$$click=()=>{Ae(d.id)},e.setAttribute(M,"aria-describedby",Me),e.insert($,()=>d.label),e.insert(M,e.createComponent(n.Show,{get when(){return!R()},get fallback(){return e.createComponent(r.ui.Loader,{size:"small"})},get children(){return e.createComponent(n.Show,{get when(){return C()},get children(){var S=Wt();return e.insert(S,e.createComponent(r.ui.Icon,{name:"check-small",size:"small"})),S}})}}),null),e.effect(S=>{var B=C(),ze=l()!==null;return B!==S.e&&e.setAttribute(M,"aria-pressed",S.e=B),ze!==S.t&&(M.disabled=S.t=ze),S},{e:void 0,t:void 0}),M})()}})),e.setAttribute(Ke,"id",Me),e.insert(Ke,()=>We().detail),e.setAttribute(Xe,"id",se),e.insert(mt,Pe),e.setAttribute(Ue,"aria-labelledby",se),ee.$$click=()=>{we(!1)},e.setAttribute(ee,"aria-describedby",Ce),e.insert(ee,e.createComponent(n.Show,{get when(){return e.memo(()=>!!s())()&&G()},get children(){return e.createComponent(r.ui.Loader,{size:"small"})}}),vt),oe.$$click=()=>{we(!0)},e.setAttribute(oe,"aria-describedby",Ce),e.insert(oe,e.createComponent(n.Show,{get when(){return e.memo(()=>!!s())()&&!G()},get children(){return e.createComponent(r.ui.Loader,{size:"small"})}}),ht),e.setAttribute(Ze,"id",Ce),e.insert(Ze,()=>G()?"Code Mode default: attaches only the single 'oc' Code Mode MCP server (zero prompt injection; switching reconnects with a plain-text handoff of conversation context).":"Pure ACP opt-out: mcpServers [], zero bridged MCPs, 100% native agy acp (switching reconnects with a plain-text handoff of conversation context)."),De.$$click=()=>{he(!0)},e.insert(De,e.createComponent(n.Show,{get when(){return m()},get fallback(){return e.createComponent(r.ui.Icon,{name:"refresh",size:"small"})},get children(){return e.createComponent(r.ui.Loader,{size:"small"})}}),wt),e.insert(Ct,e.createComponent(n.Show,{get when(){return f()},get fallback(){return(()=>{var d=dt();return e.insert(d,()=>m()?"Loading quota...":"Click Refresh to load quota."),d})()},children:d=>e.createComponent(n.Show,{get when(){return e.memo(()=>!d().error)()&&d().groups.length>0},get fallback(){return(()=>{var C=dt();return e.insert(C,()=>d().error??"No quota data available."),C})()},get children(){return e.createComponent(n.For,{get each(){return d().groups},children:C=>(()=>{var R=Ft(),M=R.firstChild;return e.insert(M,()=>C.name),e.insert(R,e.createComponent(n.For,{get each(){return C.buckets},children:$=>{const S=Math.round($.remainingFraction*100),B=Ht($.remainingFraction),ze=()=>pt($.resetTime,H());return(()=>{var Ne=Bt(),nt=Ne.firstChild,He=nt.firstChild,it=He.firstChild,$t=He.nextSibling,St=nt.nextSibling,st=St.firstChild;return e.insert(He,()=>gt($.window,$.name),it),e.insert(it,`${S}%`),e.insert($t,ze),e.setAttribute(st,"data-tone",B),e.setStyleProperty(st,"width",`${S}%`),e.effect(()=>e.setAttribute(Ne,"title",$.description)),Ne})()}}),null),e.effect(()=>e.setAttribute(M,"title",C.description)),R})()})}})})),e.insert(rt,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",icon:"refresh",get busy(){return h()},class:"agy-action-btn",onClick:()=>{Fe()},get children(){return`Models (${q()?.modelCount??9})`}})),e.insert(at,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",icon:"plus",onClick:()=>Re(),children:"Add profile"}),null),e.insert(at,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",onClick:()=>Je(),children:"Manage"}),null),e.effect(d=>{var C=Oe(),R=!G(),M=s(),$=G(),S=s(),B=m();return C!==d.e&&e.setAttribute(y,"data-state",d.e=C),R!==d.t&&e.setAttribute(ee,"aria-pressed",d.t=R),M!==d.a&&(ee.disabled=d.a=M),$!==d.o&&e.setAttribute(oe,"aria-pressed",d.o=$),S!==d.i&&(oe.disabled=d.i=S),B!==d.n&&(De.disabled=d.n=B),d},{e:void 0,t:void 0,a:void 0,o:void 0,i:void 0,n:void 0}),i})()}return r.add(K.ComposerPill,{id:"controls",order:1e3,show(t){const a=t.screen.composer.model();if(!ae(a?.providerID))return;const l=a.providerID,o=t.session.id,s=t.session.directory,b=z(o,l),[h]=n.untrack(()=>ne(b));ut(o,l,s),n.untrack(()=>ft(o,l,s));const g=h(),f=g?.mode??"auto",E=!!(g?.cooldownUntil&&g.cooldownUntil>Date.now());g?.starting&&n.untrack(()=>qe(o,l,s));const m=Ut[f];let _,P="Standby";g?.busy?(_="success",P="Running"):g?.starting?P="Starting...":E?(_="warning",P="Cooldown"):g?.lastError?(_="danger",P="Error"):g?.connected&&(_="success",P="Connected");const I=k().find(H=>H.id===l)?.name??"Antigravity ACP";return{icon:"brain",label:m,title:`${I} — ${P}`,tone:_}},menu:t=>yt(t)}),r.add(K.Command,()=>({id:"add-profile",title:"Antigravity ACP: Add Profile",description:"Add a second isolated Antigravity account via WSL2 (Windows)",keywords:"antigravity agy profile wsl account add new setup",section:"model",slash:{name:"agy-add-profile",arguments:!0},run:t=>{Re(typeof t=="string"?t:void 0)}})),r.add(K.Command,()=>({id:"profiles",title:"Antigravity ACP: Manage Profiles",description:"View, switch, or remove Antigravity ACP profiles",keywords:"antigravity agy profiles accounts manage wsl remove",section:"model",slash:{name:"agy-profiles"},run:()=>{Je()}})),r.add(K.Command,()=>({id:"reset",title:"Antigravity ACP: Reset Session",section:"session",slash:{name:"agy-reset"},run:async()=>{const t=ve();if(!t)return;const a=Le(),l=ye(z(t.sessionID,a)),o=await w().resetSession({sessionID:t.sessionID,profileId:a},D(t.directory));be(t.sessionID,a,o,l),r.toast.show({title:"Antigravity ACP session reset",variant:"success"})}})),r.add(K.Command,()=>({id:"reload",title:"Antigravity ACP: Reload Models",section:"model",slash:{name:"agy-reload"},run:async()=>{const t=ve(),a=Le(),l=await w().reloadModels({profileId:a},D(t?.directory));t&&me(t.sessionID,a,t.directory,!0),r.toast.show({title:"Antigravity models refreshed",description:`${l.modelCount} models available`,variant:"success"})}})),r.add(K.Command,()=>({id:"usage",title:"Antigravity ACP: Show Quota & Resets",section:"session",slash:{name:"agy-usage"},run:async()=>{const t=ve(),a=Le(),l=await w().getUsage({force:!0,profileId:a},D(t?.directory));r.toast.show({title:l.error?"Antigravity quota error":"Antigravity Quota & Resets",description:Gt(l,Date.now()),variant:l.error?"error":"default",duration:1e4})}})),()=>{je.clear(),Se.clear(),ce.clear(),ge.clear(),X.clear(),ke.clear(),_e.clear(),fe.clear();for(const t of pe.values())clearTimeout(t);pe.clear(),ue.clear()}}});e.delegateEvents(["input","click"]);exports.default=Jt;
