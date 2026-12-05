"use strict";Object.defineProperties(exports,{__esModule:{value:!0},[Symbol.toStringTag]:{value:"Module"}});const e=require("solid-js/web"),n=require("solid-js"),he=require("@opencode/plugin/gui"),or=require("@opencode/plugin/rpc");function lr(r){const p=(()=>Date.now()),Q=new Set,U=new Map,le=new Map,ge=m=>!!m&&(m.starting||m.warmed||m.connected),be=m=>{const w=Math.min((le.get(m)?.ms??3e4)*2,9e5);le.set(m,{until:p()+w,ms:w}),U.delete(m)};return{shouldRequest(m,w){if(Q.has(m)||w?.starting||w?.connected)return!1;const Se=p();return w?.warmed&&(U.get(m)??0)>Se||(le.get(m)?.until??0)>Se?!1:(Q.add(m),!0)},reply(m,w){if(Q.delete(m),!ge(w))return be(m);le.delete(m),U.set(m,p()+3e5)},fail(m){Q.delete(m),be(m)},update(m,w){ge(w)||U.delete(m)},clear(){Q.clear(),U.clear(),le.clear()}}}const Ht=["auto","accept-edits","default","plan"],Ot={type:"object",properties:{codeModeEnabled:{type:"boolean"},mode:{type:"string",enum:Ht},rememberLast:{type:"boolean"}},required:["codeModeEnabled","mode","rememberLast"],additionalProperties:!1},ft={type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"}},required:["sessionID"],additionalProperties:!1},jt={type:"array",items:{type:"object",properties:{id:{type:"string"},kind:{type:"string",enum:["subagent"]},label:{type:"string"},description:{type:"string"},startedAt:{type:"number"},toolCount:{type:"integer",minimum:0},lastAction:{type:"string"}},required:["id","kind","label","description","startedAt","toolCount"],additionalProperties:!1}},Fe={type:"object",properties:{sessionID:{type:"string"},mode:{type:"string",enum:["auto","accept-edits","default","plan"]},codeModeEnabled:{type:"boolean"},starting:{type:"boolean"},acpSessionId:{anyOf:[{type:"string"},{type:"null"}]},connected:{type:"boolean"},warmed:{type:"boolean"},busy:{type:"boolean"},modelCount:{type:"number"},relayedToolCount:{type:"number"},lastError:{anyOf:[{type:"string"},{type:"null"}]},cooldownUntil:{anyOf:[{type:"number"},{type:"null"}]}},required:["sessionID","mode","codeModeEnabled","starting","acpSessionId","connected","warmed","busy","modelCount","relayedToolCount","lastError","cooldownUntil"],additionalProperties:!1},Ze={type:"object",properties:{id:{type:"string"},name:{type:"string"},runnerType:{type:"string",enum:["native","wsl"]},distro:{anyOf:[{type:"string"},{type:"null"}]},binaryPath:{anyOf:[{type:"string"},{type:"null"}]},source:{type:"string",enum:["builtin","option","registry"]},removable:{type:"boolean"},modelCount:{type:"number"}},required:["id","name","runnerType","distro","binaryPath","source","removable","modelCount"],additionalProperties:!1},Bt={type:"object",properties:{fetchedAt:{type:"number"},groups:{type:"array",items:{type:"object",properties:{name:{type:"string"},description:{type:"string"},buckets:{type:"array",items:{type:"object",properties:{id:{type:"string"},name:{type:"string"},window:{type:"string"},remainingFraction:{type:"number"},resetTime:{anyOf:[{type:"string"},{type:"null"}]},description:{type:"string"}},required:["id","name","window","remainingFraction","resetTime","description"],additionalProperties:!1}}},required:["name","description","buckets"],additionalProperties:!1}},error:{anyOf:[{type:"string"},{type:"null"}]}},required:["fetchedAt","groups","error"],additionalProperties:!1},dr=or.Rpc.define({id:"antigravity-acp",methods:{getState:{input:ft,output:Fe},setMode:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"},mode:{type:"string",enum:["auto","accept-edits","default","plan"]}},required:["sessionID","mode"],additionalProperties:!1},output:Fe},setCodeMode:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"},codeModeEnabled:{type:"boolean"}},required:["sessionID","codeModeEnabled"],additionalProperties:!1},output:Fe},resetSession:{input:ft,output:Fe},warmSession:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"}},additionalProperties:!1},output:Fe},reloadModels:{input:{type:"object",properties:{profileId:{type:"string"}},additionalProperties:!1},output:{type:"object",properties:{modelCount:{type:"number"}},required:["modelCount"],additionalProperties:!1}},getUsage:{input:{type:"object",properties:{force:{type:"boolean"},profileId:{type:"string"}},additionalProperties:!1},output:Bt},getActivity:{input:{...ft,required:["sessionID","profileId"]},output:{type:"object",properties:{items:jt},required:["items"],additionalProperties:!1}},listProfiles:{input:{type:"object",properties:{},additionalProperties:!1},output:{type:"object",properties:{profiles:{type:"array",items:Ze},platform:{type:"string"},wslSupported:{type:"boolean"},wslDistros:{type:"array",items:{type:"string"}}},required:["profiles","platform","wslSupported","wslDistros"],additionalProperties:!1}},checkWslDistro:{input:{type:"object",properties:{distro:{type:"string"},binaryPath:{type:"string"}},required:["distro"],additionalProperties:!1},output:{type:"object",properties:{installed:{type:"boolean"},resolvedPath:{anyOf:[{type:"string"},{type:"null"}]},error:{anyOf:[{type:"string"},{type:"null"}]}},required:["installed","resolvedPath","error"],additionalProperties:!1}},addProfile:{input:{type:"object",properties:{name:{type:"string"},id:{type:"string"},distro:{type:"string"},binaryPath:{type:"string"}},required:["name","distro"],additionalProperties:!1},output:{type:"object",properties:{profile:Ze,profiles:{type:"array",items:Ze},agyInstalled:{type:"boolean"},agyPath:{anyOf:[{type:"string"},{type:"null"}]},warning:{anyOf:[{type:"string"},{type:"null"}]}},required:["profile","profiles","agyInstalled","agyPath","warning"],additionalProperties:!1}},getDefaults:{input:{type:"object",properties:{},additionalProperties:!1},output:Ot},setDefaults:{input:{type:"object",properties:{codeModeEnabled:{type:"boolean"},mode:{type:"string",enum:Ht},rememberLast:{type:"boolean"}},additionalProperties:!1},output:Ot},removeProfile:{input:{type:"object",properties:{profileId:{type:"string"}},required:["profileId"],additionalProperties:!1},output:{type:"object",properties:{removedId:{type:"string"},profiles:{type:"array",items:Ze}},required:["removedId","profiles"],additionalProperties:!1}}},events:{activityChanged:{schema:{type:"object",properties:{profileId:{type:"string"},sessionID:{type:"string"},items:jt},required:["profileId","sessionID","items"],additionalProperties:!1}},usageChanged:{schema:{type:"object",properties:{profileId:{type:"string"},usage:Bt},required:["profileId","usage"],additionalProperties:!1}}}});function cr(r){const p=Math.max(0,Math.floor(r/1e3)),v=Math.floor(p/60);return v?`${v}m ${p%60}s`:`${p}s`}var gr=e.template("<div role=alert class=agy-alert data-tone=warning><span class=agy-alert-body>Adding a WSL2 Antigravity profile is currently supported on Windows only."),ur=e.template("<div class=agy-sec><span class=agy-sec-title>Detected WSL2 distributions</span><div class=agy-distro-chips>"),pr=e.template('<div class=agy-dialog-body><label class=agy-field><span class=agy-field-label>Display name</span><input type=text class=agy-input placeholder="Antigravity 2 (WSL)"></label><label class=agy-field><span class=agy-field-label>Profile ID</span><input type=text class=agy-input><span class=agy-field-hint></span></label><label class=agy-field><span class=agy-field-label>WSL2 distribution</span><input type=text class=agy-input placeholder=Ubuntu></label><div class=agy-actions-row></div><div class=agy-dialog-footer>'),yt=e.template("<div role=alert class=agy-alert data-tone=danger><span class=agy-alert-body>"),fr=e.template("<button type=button class=agy-distro-chip>"),yr=e.template('<div class=agy-alert data-tone=warning style="background:rgba(74, 222, 128, 0.12);border-color:rgba(74, 222, 128, 0.3);color:#86efac"><span class=agy-alert-body>'),mr=e.template("<div class=agy-sec><div role=alert class=agy-alert data-tone=warning><span class=agy-alert-body></span></div><div class=agy-cmd-box><span>"),br=e.template("<span class=agy-switch-wrap><button type=button role=switch class=agy-switch><span class=agy-switch-thumb aria-hidden=true>"),vr=e.template("<div class=agy-dialog-body><div class=agy-profile-list></div><div class=agy-settings><span class=agy-settings-title>Settings</span></div><div class=agy-dialog-footer>"),hr=e.template("<div class=agy-profile-row><div class=agy-profile-meta><div class=agy-profile-title><span></span><span class=agy-chip></span></div><span class=agy-profile-sub></span></div><div class=agy-profile-actions>"),wr=e.template(`<div class=agy-settings-group><div class=agy-settings-group-head><span class=agy-sec-title>Defaults for new chats</span><span class=agy-hint>All profiles. Existing chats keep their own settings.</span></div><div class=agy-switch-row><div class=agy-switch-text><span class=agy-switch-label>OpenCode tools</span><span class=agy-hint>The model also gets OpenCode's own tools, relayed over the plugin's local MCP relay: OpenCode subagents on any model, execute, OpenCode's web tools, and your MCP servers. File and shell tools are not relayed: agy keeps using its own. Questions work either way (agy's question form is shown through OpenCode). The tool list is added to the context once per chat (about 2,000 tokens with the usual tools, then read from cache). Switching it mid-chat makes agy rebuild the conversation (a fresh session with a text handoff, a full-price context rebuild), so pick it before you start.</span></div></div><div class=agy-sec><span class=agy-switch-label>Approval mode</span><div role=group class="agy-mode-grid agy-mode-grid-4"></div><p class=agy-hint>Ask and Accept edits stop unattended subagents at a permission prompt.`),xr=e.template("<div class=agy-switch-row><div class=agy-switch-text><span class=agy-switch-label>Remember my last choice</span><span class=agy-hint>When on, what you pick in the chat popover (OpenCode tools, approval mode) becomes the default for the next new chat. When off, new chats always use the defaults above."),Rt=e.template("<span class=agy-check-icon aria-hidden=true>"),Ut=e.template("<button type=button class=agy-seg-btn><span>"),$r=e.template("<span class=agy-chip>"),Cr=e.template('<section class=agy-sec><button type=button class="agy-sec-head agy-sec-toggle"><span class=agy-sec-title><span class=agy-caret aria-hidden=true>▸</span> Running now</span><span class=agy-sec-title> '),Sr=e.template("<div class=agy-pop><div class=agy-status><div class=agy-status-main><span class=agy-dot aria-hidden=true></span><span class=agy-status-text></span></div><div class=agy-meta-chips><span class=agy-chip></span></div></div><div class=agy-sec><div class=agy-sec-head><span class=agy-sec-title>Approval mode</span></div><div role=group class=agy-mode-grid></div><p class=agy-hint></p></div><div class=agy-sec><div class=agy-switch-row><div class=agy-switch-text><span class=agy-switch-label></span><span class=agy-hint>Subagents, execute, MCP</span></div></div></div><div class=agy-sec><div class=agy-sec-head><span class=agy-sec-title>Quota &amp; resets</span><button type=button class=agy-usage-refresh><span>Refresh</span></button></div><div class=agy-usage-card></div></div><div class=agy-actions></div><div class=agy-actions-row>"),kr=e.template("<div role=alert class=agy-alert><span class=agy-alert-icon aria-hidden=true></span><span class=agy-alert-body>"),_r=e.template("<div class=agy-activity-row><span class=agy-activity-label></span><span class=agy-activity-stats>"),Ar=e.template("<span class=agy-activity-action>"),Ft=e.template("<p class=agy-hint>"),Pr=e.template("<div class=agy-usage-group><span class=agy-usage-group-title>"),Mr=e.template("<div class=agy-usage-bucket><div class=agy-usage-row><span class=agy-usage-label><span class=agy-usage-pct></span></span><span class=agy-usage-reset></span></div><div class=agy-usage-track><div class=agy-usage-fill>");const we="antigravity-acp",Wt=1e4,Nt={auto:"Auto","accept-edits":"Accept edits",default:"Ask",plan:"Plan"},Xe=[{id:"auto",label:"Auto",detail:"Approves edits and shell commands automatically."},{id:"accept-edits",label:"Accept edits",detail:"Approves file edits; prompts before shell commands."},{id:"default",label:"Ask",detail:"Prompts before file edits and shell commands."},{id:"plan",label:"Plan",detail:"Creates a plan before executing changes."}];function me(r){if(r instanceof Error)return r.message;if(typeof r=="string")return r;if(r&&typeof r=="object"&&typeof r.message=="string")return r.message;try{const p=JSON.stringify(r);return p===void 0?String(r):p}catch{return String(r)}}function Dr(r){const p=r.trim().toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").replace(/-{2,}/g,"-");return p?p===we||p.startsWith(`${we}-`)?p.slice(0,48).replace(/-+$/,""):`${we}-${p}`.slice(0,48).replace(/-+$/,""):""}function Qt(r,p){return r==="5h"?"5-hour":r==="weekly"?"Weekly":p}function Jt(r,p){if(!r)return"";const v=Date.parse(r);if(!Number.isFinite(v))return"";const f=v-p,S=new Date(v),U=S.getFullYear()===new Date(p).getFullYear()&&S.getMonth()===new Date(p).getMonth()&&S.getDate()===new Date(p).getDate()?S.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}):S.toLocaleDateString([],{month:"short",day:"numeric"})+" "+S.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});if(f<=0)return`resets ${U}`;const le=Math.max(1,Math.round(f/6e4)),ge=Math.floor(le/1440),be=Math.floor(le%1440/60),m=le%60,w=ge>0?`${ge}d ${be}h`:be>0?`${be}h ${m}m`:`${m}m`;return`resets ${U} (${w})`}const et=5;function Gt(r,p=!1){const v=p?'<circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="27 14" stroke-linecap="round"><animateTransform attributeName="transform" type="rotate" from="0 8 8" to="360 8 8" dur="0.9s" repeatCount="indefinite"/></circle>':'<circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.5"/>';if(r<=0)return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${v}</svg>`;if(r>=100)return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${v}<circle cx="8" cy="8" r="4.75" fill="currentColor"/></svg>`;const f=2.375,S=2*Math.PI*f,Q=(r/100*S).toFixed(3);return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${v}<circle cx="8" cy="8" r="${f}" fill="none" stroke="currentColor" stroke-width="${2*f}" stroke-dasharray="${Q} ${S.toFixed(3)}" transform="rotate(-90 8 8)"/></svg>`}const Ir=Object.fromEntries(Array.from({length:100/et+1},(r,p)=>{const v=p*et;return[[`quota${v}`,Gt(v)],[`activity${v}`,Gt(v,!0)]]}).flat());function mt(r){return Math.max(0,Math.min(100,Math.ceil((1-r.remainingFraction)*100-1e-9)))}function zr(r,p){const v=(p??"").toLowerCase(),f=v.includes("claude")||v.includes("gpt")?/claude|gpt/i:v.includes("gemini")||v.includes("orchestrator")?/gemini|orchestrator/i:null;if(f)return r.find(S=>f.test(S.name))??r.find(S=>f.test(S.description))}function Er(r){return r>=90?"low":r>=75?"warn":"ok"}function qr(r,p){return r.error?r.error:r.groups.map(v=>{const f=v.buckets.map(S=>{const Q=mt(S),U=Jt(S.resetTime,p);return`${Qt(S.window,S.name)} ${Q}% used${U?` (${U})`:""}`});return`${v.name}: ${f.join(" · ")}`}).join(`
`)}const Lr=`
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

.agy-sec-toggle {
  width: 100%;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: inherit;
  cursor: pointer;
  text-align: left;
}

.agy-sec-toggle:hover .agy-sec-title {
  color: var(--v2-text-text-weak, #a3a3a3);
}

.agy-caret {
  display: inline-block;
  transition: transform 0.12s ease;
}

.agy-caret[data-open="true"] {
  transform: rotate(90deg);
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

.agy-activity-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 2px 8px;
  font-size: 12px;
}

.agy-activity-label,
.agy-activity-action {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.agy-activity-stats,
.agy-activity-action {
  color: var(--v2-text-text-muted, #aeaeae);
}

.agy-activity-action {
  grid-column: 1 / -1;
  font-family: var(--font-mono, monospace);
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
`,Tr=he.Plugin.define({icons:Ir,setup(r){r.add(he.Style,Lr);const p=n.getOwner(),v=(t,a)=>n.runWithOwner(p,()=>r.dialogs.open(t,a)),f=()=>r.client.rpc(dr),[S,Q]=n.createSignal([{id:we,name:"Antigravity (ACP)",runnerType:"native",distro:null,binaryPath:null,source:"builtin",removable:!1,modelCount:9}]),[U,le]=n.createSignal(!0),[ge,be]=n.createSignal([]),m=t=>t?t===we||t.startsWith(`${we}-`)?!0:S().some(a=>a.id===t):!1,w=(t,a)=>`${a}:${t}`,Se=new Map,We=new Set,ze=new Set,Ee=new Map,qe=lr(),Le=new Map,Te=new Map,Ne=new Map,Ge=new Map,Oe=new Map,je=t=>{const a=(Ne.get(t)??0)+1;return Ne.set(t,a),a},ke=t=>{let a=Se.get(t);return a||(a=n.createSignal(void 0),Se.set(t,a)),a},D=t=>({...t?{location:{directory:t}}:{},signal:r.signal}),bt=new Map,vt=new Set,tt=new Set,He=t=>{let a=bt.get(t);return a||(a=n.createSignal(),bt.set(t,a)),a},ht=async(t,a,s)=>{const i=w(t,a);if(!t||r.signal.aborted||tt.has(i))return;vt.add(i),tt.add(i);const[l,$]=He(i),x=l();try{const y=await f().getActivity({sessionID:t,profileId:a},D(s));!r.signal.aborted&&l()===x&&$(y)}catch{}finally{tt.delete(i)}},rt=async t=>{if(!r.signal.aborted)try{const a=await f().listProfiles({},D(t));return r.signal.aborted||(Q(a.profiles),le(a.wslSupported),be(a.wslDistros)),a}catch{return}};rt();const[_e,wt]=n.createSignal({codeModeEnabled:!0,mode:"auto",rememberLast:!1});let at=0;const nt=async t=>{if(r.signal.aborted)return;const a=++at;try{const s=await f().getDefaults({},D(t));!r.signal.aborted&&a===at&&wt(s)}catch{}},xt=t=>{at++,wt(t)};nt();const Be=(t,a,s,i)=>{const l=w(t,a);if(i!==void 0){const y=Ge.get(l)??0;if(i<y)return;Ge.set(l,i)}else Ge.set(l,Ne.get(l)??0);const[$,x]=ke(l);n.untrack($),We.add(l),Ee.delete(l),x(s),qe.update(l,s),s.starting||Te.delete(l),s.starting&&!r.signal.aborted&&n.untrack(()=>dt(t,a,void 0))},Ae=(t,a,s,i=!1)=>{if(!t||r.signal.aborted)return Promise.resolve();const l=w(t,a);if(!i){if(We.has(l)||ze.has(l))return Promise.resolve();const y=Ee.get(l);if(y!==void 0&&Date.now()-y<Wt)return Promise.resolve()}const $=je(l);ze.add(l);const x=f().getState({sessionID:t,profileId:a},D(s)).then(y=>{r.signal.aborted||Be(t,a,y,$)}).catch(()=>{Ee.set(l,Date.now())}).finally(()=>{ze.delete(l)});return Oe.set(l,x),x.finally(()=>{Oe.get(l)===x&&Oe.delete(l)}),x},it=new Map,Qe=new Set,st=new Set,Je=new Map,$t=new Map,Ct=t=>{let a=it.get(t);return a||(a=n.createSignal(void 0),it.set(t,a)),a},ot=(t,a)=>{if(a.error||a.groups.length===0||a.fetchedAt<($t.get(t)??0))return;const[s,i]=Ct(t);(!s()||a.fetchedAt>=s().fetchedAt)&&i(a)},Kt=(t,a)=>{if(Qe.has(t)||r.signal.aborted)return;Qe.add(t);const s=Je.get(t)??0,i=()=>(Je.get(t)??0)===s;queueMicrotask(()=>{f().getUsage({force:!1,profileId:t},D(a)).then(l=>{!r.signal.aborted&&i()&&ot(t,l)}).catch(()=>{}).finally(()=>{i()&&Qe.delete(t)})})},lt=f().events;lt?.on&&lt.on("usageChanged",t=>{const a=t?.data;a?.profileId&&a.usage&&ot(a.profileId,a.usage)},{signal:r.signal}),lt?.on("activityChanged",({data:t})=>{He(w(t.sessionID,t.profileId))[1]({items:t.items})},{signal:r.signal});const Vt=t=>{Je.set(t,(Je.get(t)??0)+1),$t.set(t,Date.now()),Qe.delete(t),it.get(t)?.[1](void 0),st.delete(t)},Yt=(t,a,s)=>{const i=w(t,a);if(!t||We.has(i)||ze.has(i))return;const l=Ee.get(i);l!==void 0&&Date.now()-l<Wt||queueMicrotask(()=>{n.untrack(()=>Ae(t,a,s,!1))})},Zt=(t,a,s)=>{if(!t||r.signal.aborted)return;const i=w(t,a);if(!qe.shouldRequest(i,n.untrack(()=>ke(i)[0]())))return;const l=je(i);f().warmSession({sessionID:t,profileId:a},D(s)).then($=>{qe.reply(i,$),!r.signal.aborted&&Be(t,a,$,l)}).catch(()=>{qe.fail(i)})},dt=(t,a,s)=>{const i=w(t,a);if(!t||r.signal.aborted||Le.has(i))return;const l=Te.get(i)??0;Te.set(i,l+1);const $=Math.min(1500*Math.pow(2,l),12e3);Le.set(i,setTimeout(()=>{if(Le.delete(i),r.signal.aborted)return;if(!n.untrack(()=>ke(i)[0]())?.starting){Te.delete(i);return}const y=()=>Ae(t,a,s,!0),M=Oe.get(i);(M?M.then(y,y):y()).finally(()=>{if(r.signal.aborted)return;n.untrack(()=>ke(i)[0]())?.starting&&n.untrack(()=>dt(t,a,s))})},$))},Pe=()=>{const t=r.sessions.current();if(!t)return;const a=t.directory??t.location?.directory;return{sessionID:t.id,directory:a}},St=t=>{const a=r.screen.current();if(!a?.composer?.setModel)return!1;const s=["gemini-4-neon","gemini-4-argon","claude-sonnet-5-5","claude-opus-5-5"];for(const i of s)if(a.composer.setModel({providerID:t,modelID:i}))return!0;return!1},Ke=()=>{const a=r.screen.current()?.composer?.model()?.providerID;return m(a)?a:we},ct=t=>{const a=Pe();rt(a?.directory),v(s=>{const i=t?.trim()||"Antigravity 2 (WSL)",[l,$]=n.createSignal(i),[x,y]=n.createSignal(""),[M,J]=n.createSignal(ge()[0]??"Ubuntu"),[E,O]=n.createSignal(!0),[F,W]=n.createSignal(!1),[K,I]=n.createSignal(null),[V,Y]=n.createSignal(!1),[q,N]=n.createSignal(null),[_,Z]=n.createSignal(!1);n.createEffect(()=>{const g=ge();g.length>0&&!M().trim()&&J(g[0])});const X=()=>x().trim()||Dr(l()),fe=()=>`wsl -d ${/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(M().trim())?M().trim():"Ubuntu"} -- bash -lc "curl -fsSL https://antigravity.google/cli/install.sh | bash && agy acp --login"`,h=async()=>{const g=M().trim();if(!(!g||F())){W(!0),N(null);try{const c=await f().checkWslDistro({distro:g},D(a?.directory));I(c)}catch(c){I({installed:!1,resolvedPath:null,error:me(c)})}finally{W(!1)}}},z=async()=>{try{await r.system.copy(fe()),Z(!0),setTimeout(()=>Z(!1),2e3)}catch{}},de=async()=>{if(!V()){N(null),Y(!0);try{const g=await f().addProfile({name:l().trim(),...x().trim()?{id:x().trim()}:{},distro:M().trim()},D(a?.directory));Q(g.profiles),E()&&setTimeout(()=>{St(g.profile.id)},150),r.toast.show({title:`Added ${g.profile.name}`,description:g.warning?g.warning:`WSL2 (${g.profile.distro}) profile ready and hot-reloaded.`,variant:g.warning?"default":"success",duration:g.warning?12e3:5e3}),s.close()}catch(g){N(me(g))}finally{Y(!1)}}};return e.createComponent(r.ui.Dialog,{title:"Add Antigravity Profile (WSL2)",description:"Run a second isolated Antigravity account concurrently inside WSL2 on Windows.",size:"normal",get children(){var g=pr(),c=g.firstChild,k=c.firstChild,j=k.nextSibling,B=c.nextSibling,ae=B.firstChild,ee=ae.nextSibling,xe=ee.nextSibling,ie=B.nextSibling,ve=ie.firstChild,ye=ve.nextSibling,Me=ie.nextSibling,se=Me.nextSibling;return e.insert(g,e.createComponent(n.Show,{get when(){return!U()},get children(){return gr()}}),c),e.insert(g,e.createComponent(n.Show,{get when(){return q()},children:C=>(()=>{var te=yt(),A=te.firstChild;return e.insert(A,C),te})()}),c),j.$$input=C=>$(C.currentTarget.value),ee.$$input=C=>y(C.currentTarget.value),e.insert(xe,()=>`Provider ID: ${X()||"(enter a name)"}`),e.insert(g,e.createComponent(n.Show,{get when(){return ge().length>0},get children(){var C=ur(),te=C.firstChild,A=te.nextSibling;return e.insert(A,e.createComponent(n.For,{get each(){return ge()},children:ce=>(()=>{var ne=fr();return ne.$$click=()=>{J(ce),I(null)},e.insert(ne,ce),e.effect(()=>e.setAttribute(ne,"aria-pressed",M()===ce)),ne})()})),C}}),ie),ye.$$input=C=>{J(C.currentTarget.value),I(null)},e.insert(Me,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",get busy(){return F()},get disabled(){return!U()||!M().trim()},onClick:()=>{h()},children:"Check WSL agy"})),e.insert(g,e.createComponent(n.Show,{get when(){return K()},children:C=>e.createComponent(n.Show,{get when(){return C().installed},get fallback(){return(()=>{var te=mr(),A=te.firstChild,ce=A.firstChild,ne=A.nextSibling,$e=ne.firstChild;return e.insert(ce,()=>C().error||"agy not found in this WSL2 distro. Install and sign in first:"),e.insert($e,fe),e.insert(ne,e.createComponent(r.ui.Button,{size:"small",variant:"ghost",onClick:()=>{z()},get children(){return _()?"Copied":"Copy"}}),null),te})()},get children(){var te=yr(),A=te.firstChild;return e.insert(A,()=>`Found agy in WSL2: ${C().resolvedPath}`),te}})}),se),e.insert(g,e.createComponent(r.ui.Switch,{label:"Select in current composer",description:"Switch the active session's model selector to this profile after creating it.",get checked(){return E()},onChange:O}),se),e.insert(se,e.createComponent(r.ui.Button,{size:"small",variant:"ghost",onClick:()=>s.close(),children:"Cancel"}),null),e.insert(se,e.createComponent(r.ui.Button,{size:"small",variant:"contrast",get busy(){return V()},get disabled(){return!U()||!l().trim()||!M().trim()},onClick:()=>{de()},children:"Add profile"}),null),e.effect(()=>e.setAttribute(ee,"placeholder",X()||"antigravity-acp-2")),e.effect(()=>j.value=l()),e.effect(()=>ee.value=x()),e.effect(()=>ye.value=M()),g}})})};function gt(t){return(()=>{var a=br(),s=a.firstChild;return e.insert(a,e.createComponent(n.Show,{get when(){return t.busy},get children(){return e.createComponent(r.ui.Loader,{size:"small"})}}),s),s.$$click=()=>t.onToggle(),e.effect(i=>{var l=t.checked,$=t.labelledBy,x=t.describedBy,y=t.busy||t.disabled;return l!==i.e&&e.setAttribute(s,"aria-checked",i.e=l),$!==i.t&&e.setAttribute(s,"aria-labelledby",i.t=$),x!==i.a&&e.setAttribute(s,"aria-describedby",i.a=x),y!==i.o&&(s.disabled=i.o=y),i},{e:void 0,t:void 0,a:void 0,o:void 0}),a})()}const kt=()=>{const t=Pe();rt(t?.directory),v(a=>{const[s,i]=n.createSignal(null),[l,$]=n.createSignal(null),[x,y]=n.createSignal(void 0),[M,J]=n.createSignal(null),[E,O]=n.createSignal(null),F=n.createUniqueId(),W=`${F}-tools`,K=`${F}-tools-hint`,I=`${F}-mode`,V=`${F}-mode-hint`,Y=`${F}-remember`,q=`${F}-remember-hint`,[N,_]=n.createSignal(!1),Z=async()=>{if(!(N()||r.signal.aborted)){J(null),_(!0);try{const h=await f().getDefaults({},D(t?.directory));if(r.signal.aborted)return;y(h),xt(h)}catch(h){r.signal.aborted||J(me(h))}finally{_(!1)}}};Z();const X=async(h,z)=>{const de=x();if(!(E()!==null||!de||de[h]===z)){J(null),O(()=>h);try{const g=await f().setDefaults({[h]:z},D(t?.directory));if(r.signal.aborted)return;y(g),xt(g);const c=Pe();c?.sessionID&&Ae(c.sessionID,Ke(),c.directory,!0)}catch(g){r.signal.aborted||J(me(g))}finally{O(null)}}},fe=async h=>{if(!s()){$(null),i(h.id);try{const z=await f().removeProfile({profileId:h.id},D(t?.directory));Q(z.profiles),Vt(h.id),r.toast.show({title:`Removed ${h.name}`,variant:"success"})}catch(z){$(me(z))}finally{i(null)}}};return e.createComponent(r.ui.Dialog,{title:"Manage Antigravity Profiles",description:"Switch between or manage isolated Antigravity ACP profiles.",size:"normal",get children(){var h=vr(),z=h.firstChild,de=z.nextSibling;de.firstChild;var g=de.nextSibling;return e.insert(h,e.createComponent(n.Show,{get when(){return l()},children:c=>(()=>{var k=yt(),j=k.firstChild;return e.insert(j,c),k})()}),z),e.insert(z,e.createComponent(n.For,{get each(){return S()},children:c=>(()=>{var k=hr(),j=k.firstChild,B=j.firstChild,ae=B.firstChild,ee=ae.nextSibling,xe=B.nextSibling,ie=j.nextSibling;return e.insert(ae,()=>c.name),e.insert(ee,(()=>{var ve=e.memo(()=>c.runnerType==="wsl");return()=>ve()?`WSL2 · ${c.distro}`:"Native"})()),e.insert(xe,()=>`${c.id} · ${c.modelCount} models`),e.insert(ie,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",onClick:()=>{St(c.id),a.close()},children:"Use"}),null),e.insert(ie,e.createComponent(n.Show,{get when(){return c.removable},get children(){return e.createComponent(r.ui.Button,{size:"small",variant:"ghost",get busy(){return s()===c.id},onClick:()=>{fe(c)},children:"Remove"})}}),null),k})()})),e.insert(de,e.createComponent(n.Show,{get when(){return M()},children:c=>(()=>{var k=yt(),j=k.firstChild;return e.insert(j,c),e.insert(k,e.createComponent(n.Show,{get when(){return!x()},get children(){return e.createComponent(r.ui.Button,{size:"small",variant:"neutral",get busy(){return N()},onClick:()=>{Z()},children:"Retry"})}}),null),k})()}),null),e.insert(de,e.createComponent(n.Show,{get when(){return x()},get fallback(){return e.createComponent(n.Show,{get when(){return!M()},get children(){return e.createComponent(r.ui.Loader,{size:"small"})}})},children:c=>[(()=>{var k=wr(),j=k.firstChild,B=j.nextSibling,ae=B.firstChild,ee=ae.firstChild,xe=ee.nextSibling,ie=B.nextSibling,ve=ie.firstChild,ye=ve.nextSibling,Me=ye.nextSibling;return e.setAttribute(ee,"id",W),e.setAttribute(xe,"id",K),e.insert(B,e.createComponent(gt,{get checked(){return c().codeModeEnabled},get busy(){return E()==="codeModeEnabled"},get disabled(){return E()!==null},labelledBy:W,describedBy:K,onToggle:()=>{X("codeModeEnabled",!c().codeModeEnabled)}}),null),e.setAttribute(ve,"id",I),e.setAttribute(ye,"aria-labelledby",I),e.insert(ye,e.createComponent(n.For,{each:Xe,children:se=>(()=>{var C=Ut(),te=C.firstChild;return C.$$click=()=>{X("mode",se.id)},e.setAttribute(C,"aria-describedby",V),e.insert(te,()=>se.label),e.insert(C,e.createComponent(n.Show,{get when(){return c().mode===se.id},get children(){var A=Rt();return e.insert(A,e.createComponent(r.ui.Icon,{name:"check-small",size:"small"})),A}}),null),e.effect(A=>{var ce=c().mode===se.id,ne=se.detail,$e=E()!==null;return ce!==A.e&&e.setAttribute(C,"aria-pressed",A.e=ce),ne!==A.t&&e.setAttribute(C,"title",A.t=ne),$e!==A.a&&(C.disabled=A.a=$e),A},{e:void 0,t:void 0,a:void 0}),C})()})),e.setAttribute(Me,"id",V),k})(),(()=>{var k=xr(),j=k.firstChild,B=j.firstChild,ae=B.nextSibling;return e.setAttribute(B,"id",Y),e.setAttribute(ae,"id",q),e.insert(k,e.createComponent(gt,{get checked(){return c().rememberLast},get busy(){return E()==="rememberLast"},get disabled(){return E()!==null},labelledBy:Y,describedBy:q,onToggle:()=>{X("rememberLast",!c().rememberLast)}}),null),k})()]}),null),e.insert(g,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",onClick:()=>{a.close(),ct()},children:"+ Add profile"}),null),e.insert(g,e.createComponent(r.ui.Button,{size:"small",variant:"contrast",onClick:()=>a.close(),children:"Done"}),null),h}})})};function Xt(t){const a=n.createUniqueId(),[s,i]=n.createSignal(null),[l,$]=n.createSignal(!1),[x,y]=n.createSignal(!1),[M,J]=n.createSignal(void 0),[E,O]=n.createSignal(!1),[F,W]=n.createSignal(null),[K,I]=n.createSignal(Date.now()),V=()=>t.session.id,Y=()=>t.session.directory,q=()=>{const o=t.screen.composer.model()?.providerID;return m(o)?o:we},N=()=>S().find(o=>o.id===q()),_=()=>ke(w(V(),q()))[0](),Z=n.createMemo(()=>{const o=He(w(V(),q()))[0]()?.items??[];return new Map(o.map(d=>[d.id,d]))}),X=()=>[...Z().keys()],fe=n.createMemo(()=>Z().size>0),[h,z]=n.createSignal(!1),de=n.createMemo(()=>fe()&&h()),[g,c]=n.createSignal(Date.now());n.createEffect(()=>{if(!de())return;c(Date.now());const o=setInterval(()=>c(Date.now()),1e3);n.onCleanup(()=>clearInterval(o))});let k;const j=async(o=!1)=>{const d=q();if(!(E()&&k===d)){k=d,O(!0);try{const b=await f().getUsage({force:o,profileId:d},D(Y()));if(!r.signal.aborted){if(ot(d,b),q()!==d)return;J(b),I(Date.now())}}catch(b){!r.signal.aborted&&q()===d&&J({fetchedAt:Date.now(),groups:[],error:me(b)})}finally{k===d&&(k=void 0,O(!1))}}};n.createEffect(()=>{const o=V(),d=q(),b=Y();n.untrack(()=>{Ae(o,d,b,!0),j(!1),ht(o,d,b)})}),n.createEffect(()=>{const o=_()?.cooldownUntil;if(!o||o<=Date.now())return;I(Date.now());const d=setInterval(()=>{const b=Date.now();I(b),b>=o&&clearInterval(d)},1e3);n.onCleanup(()=>clearInterval(d))});const B=()=>_()?.mode??_e().mode,ae=()=>_()?.codeModeEnabled??_e().codeModeEnabled,ee=()=>V().length>0&&_()===void 0,xe=()=>Xe.find(o=>o.id===B())??Xe[0],ie=()=>{const o=_()?.cooldownUntil;if(!o)return 0;const d=o-K();return d>0?Math.ceil(d/1e3):0},ve=()=>{const o=_();return o?.busy||o?.starting?"busy":ie()>0?"cooldown":o?.lastError?"error":o?.connected?"connected":"idle"},ye=()=>{const o=_();if(o?.busy)return"Running";if(o?.starting)return"Starting...";const d=ie();return d>0?`Cooldown · ${d}s`:o?.lastError?"Error":o?.connected?"Connected":"Standby"},Me=()=>{const o=F();if(o)return{tone:"danger",text:o};const d=ie(),b=_();if(d>0)return{tone:"warning",text:`Circuit breaker paused requests for ${d}s after upstream API error${b?.lastError?`: ${b.lastError}`:"."}`};if(b?.lastError)return{tone:"danger",text:b.lastError}},se=()=>{const o=_();return o?o.codeModeEnabled?o.relayedToolCount>0?`OpenCode tools (${o.relayedToolCount})`:"OpenCode tools":"OpenCode tools off":_e().codeModeEnabled?"OpenCode tools":"OpenCode tools off"},C=async o=>{if(s()!==null||ee()||B()===o)return;const d=V(),b=q(),oe=Y();W(null),i(o);const Re=je(w(d,b));try{const ue=await f().setMode({sessionID:d,profileId:b,mode:o},D(oe));Be(d,b,ue,Re),_e().rememberLast&&nt(oe)}catch(ue){W(me(ue))}finally{i(null)}},te=async o=>{if(l()||ee()||ae()===o)return;const d=V(),b=q(),oe=Y();W(null),$(!0);const Re=je(w(d,b));try{const ue=await f().setCodeMode({sessionID:d,profileId:b,codeModeEnabled:o},D(oe));Be(d,b,ue,Re),_e().rememberLast&&nt(oe),r.toast.show({title:o?"OpenCode tools on":"OpenCode tools off",description:o?"OpenCode subagents, execute, web tools and MCP are relayed to agy. This chat continues in a fresh agy session with a text handoff of the conversation.":"agy keeps only its own tools (questions still work). This chat continues in a fresh agy session with a text handoff of the conversation.",variant:"success"})}catch(ue){W(me(ue))}finally{$(!1)}},A=async()=>{if(x())return;const o=V(),d=q(),b=Y();W(null),y(!0);try{const oe=await f().reloadModels({profileId:d},D(b));Ae(o,d,b,!0),r.toast.show({title:"Antigravity models refreshed",description:`${oe.modelCount} models available`,variant:"success"})}catch(oe){W(me(oe))}finally{y(!1)}},ce=`${a}-mode`,ne=`${a}-mode-hint`,$e=`${a}-bridge`,_t=`${a}-bridge-hint`;return(()=>{var o=Sr(),d=o.firstChild,b=d.firstChild,oe=b.firstChild,Re=oe.nextSibling,ue=b.nextSibling,At=ue.firstChild,Ve=d.nextSibling,Pt=Ve.firstChild,er=Pt.firstChild,ut=Pt.nextSibling,Mt=ut.nextSibling,Dt=Ve.nextSibling,It=Dt.firstChild,tr=It.firstChild,pt=tr.firstChild,rr=pt.nextSibling,zt=Dt.nextSibling,Et=zt.firstChild,ar=Et.firstChild,Ye=ar.nextSibling,nr=Ye.firstChild,ir=Et.nextSibling,qt=zt.nextSibling,Lt=qt.nextSibling;return e.insert(Re,(()=>{var u=e.memo(()=>N()?.runnerType==="wsl");return()=>u()?`${N().name} · ${ye()}`:ye()})()),e.insert(ue,e.createComponent(n.Show,{get when(){return N()?.runnerType==="wsl"},get children(){var u=$r();return e.insert(u,()=>`WSL2 · ${N().distro}`),u}}),At),e.insert(At,se),e.insert(o,e.createComponent(n.Show,{get when(){return Me()},children:u=>(()=>{var P=kr(),G=P.firstChild,re=G.nextSibling;return e.insert(G,e.createComponent(r.ui.Icon,{get name(){return u().tone==="warning"?"warning":"circle-exclamation"},size:"small"})),e.insert(re,()=>u().text),e.effect(L=>{var T=u().tone,H=u().text;return T!==L.e&&e.setAttribute(P,"data-tone",L.e=T),H!==L.t&&e.setAttribute(P,"title",L.t=H),L},{e:void 0,t:void 0}),P})()}),Ve),e.insert(o,e.createComponent(n.Show,{get when(){return fe()},get children(){var u=Cr(),P=u.firstChild,G=P.firstChild,re=G.firstChild,L=G.nextSibling,T=L.firstChild;return e.setAttribute(u,"aria-labelledby",`${a}-running`),P.$$click=()=>z(!h()),e.setAttribute(G,"id",`${a}-running`),e.insert(L,()=>Z().size,T),e.insert(L,()=>Z().size===1?"agent":"agents",null),e.insert(u,e.createComponent(n.Show,{get when(){return h()},get children(){return e.createComponent(n.For,{get each(){return X()},children:H=>{const R=()=>Z().get(H);return(()=>{var pe=_r(),De=pe.firstChild,Ie=De.nextSibling;return e.insert(De,()=>R()?.label),e.insert(Ie,()=>cr(g()-(R()?.startedAt??g())),null),e.insert(Ie,(()=>{var Ce=e.memo(()=>(R()?.toolCount??0)>0);return()=>Ce()?` · ~${R()?.toolCount} ${R()?.toolCount===1?"tool":"tools"}`:""})(),null),e.insert(pe,e.createComponent(n.Show,{get when(){return R()?.lastAction},children:Ce=>(()=>{var Ue=Ar();return e.insert(Ue,Ce),e.effect(()=>e.setAttribute(Ue,"title",Ce())),Ue})()}),null),e.effect(()=>e.setAttribute(De,"title",R()?.description||R()?.label)),pe})()}})}}),null),e.effect(H=>{var R=h(),pe=h();return R!==H.e&&e.setAttribute(P,"aria-expanded",H.e=R),pe!==H.t&&e.setAttribute(re,"data-open",H.t=pe),H},{e:void 0,t:void 0}),u}}),Ve),e.setAttribute(er,"id",ce),e.setAttribute(ut,"aria-labelledby",ce),e.insert(ut,e.createComponent(n.For,{each:Xe,children:u=>{const P=()=>B()===u.id,G=()=>s()===u.id;return(()=>{var re=Ut(),L=re.firstChild;return re.$$click=()=>{C(u.id)},e.setAttribute(re,"aria-describedby",ne),e.insert(L,()=>u.label),e.insert(re,e.createComponent(n.Show,{get when(){return!G()},get fallback(){return e.createComponent(r.ui.Loader,{size:"small"})},get children(){return e.createComponent(n.Show,{get when(){return P()},get children(){var T=Rt();return e.insert(T,e.createComponent(r.ui.Icon,{name:"check-small",size:"small"})),T}})}}),null),e.effect(T=>{var H=P(),R=s()!==null||ee();return H!==T.e&&e.setAttribute(re,"aria-pressed",T.e=H),R!==T.t&&(re.disabled=T.t=R),T},{e:void 0,t:void 0}),re})()}})),e.setAttribute(Mt,"id",ne),e.insert(Mt,()=>xe().detail),e.setAttribute(pt,"id",$e),e.insert(pt,(()=>{var u=e.memo(()=>!!(ae()&&(_()?.relayedToolCount??0)>0));return()=>u()?`OpenCode tools (${_().relayedToolCount})`:"OpenCode tools"})()),e.setAttribute(rr,"id",_t),e.insert(It,e.createComponent(gt,{get checked(){return ae()},get busy(){return l()},get disabled(){return ee()},labelledBy:$e,describedBy:_t,onToggle:()=>{te(!ae())}}),null),Ye.$$click=()=>{j(!0)},e.insert(Ye,e.createComponent(n.Show,{get when(){return E()},get fallback(){return e.createComponent(r.ui.Icon,{name:"refresh",size:"small"})},get children(){return e.createComponent(r.ui.Loader,{size:"small"})}}),nr),e.insert(ir,e.createComponent(n.Show,{get when(){return M()},get fallback(){return(()=>{var u=Ft();return e.insert(u,()=>E()?"Loading quota...":"Click Refresh to load quota."),u})()},children:u=>e.createComponent(n.Show,{get when(){return e.memo(()=>!u().error)()&&u().groups.length>0},get fallback(){return(()=>{var P=Ft();return e.insert(P,()=>u().error??"No quota data available."),P})()},get children(){return e.createComponent(n.For,{get each(){return u().groups},children:P=>(()=>{var G=Pr(),re=G.firstChild;return e.insert(re,()=>P.name),e.insert(G,e.createComponent(n.For,{get each(){return P.buckets},children:L=>{const T=mt(L),H=Er(T),R=()=>Jt(L.resetTime,K());return(()=>{var pe=Mr(),De=pe.firstChild,Ie=De.firstChild,Ce=Ie.firstChild,Ue=Ie.nextSibling,sr=De.nextSibling,Tt=sr.firstChild;return e.insert(Ie,()=>Qt(L.window,L.name),Ce),e.insert(Ce,`${T}% used`),e.insert(Ue,R),e.setAttribute(Tt,"data-tone",H),e.setStyleProperty(Tt,"width",`${T}%`),e.effect(()=>e.setAttribute(pe,"title",L.description)),pe})()}}),null),e.effect(()=>e.setAttribute(re,"title",P.description)),G})()})}})})),e.insert(qt,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",icon:"refresh",get busy(){return x()},class:"agy-action-btn",onClick:()=>{A()},get children(){return`Models (${_()?.modelCount??9})`}})),e.insert(Lt,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",icon:"plus",onClick:()=>ct(),children:"Add profile"}),null),e.insert(Lt,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",onClick:()=>kt(),children:"Manage"}),null),e.effect(u=>{var P=ve(),G=E();return P!==u.e&&e.setAttribute(oe,"data-state",u.e=P),G!==u.t&&(Ye.disabled=u.t=G),u},{e:void 0,t:void 0}),o})()}return r.add(he.ComposerPill,{id:"controls",order:1e3,show(t){const a=t.screen.composer.model();if(!m(a?.providerID))return;const s=a.providerID,i=t.session.id,l=t.session.directory,$=w(i,s),[x]=n.untrack(()=>ke($));Yt(i,s,l),n.untrack(()=>Zt(i,s,l));const y=x(),M=y?.mode??_e().mode,J=!!(y?.cooldownUntil&&y.cooldownUntil>Date.now());y?.starting&&n.untrack(()=>dt(i,s,l));const[E]=n.untrack(()=>He($));i&&!vt.has($)&&n.untrack(()=>{ht(i,s,l)});const O=E()?.items.length??0,F=O?`${O} ${O===1?"agent":"agents"} · ${Nt[M]}`:Nt[M],W=r.icons;let K,I="Standby";y?.busy?(K="success",I="Running"):y?.starting?I="Starting...":J?(K="warning",I="Cooldown"):y?.lastError?(K="danger",I="Error"):y?.connected&&(K="success",I="Connected");const Y=`${S().find(z=>z.id===s)?.name??"Antigravity ACP"} - ${I}${O?` · ${O} ${O===1?"agent":"agents"}`:""}`;st.has(s)||(st.add(s),n.untrack(()=>Kt(s,l)));const[q]=n.untrack(()=>Ct(s)),N=q(),_=N?zr(N.groups,a?.modelID):void 0,Z=_?_.buckets:(N?.groups??[]).flatMap(z=>z.buckets);if(Z.length===0)return{icon:O?W.activity0:"brain",label:F,title:Y,tone:K};const X=Math.max(...Z.map(mt)),fe=Math.min(100,Math.max(0,Math.round(X/et)*et)),h=X>=90?"danger":X>=75?"warning":void 0;return{icon:W[`${O?"activity":"quota"}${fe}`]??"brain",label:X>=75?`${X}% · ${F}`:F,title:`${Y}${_?` (${_.name})`:""}`,tone:h??K}},menu:t=>Xt(t)}),r.add(he.Command,()=>({id:"add-profile",title:"Antigravity ACP: Add Profile",description:"Add a second isolated Antigravity account via WSL2 (Windows)",keywords:"antigravity agy profile wsl account add new setup",section:"model",slash:{name:"agy-add-profile",arguments:!0},run:t=>{ct(typeof t=="string"?t:void 0)}})),r.add(he.Command,()=>({id:"profiles",title:"Antigravity ACP: Manage Profiles",description:"View, switch, or remove Antigravity ACP profiles",keywords:"antigravity agy profiles accounts manage wsl remove",section:"model",slash:{name:"agy-profiles"},run:()=>{kt()}})),r.add(he.Command,()=>({id:"reset",title:"Antigravity ACP: Reset Session",section:"session",slash:{name:"agy-reset"},run:async()=>{const t=Pe();if(!t)return;const a=Ke(),s=je(w(t.sessionID,a)),i=await f().resetSession({sessionID:t.sessionID,profileId:a},D(t.directory));Be(t.sessionID,a,i,s),r.toast.show({title:"Antigravity ACP session reset",variant:"success"})}})),r.add(he.Command,()=>({id:"reload",title:"Antigravity ACP: Reload Models",section:"model",slash:{name:"agy-reload"},run:async()=>{const t=Pe(),a=Ke(),s=await f().reloadModels({profileId:a},D(t?.directory));t&&Ae(t.sessionID,a,t.directory,!0),r.toast.show({title:"Antigravity models refreshed",description:`${s.modelCount} models available`,variant:"success"})}})),r.add(he.Command,()=>({id:"usage",title:"Antigravity ACP: Show Quota & Resets",section:"session",slash:{name:"agy-usage"},run:async()=>{const t=Pe(),a=Ke(),s=await f().getUsage({force:!0,profileId:a},D(t?.directory));r.toast.show({title:s.error?"Antigravity quota error":"Antigravity Quota & Resets",description:qr(s,Date.now()),variant:s.error?"error":"default",duration:1e4})}})),()=>{Se.clear(),We.clear(),ze.clear(),Ee.clear(),qe.clear(),Ne.clear(),Ge.clear(),Oe.clear();for(const t of Le.values())clearTimeout(t);Le.clear(),Te.clear()}}});e.delegateEvents(["input","click"]);exports.default=Tr;
