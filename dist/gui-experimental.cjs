"use strict";Object.defineProperties(exports,{__esModule:{value:!0},[Symbol.toStringTag]:{value:"Module"}});const e=require("solid-js/web"),n=require("solid-js"),ge=require("@opencode/plugin/gui"),Gt=require("@opencode/plugin/rpc");function Ht(r){const p=(()=>Date.now()),K=new Set,j=new Map,Z=new Map,ae=b=>!!b&&(b.starting||b.warmed||b.connected),de=b=>{const $=Math.min((Z.get(b)?.ms??3e4)*2,9e5);Z.set(b,{until:p()+$,ms:$}),j.delete(b)};return{shouldRequest(b,$){if(K.has(b)||$?.starting||$?.connected)return!1;const me=p();return $?.warmed&&(j.get(b)??0)>me||(Z.get(b)?.until??0)>me?!1:(K.add(b),!0)},reply(b,$){if(K.delete(b),!ae($))return de(b);Z.delete(b),j.set(b,p()+3e5)},fail(b){K.delete(b),de(b)},update(b,$){ae($)||j.delete(b)},clear(){K.clear(),j.clear(),Z.clear()}}}const Mt=["auto","accept-edits","default","plan"],$t={type:"object",properties:{codeModeEnabled:{type:"boolean"},mode:{type:"string",enum:Mt},rememberLast:{type:"boolean"}},required:["codeModeEnabled","mode","rememberLast"],additionalProperties:!1},Ct={type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"}},required:["sessionID"],additionalProperties:!1},De={type:"object",properties:{sessionID:{type:"string"},mode:{type:"string",enum:["auto","accept-edits","default","plan"]},codeModeEnabled:{type:"boolean"},starting:{type:"boolean"},acpSessionId:{anyOf:[{type:"string"},{type:"null"}]},connected:{type:"boolean"},warmed:{type:"boolean"},busy:{type:"boolean"},modelCount:{type:"number"},relayedToolCount:{type:"number"},lastError:{anyOf:[{type:"string"},{type:"null"}]},cooldownUntil:{anyOf:[{type:"number"},{type:"null"}]}},required:["sessionID","mode","codeModeEnabled","starting","acpSessionId","connected","warmed","busy","modelCount","relayedToolCount","lastError","cooldownUntil"],additionalProperties:!1},Re={type:"object",properties:{id:{type:"string"},name:{type:"string"},runnerType:{type:"string",enum:["native","wsl"]},distro:{anyOf:[{type:"string"},{type:"null"}]},binaryPath:{anyOf:[{type:"string"},{type:"null"}]},source:{type:"string",enum:["builtin","option","registry"]},removable:{type:"boolean"},modelCount:{type:"number"}},required:["id","name","runnerType","distro","binaryPath","source","removable","modelCount"],additionalProperties:!1},St={type:"object",properties:{fetchedAt:{type:"number"},groups:{type:"array",items:{type:"object",properties:{name:{type:"string"},description:{type:"string"},buckets:{type:"array",items:{type:"object",properties:{id:{type:"string"},name:{type:"string"},window:{type:"string"},remainingFraction:{type:"number"},resetTime:{anyOf:[{type:"string"},{type:"null"}]},description:{type:"string"}},required:["id","name","window","remainingFraction","resetTime","description"],additionalProperties:!1}}},required:["name","description","buckets"],additionalProperties:!1}},error:{anyOf:[{type:"string"},{type:"null"}]}},required:["fetchedAt","groups","error"],additionalProperties:!1},Qt=Gt.Rpc.define({id:"antigravity-acp",methods:{getState:{input:Ct,output:De},setMode:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"},mode:{type:"string",enum:["auto","accept-edits","default","plan"]}},required:["sessionID","mode"],additionalProperties:!1},output:De},setCodeMode:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"},codeModeEnabled:{type:"boolean"}},required:["sessionID","codeModeEnabled"],additionalProperties:!1},output:De},resetSession:{input:Ct,output:De},warmSession:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"}},additionalProperties:!1},output:De},reloadModels:{input:{type:"object",properties:{profileId:{type:"string"}},additionalProperties:!1},output:{type:"object",properties:{modelCount:{type:"number"}},required:["modelCount"],additionalProperties:!1}},getUsage:{input:{type:"object",properties:{force:{type:"boolean"},profileId:{type:"string"}},additionalProperties:!1},output:St},listProfiles:{input:{type:"object",properties:{},additionalProperties:!1},output:{type:"object",properties:{profiles:{type:"array",items:Re},platform:{type:"string"},wslSupported:{type:"boolean"},wslDistros:{type:"array",items:{type:"string"}}},required:["profiles","platform","wslSupported","wslDistros"],additionalProperties:!1}},checkWslDistro:{input:{type:"object",properties:{distro:{type:"string"},binaryPath:{type:"string"}},required:["distro"],additionalProperties:!1},output:{type:"object",properties:{installed:{type:"boolean"},resolvedPath:{anyOf:[{type:"string"},{type:"null"}]},error:{anyOf:[{type:"string"},{type:"null"}]}},required:["installed","resolvedPath","error"],additionalProperties:!1}},addProfile:{input:{type:"object",properties:{name:{type:"string"},id:{type:"string"},distro:{type:"string"},binaryPath:{type:"string"}},required:["name","distro"],additionalProperties:!1},output:{type:"object",properties:{profile:Re,profiles:{type:"array",items:Re},agyInstalled:{type:"boolean"},agyPath:{anyOf:[{type:"string"},{type:"null"}]},warning:{anyOf:[{type:"string"},{type:"null"}]}},required:["profile","profiles","agyInstalled","agyPath","warning"],additionalProperties:!1}},getDefaults:{input:{type:"object",properties:{},additionalProperties:!1},output:$t},setDefaults:{input:{type:"object",properties:{codeModeEnabled:{type:"boolean"},mode:{type:"string",enum:Mt},rememberLast:{type:"boolean"}},additionalProperties:!1},output:$t},removeProfile:{input:{type:"object",properties:{profileId:{type:"string"}},required:["profileId"],additionalProperties:!1},output:{type:"object",properties:{removedId:{type:"string"},profiles:{type:"array",items:Re}},required:["removedId","profiles"],additionalProperties:!1}}},events:{usageChanged:{schema:{type:"object",properties:{profileId:{type:"string"},usage:St},required:["profileId","usage"],additionalProperties:!1}}}});var Jt=e.template("<div role=alert class=agy-alert data-tone=warning><span class=agy-alert-body>Adding a WSL2 Antigravity profile is currently supported on Windows only."),Kt=e.template("<div class=agy-sec><span class=agy-sec-title>Detected WSL2 distributions</span><div class=agy-distro-chips>"),Vt=e.template('<div class=agy-dialog-body><label class=agy-field><span class=agy-field-label>Display name</span><input type=text class=agy-input placeholder="Antigravity 2 (WSL)"></label><label class=agy-field><span class=agy-field-label>Profile ID</span><input type=text class=agy-input><span class=agy-field-hint></span></label><label class=agy-field><span class=agy-field-label>WSL2 distribution</span><input type=text class=agy-input placeholder=Ubuntu></label><div class=agy-actions-row></div><div class=agy-dialog-footer>'),rt=e.template("<div role=alert class=agy-alert data-tone=danger><span class=agy-alert-body>"),Yt=e.template("<button type=button class=agy-distro-chip>"),Zt=e.template('<div class=agy-alert data-tone=warning style="background:rgba(74, 222, 128, 0.12);border-color:rgba(74, 222, 128, 0.3);color:#86efac"><span class=agy-alert-body>'),Xt=e.template("<div class=agy-sec><div role=alert class=agy-alert data-tone=warning><span class=agy-alert-body></span></div><div class=agy-cmd-box><span>"),er=e.template("<span class=agy-switch-wrap><button type=button role=switch class=agy-switch><span class=agy-switch-thumb aria-hidden=true>"),tr=e.template("<div class=agy-dialog-body><div class=agy-profile-list></div><div class=agy-settings><span class=agy-settings-title>Settings</span></div><div class=agy-dialog-footer>"),rr=e.template("<div class=agy-profile-row><div class=agy-profile-meta><div class=agy-profile-title><span></span><span class=agy-chip></span></div><span class=agy-profile-sub></span></div><div class=agy-profile-actions>"),ar=e.template(`<div class=agy-settings-group><div class=agy-settings-group-head><span class=agy-sec-title>Defaults for new chats</span><span class=agy-hint>All profiles. Existing chats keep their own settings.</span></div><div class=agy-switch-row><div class=agy-switch-text><span class=agy-switch-label>OpenCode tools</span><span class=agy-hint>The model also gets OpenCode's own tools, relayed over the plugin's local MCP relay: OpenCode subagents on any model, execute, OpenCode's web tools, and your MCP servers. File and shell tools are not relayed: agy keeps using its own. Questions work either way (agy's question form is shown through OpenCode). The tool list is added to the context once per chat (about 2,000 tokens with the usual tools, then read from cache). Switching it mid-chat makes agy rebuild the conversation (a fresh session with a text handoff, a full-price context rebuild), so pick it before you start.</span></div></div><div class=agy-sec><span class=agy-switch-label>Approval mode</span><div role=group class="agy-mode-grid agy-mode-grid-4"></div><p class=agy-hint>Ask and Accept edits stop unattended subagents at a permission prompt.`),nr=e.template("<div class=agy-switch-row><div class=agy-switch-text><span class=agy-switch-label>Remember my last choice</span><span class=agy-hint>When on, what you pick in the chat popover (OpenCode tools, approval mode) becomes the default for the next new chat. When off, new chats always use the defaults above."),kt=e.template("<span class=agy-check-icon aria-hidden=true>"),_t=e.template("<button type=button class=agy-seg-btn><span>"),sr=e.template("<span class=agy-chip>"),ir=e.template("<div class=agy-pop><div class=agy-status><div class=agy-status-main><span class=agy-dot aria-hidden=true></span><span class=agy-status-text></span></div><div class=agy-meta-chips><span class=agy-chip></span></div></div><div class=agy-sec><div class=agy-sec-head><span class=agy-sec-title>Approval mode</span></div><div role=group class=agy-mode-grid></div><p class=agy-hint></p></div><div class=agy-sec><div class=agy-switch-row><div class=agy-switch-text><span class=agy-switch-label></span><span class=agy-hint>Subagents, execute, MCP</span></div></div></div><div class=agy-sec><div class=agy-sec-head><span class=agy-sec-title>Quota &amp; resets</span><button type=button class=agy-usage-refresh><span>Refresh</span></button></div><div class=agy-usage-card></div></div><div class=agy-actions></div><div class=agy-actions-row>"),or=e.template("<div role=alert class=agy-alert><span class=agy-alert-icon aria-hidden=true></span><span class=agy-alert-body>"),At=e.template("<p class=agy-hint>"),lr=e.template("<div class=agy-usage-group><span class=agy-usage-group-title>"),dr=e.template("<div class=agy-usage-bucket><div class=agy-usage-row><span class=agy-usage-label><span class=agy-usage-pct></span></span><span class=agy-usage-reset></span></div><div class=agy-usage-track><div class=agy-usage-fill>");const ue="antigravity-acp",Pt=1e4,cr={auto:"Auto","accept-edits":"Accept edits",default:"Ask",plan:"Plan"},Ue=[{id:"auto",label:"Auto",detail:"Approves edits and shell commands automatically."},{id:"accept-edits",label:"Accept edits",detail:"Approves file edits; prompts before shell commands."},{id:"default",label:"Ask",detail:"Prompts before file edits and shell commands."},{id:"plan",label:"Plan",detail:"Creates a plan before executing changes."}];function le(r){if(r instanceof Error)return r.message;if(typeof r=="string")return r;if(r&&typeof r=="object"&&typeof r.message=="string")return r.message;try{const p=JSON.stringify(r);return p===void 0?String(r):p}catch{return String(r)}}function gr(r){const p=r.trim().toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").replace(/-{2,}/g,"-");return p?p===ue||p.startsWith(`${ue}-`)?p.slice(0,48).replace(/-+$/,""):`${ue}-${p}`.slice(0,48).replace(/-+$/,""):""}function Dt(r,p){return r==="5h"?"5-hour":r==="weekly"?"Weekly":p}function It(r,p){if(!r)return"";const _=Date.parse(r);if(!Number.isFinite(_))return"";const y=_-p,x=new Date(_),j=x.getFullYear()===new Date(p).getFullYear()&&x.getMonth()===new Date(p).getMonth()&&x.getDate()===new Date(p).getDate()?x.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}):x.toLocaleDateString([],{month:"short",day:"numeric"})+" "+x.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});if(y<=0)return`resets ${j}`;const Z=Math.max(1,Math.round(y/6e4)),ae=Math.floor(Z/1440),de=Math.floor(Z%1440/60),b=Z%60,$=ae>0?`${ae}d ${de}h`:de>0?`${de}h ${b}m`:`${b}m`;return`resets ${j} (${$})`}const Ie=5;function ur(r){const p='<circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.5"/>';if(r<=0)return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${p}</svg>`;if(r>=100)return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${p}<circle cx="8" cy="8" r="4.75" fill="currentColor"/></svg>`;const _=2.375,y=2*Math.PI*_,x=(r/100*y).toFixed(3);return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${p}<circle cx="8" cy="8" r="${_}" fill="none" stroke="currentColor" stroke-width="${2*_}" stroke-dasharray="${x} ${y.toFixed(3)}" transform="rotate(-90 8 8)"/></svg>`}const pr=Object.fromEntries(Array.from({length:100/Ie+1},(r,p)=>[`quota${p*Ie}`,ur(p*Ie)]));function at(r){return Math.max(0,Math.min(100,Math.ceil((1-r.remainingFraction)*100-1e-9)))}function fr(r,p){const _=(p??"").toLowerCase(),y=_.includes("claude")||_.includes("gpt")?/claude|gpt/i:_.includes("gemini")||_.includes("orchestrator")?/gemini|orchestrator/i:null;if(y)return r.find(x=>y.test(x.name))??r.find(x=>y.test(x.description))}function yr(r){return r>=90?"low":r>=75?"warn":"ok"}function br(r,p){return r.error?r.error:r.groups.map(_=>{const y=_.buckets.map(x=>{const K=at(x),j=It(x.resetTime,p);return`${Dt(x.window,x.name)} ${K}% used${j?` (${j})`:""}`});return`${_.name}: ${y.join(" · ")}`}).join(`
`)}const mr=`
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
`,hr=ge.Plugin.define({icons:pr,setup(r){r.add(ge.Style,mr);const p=n.getOwner(),_=(t,a)=>n.runWithOwner(p,()=>r.dialogs.open(t,a)),y=()=>r.client.rpc(Qt),[x,K]=n.createSignal([{id:ue,name:"Antigravity (ACP)",runnerType:"native",distro:null,binaryPath:null,source:"builtin",removable:!1,modelCount:9}]),[j,Z]=n.createSignal(!0),[ae,de]=n.createSignal([]),b=t=>t?t===ue||t.startsWith(`${ue}-`)?!0:x().some(a=>a.id===t):!1,$=(t,a)=>`${a}:${t}`,me=new Map,ze=new Set,$e=new Set,Ce=new Map,Se=Ht(),ke=new Map,_e=new Map,Ee=new Map,Le=new Map,Ae=new Map,Pe=t=>{const a=(Ee.get(t)??0)+1;return Ee.set(t,a),a},he=t=>{let a=me.get(t);return a||(a=n.createSignal(void 0),me.set(t,a)),a},I=t=>({...t?{location:{directory:t}}:{},signal:r.signal}),We=async t=>{if(!r.signal.aborted)try{const a=await y().listProfiles({},I(t));return r.signal.aborted||(K(a.profiles),Z(a.wslSupported),de(a.wslDistros)),a}catch{return}};We();const[ve,nt]=n.createSignal({codeModeEnabled:!0,mode:"auto",rememberLast:!1});let Fe=0;const Ne=async t=>{if(r.signal.aborted)return;const a=++Fe;try{const o=await y().getDefaults({},I(t));!r.signal.aborted&&a===Fe&&nt(o)}catch{}},st=t=>{Fe++,nt(t)};Ne();const Me=(t,a,o,l)=>{const d=$(t,a);if(l!==void 0){const m=Le.get(d)??0;if(l<m)return;Le.set(d,l)}else Le.set(d,Ee.get(d)??0);const[C,v]=he(d);n.untrack(C),ze.add(d),Ce.delete(d),v(o),Se.update(d,o),o.starting||_e.delete(d),o.starting&&!r.signal.aborted&&n.untrack(()=>Je(t,a,void 0))},we=(t,a,o,l=!1)=>{if(!t||r.signal.aborted)return Promise.resolve();const d=$(t,a);if(!l){if(ze.has(d)||$e.has(d))return Promise.resolve();const m=Ce.get(d);if(m!==void 0&&Date.now()-m<Pt)return Promise.resolve()}const C=Pe(d);$e.add(d);const v=y().getState({sessionID:t,profileId:a},I(o)).then(m=>{r.signal.aborted||Me(t,a,m,C)}).catch(()=>{Ce.set(d,Date.now())}).finally(()=>{$e.delete(d)});return Ae.set(d,v),v.finally(()=>{Ae.get(d)===v&&Ae.delete(d)}),v},Ge=new Map,Te=new Set,He=new Set,qe=new Map,it=new Map,ot=t=>{let a=Ge.get(t);return a||(a=n.createSignal(void 0),Ge.set(t,a)),a},Qe=(t,a)=>{if(a.error||a.groups.length===0||a.fetchedAt<(it.get(t)??0))return;const[o,l]=ot(t);(!o()||a.fetchedAt>=o().fetchedAt)&&l(a)},zt=(t,a)=>{if(Te.has(t)||r.signal.aborted)return;Te.add(t);const o=qe.get(t)??0,l=()=>(qe.get(t)??0)===o;queueMicrotask(()=>{y().getUsage({force:!1,profileId:t},I(a)).then(d=>{!r.signal.aborted&&l()&&Qe(t,d)}).catch(()=>{}).finally(()=>{l()&&Te.delete(t)})})},lt=y().events;lt?.on&&lt.on("usageChanged",t=>{const a=t?.data;a?.profileId&&a.usage&&Qe(a.profileId,a.usage)},{signal:r.signal});const Et=t=>{qe.set(t,(qe.get(t)??0)+1),it.set(t,Date.now()),Te.delete(t),Ge.get(t)?.[1](void 0),He.delete(t)},Lt=(t,a,o)=>{const l=$(t,a);if(!t||ze.has(l)||$e.has(l))return;const d=Ce.get(l);d!==void 0&&Date.now()-d<Pt||queueMicrotask(()=>{n.untrack(()=>we(t,a,o,!1))})},Tt=(t,a,o)=>{if(!t||r.signal.aborted)return;const l=$(t,a);if(!Se.shouldRequest(l,n.untrack(()=>he(l)[0]())))return;const d=Pe(l);y().warmSession({sessionID:t,profileId:a},I(o)).then(C=>{Se.reply(l,C),!r.signal.aborted&&Me(t,a,C,d)}).catch(()=>{Se.fail(l)})},Je=(t,a,o)=>{const l=$(t,a);if(!t||r.signal.aborted||ke.has(l))return;const d=_e.get(l)??0;_e.set(l,d+1);const C=Math.min(1500*Math.pow(2,d),12e3);ke.set(l,setTimeout(()=>{if(ke.delete(l),r.signal.aborted)return;if(!n.untrack(()=>he(l)[0]())?.starting){_e.delete(l);return}const m=()=>we(t,a,o,!0),A=Ae.get(l);(A?A.then(m,m):m()).finally(()=>{if(r.signal.aborted)return;n.untrack(()=>he(l)[0]())?.starting&&n.untrack(()=>Je(t,a,o))})},C))},xe=()=>{const t=r.sessions.current();if(!t)return;const a=t.directory??t.location?.directory;return{sessionID:t.id,directory:a}},dt=t=>{const a=r.screen.current();if(!a?.composer?.setModel)return!1;const o=["gemini-4-neon","gemini-4-argon","claude-sonnet-5-5","claude-opus-5-5"];for(const l of o)if(a.composer.setModel({providerID:t,modelID:l}))return!0;return!1},Oe=()=>{const a=r.screen.current()?.composer?.model()?.providerID;return b(a)?a:ue},Ke=t=>{const a=xe();We(a?.directory),_(o=>{const l=t?.trim()||"Antigravity 2 (WSL)",[d,C]=n.createSignal(l),[v,m]=n.createSignal(""),[A,U]=n.createSignal(ae()[0]??"Ubuntu"),[P,W]=n.createSignal(!0),[D,G]=n.createSignal(!1),[ne,H]=n.createSignal(null),[q,O]=n.createSignal(!1),[z,E]=n.createSignal(null),[M,V]=n.createSignal(!1);n.createEffect(()=>{const g=ae();g.length>0&&!A().trim()&&U(g[0])});const Q=()=>v().trim()||gr(d()),ce=()=>`wsl -d ${/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(A().trim())?A().trim():"Ubuntu"} -- bash -lc "curl -fsSL https://antigravity.google/cli/install.sh | bash && agy acp --login"`,w=async()=>{const g=A().trim();if(!(!g||D())){G(!0),E(null);try{const u=await y().checkWslDistro({distro:g},I(a?.directory));H(u)}catch(u){H({installed:!1,resolvedPath:null,error:le(u)})}finally{G(!1)}}},L=async()=>{try{await r.system.copy(ce()),V(!0),setTimeout(()=>V(!1),2e3)}catch{}},X=async()=>{if(!q()){E(null),O(!0);try{const g=await y().addProfile({name:d().trim(),...v().trim()?{id:v().trim()}:{},distro:A().trim()},I(a?.directory));K(g.profiles),P()&&setTimeout(()=>{dt(g.profile.id)},150),r.toast.show({title:`Added ${g.profile.name}`,description:g.warning?g.warning:`WSL2 (${g.profile.distro}) profile ready and hot-reloaded.`,variant:g.warning?"default":"success",duration:g.warning?12e3:5e3}),o.close()}catch(g){E(le(g))}finally{O(!1)}}};return e.createComponent(r.ui.Dialog,{title:"Add Antigravity Profile (WSL2)",description:"Run a second isolated Antigravity account concurrently inside WSL2 on Windows.",size:"normal",get children(){var g=Vt(),u=g.firstChild,S=u.firstChild,B=S.nextSibling,F=u.nextSibling,se=F.firstChild,ee=se.nextSibling,pe=ee.nextSibling,te=F.nextSibling,ie=te.firstChild,oe=ie.nextSibling,fe=te.nextSibling,s=fe.nextSibling;return e.insert(g,e.createComponent(n.Show,{get when(){return!j()},get children(){return Jt()}}),u),e.insert(g,e.createComponent(n.Show,{get when(){return z()},children:i=>(()=>{var c=rt(),f=c.firstChild;return e.insert(f,i),c})()}),u),B.$$input=i=>C(i.currentTarget.value),ee.$$input=i=>m(i.currentTarget.value),e.insert(pe,()=>`Provider ID: ${Q()||"(enter a name)"}`),e.insert(g,e.createComponent(n.Show,{get when(){return ae().length>0},get children(){var i=Kt(),c=i.firstChild,f=c.nextSibling;return e.insert(f,e.createComponent(n.For,{get each(){return ae()},children:N=>(()=>{var k=Yt();return k.$$click=()=>{U(N),H(null)},e.insert(k,N),e.effect(()=>e.setAttribute(k,"aria-pressed",A()===N)),k})()})),i}}),te),oe.$$input=i=>{U(i.currentTarget.value),H(null)},e.insert(fe,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",get busy(){return D()},get disabled(){return!j()||!A().trim()},onClick:()=>{w()},children:"Check WSL agy"})),e.insert(g,e.createComponent(n.Show,{get when(){return ne()},children:i=>e.createComponent(n.Show,{get when(){return i().installed},get fallback(){return(()=>{var c=Xt(),f=c.firstChild,N=f.firstChild,k=f.nextSibling,ye=k.firstChild;return e.insert(N,()=>i().error||"agy not found in this WSL2 distro. Install and sign in first:"),e.insert(ye,ce),e.insert(k,e.createComponent(r.ui.Button,{size:"small",variant:"ghost",onClick:()=>{L()},get children(){return M()?"Copied":"Copy"}}),null),c})()},get children(){var c=Zt(),f=c.firstChild;return e.insert(f,()=>`Found agy in WSL2: ${i().resolvedPath}`),c}})}),s),e.insert(g,e.createComponent(r.ui.Switch,{label:"Select in current composer",description:"Switch the active session's model selector to this profile after creating it.",get checked(){return P()},onChange:W}),s),e.insert(s,e.createComponent(r.ui.Button,{size:"small",variant:"ghost",onClick:()=>o.close(),children:"Cancel"}),null),e.insert(s,e.createComponent(r.ui.Button,{size:"small",variant:"contrast",get busy(){return q()},get disabled(){return!j()||!d().trim()||!A().trim()},onClick:()=>{X()},children:"Add profile"}),null),e.effect(()=>e.setAttribute(ee,"placeholder",Q()||"antigravity-acp-2")),e.effect(()=>B.value=d()),e.effect(()=>ee.value=v()),e.effect(()=>oe.value=A()),g}})})};function Ve(t){return(()=>{var a=er(),o=a.firstChild;return e.insert(a,e.createComponent(n.Show,{get when(){return t.busy},get children(){return e.createComponent(r.ui.Loader,{size:"small"})}}),o),o.$$click=()=>t.onToggle(),e.effect(l=>{var d=t.checked,C=t.labelledBy,v=t.describedBy,m=t.busy||t.disabled;return d!==l.e&&e.setAttribute(o,"aria-checked",l.e=d),C!==l.t&&e.setAttribute(o,"aria-labelledby",l.t=C),v!==l.a&&e.setAttribute(o,"aria-describedby",l.a=v),m!==l.o&&(o.disabled=l.o=m),l},{e:void 0,t:void 0,a:void 0,o:void 0}),a})()}const ct=()=>{const t=xe();We(t?.directory),_(a=>{const[o,l]=n.createSignal(null),[d,C]=n.createSignal(null),[v,m]=n.createSignal(void 0),[A,U]=n.createSignal(null),[P,W]=n.createSignal(null),D=n.createUniqueId(),G=`${D}-tools`,ne=`${D}-tools-hint`,H=`${D}-mode`,q=`${D}-mode-hint`,O=`${D}-remember`,z=`${D}-remember-hint`,[E,M]=n.createSignal(!1),V=async()=>{if(!(E()||r.signal.aborted)){U(null),M(!0);try{const w=await y().getDefaults({},I(t?.directory));if(r.signal.aborted)return;m(w),st(w)}catch(w){r.signal.aborted||U(le(w))}finally{M(!1)}}};V();const Q=async(w,L)=>{const X=v();if(!(P()!==null||!X||X[w]===L)){U(null),W(()=>w);try{const g=await y().setDefaults({[w]:L},I(t?.directory));if(r.signal.aborted)return;m(g),st(g);const u=xe();u?.sessionID&&we(u.sessionID,Oe(),u.directory,!0)}catch(g){r.signal.aborted||U(le(g))}finally{W(null)}}},ce=async w=>{if(!o()){C(null),l(w.id);try{const L=await y().removeProfile({profileId:w.id},I(t?.directory));K(L.profiles),Et(w.id),r.toast.show({title:`Removed ${w.name}`,variant:"success"})}catch(L){C(le(L))}finally{l(null)}}};return e.createComponent(r.ui.Dialog,{title:"Manage Antigravity Profiles",description:"Switch between or manage isolated Antigravity ACP profiles.",size:"normal",get children(){var w=tr(),L=w.firstChild,X=L.nextSibling;X.firstChild;var g=X.nextSibling;return e.insert(w,e.createComponent(n.Show,{get when(){return d()},children:u=>(()=>{var S=rt(),B=S.firstChild;return e.insert(B,u),S})()}),L),e.insert(L,e.createComponent(n.For,{get each(){return x()},children:u=>(()=>{var S=rr(),B=S.firstChild,F=B.firstChild,se=F.firstChild,ee=se.nextSibling,pe=F.nextSibling,te=B.nextSibling;return e.insert(se,()=>u.name),e.insert(ee,(()=>{var ie=e.memo(()=>u.runnerType==="wsl");return()=>ie()?`WSL2 · ${u.distro}`:"Native"})()),e.insert(pe,()=>`${u.id} · ${u.modelCount} models`),e.insert(te,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",onClick:()=>{dt(u.id),a.close()},children:"Use"}),null),e.insert(te,e.createComponent(n.Show,{get when(){return u.removable},get children(){return e.createComponent(r.ui.Button,{size:"small",variant:"ghost",get busy(){return o()===u.id},onClick:()=>{ce(u)},children:"Remove"})}}),null),S})()})),e.insert(X,e.createComponent(n.Show,{get when(){return A()},children:u=>(()=>{var S=rt(),B=S.firstChild;return e.insert(B,u),e.insert(S,e.createComponent(n.Show,{get when(){return!v()},get children(){return e.createComponent(r.ui.Button,{size:"small",variant:"neutral",get busy(){return E()},onClick:()=>{V()},children:"Retry"})}}),null),S})()}),null),e.insert(X,e.createComponent(n.Show,{get when(){return v()},get fallback(){return e.createComponent(n.Show,{get when(){return!A()},get children(){return e.createComponent(r.ui.Loader,{size:"small"})}})},children:u=>[(()=>{var S=ar(),B=S.firstChild,F=B.nextSibling,se=F.firstChild,ee=se.firstChild,pe=ee.nextSibling,te=F.nextSibling,ie=te.firstChild,oe=ie.nextSibling,fe=oe.nextSibling;return e.setAttribute(ee,"id",G),e.setAttribute(pe,"id",ne),e.insert(F,e.createComponent(Ve,{get checked(){return u().codeModeEnabled},get busy(){return P()==="codeModeEnabled"},get disabled(){return P()!==null},labelledBy:G,describedBy:ne,onToggle:()=>{Q("codeModeEnabled",!u().codeModeEnabled)}}),null),e.setAttribute(ie,"id",H),e.setAttribute(oe,"aria-labelledby",H),e.insert(oe,e.createComponent(n.For,{each:Ue,children:s=>(()=>{var i=_t(),c=i.firstChild;return i.$$click=()=>{Q("mode",s.id)},e.setAttribute(i,"aria-describedby",q),e.insert(c,()=>s.label),e.insert(i,e.createComponent(n.Show,{get when(){return u().mode===s.id},get children(){var f=kt();return e.insert(f,e.createComponent(r.ui.Icon,{name:"check-small",size:"small"})),f}}),null),e.effect(f=>{var N=u().mode===s.id,k=s.detail,ye=P()!==null;return N!==f.e&&e.setAttribute(i,"aria-pressed",f.e=N),k!==f.t&&e.setAttribute(i,"title",f.t=k),ye!==f.a&&(i.disabled=f.a=ye),f},{e:void 0,t:void 0,a:void 0}),i})()})),e.setAttribute(fe,"id",q),S})(),(()=>{var S=nr(),B=S.firstChild,F=B.firstChild,se=F.nextSibling;return e.setAttribute(F,"id",O),e.setAttribute(se,"id",z),e.insert(S,e.createComponent(Ve,{get checked(){return u().rememberLast},get busy(){return P()==="rememberLast"},get disabled(){return P()!==null},labelledBy:O,describedBy:z,onToggle:()=>{Q("rememberLast",!u().rememberLast)}}),null),S})()]}),null),e.insert(g,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",onClick:()=>{a.close(),Ke()},children:"+ Add profile"}),null),e.insert(g,e.createComponent(r.ui.Button,{size:"small",variant:"contrast",onClick:()=>a.close(),children:"Done"}),null),w}})})};function qt(t){const a=n.createUniqueId(),[o,l]=n.createSignal(null),[d,C]=n.createSignal(!1),[v,m]=n.createSignal(!1),[A,U]=n.createSignal(void 0),[P,W]=n.createSignal(!1),[D,G]=n.createSignal(null),[ne,H]=n.createSignal(Date.now()),q=()=>t.session.id,O=()=>t.session.directory,z=()=>{const s=t.screen.composer.model()?.providerID;return b(s)?s:ue},E=()=>x().find(s=>s.id===z()),M=()=>he($(q(),z()))[0]();let V;const Q=async(s=!1)=>{const i=z();if(!(P()&&V===i)){V=i,W(!0);try{const c=await y().getUsage({force:s,profileId:i},I(O()));if(!r.signal.aborted){if(Qe(i,c),z()!==i)return;U(c),H(Date.now())}}catch(c){!r.signal.aborted&&z()===i&&U({fetchedAt:Date.now(),groups:[],error:le(c)})}finally{V===i&&(V=void 0,W(!1))}}};n.createEffect(()=>{const s=q(),i=z(),c=O();n.untrack(()=>{we(s,i,c,!0),Q(!1)})}),n.createEffect(()=>{const s=M()?.cooldownUntil;if(!s||s<=Date.now())return;H(Date.now());const i=setInterval(()=>{const c=Date.now();H(c),c>=s&&clearInterval(i)},1e3);n.onCleanup(()=>clearInterval(i))});const ce=()=>M()?.mode??ve().mode,w=()=>M()?.codeModeEnabled??ve().codeModeEnabled,L=()=>q().length>0&&M()===void 0,X=()=>Ue.find(s=>s.id===ce())??Ue[0],g=()=>{const s=M()?.cooldownUntil;if(!s)return 0;const i=s-ne();return i>0?Math.ceil(i/1e3):0},u=()=>{const s=M();return s?.busy||s?.starting?"busy":g()>0?"cooldown":s?.lastError?"error":s?.connected?"connected":"idle"},S=()=>{const s=M();if(s?.busy)return"Running";if(s?.starting)return"Starting...";const i=g();return i>0?`Cooldown · ${i}s`:s?.lastError?"Error":s?.connected?"Connected":"Standby"},B=()=>{const s=D();if(s)return{tone:"danger",text:s};const i=g(),c=M();if(i>0)return{tone:"warning",text:`Circuit breaker paused requests for ${i}s after upstream API error${c?.lastError?`: ${c.lastError}`:"."}`};if(c?.lastError)return{tone:"danger",text:c.lastError}},F=()=>{const s=M();return s?s.codeModeEnabled?s.relayedToolCount>0?`OpenCode tools (${s.relayedToolCount})`:"OpenCode tools":"OpenCode tools off":ve().codeModeEnabled?"OpenCode tools":"OpenCode tools off"},se=async s=>{if(o()!==null||L()||ce()===s)return;const i=q(),c=z(),f=O();G(null),l(s);const N=Pe($(i,c));try{const k=await y().setMode({sessionID:i,profileId:c,mode:s},I(f));Me(i,c,k,N),ve().rememberLast&&Ne(f)}catch(k){G(le(k))}finally{l(null)}},ee=async s=>{if(d()||L()||w()===s)return;const i=q(),c=z(),f=O();G(null),C(!0);const N=Pe($(i,c));try{const k=await y().setCodeMode({sessionID:i,profileId:c,codeModeEnabled:s},I(f));Me(i,c,k,N),ve().rememberLast&&Ne(f),r.toast.show({title:s?"OpenCode tools on":"OpenCode tools off",description:s?"OpenCode subagents, execute, web tools and MCP are relayed to agy. This chat continues in a fresh agy session with a text handoff of the conversation.":"agy keeps only its own tools (questions still work). This chat continues in a fresh agy session with a text handoff of the conversation.",variant:"success"})}catch(k){G(le(k))}finally{C(!1)}},pe=async()=>{if(v())return;const s=q(),i=z(),c=O();G(null),m(!0);try{const f=await y().reloadModels({profileId:i},I(c));we(s,i,c,!0),r.toast.show({title:"Antigravity models refreshed",description:`${f.modelCount} models available`,variant:"success"})}catch(f){G(le(f))}finally{m(!1)}},te=`${a}-mode`,ie=`${a}-mode-hint`,oe=`${a}-bridge`,fe=`${a}-bridge-hint`;return(()=>{var s=ir(),i=s.firstChild,c=i.firstChild,f=c.firstChild,N=f.nextSibling,k=c.nextSibling,ye=k.firstChild,Ye=i.nextSibling,gt=Ye.firstChild,Ot=gt.firstChild,Ze=gt.nextSibling,ut=Ze.nextSibling,pt=Ye.nextSibling,ft=pt.firstChild,jt=ft.firstChild,Xe=jt.firstChild,Bt=Xe.nextSibling,yt=pt.nextSibling,bt=yt.firstChild,Rt=bt.firstChild,je=Rt.nextSibling,Ut=je.firstChild,Wt=bt.nextSibling,mt=yt.nextSibling,ht=mt.nextSibling;return e.insert(N,(()=>{var h=e.memo(()=>E()?.runnerType==="wsl");return()=>h()?`${E().name} · ${S()}`:S()})()),e.insert(k,e.createComponent(n.Show,{get when(){return E()?.runnerType==="wsl"},get children(){var h=sr();return e.insert(h,()=>`WSL2 · ${E().distro}`),h}}),ye),e.insert(ye,F),e.insert(s,e.createComponent(n.Show,{get when(){return B()},children:h=>(()=>{var T=or(),re=T.firstChild,Y=re.nextSibling;return e.insert(re,e.createComponent(r.ui.Icon,{get name(){return h().tone==="warning"?"warning":"circle-exclamation"},size:"small"})),e.insert(Y,()=>h().text),e.effect(J=>{var R=h().tone,be=h().text;return R!==J.e&&e.setAttribute(T,"data-tone",J.e=R),be!==J.t&&e.setAttribute(T,"title",J.t=be),J},{e:void 0,t:void 0}),T})()}),Ye),e.setAttribute(Ot,"id",te),e.setAttribute(Ze,"aria-labelledby",te),e.insert(Ze,e.createComponent(n.For,{each:Ue,children:h=>{const T=()=>ce()===h.id,re=()=>o()===h.id;return(()=>{var Y=_t(),J=Y.firstChild;return Y.$$click=()=>{se(h.id)},e.setAttribute(Y,"aria-describedby",ie),e.insert(J,()=>h.label),e.insert(Y,e.createComponent(n.Show,{get when(){return!re()},get fallback(){return e.createComponent(r.ui.Loader,{size:"small"})},get children(){return e.createComponent(n.Show,{get when(){return T()},get children(){var R=kt();return e.insert(R,e.createComponent(r.ui.Icon,{name:"check-small",size:"small"})),R}})}}),null),e.effect(R=>{var be=T(),Be=o()!==null||L();return be!==R.e&&e.setAttribute(Y,"aria-pressed",R.e=be),Be!==R.t&&(Y.disabled=R.t=Be),R},{e:void 0,t:void 0}),Y})()}})),e.setAttribute(ut,"id",ie),e.insert(ut,()=>X().detail),e.setAttribute(Xe,"id",oe),e.insert(Xe,(()=>{var h=e.memo(()=>!!(w()&&(M()?.relayedToolCount??0)>0));return()=>h()?`OpenCode tools (${M().relayedToolCount})`:"OpenCode tools"})()),e.setAttribute(Bt,"id",fe),e.insert(ft,e.createComponent(Ve,{get checked(){return w()},get busy(){return d()},get disabled(){return L()},labelledBy:oe,describedBy:fe,onToggle:()=>{ee(!w())}}),null),je.$$click=()=>{Q(!0)},e.insert(je,e.createComponent(n.Show,{get when(){return P()},get fallback(){return e.createComponent(r.ui.Icon,{name:"refresh",size:"small"})},get children(){return e.createComponent(r.ui.Loader,{size:"small"})}}),Ut),e.insert(Wt,e.createComponent(n.Show,{get when(){return A()},get fallback(){return(()=>{var h=At();return e.insert(h,()=>P()?"Loading quota...":"Click Refresh to load quota."),h})()},children:h=>e.createComponent(n.Show,{get when(){return e.memo(()=>!h().error)()&&h().groups.length>0},get fallback(){return(()=>{var T=At();return e.insert(T,()=>h().error??"No quota data available."),T})()},get children(){return e.createComponent(n.For,{get each(){return h().groups},children:T=>(()=>{var re=lr(),Y=re.firstChild;return e.insert(Y,()=>T.name),e.insert(re,e.createComponent(n.For,{get each(){return T.buckets},children:J=>{const R=at(J),be=yr(R),Be=()=>It(J.resetTime,ne());return(()=>{var et=dr(),vt=et.firstChild,tt=vt.firstChild,wt=tt.firstChild,Ft=tt.nextSibling,Nt=vt.nextSibling,xt=Nt.firstChild;return e.insert(tt,()=>Dt(J.window,J.name),wt),e.insert(wt,`${R}% used`),e.insert(Ft,Be),e.setAttribute(xt,"data-tone",be),e.setStyleProperty(xt,"width",`${R}%`),e.effect(()=>e.setAttribute(et,"title",J.description)),et})()}}),null),e.effect(()=>e.setAttribute(Y,"title",T.description)),re})()})}})})),e.insert(mt,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",icon:"refresh",get busy(){return v()},class:"agy-action-btn",onClick:()=>{pe()},get children(){return`Models (${M()?.modelCount??9})`}})),e.insert(ht,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",icon:"plus",onClick:()=>Ke(),children:"Add profile"}),null),e.insert(ht,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",onClick:()=>ct(),children:"Manage"}),null),e.effect(h=>{var T=u(),re=P();return T!==h.e&&e.setAttribute(f,"data-state",h.e=T),re!==h.t&&(je.disabled=h.t=re),h},{e:void 0,t:void 0}),s})()}return r.add(ge.ComposerPill,{id:"controls",order:1e3,show(t){const a=t.screen.composer.model();if(!b(a?.providerID))return;const o=a.providerID,l=t.session.id,d=t.session.directory,C=$(l,o),[v]=n.untrack(()=>he(C));Lt(l,o,d),n.untrack(()=>Tt(l,o,d));const m=v(),A=m?.mode??ve().mode,U=!!(m?.cooldownUntil&&m.cooldownUntil>Date.now());m?.starting&&n.untrack(()=>Je(l,o,d));const P=cr[A];let W,D="Standby";m?.busy?(W="success",D="Running"):m?.starting?D="Starting...":U?(W="warning",D="Cooldown"):m?.lastError?(W="danger",D="Error"):m?.connected&&(W="success",D="Connected");const ne=`${x().find(Q=>Q.id===o)?.name??"Antigravity ACP"} — ${D}`;He.has(o)||(He.add(o),n.untrack(()=>zt(o,d)));const[H]=n.untrack(()=>ot(o)),q=H(),O=q?fr(q.groups,a?.modelID):void 0,z=O?O.buckets:(q?.groups??[]).flatMap(Q=>Q.buckets);if(z.length===0)return{icon:"brain",label:P,title:ne,tone:W};const E=Math.max(...z.map(at)),M=Math.min(100,Math.max(0,Math.round(E/Ie)*Ie)),V=E>=90?"danger":E>=75?"warning":void 0;return{icon:r.icons[`quota${M}`]??"brain",label:E>=75?`${E}% · ${P}`:P,title:`${ne}${O?` (${O.name})`:""}`,tone:V??W}},menu:t=>qt(t)}),r.add(ge.Command,()=>({id:"add-profile",title:"Antigravity ACP: Add Profile",description:"Add a second isolated Antigravity account via WSL2 (Windows)",keywords:"antigravity agy profile wsl account add new setup",section:"model",slash:{name:"agy-add-profile",arguments:!0},run:t=>{Ke(typeof t=="string"?t:void 0)}})),r.add(ge.Command,()=>({id:"profiles",title:"Antigravity ACP: Manage Profiles",description:"View, switch, or remove Antigravity ACP profiles",keywords:"antigravity agy profiles accounts manage wsl remove",section:"model",slash:{name:"agy-profiles"},run:()=>{ct()}})),r.add(ge.Command,()=>({id:"reset",title:"Antigravity ACP: Reset Session",section:"session",slash:{name:"agy-reset"},run:async()=>{const t=xe();if(!t)return;const a=Oe(),o=Pe($(t.sessionID,a)),l=await y().resetSession({sessionID:t.sessionID,profileId:a},I(t.directory));Me(t.sessionID,a,l,o),r.toast.show({title:"Antigravity ACP session reset",variant:"success"})}})),r.add(ge.Command,()=>({id:"reload",title:"Antigravity ACP: Reload Models",section:"model",slash:{name:"agy-reload"},run:async()=>{const t=xe(),a=Oe(),o=await y().reloadModels({profileId:a},I(t?.directory));t&&we(t.sessionID,a,t.directory,!0),r.toast.show({title:"Antigravity models refreshed",description:`${o.modelCount} models available`,variant:"success"})}})),r.add(ge.Command,()=>({id:"usage",title:"Antigravity ACP: Show Quota & Resets",section:"session",slash:{name:"agy-usage"},run:async()=>{const t=xe(),a=Oe(),o=await y().getUsage({force:!0,profileId:a},I(t?.directory));r.toast.show({title:o.error?"Antigravity quota error":"Antigravity Quota & Resets",description:br(o,Date.now()),variant:o.error?"error":"default",duration:1e4})}})),()=>{me.clear(),ze.clear(),$e.clear(),Ce.clear(),Se.clear(),Ee.clear(),Le.clear(),Ae.clear();for(const t of ke.values())clearTimeout(t);ke.clear(),_e.clear()}}});e.delegateEvents(["input","click"]);exports.default=hr;
