"use strict";Object.defineProperties(exports,{__esModule:{value:!0},[Symbol.toStringTag]:{value:"Module"}});const e=require("solid-js/web"),n=require("solid-js"),pe=require("@opencode/plugin/gui"),Bt=require("@opencode/plugin/rpc");function Ut(r){const u=(()=>Date.now()),K=new Set,B=new Map,Y=new Map,te=f=>!!f&&(f.starting||f.warmed||f.connected),le=f=>{const x=Math.min((Y.get(f)?.ms??3e4)*2,9e5);Y.set(f,{until:u()+x,ms:x}),B.delete(f)};return{shouldRequest(f,x){if(K.has(f)||x?.starting||x?.connected)return!1;const be=u();return x?.warmed&&(B.get(f)??0)>be||(Y.get(f)?.until??0)>be?!1:(K.add(f),!0)},reply(f,x){if(K.delete(f),!te(x))return le(f);Y.delete(f),B.set(f,u()+3e5)},fail(f){K.delete(f),le(f)},update(f,x){te(x)||B.delete(f)},clear(){K.clear(),B.clear(),Y.clear()}}}const Ct=["auto","accept-edits","default","plan"],bt={type:"object",properties:{codeModeEnabled:{type:"boolean"},mode:{type:"string",enum:Ct},rememberLast:{type:"boolean"}},required:["codeModeEnabled","mode","rememberLast"],additionalProperties:!1},mt={type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"}},required:["sessionID"],additionalProperties:!1},Me={type:"object",properties:{sessionID:{type:"string"},mode:{type:"string",enum:["auto","accept-edits","default","plan"]},codeModeEnabled:{type:"boolean"},starting:{type:"boolean"},acpSessionId:{anyOf:[{type:"string"},{type:"null"}]},connected:{type:"boolean"},warmed:{type:"boolean"},busy:{type:"boolean"},modelCount:{type:"number"},relayedToolCount:{type:"number"},lastError:{anyOf:[{type:"string"},{type:"null"}]},cooldownUntil:{anyOf:[{type:"number"},{type:"null"}]}},required:["sessionID","mode","codeModeEnabled","starting","acpSessionId","connected","warmed","busy","modelCount","relayedToolCount","lastError","cooldownUntil"],additionalProperties:!1},je={type:"object",properties:{id:{type:"string"},name:{type:"string"},runnerType:{type:"string",enum:["native","wsl"]},distro:{anyOf:[{type:"string"},{type:"null"}]},binaryPath:{anyOf:[{type:"string"},{type:"null"}]},source:{type:"string",enum:["builtin","option","registry"]},removable:{type:"boolean"},modelCount:{type:"number"}},required:["id","name","runnerType","distro","binaryPath","source","removable","modelCount"],additionalProperties:!1},ht={type:"object",properties:{fetchedAt:{type:"number"},groups:{type:"array",items:{type:"object",properties:{name:{type:"string"},description:{type:"string"},buckets:{type:"array",items:{type:"object",properties:{id:{type:"string"},name:{type:"string"},window:{type:"string"},remainingFraction:{type:"number"},resetTime:{anyOf:[{type:"string"},{type:"null"}]},description:{type:"string"}},required:["id","name","window","remainingFraction","resetTime","description"],additionalProperties:!1}}},required:["name","description","buckets"],additionalProperties:!1}},error:{anyOf:[{type:"string"},{type:"null"}]}},required:["fetchedAt","groups","error"],additionalProperties:!1},Rt=Bt.Rpc.define({id:"antigravity-acp",methods:{getState:{input:mt,output:Me},setMode:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"},mode:{type:"string",enum:["auto","accept-edits","default","plan"]}},required:["sessionID","mode"],additionalProperties:!1},output:Me},setCodeMode:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"},codeModeEnabled:{type:"boolean"}},required:["sessionID","codeModeEnabled"],additionalProperties:!1},output:Me},resetSession:{input:mt,output:Me},warmSession:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"}},additionalProperties:!1},output:Me},reloadModels:{input:{type:"object",properties:{profileId:{type:"string"}},additionalProperties:!1},output:{type:"object",properties:{modelCount:{type:"number"}},required:["modelCount"],additionalProperties:!1}},getUsage:{input:{type:"object",properties:{force:{type:"boolean"},profileId:{type:"string"}},additionalProperties:!1},output:ht},listProfiles:{input:{type:"object",properties:{},additionalProperties:!1},output:{type:"object",properties:{profiles:{type:"array",items:je},platform:{type:"string"},wslSupported:{type:"boolean"},wslDistros:{type:"array",items:{type:"string"}}},required:["profiles","platform","wslSupported","wslDistros"],additionalProperties:!1}},checkWslDistro:{input:{type:"object",properties:{distro:{type:"string"},binaryPath:{type:"string"}},required:["distro"],additionalProperties:!1},output:{type:"object",properties:{installed:{type:"boolean"},resolvedPath:{anyOf:[{type:"string"},{type:"null"}]},error:{anyOf:[{type:"string"},{type:"null"}]}},required:["installed","resolvedPath","error"],additionalProperties:!1}},addProfile:{input:{type:"object",properties:{name:{type:"string"},id:{type:"string"},distro:{type:"string"},binaryPath:{type:"string"}},required:["name","distro"],additionalProperties:!1},output:{type:"object",properties:{profile:je,profiles:{type:"array",items:je},agyInstalled:{type:"boolean"},agyPath:{anyOf:[{type:"string"},{type:"null"}]},warning:{anyOf:[{type:"string"},{type:"null"}]}},required:["profile","profiles","agyInstalled","agyPath","warning"],additionalProperties:!1}},getDefaults:{input:{type:"object",properties:{},additionalProperties:!1},output:bt},setDefaults:{input:{type:"object",properties:{codeModeEnabled:{type:"boolean"},mode:{type:"string",enum:Ct},rememberLast:{type:"boolean"}},additionalProperties:!1},output:bt},removeProfile:{input:{type:"object",properties:{profileId:{type:"string"}},required:["profileId"],additionalProperties:!1},output:{type:"object",properties:{removedId:{type:"string"},profiles:{type:"array",items:je}},required:["removedId","profiles"],additionalProperties:!1}}},events:{usageChanged:{schema:{type:"object",properties:{profileId:{type:"string"},usage:ht},required:["profileId","usage"],additionalProperties:!1}}}});var Wt=e.template("<div role=alert class=agy-alert data-tone=warning><span class=agy-alert-body>Adding a WSL2 Antigravity profile is currently supported on Windows only."),Ft=e.template("<div class=agy-sec><span class=agy-sec-title>Detected WSL2 distributions</span><div class=agy-distro-chips>"),Nt=e.template('<div class=agy-dialog-body><label class=agy-field><span class=agy-field-label>Display name</span><input type=text class=agy-input placeholder="Antigravity 2 (WSL)"></label><label class=agy-field><span class=agy-field-label>Profile ID</span><input type=text class=agy-input><span class=agy-field-hint></span></label><label class=agy-field><span class=agy-field-label>WSL2 distribution</span><input type=text class=agy-input placeholder=Ubuntu></label><div class=agy-actions-row></div><div class=agy-dialog-footer>'),Ze=e.template("<div role=alert class=agy-alert data-tone=danger><span class=agy-alert-body>"),Gt=e.template("<button type=button class=agy-distro-chip>"),Ht=e.template('<div class=agy-alert data-tone=warning style="background:rgba(74, 222, 128, 0.12);border-color:rgba(74, 222, 128, 0.3);color:#86efac"><span class=agy-alert-body>'),Qt=e.template("<div class=agy-sec><div role=alert class=agy-alert data-tone=warning><span class=agy-alert-body></span></div><div class=agy-cmd-box><span>"),Jt=e.template("<span class=agy-switch-wrap><button type=button role=switch class=agy-switch><span class=agy-switch-thumb aria-hidden=true>"),Kt=e.template("<div class=agy-dialog-body><div class=agy-profile-list></div><div class=agy-settings><span class=agy-settings-title>Settings</span></div><div class=agy-dialog-footer>"),Vt=e.template("<div class=agy-profile-row><div class=agy-profile-meta><div class=agy-profile-title><span></span><span class=agy-chip></span></div><span class=agy-profile-sub></span></div><div class=agy-profile-actions>"),Yt=e.template(`<div class=agy-settings-group><div class=agy-settings-group-head><span class=agy-sec-title>Defaults for new chats</span><span class=agy-hint>All profiles. Existing chats keep their own settings.</span></div><div class=agy-switch-row><div class=agy-switch-text><span class=agy-switch-label>OpenCode tools</span><span class=agy-hint>The model also gets OpenCode's own tools, relayed over the plugin's local MCP relay: OpenCode subagents on any model, the question form, execute, and your MCP servers. Tools agy already has (files, shell, web) are not relayed; agy keeps using its own. The tool list is added to the context once per chat (about 2,000 tokens with the usual tools, then read from cache). Switching it mid-chat makes agy rebuild the conversation (a fresh session with a text handoff, a full-price context rebuild), so pick it before you start.</span></div></div><div class=agy-sec><span class=agy-switch-label>Approval mode</span><div role=group class="agy-mode-grid agy-mode-grid-4"></div><p class=agy-hint>Ask and Accept edits stop unattended subagents at a permission prompt.`),Zt=e.template("<div class=agy-switch-row><div class=agy-switch-text><span class=agy-switch-label>Remember my last choice</span><span class=agy-hint>When on, what you pick in the chat popover (OpenCode tools, approval mode) becomes the default for the next new chat. When off, new chats always use the defaults above."),vt=e.template("<span class=agy-check-icon aria-hidden=true>"),wt=e.template("<button type=button class=agy-seg-btn><span>"),Xt=e.template("<span class=agy-chip>"),er=e.template("<div class=agy-pop><div class=agy-status><div class=agy-status-main><span class=agy-dot aria-hidden=true></span><span class=agy-status-text></span></div><div class=agy-meta-chips><span class=agy-chip></span></div></div><div class=agy-sec><div class=agy-sec-head><span class=agy-sec-title>Approval mode</span></div><div role=group class=agy-mode-grid></div><p class=agy-hint></p></div><div class=agy-sec><div class=agy-switch-row><div class=agy-switch-text><span class=agy-switch-label></span><span class=agy-hint>Subagents, questions, MCP</span></div></div></div><div class=agy-sec><div class=agy-sec-head><span class=agy-sec-title>Quota &amp; resets</span><button type=button class=agy-usage-refresh><span>Refresh</span></button></div><div class=agy-usage-card></div></div><div class=agy-actions></div><div class=agy-actions-row>"),tr=e.template("<div role=alert class=agy-alert><span class=agy-alert-icon aria-hidden=true></span><span class=agy-alert-body>"),xt=e.template("<p class=agy-hint>"),rr=e.template("<div class=agy-usage-group><span class=agy-usage-group-title>"),ar=e.template("<div class=agy-usage-bucket><div class=agy-usage-row><span class=agy-usage-label><span class=agy-usage-pct></span></span><span class=agy-usage-reset></span></div><div class=agy-usage-track><div class=agy-usage-fill>");const fe="antigravity-acp",$t=1e4,nr={auto:"Auto","accept-edits":"Accept edits",default:"Ask",plan:"Plan"},Be=[{id:"auto",label:"Auto",detail:"Approves edits and shell commands automatically."},{id:"accept-edits",label:"Accept edits",detail:"Approves file edits; prompts before shell commands."},{id:"default",label:"Ask",detail:"Prompts before file edits and shell commands."},{id:"plan",label:"Plan",detail:"Creates a plan before executing changes."}];function oe(r){if(r instanceof Error)return r.message;if(typeof r=="string")return r;if(r&&typeof r=="object"&&typeof r.message=="string")return r.message;try{const u=JSON.stringify(r);return u===void 0?String(r):u}catch{return String(r)}}function ir(r){const u=r.trim().toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").replace(/-{2,}/g,"-");return u?u===fe||u.startsWith(`${fe}-`)?u.slice(0,48).replace(/-+$/,""):`${fe}-${u}`.slice(0,48).replace(/-+$/,""):""}function St(r,u){return r==="5h"?"5-hour":r==="weekly"?"Weekly":u}function kt(r,u){if(!r)return"";const A=Date.parse(r);if(!Number.isFinite(A))return"";const p=A-u,w=new Date(A),B=w.getFullYear()===new Date(u).getFullYear()&&w.getMonth()===new Date(u).getMonth()&&w.getDate()===new Date(u).getDate()?w.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}):w.toLocaleDateString([],{month:"short",day:"numeric"})+" "+w.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});if(p<=0)return`resets ${B}`;const Y=Math.max(1,Math.round(p/6e4)),te=Math.floor(Y/1440),le=Math.floor(Y%1440/60),f=Y%60,x=te>0?`${te}d ${le}h`:le>0?`${le}h ${f}m`:`${f}m`;return`resets ${B} (${x})`}const De=5;function sr(r){const u='<circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.5"/>';if(r<=0)return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${u}</svg>`;if(r>=100)return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${u}<circle cx="8" cy="8" r="4.75" fill="currentColor"/></svg>`;const A=2.375,p=2*Math.PI*A,w=(r/100*p).toFixed(3);return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${u}<circle cx="8" cy="8" r="${A}" fill="none" stroke="currentColor" stroke-width="${2*A}" stroke-dasharray="${w} ${p.toFixed(3)}" transform="rotate(-90 8 8)"/></svg>`}const or=Object.fromEntries(Array.from({length:100/De+1},(r,u)=>[`quota${u*De}`,sr(u*De)]));function Xe(r){return Math.max(0,Math.min(100,Math.ceil((1-r.remainingFraction)*100-1e-9)))}function lr(r,u){const A=(u??"").toLowerCase(),p=A.includes("claude")||A.includes("gpt")?/claude|gpt/i:A.includes("gemini")||A.includes("orchestrator")?/gemini|orchestrator/i:null;if(p)return r.find(w=>p.test(w.name))??r.find(w=>p.test(w.description))}function dr(r){return r>=90?"low":r>=75?"warn":"ok"}function cr(r,u){return r.error?r.error:r.groups.map(A=>{const p=A.buckets.map(w=>{const K=Xe(w),B=kt(w.resetTime,u);return`${St(w.window,w.name)} ${K}% used${B?` (${B})`:""}`});return`${A.name}: ${p.join(" · ")}`}).join(`
`)}const gr=`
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

.agy-hint {
  margin: 0;
  font-size: 11.5px;
  line-height: 15px;
  color: var(--v2-text-text-muted, #9a9a9a);
}

.agy-switch-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.agy-switch-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.agy-switch-label {
  font-size: 12.5px;
  font-weight: 520;
  line-height: 16px;
  color: var(--v2-text-text-base, #fafafa);
}

.agy-switch-wrap {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.agy-switch {
  position: relative;
  flex-shrink: 0;
  inline-size: 30px;
  block-size: 18px;
  padding: 0;
  border-radius: 9px;
  border: 0.5px solid var(--v2-border-border-strong, rgba(255, 255, 255, 0.2));
  background: var(--v2-background-bg-layer-02, #2e2e2e);
  cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease;
}
.agy-switch[aria-checked="true"] {
  background: var(--v2-state-bg-success-strong, #16a34a);
  border-color: transparent;
}
.agy-switch-thumb {
  position: absolute;
  inset-block-start: 2px;
  inset-inline-start: 2px;
  inline-size: 13px;
  block-size: 13px;
  border-radius: 50%;
  background: var(--v2-text-text-base, #fafafa);
  transition: transform 120ms ease;
}
.agy-switch[aria-checked="true"] .agy-switch-thumb {
  transform: translateX(12px);
}
.agy-switch:focus-visible {
  outline: 2px solid var(--v2-border-border-focus, #3b82f6);
  outline-offset: 1px;
}
.agy-switch:disabled {
  opacity: 0.6;
  cursor: default;
}

.agy-mode-grid-4 {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.agy-settings {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-block-start: 10px;
  border-block-start: 0.5px solid var(--v2-border-border-muted, rgba(255, 255, 255, 0.08));
}

.agy-settings-title {
  font-size: 13px;
  font-weight: 560;
}

.agy-settings-group {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 10px 11px;
  border-radius: 7px;
  background: var(--v2-background-bg-base, #161616);
  border: 0.5px solid var(--v2-border-border-muted, rgba(255, 255, 255, 0.08));
}

.agy-settings-group-head {
  display: flex;
  flex-direction: column;
  gap: 2px;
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
`,ur=pe.Plugin.define({icons:or,setup(r){r.add(pe.Style,gr);const u=n.getOwner(),A=(t,a)=>n.runWithOwner(u,()=>r.dialogs.open(t,a)),p=()=>r.client.rpc(Rt),[w,K]=n.createSignal([{id:fe,name:"Antigravity (ACP)",runnerType:"native",distro:null,binaryPath:null,source:"builtin",removable:!1,modelCount:9}]),[B,Y]=n.createSignal(!0),[te,le]=n.createSignal([]),f=t=>t?t===fe||t.startsWith(`${fe}-`)?!0:w().some(a=>a.id===t):!1,x=(t,a)=>`${a}:${t}`,be=new Map,Ie=new Set,he=new Set,ve=new Map,we=Ut(),xe=new Map,$e=new Map,ze=new Map,Ee=new Map,Ce=new Map,Se=t=>{const a=(ze.get(t)??0)+1;return ze.set(t,a),a},me=t=>{let a=be.get(t);return a||(a=n.createSignal(void 0),be.set(t,a)),a},O=t=>({...t?{location:{directory:t}}:{},signal:r.signal}),Ue=async t=>{if(!r.signal.aborted)try{const a=await p().listProfiles({},O(t));return r.signal.aborted||(K(a.profiles),Y(a.wslSupported),le(a.wslDistros)),a}catch{return}};Ue();const ke=(t,a,s,i)=>{const d=x(t,a);if(i!==void 0){const y=Ee.get(d)??0;if(i<y)return;Ee.set(d,i)}else Ee.set(d,ze.get(d)??0);const[C,$]=me(d);n.untrack(C),Ie.add(d),ve.delete(d),$(s),we.update(d,s),s.starting||$e.delete(d),s.starting&&!r.signal.aborted&&n.untrack(()=>Ne(t,a,void 0))},_e=(t,a,s,i=!1)=>{if(!t||r.signal.aborted)return Promise.resolve();const d=x(t,a);if(!i){if(Ie.has(d)||he.has(d))return Promise.resolve();const y=ve.get(d);if(y!==void 0&&Date.now()-y<$t)return Promise.resolve()}const C=Se(d);he.add(d);const $=p().getState({sessionID:t,profileId:a},O(s)).then(y=>{r.signal.aborted||ke(t,a,y,C)}).catch(()=>{ve.set(d,Date.now())}).finally(()=>{he.delete(d)});return Ce.set(d,$),$.finally(()=>{Ce.get(d)===$&&Ce.delete(d)}),$},Re=new Map,Te=new Set,We=new Set,qe=new Map,et=new Map,tt=t=>{let a=Re.get(t);return a||(a=n.createSignal(void 0),Re.set(t,a)),a},Fe=(t,a)=>{if(a.error||a.groups.length===0||a.fetchedAt<(et.get(t)??0))return;const[s,i]=tt(t);(!s()||a.fetchedAt>=s().fetchedAt)&&i(a)},_t=(t,a)=>{if(Te.has(t)||r.signal.aborted)return;Te.add(t);const s=qe.get(t)??0,i=()=>(qe.get(t)??0)===s;queueMicrotask(()=>{p().getUsage({force:!1,profileId:t},O(a)).then(d=>{!r.signal.aborted&&i()&&Fe(t,d)}).catch(()=>{}).finally(()=>{i()&&Te.delete(t)})})},rt=p().events;rt?.on&&rt.on("usageChanged",t=>{const a=t?.data;a?.profileId&&a.usage&&Fe(a.profileId,a.usage)},{signal:r.signal});const At=t=>{qe.set(t,(qe.get(t)??0)+1),et.set(t,Date.now()),Te.delete(t),Re.get(t)?.[1](void 0),We.delete(t)},Pt=(t,a,s)=>{const i=x(t,a);if(!t||Ie.has(i)||he.has(i))return;const d=ve.get(i);d!==void 0&&Date.now()-d<$t||queueMicrotask(()=>{n.untrack(()=>_e(t,a,s,!1))})},Mt=(t,a,s)=>{if(!t||r.signal.aborted)return;const i=x(t,a);if(!we.shouldRequest(i,n.untrack(()=>me(i)[0]())))return;const d=Se(i);p().warmSession({sessionID:t,profileId:a},O(s)).then(C=>{we.reply(i,C),!r.signal.aborted&&ke(t,a,C,d)}).catch(()=>{we.fail(i)})},Ne=(t,a,s)=>{const i=x(t,a);if(!t||r.signal.aborted||xe.has(i))return;const d=$e.get(i)??0;$e.set(i,d+1);const C=Math.min(1500*Math.pow(2,d),12e3);xe.set(i,setTimeout(()=>{if(xe.delete(i),r.signal.aborted)return;if(!n.untrack(()=>me(i)[0]())?.starting){$e.delete(i);return}const y=()=>_e(t,a,s,!0),P=Ce.get(i);(P?P.then(y,y):y()).finally(()=>{if(r.signal.aborted)return;n.untrack(()=>me(i)[0]())?.starting&&n.untrack(()=>Ne(t,a,s))})},C))},Ae=()=>{const t=r.sessions.current();if(!t)return;const a=t.directory??t.location?.directory;return{sessionID:t.id,directory:a}},at=t=>{const a=r.screen.current();if(!a?.composer?.setModel)return!1;const s=["gemini-4-neon","gemini-4-argon","claude-sonnet-5-5","claude-opus-5-5"];for(const i of s)if(a.composer.setModel({providerID:t,modelID:i}))return!0;return!1},Ge=()=>{const a=r.screen.current()?.composer?.model()?.providerID;return f(a)?a:fe},He=t=>{const a=Ae();Ue(a?.directory),A(s=>{const i=t?.trim()||"Antigravity 2 (WSL)",[d,C]=n.createSignal(i),[$,y]=n.createSignal(""),[P,G]=n.createSignal(te()[0]??"Ubuntu"),[M,W]=n.createSignal(!0),[D,H]=n.createSignal(!1),[re,Q]=n.createSignal(null),[U,L]=n.createSignal(!1),[z,I]=n.createSignal(null),[E,m]=n.createSignal(!1);n.createEffect(()=>{const g=te();g.length>0&&!P().trim()&&G(g[0])});const _=()=>$().trim()||ir(d()),F=()=>`wsl -d ${/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(P().trim())?P().trim():"Ubuntu"} -- bash -lc "curl -fsSL https://antigravity.google/cli/install.sh | bash && agy acp --login"`,Z=async()=>{const g=P().trim();if(!(!g||D())){H(!0),I(null);try{const k=await p().checkWslDistro({distro:g},O(a?.directory));Q(k)}catch(k){Q({installed:!1,resolvedPath:null,error:oe(k)})}finally{H(!1)}}},h=async()=>{try{await r.system.copy(F()),m(!0),setTimeout(()=>m(!1),2e3)}catch{}},S=async()=>{if(!U()){I(null),L(!0);try{const g=await p().addProfile({name:d().trim(),...$().trim()?{id:$().trim()}:{},distro:P().trim()},O(a?.directory));K(g.profiles),M()&&setTimeout(()=>{at(g.profile.id)},150),r.toast.show({title:`Added ${g.profile.name}`,description:g.warning?g.warning:`WSL2 (${g.profile.distro}) profile ready and hot-reloaded.`,variant:g.warning?"default":"success",duration:g.warning?12e3:5e3}),s.close()}catch(g){I(oe(g))}finally{L(!1)}}};return e.createComponent(r.ui.Dialog,{title:"Add Antigravity Profile (WSL2)",description:"Run a second isolated Antigravity account concurrently inside WSL2 on Windows.",size:"normal",get children(){var g=Nt(),k=g.firstChild,ae=k.firstChild,se=ae.nextSibling,de=k.nextSibling,ce=de.firstChild,X=ce.nextSibling,ge=X.nextSibling,ue=de.nextSibling,ne=ue.firstChild,N=ne.nextSibling,o=ue.nextSibling,l=o.nextSibling;return e.insert(g,e.createComponent(n.Show,{get when(){return!B()},get children(){return Wt()}}),k),e.insert(g,e.createComponent(n.Show,{get when(){return z()},children:c=>(()=>{var v=Ze(),T=v.firstChild;return e.insert(T,c),v})()}),k),se.$$input=c=>C(c.currentTarget.value),X.$$input=c=>y(c.currentTarget.value),e.insert(ge,()=>`Provider ID: ${_()||"(enter a name)"}`),e.insert(g,e.createComponent(n.Show,{get when(){return te().length>0},get children(){var c=Ft(),v=c.firstChild,T=v.nextSibling;return e.insert(T,e.createComponent(n.For,{get each(){return te()},children:j=>(()=>{var ie=Gt();return ie.$$click=()=>{G(j),Q(null)},e.insert(ie,j),e.effect(()=>e.setAttribute(ie,"aria-pressed",P()===j)),ie})()})),c}}),ue),N.$$input=c=>{G(c.currentTarget.value),Q(null)},e.insert(o,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",get busy(){return D()},get disabled(){return!B()||!P().trim()},onClick:()=>{Z()},children:"Check WSL agy"})),e.insert(g,e.createComponent(n.Show,{get when(){return re()},children:c=>e.createComponent(n.Show,{get when(){return c().installed},get fallback(){return(()=>{var v=Qt(),T=v.firstChild,j=T.firstChild,ie=T.nextSibling,Pe=ie.firstChild;return e.insert(j,()=>c().error||"agy not found in this WSL2 distro. Install and sign in first:"),e.insert(Pe,F),e.insert(ie,e.createComponent(r.ui.Button,{size:"small",variant:"ghost",onClick:()=>{h()},get children(){return E()?"Copied":"Copy"}}),null),v})()},get children(){var v=Ht(),T=v.firstChild;return e.insert(T,()=>`Found agy in WSL2: ${c().resolvedPath}`),v}})}),l),e.insert(g,e.createComponent(r.ui.Switch,{label:"Select in current composer",description:"Switch the active session's model selector to this profile after creating it.",get checked(){return M()},onChange:W}),l),e.insert(l,e.createComponent(r.ui.Button,{size:"small",variant:"ghost",onClick:()=>s.close(),children:"Cancel"}),null),e.insert(l,e.createComponent(r.ui.Button,{size:"small",variant:"contrast",get busy(){return U()},get disabled(){return!B()||!d().trim()||!P().trim()},onClick:()=>{S()},children:"Add profile"}),null),e.effect(()=>e.setAttribute(X,"placeholder",_()||"antigravity-acp-2")),e.effect(()=>se.value=d()),e.effect(()=>X.value=$()),e.effect(()=>N.value=P()),g}})})};function Qe(t){return(()=>{var a=Jt(),s=a.firstChild;return e.insert(a,e.createComponent(n.Show,{get when(){return t.busy},get children(){return e.createComponent(r.ui.Loader,{size:"small"})}}),s),s.$$click=()=>t.onToggle(),e.effect(i=>{var d=t.checked,C=t.labelledBy,$=t.describedBy,y=t.busy||t.disabled;return d!==i.e&&e.setAttribute(s,"aria-checked",i.e=d),C!==i.t&&e.setAttribute(s,"aria-labelledby",i.t=C),$!==i.a&&e.setAttribute(s,"aria-describedby",i.a=$),y!==i.o&&(s.disabled=i.o=y),i},{e:void 0,t:void 0,a:void 0,o:void 0}),a})()}const nt=()=>{const t=Ae();Ue(t?.directory),A(a=>{const[s,i]=n.createSignal(null),[d,C]=n.createSignal(null),[$,y]=n.createSignal(void 0),[P,G]=n.createSignal(null),[M,W]=n.createSignal(null),D=n.createUniqueId(),H=`${D}-tools`,re=`${D}-tools-hint`,Q=`${D}-mode`,U=`${D}-mode-hint`,L=`${D}-remember`,z=`${D}-remember-hint`;p().getDefaults({},O(t?.directory)).then(m=>y(m)).catch(m=>G(oe(m)));const I=async(m,_)=>{const F=$();if(!(M()!==null||!F||F[m]===_)){G(null),W(()=>m);try{y(await p().setDefaults({[m]:_},O(t?.directory)))}catch(Z){G(oe(Z))}finally{W(null)}}},E=async m=>{if(!s()){C(null),i(m.id);try{const _=await p().removeProfile({profileId:m.id},O(t?.directory));K(_.profiles),At(m.id),r.toast.show({title:`Removed ${m.name}`,variant:"success"})}catch(_){C(oe(_))}finally{i(null)}}};return e.createComponent(r.ui.Dialog,{title:"Manage Antigravity Profiles",description:"Switch between or manage isolated Antigravity ACP profiles.",size:"normal",get children(){var m=Kt(),_=m.firstChild,F=_.nextSibling;F.firstChild;var Z=F.nextSibling;return e.insert(m,e.createComponent(n.Show,{get when(){return d()},children:h=>(()=>{var S=Ze(),g=S.firstChild;return e.insert(g,h),S})()}),_),e.insert(_,e.createComponent(n.For,{get each(){return w()},children:h=>(()=>{var S=Vt(),g=S.firstChild,k=g.firstChild,ae=k.firstChild,se=ae.nextSibling,de=k.nextSibling,ce=g.nextSibling;return e.insert(ae,()=>h.name),e.insert(se,(()=>{var X=e.memo(()=>h.runnerType==="wsl");return()=>X()?`WSL2 · ${h.distro}`:"Native"})()),e.insert(de,()=>`${h.id} · ${h.modelCount} models`),e.insert(ce,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",onClick:()=>{at(h.id),a.close()},children:"Use"}),null),e.insert(ce,e.createComponent(n.Show,{get when(){return h.removable},get children(){return e.createComponent(r.ui.Button,{size:"small",variant:"ghost",get busy(){return s()===h.id},onClick:()=>{E(h)},children:"Remove"})}}),null),S})()})),e.insert(F,e.createComponent(n.Show,{get when(){return P()},children:h=>(()=>{var S=Ze(),g=S.firstChild;return e.insert(g,h),S})()}),null),e.insert(F,e.createComponent(n.Show,{get when(){return $()},get fallback(){return e.createComponent(n.Show,{get when(){return!P()},get children(){return e.createComponent(r.ui.Loader,{size:"small"})}})},children:h=>[(()=>{var S=Yt(),g=S.firstChild,k=g.nextSibling,ae=k.firstChild,se=ae.firstChild,de=se.nextSibling,ce=k.nextSibling,X=ce.firstChild,ge=X.nextSibling,ue=ge.nextSibling;return e.setAttribute(se,"id",H),e.setAttribute(de,"id",re),e.insert(k,e.createComponent(Qe,{get checked(){return h().codeModeEnabled},get busy(){return M()==="codeModeEnabled"},get disabled(){return M()!==null},labelledBy:H,describedBy:re,onToggle:()=>{I("codeModeEnabled",!h().codeModeEnabled)}}),null),e.setAttribute(X,"id",Q),e.setAttribute(ge,"aria-labelledby",Q),e.insert(ge,e.createComponent(n.For,{each:Be,children:ne=>(()=>{var N=wt(),o=N.firstChild;return N.$$click=()=>{I("mode",ne.id)},e.setAttribute(N,"aria-describedby",U),e.insert(o,()=>ne.label),e.insert(N,e.createComponent(n.Show,{get when(){return h().mode===ne.id},get children(){var l=vt();return e.insert(l,e.createComponent(r.ui.Icon,{name:"check-small",size:"small"})),l}}),null),e.effect(l=>{var c=h().mode===ne.id,v=ne.detail,T=M()!==null;return c!==l.e&&e.setAttribute(N,"aria-pressed",l.e=c),v!==l.t&&e.setAttribute(N,"title",l.t=v),T!==l.a&&(N.disabled=l.a=T),l},{e:void 0,t:void 0,a:void 0}),N})()})),e.setAttribute(ue,"id",U),S})(),(()=>{var S=Zt(),g=S.firstChild,k=g.firstChild,ae=k.nextSibling;return e.setAttribute(k,"id",L),e.setAttribute(ae,"id",z),e.insert(S,e.createComponent(Qe,{get checked(){return h().rememberLast},get busy(){return M()==="rememberLast"},get disabled(){return M()!==null},labelledBy:L,describedBy:z,onToggle:()=>{I("rememberLast",!h().rememberLast)}}),null),S})()]}),null),e.insert(Z,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",onClick:()=>{a.close(),He()},children:"+ Add profile"}),null),e.insert(Z,e.createComponent(r.ui.Button,{size:"small",variant:"contrast",onClick:()=>a.close(),children:"Done"}),null),m}})})};function Dt(t){const a=n.createUniqueId(),[s,i]=n.createSignal(null),[d,C]=n.createSignal(!1),[$,y]=n.createSignal(!1),[P,G]=n.createSignal(void 0),[M,W]=n.createSignal(!1),[D,H]=n.createSignal(null),[re,Q]=n.createSignal(Date.now()),U=()=>t.session.id,L=()=>t.session.directory,z=()=>{const o=t.screen.composer.model()?.providerID;return f(o)?o:fe},I=()=>w().find(o=>o.id===z()),E=()=>me(x(U(),z()))[0]();let m;const _=async(o=!1)=>{const l=z();if(!(M()&&m===l)){m=l,W(!0);try{const c=await p().getUsage({force:o,profileId:l},O(L()));if(!r.signal.aborted){if(Fe(l,c),z()!==l)return;G(c),Q(Date.now())}}catch(c){!r.signal.aborted&&z()===l&&G({fetchedAt:Date.now(),groups:[],error:oe(c)})}finally{m===l&&(m=void 0,W(!1))}}};n.createEffect(()=>{const o=U(),l=z(),c=L();n.untrack(()=>{_e(o,l,c,!0),_(!1)})}),n.createEffect(()=>{const o=E()?.cooldownUntil;if(!o||o<=Date.now())return;Q(Date.now());const l=setInterval(()=>{const c=Date.now();Q(c),c>=o&&clearInterval(l)},1e3);n.onCleanup(()=>clearInterval(l))});const F=()=>E()?.mode??"auto",Z=()=>E()?.codeModeEnabled??!0,h=()=>Be.find(o=>o.id===F())??Be[0],S=()=>{const o=E()?.cooldownUntil;if(!o)return 0;const l=o-re();return l>0?Math.ceil(l/1e3):0},g=()=>{const o=E();return o?.busy||o?.starting?"busy":S()>0?"cooldown":o?.lastError?"error":o?.connected?"connected":"idle"},k=()=>{const o=E();if(o?.busy)return"Running";if(o?.starting)return"Starting...";const l=S();return l>0?`Cooldown · ${l}s`:o?.lastError?"Error":o?.connected?"Connected":"Standby"},ae=()=>{const o=D();if(o)return{tone:"danger",text:o};const l=S(),c=E();if(l>0)return{tone:"warning",text:`Circuit breaker paused requests for ${l}s after upstream API error${c?.lastError?`: ${c.lastError}`:"."}`};if(c?.lastError)return{tone:"danger",text:c.lastError}},se=()=>{const o=E();return o?o.codeModeEnabled?o.relayedToolCount>0?`OpenCode tools (${o.relayedToolCount})`:"OpenCode tools":"OpenCode tools off":"OpenCode tools"},de=async o=>{if(s()!==null||F()===o)return;const l=U(),c=z(),v=L();H(null),i(o);const T=Se(x(l,c));try{const j=await p().setMode({sessionID:l,profileId:c,mode:o},O(v));ke(l,c,j,T)}catch(j){H(oe(j))}finally{i(null)}},ce=async o=>{if(d()||Z()===o)return;const l=U(),c=z(),v=L();H(null),C(!0);const T=Se(x(l,c));try{const j=await p().setCodeMode({sessionID:l,profileId:c,codeModeEnabled:o},O(v));ke(l,c,j,T),r.toast.show({title:o?"OpenCode tools on":"OpenCode tools off",description:o?"OpenCode subagents, questions and MCP are relayed to agy. This chat continues in a fresh agy session with a text handoff of the conversation.":"agy keeps only its own tools. This chat continues in a fresh agy session with a text handoff of the conversation.",variant:"success"})}catch(j){H(oe(j))}finally{C(!1)}},X=async()=>{if($())return;const o=U(),l=z(),c=L();H(null),y(!0);try{const v=await p().reloadModels({profileId:l},O(c));_e(o,l,c,!0),r.toast.show({title:"Antigravity models refreshed",description:`${v.modelCount} models available`,variant:"success"})}catch(v){H(oe(v))}finally{y(!1)}},ge=`${a}-mode`,ue=`${a}-mode-hint`,ne=`${a}-bridge`,N=`${a}-bridge-hint`;return(()=>{var o=er(),l=o.firstChild,c=l.firstChild,v=c.firstChild,T=v.nextSibling,j=c.nextSibling,ie=j.firstChild,Pe=l.nextSibling,it=Pe.firstChild,It=it.firstChild,Je=it.nextSibling,st=Je.nextSibling,ot=Pe.nextSibling,lt=ot.firstChild,zt=lt.firstChild,Ke=zt.firstChild,Et=Ke.nextSibling,dt=ot.nextSibling,ct=dt.firstChild,Tt=ct.firstChild,Oe=Tt.nextSibling,qt=Oe.firstChild,Ot=ct.nextSibling,gt=dt.nextSibling,ut=gt.nextSibling;return e.insert(T,(()=>{var b=e.memo(()=>I()?.runnerType==="wsl");return()=>b()?`${I().name} · ${k()}`:k()})()),e.insert(j,e.createComponent(n.Show,{get when(){return I()?.runnerType==="wsl"},get children(){var b=Xt();return e.insert(b,()=>`WSL2 · ${I().distro}`),b}}),ie),e.insert(ie,se),e.insert(o,e.createComponent(n.Show,{get when(){return ae()},children:b=>(()=>{var q=tr(),ee=q.firstChild,V=ee.nextSibling;return e.insert(ee,e.createComponent(r.ui.Icon,{get name(){return b().tone==="warning"?"warning":"circle-exclamation"},size:"small"})),e.insert(V,()=>b().text),e.effect(J=>{var R=b().tone,ye=b().text;return R!==J.e&&e.setAttribute(q,"data-tone",J.e=R),ye!==J.t&&e.setAttribute(q,"title",J.t=ye),J},{e:void 0,t:void 0}),q})()}),Pe),e.setAttribute(It,"id",ge),e.setAttribute(Je,"aria-labelledby",ge),e.insert(Je,e.createComponent(n.For,{each:Be,children:b=>{const q=()=>F()===b.id,ee=()=>s()===b.id;return(()=>{var V=wt(),J=V.firstChild;return V.$$click=()=>{de(b.id)},e.setAttribute(V,"aria-describedby",ue),e.insert(J,()=>b.label),e.insert(V,e.createComponent(n.Show,{get when(){return!ee()},get fallback(){return e.createComponent(r.ui.Loader,{size:"small"})},get children(){return e.createComponent(n.Show,{get when(){return q()},get children(){var R=vt();return e.insert(R,e.createComponent(r.ui.Icon,{name:"check-small",size:"small"})),R}})}}),null),e.effect(R=>{var ye=q(),Le=s()!==null;return ye!==R.e&&e.setAttribute(V,"aria-pressed",R.e=ye),Le!==R.t&&(V.disabled=R.t=Le),R},{e:void 0,t:void 0}),V})()}})),e.setAttribute(st,"id",ue),e.insert(st,()=>h().detail),e.setAttribute(Ke,"id",ne),e.insert(Ke,(()=>{var b=e.memo(()=>!!(Z()&&(E()?.relayedToolCount??0)>0));return()=>b()?`OpenCode tools (${E().relayedToolCount})`:"OpenCode tools"})()),e.setAttribute(Et,"id",N),e.insert(lt,e.createComponent(Qe,{get checked(){return Z()},get busy(){return d()},labelledBy:ne,describedBy:N,onToggle:()=>{ce(!Z())}}),null),Oe.$$click=()=>{_(!0)},e.insert(Oe,e.createComponent(n.Show,{get when(){return M()},get fallback(){return e.createComponent(r.ui.Icon,{name:"refresh",size:"small"})},get children(){return e.createComponent(r.ui.Loader,{size:"small"})}}),qt),e.insert(Ot,e.createComponent(n.Show,{get when(){return P()},get fallback(){return(()=>{var b=xt();return e.insert(b,()=>M()?"Loading quota...":"Click Refresh to load quota."),b})()},children:b=>e.createComponent(n.Show,{get when(){return e.memo(()=>!b().error)()&&b().groups.length>0},get fallback(){return(()=>{var q=xt();return e.insert(q,()=>b().error??"No quota data available."),q})()},get children(){return e.createComponent(n.For,{get each(){return b().groups},children:q=>(()=>{var ee=rr(),V=ee.firstChild;return e.insert(V,()=>q.name),e.insert(ee,e.createComponent(n.For,{get each(){return q.buckets},children:J=>{const R=Xe(J),ye=dr(R),Le=()=>kt(J.resetTime,re());return(()=>{var Ve=ar(),pt=Ve.firstChild,Ye=pt.firstChild,ft=Ye.firstChild,Lt=Ye.nextSibling,jt=pt.nextSibling,yt=jt.firstChild;return e.insert(Ye,()=>St(J.window,J.name),ft),e.insert(ft,`${R}% used`),e.insert(Lt,Le),e.setAttribute(yt,"data-tone",ye),e.setStyleProperty(yt,"width",`${R}%`),e.effect(()=>e.setAttribute(Ve,"title",J.description)),Ve})()}}),null),e.effect(()=>e.setAttribute(V,"title",q.description)),ee})()})}})})),e.insert(gt,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",icon:"refresh",get busy(){return $()},class:"agy-action-btn",onClick:()=>{X()},get children(){return`Models (${E()?.modelCount??9})`}})),e.insert(ut,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",icon:"plus",onClick:()=>He(),children:"Add profile"}),null),e.insert(ut,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",onClick:()=>nt(),children:"Manage"}),null),e.effect(b=>{var q=g(),ee=M();return q!==b.e&&e.setAttribute(v,"data-state",b.e=q),ee!==b.t&&(Oe.disabled=b.t=ee),b},{e:void 0,t:void 0}),o})()}return r.add(pe.ComposerPill,{id:"controls",order:1e3,show(t){const a=t.screen.composer.model();if(!f(a?.providerID))return;const s=a.providerID,i=t.session.id,d=t.session.directory,C=x(i,s),[$]=n.untrack(()=>me(C));Pt(i,s,d),n.untrack(()=>Mt(i,s,d));const y=$(),P=y?.mode??"auto",G=!!(y?.cooldownUntil&&y.cooldownUntil>Date.now());y?.starting&&n.untrack(()=>Ne(i,s,d));const M=nr[P];let W,D="Standby";y?.busy?(W="success",D="Running"):y?.starting?D="Starting...":G?(W="warning",D="Cooldown"):y?.lastError?(W="danger",D="Error"):y?.connected&&(W="success",D="Connected");const re=`${w().find(_=>_.id===s)?.name??"Antigravity ACP"} — ${D}`;We.has(s)||(We.add(s),n.untrack(()=>_t(s,d)));const[Q]=n.untrack(()=>tt(s)),U=Q(),L=U?lr(U.groups,a?.modelID):void 0,z=L?L.buckets:(U?.groups??[]).flatMap(_=>_.buckets);if(z.length===0)return{icon:"brain",label:M,title:re,tone:W};const I=Math.max(...z.map(Xe)),E=Math.min(100,Math.max(0,Math.round(I/De)*De)),m=I>=90?"danger":I>=75?"warning":void 0;return{icon:r.icons[`quota${E}`]??"brain",label:I>=75?`${I}% · ${M}`:M,title:`${re}${L?` (${L.name})`:""}`,tone:m??W}},menu:t=>Dt(t)}),r.add(pe.Command,()=>({id:"add-profile",title:"Antigravity ACP: Add Profile",description:"Add a second isolated Antigravity account via WSL2 (Windows)",keywords:"antigravity agy profile wsl account add new setup",section:"model",slash:{name:"agy-add-profile",arguments:!0},run:t=>{He(typeof t=="string"?t:void 0)}})),r.add(pe.Command,()=>({id:"profiles",title:"Antigravity ACP: Manage Profiles",description:"View, switch, or remove Antigravity ACP profiles",keywords:"antigravity agy profiles accounts manage wsl remove",section:"model",slash:{name:"agy-profiles"},run:()=>{nt()}})),r.add(pe.Command,()=>({id:"reset",title:"Antigravity ACP: Reset Session",section:"session",slash:{name:"agy-reset"},run:async()=>{const t=Ae();if(!t)return;const a=Ge(),s=Se(x(t.sessionID,a)),i=await p().resetSession({sessionID:t.sessionID,profileId:a},O(t.directory));ke(t.sessionID,a,i,s),r.toast.show({title:"Antigravity ACP session reset",variant:"success"})}})),r.add(pe.Command,()=>({id:"reload",title:"Antigravity ACP: Reload Models",section:"model",slash:{name:"agy-reload"},run:async()=>{const t=Ae(),a=Ge(),s=await p().reloadModels({profileId:a},O(t?.directory));t&&_e(t.sessionID,a,t.directory,!0),r.toast.show({title:"Antigravity models refreshed",description:`${s.modelCount} models available`,variant:"success"})}})),r.add(pe.Command,()=>({id:"usage",title:"Antigravity ACP: Show Quota & Resets",section:"session",slash:{name:"agy-usage"},run:async()=>{const t=Ae(),a=Ge(),s=await p().getUsage({force:!0,profileId:a},O(t?.directory));r.toast.show({title:s.error?"Antigravity quota error":"Antigravity Quota & Resets",description:cr(s,Date.now()),variant:s.error?"error":"default",duration:1e4})}})),()=>{be.clear(),Ie.clear(),he.clear(),ve.clear(),we.clear(),ze.clear(),Ee.clear(),Ce.clear();for(const t of xe.values())clearTimeout(t);xe.clear(),$e.clear()}}});e.delegateEvents(["input","click"]);exports.default=ur;
