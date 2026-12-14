"use strict";Object.defineProperties(exports,{__esModule:{value:!0},[Symbol.toStringTag]:{value:"Module"}});const e=require("solid-js/web"),n=require("solid-js"),xe=require("@opencode/plugin/gui"),cr=require("@opencode/plugin/rpc");function gr(r){const p=(()=>Date.now()),V=new Set,F=new Map,oe=new Map,ge=m=>!!m&&(m.starting||m.warmed||m.connected),ve=m=>{const v=Math.min((oe.get(m)?.ms??3e4)*2,9e5);oe.set(m,{until:p()+v,ms:v}),F.delete(m)};return{shouldRequest(m,v){if(V.has(m)||v?.starting||v?.connected)return!1;const _e=p();return v?.warmed&&(F.get(m)??0)>_e||(oe.get(m)?.until??0)>_e?!1:(V.add(m),!0)},reply(m,v){if(V.delete(m),!ge(v))return ve(m);oe.delete(m),F.set(m,p()+3e5)},fail(m){V.delete(m),ve(m)},update(m,v){ge(v)||F.delete(m)},clear(){V.clear(),F.clear(),oe.clear()}}}const Vt=["auto","accept-edits","default","plan"],Bt={type:"object",properties:{codeModeEnabled:{type:"boolean"},mode:{type:"string",enum:Vt},rememberLast:{type:"boolean"}},required:["codeModeEnabled","mode","rememberLast"],additionalProperties:!1},yt={type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"}},required:["sessionID"],additionalProperties:!1},Ut={type:"array",items:{type:"object",properties:{id:{type:"string"},kind:{type:"string",enum:["subagent","command"]},label:{type:"string"},description:{type:"string"},startedAt:{type:"number"},toolCount:{type:"integer",minimum:0},lastAction:{type:"string"}},required:["id","kind","label","description","startedAt","toolCount"],additionalProperties:!1}},We={type:"object",properties:{sessionID:{type:"string"},mode:{type:"string",enum:["auto","accept-edits","default","plan"]},codeModeEnabled:{type:"boolean"},starting:{type:"boolean"},acpSessionId:{anyOf:[{type:"string"},{type:"null"}]},connected:{type:"boolean"},warmed:{type:"boolean"},busy:{type:"boolean"},modelCount:{type:"number"},relayedToolCount:{type:"number"},lastError:{anyOf:[{type:"string"},{type:"null"}]},cooldownUntil:{anyOf:[{type:"number"},{type:"null"}]},stoppedCommands:{type:"array",items:{type:"string"}}},required:["sessionID","mode","codeModeEnabled","starting","acpSessionId","connected","warmed","busy","modelCount","relayedToolCount","lastError","cooldownUntil"],additionalProperties:!1},Xe={type:"object",properties:{id:{type:"string"},name:{type:"string"},runnerType:{type:"string",enum:["native","wsl"]},distro:{anyOf:[{type:"string"},{type:"null"}]},binaryPath:{anyOf:[{type:"string"},{type:"null"}]},source:{type:"string",enum:["builtin","option","registry"]},removable:{type:"boolean"},modelCount:{type:"number"}},required:["id","name","runnerType","distro","binaryPath","source","removable","modelCount"],additionalProperties:!1},Ft={type:"object",properties:{fetchedAt:{type:"number"},groups:{type:"array",items:{type:"object",properties:{name:{type:"string"},description:{type:"string"},buckets:{type:"array",items:{type:"object",properties:{id:{type:"string"},name:{type:"string"},window:{type:"string"},remainingFraction:{type:"number"},resetTime:{anyOf:[{type:"string"},{type:"null"}]},description:{type:"string"}},required:["id","name","window","remainingFraction","resetTime","description"],additionalProperties:!1}}},required:["name","description","buckets"],additionalProperties:!1}},error:{anyOf:[{type:"string"},{type:"null"}]}},required:["fetchedAt","groups","error"],additionalProperties:!1},ur=cr.Rpc.define({id:"antigravity-acp",methods:{getState:{input:yt,output:We},setMode:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"},mode:{type:"string",enum:["auto","accept-edits","default","plan"]}},required:["sessionID","mode"],additionalProperties:!1},output:We},setCodeMode:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"},codeModeEnabled:{type:"boolean"}},required:["sessionID","codeModeEnabled"],additionalProperties:!1},output:We},resetSession:{input:yt,output:We},warmSession:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"}},additionalProperties:!1},output:We},reloadModels:{input:{type:"object",properties:{profileId:{type:"string"}},additionalProperties:!1},output:{type:"object",properties:{modelCount:{type:"number"}},required:["modelCount"],additionalProperties:!1}},getUsage:{input:{type:"object",properties:{force:{type:"boolean"},profileId:{type:"string"}},additionalProperties:!1},output:Ft},stopCommand:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"},id:{type:"string"}},required:["sessionID","profileId","id"],additionalProperties:!1},output:{type:"object",properties:{asked:{type:"boolean"}},required:["asked"],additionalProperties:!1}},getActivity:{input:{...yt,required:["sessionID","profileId"]},output:{type:"object",properties:{items:Ut},required:["items"],additionalProperties:!1}},listProfiles:{input:{type:"object",properties:{},additionalProperties:!1},output:{type:"object",properties:{profiles:{type:"array",items:Xe},platform:{type:"string"},wslSupported:{type:"boolean"},wslDistros:{type:"array",items:{type:"string"}}},required:["profiles","platform","wslSupported","wslDistros"],additionalProperties:!1}},checkWslDistro:{input:{type:"object",properties:{distro:{type:"string"},binaryPath:{type:"string"}},required:["distro"],additionalProperties:!1},output:{type:"object",properties:{installed:{type:"boolean"},resolvedPath:{anyOf:[{type:"string"},{type:"null"}]},error:{anyOf:[{type:"string"},{type:"null"}]}},required:["installed","resolvedPath","error"],additionalProperties:!1}},addProfile:{input:{type:"object",properties:{name:{type:"string"},id:{type:"string"},distro:{type:"string"},binaryPath:{type:"string"}},required:["name","distro"],additionalProperties:!1},output:{type:"object",properties:{profile:Xe,profiles:{type:"array",items:Xe},agyInstalled:{type:"boolean"},agyPath:{anyOf:[{type:"string"},{type:"null"}]},warning:{anyOf:[{type:"string"},{type:"null"}]}},required:["profile","profiles","agyInstalled","agyPath","warning"],additionalProperties:!1}},getDefaults:{input:{type:"object",properties:{},additionalProperties:!1},output:Bt},setDefaults:{input:{type:"object",properties:{codeModeEnabled:{type:"boolean"},mode:{type:"string",enum:Vt},rememberLast:{type:"boolean"}},additionalProperties:!1},output:Bt},removeProfile:{input:{type:"object",properties:{profileId:{type:"string"}},required:["profileId"],additionalProperties:!1},output:{type:"object",properties:{removedId:{type:"string"},profiles:{type:"array",items:Xe}},required:["removedId","profiles"],additionalProperties:!1}}},events:{activityChanged:{schema:{type:"object",properties:{profileId:{type:"string"},sessionID:{type:"string"},items:Ut},required:["profileId","sessionID","items"],additionalProperties:!1}},usageChanged:{schema:{type:"object",properties:{profileId:{type:"string"},usage:Ft},required:["profileId","usage"],additionalProperties:!1}}}});function pr(r){const p=Math.max(0,Math.floor(r/1e3)),b=Math.floor(p/60);return b?`${b}m ${p%60}s`:`${p}s`}function Wt(r){if(!r?.length)return"";const p=r.slice(0,3).map(c=>c.length>80?`${c.slice(0,79)}…`:c).join(", "),b=r.length>3?` and ${r.length-3} more`:"";return`Stopped ${r.length===1?"the command":`${r.length} commands`} Antigravity was running: ${p}${b}.`}var fr=e.template("<div role=alert class=agy-alert data-tone=warning><span class=agy-alert-body>Adding a WSL2 Antigravity profile is currently supported on Windows only."),yr=e.template("<div class=agy-sec><span class=agy-sec-title>Detected WSL2 distributions</span><div class=agy-distro-chips>"),mr=e.template('<div class=agy-dialog-body><label class=agy-field><span class=agy-field-label>Display name</span><input type=text class=agy-input placeholder="Antigravity 2 (WSL)"></label><label class=agy-field><span class=agy-field-label>Profile ID</span><input type=text class=agy-input><span class=agy-field-hint></span></label><label class=agy-field><span class=agy-field-label>WSL2 distribution</span><input type=text class=agy-input placeholder=Ubuntu></label><div class=agy-actions-row></div><div class=agy-dialog-footer>'),mt=e.template("<div role=alert class=agy-alert data-tone=danger><span class=agy-alert-body>"),br=e.template("<button type=button class=agy-distro-chip>"),hr=e.template('<div class=agy-alert data-tone=warning style="background:rgba(74, 222, 128, 0.12);border-color:rgba(74, 222, 128, 0.3);color:#86efac"><span class=agy-alert-body>'),vr=e.template("<div class=agy-sec><div role=alert class=agy-alert data-tone=warning><span class=agy-alert-body></span></div><div class=agy-cmd-box><span>"),wr=e.template("<span class=agy-switch-wrap><button type=button role=switch class=agy-switch><span class=agy-switch-thumb aria-hidden=true>"),xr=e.template("<div class=agy-dialog-body><div class=agy-profile-list></div><div class=agy-settings><span class=agy-settings-title>Settings</span></div><div class=agy-dialog-footer>"),$r=e.template("<div class=agy-profile-row><div class=agy-profile-meta><div class=agy-profile-title><span></span><span class=agy-chip></span></div><span class=agy-profile-sub></span></div><div class=agy-profile-actions>"),Cr=e.template(`<div class=agy-settings-group><div class=agy-settings-group-head><span class=agy-sec-title>Defaults for new chats</span><span class=agy-hint>All profiles. Existing chats keep their own settings.</span></div><div class=agy-switch-row><div class=agy-switch-text><span class=agy-switch-label>OpenCode tools</span><span class=agy-hint>The model also gets OpenCode's own tools, relayed over the plugin's local MCP relay: OpenCode subagents on any model, execute, OpenCode's web tools, and your MCP servers. File and shell tools are not relayed: agy keeps using its own. Questions work either way (agy's question form is shown through OpenCode). The tool list is added to the context once per chat (about 2,000 tokens with the usual tools, then read from cache). Switching it mid-chat makes agy rebuild the conversation (a fresh session with a text handoff, a full-price context rebuild), so pick it before you start.</span></div></div><div class=agy-sec><span class=agy-switch-label>Approval mode</span><div role=group class="agy-mode-grid agy-mode-grid-4"></div><p class=agy-hint>Ask and Accept edits stop unattended subagents at a permission prompt.`),Sr=e.template("<div class=agy-switch-row><div class=agy-switch-text><span class=agy-switch-label>Remember my last choice</span><span class=agy-hint>When on, what you pick in the chat popover (OpenCode tools, approval mode) becomes the default for the next new chat. When off, new chats always use the defaults above."),Nt=e.template("<span class=agy-check-icon aria-hidden=true>"),Gt=e.template("<button type=button class=agy-seg-btn><span>"),kr=e.template("<span class=agy-chip>"),_r=e.template('<section class=agy-sec><button type=button class="agy-sec-head agy-sec-toggle"><span class=agy-sec-title><span class=agy-caret aria-hidden=true>▸</span> Running now</span><span class=agy-sec-title> '),Ar=e.template('<span class="agy-hint agy-hint-warn"role=note>'),Pr=e.template("<div class=agy-pop><div class=agy-status><div class=agy-status-main><span class=agy-dot aria-hidden=true></span><span class=agy-status-text></span></div><div class=agy-meta-chips><span class=agy-chip></span></div></div><div class=agy-sec><div class=agy-sec-head><span class=agy-sec-title>Approval mode</span></div><div role=group class=agy-mode-grid></div><p class=agy-hint></p></div><div class=agy-sec><div class=agy-switch-row><div class=agy-switch-text><span class=agy-switch-label></span><span class=agy-hint>Subagents, execute, MCP</span></div></div></div><div class=agy-sec><div class=agy-sec-head><span class=agy-sec-title>Quota &amp; resets</span><button type=button class=agy-usage-refresh><span>Refresh</span></button></div><div class=agy-usage-card></div></div><div class=agy-actions></div><div class=agy-actions-row>"),Mr=e.template("<div role=alert class=agy-alert><span class=agy-alert-icon aria-hidden=true></span><span class=agy-alert-body>"),Dr=e.template('<button type=button class="agy-usage-refresh agy-activity-stop"title="Ask Antigravity to stop this command (not guaranteed); its other commands keep running">Stop'),Ir=e.template("<div class=agy-activity-row><span class=agy-activity-label></span><span class=agy-activity-stats>"),zr=e.template("<span class=agy-activity-action>"),Ht=e.template("<p class=agy-hint>"),Er=e.template("<div class=agy-usage-group><span class=agy-usage-group-title>"),qr=e.template("<div class=agy-usage-bucket><div class=agy-usage-row><span class=agy-usage-label><span class=agy-usage-pct></span></span><span class=agy-usage-reset></span></div><div class=agy-usage-track><div class=agy-usage-fill>");const $e="antigravity-acp",Qt=1e4,Jt={auto:"Auto","accept-edits":"Accept edits",default:"Ask",plan:"Plan"},et=[{id:"auto",label:"Auto",detail:"Approves edits and shell commands automatically."},{id:"accept-edits",label:"Accept edits",detail:"Approves file edits; prompts before shell commands."},{id:"default",label:"Ask",detail:"Prompts before file edits and shell commands."},{id:"plan",label:"Plan",detail:"Creates a plan before executing changes."}];function be(r){if(r instanceof Error)return r.message;if(typeof r=="string")return r;if(r&&typeof r=="object"&&typeof r.message=="string")return r.message;try{const p=JSON.stringify(r);return p===void 0?String(r):p}catch{return String(r)}}function Tr(r){const p=r.trim().toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").replace(/-{2,}/g,"-");return p?p===$e||p.startsWith(`${$e}-`)?p.slice(0,48).replace(/-+$/,""):`${$e}-${p}`.slice(0,48).replace(/-+$/,""):""}function Yt(r,p){return r==="5h"?"5-hour":r==="weekly"?"Weekly":p}function Zt(r,p){if(!r)return"";const b=Date.parse(r);if(!Number.isFinite(b))return"";const c=b-p,S=new Date(b),F=S.getFullYear()===new Date(p).getFullYear()&&S.getMonth()===new Date(p).getMonth()&&S.getDate()===new Date(p).getDate()?S.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}):S.toLocaleDateString([],{month:"short",day:"numeric"})+" "+S.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});if(c<=0)return`resets ${F}`;const oe=Math.max(1,Math.round(c/6e4)),ge=Math.floor(oe/1440),ve=Math.floor(oe%1440/60),m=oe%60,v=ge>0?`${ge}d ${ve}h`:ve>0?`${ve}h ${m}m`:`${m}m`;return`resets ${F} (${v})`}const tt=5;function Kt(r,p=!1){const b=p?'<circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="27 14" stroke-linecap="round"><animateTransform attributeName="transform" type="rotate" from="0 8 8" to="360 8 8" dur="0.9s" repeatCount="indefinite"/></circle>':'<circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.5"/>';if(r<=0)return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${b}</svg>`;if(r>=100)return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${b}<circle cx="8" cy="8" r="4.75" fill="currentColor"/></svg>`;const c=2.375,S=2*Math.PI*c,V=(r/100*S).toFixed(3);return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${b}<circle cx="8" cy="8" r="${c}" fill="none" stroke="currentColor" stroke-width="${2*c}" stroke-dasharray="${V} ${S.toFixed(3)}" transform="rotate(-90 8 8)"/></svg>`}const Lr=Object.fromEntries(Array.from({length:100/tt+1},(r,p)=>{const b=p*tt;return[[`quota${b}`,Kt(b)],[`activity${b}`,Kt(b,!0)]]}).flat());function bt(r){return Math.max(0,Math.min(100,Math.ceil((1-r.remainingFraction)*100-1e-9)))}function jr(r,p){const b=(p??"").toLowerCase(),c=b.includes("claude")||b.includes("gpt")?/claude|gpt/i:b.includes("gemini")||b.includes("orchestrator")?/gemini|orchestrator/i:null;if(c)return r.find(S=>c.test(S.name))??r.find(S=>c.test(S.description))}function Or(r){return r>=90?"low":r>=75?"warn":"ok"}function Rr(r,p){return r.error?r.error:r.groups.map(b=>{const c=b.buckets.map(S=>{const V=bt(S),F=Zt(S.resetTime,p);return`${Yt(S.window,S.name)} ${V}% used${F?` (${F})`:""}`});return`${b.name}: ${c.join(" · ")}`}).join(`
`)}const Br=`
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

.agy-activity-stop {
  grid-column: 1 / -1;
  justify-self: end;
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

.agy-hint-warn {
  color: var(--v2-text-text-warning, #d9a13b);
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
`,Ur=xe.Plugin.define({icons:Lr,setup(r){r.add(xe.Style,Br);const p=n.getOwner(),b=(t,a)=>n.runWithOwner(p,()=>r.dialogs.open(t,a)),c=()=>r.client.rpc(ur),[S,V]=n.createSignal([{id:$e,name:"Antigravity (ACP)",runnerType:"native",distro:null,binaryPath:null,source:"builtin",removable:!1,modelCount:9}]),[F,oe]=n.createSignal(!0),[ge,ve]=n.createSignal([]),m=t=>t?t===$e||t.startsWith(`${$e}-`)?!0:S().some(a=>a.id===t):!1,v=(t,a)=>`${a}:${t}`,_e=new Map,Ne=new Set,Ee=new Set,qe=new Map,Te=gr(),Le=new Map,je=new Map,Ge=new Map,He=new Map,Oe=new Map,Re=t=>{const a=(Ge.get(t)??0)+1;return Ge.set(t,a),a},Ae=t=>{let a=_e.get(t);return a||(a=n.createSignal(void 0),_e.set(t,a)),a},I=t=>({...t?{location:{directory:t}}:{},signal:r.signal}),ht=new Map,vt=new Set,rt=new Set,Qe=t=>{let a=ht.get(t);return a||(a=n.createSignal(),ht.set(t,a)),a},wt=async(t,a,s)=>{const i=v(t,a);if(!t||r.signal.aborted||rt.has(i))return;vt.add(i),rt.add(i);const[l,x]=Qe(i),w=l();try{const y=await c().getActivity({sessionID:t,profileId:a},I(s));!r.signal.aborted&&l()===w&&x(y)}catch{}finally{rt.delete(i)}},at=async t=>{if(!r.signal.aborted)try{const a=await c().listProfiles({},I(t));return r.signal.aborted||(V(a.profiles),oe(a.wslSupported),ve(a.wslDistros)),a}catch{return}};at();const[Pe,xt]=n.createSignal({codeModeEnabled:!0,mode:"auto",rememberLast:!1});let nt=0;const it=async t=>{if(r.signal.aborted)return;const a=++nt;try{const s=await c().getDefaults({},I(t));!r.signal.aborted&&a===nt&&xt(s)}catch{}},$t=t=>{nt++,xt(t)};it();const Be=(t,a,s,i)=>{const l=v(t,a);if(i!==void 0){const y=He.get(l)??0;if(i<y)return;He.set(l,i)}else He.set(l,Ge.get(l)??0);const[x,w]=Ae(l);n.untrack(x),Ne.add(l),qe.delete(l),w(s),Te.update(l,s),s.starting||je.delete(l),s.starting&&!r.signal.aborted&&n.untrack(()=>ct(t,a,void 0))},Me=(t,a,s,i=!1)=>{if(!t||r.signal.aborted)return Promise.resolve();const l=v(t,a);if(!i){if(Ne.has(l)||Ee.has(l))return Promise.resolve();const y=qe.get(l);if(y!==void 0&&Date.now()-y<Qt)return Promise.resolve()}const x=Re(l);Ee.add(l);const w=c().getState({sessionID:t,profileId:a},I(s)).then(y=>{r.signal.aborted||Be(t,a,y,x)}).catch(()=>{qe.set(l,Date.now())}).finally(()=>{Ee.delete(l)});return Oe.set(l,w),w.finally(()=>{Oe.get(l)===w&&Oe.delete(l)}),w},st=new Map,Je=new Set,ot=new Set,Ke=new Map,Ct=new Map,St=t=>{let a=st.get(t);return a||(a=n.createSignal(void 0),st.set(t,a)),a},lt=(t,a)=>{if(a.error||a.groups.length===0||a.fetchedAt<(Ct.get(t)??0))return;const[s,i]=St(t);(!s()||a.fetchedAt>=s().fetchedAt)&&i(a)},Xt=(t,a)=>{if(Je.has(t)||r.signal.aborted)return;Je.add(t);const s=Ke.get(t)??0,i=()=>(Ke.get(t)??0)===s;queueMicrotask(()=>{c().getUsage({force:!1,profileId:t},I(a)).then(l=>{!r.signal.aborted&&i()&&lt(t,l)}).catch(()=>{}).finally(()=>{i()&&Je.delete(t)})})},dt=c().events;dt?.on&&dt.on("usageChanged",t=>{const a=t?.data;a?.profileId&&a.usage&&lt(a.profileId,a.usage)},{signal:r.signal}),dt?.on("activityChanged",({data:t})=>{Qe(v(t.sessionID,t.profileId))[1]({items:t.items})},{signal:r.signal});const er=t=>{Ke.set(t,(Ke.get(t)??0)+1),Ct.set(t,Date.now()),Je.delete(t),st.get(t)?.[1](void 0),ot.delete(t)},tr=(t,a,s)=>{const i=v(t,a);if(!t||Ne.has(i)||Ee.has(i))return;const l=qe.get(i);l!==void 0&&Date.now()-l<Qt||queueMicrotask(()=>{n.untrack(()=>Me(t,a,s,!1))})},rr=(t,a,s)=>{if(!t||r.signal.aborted)return;const i=v(t,a);if(!Te.shouldRequest(i,n.untrack(()=>Ae(i)[0]())))return;const l=Re(i);c().warmSession({sessionID:t,profileId:a},I(s)).then(x=>{Te.reply(i,x),!r.signal.aborted&&Be(t,a,x,l)}).catch(()=>{Te.fail(i)})},ct=(t,a,s)=>{const i=v(t,a);if(!t||r.signal.aborted||Le.has(i))return;const l=je.get(i)??0;je.set(i,l+1);const x=Math.min(1500*Math.pow(2,l),12e3);Le.set(i,setTimeout(()=>{if(Le.delete(i),r.signal.aborted)return;if(!n.untrack(()=>Ae(i)[0]())?.starting){je.delete(i);return}const y=()=>Me(t,a,s,!0),D=Oe.get(i);(D?D.then(y,y):y()).finally(()=>{if(r.signal.aborted)return;n.untrack(()=>Ae(i)[0]())?.starting&&n.untrack(()=>ct(t,a,s))})},x))},De=()=>{const t=r.sessions.current();if(!t)return;const a=t.directory??t.location?.directory;return{sessionID:t.id,directory:a}},kt=t=>{const a=r.screen.current();if(!a?.composer?.setModel)return!1;const s=["gemini-4-neon","gemini-4-argon","claude-sonnet-5-5","claude-opus-5-5"];for(const i of s)if(a.composer.setModel({providerID:t,modelID:i}))return!0;return!1},Ve=()=>{const a=r.screen.current()?.composer?.model()?.providerID;return m(a)?a:$e},gt=t=>{const a=De();at(a?.directory),b(s=>{const i=t?.trim()||"Antigravity 2 (WSL)",[l,x]=n.createSignal(i),[w,y]=n.createSignal(""),[D,Y]=n.createSignal(ge()[0]??"Ubuntu"),[T,B]=n.createSignal(!0),[W,L]=n.createSignal(!1),[Z,z]=n.createSignal(null),[N,G]=n.createSignal(!1),[E,H]=n.createSignal(null),[k,Q]=n.createSignal(!1);n.createEffect(()=>{const f=ge();f.length>0&&!D().trim()&&Y(f[0])});const X=()=>w().trim()||Tr(l()),he=()=>`wsl -d ${/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(D().trim())?D().trim():"Ubuntu"} -- bash -lc "curl -fsSL https://antigravity.google/cli/install.sh | bash && agy acp --login"`,$=async()=>{const f=D().trim();if(!(!f||W())){L(!0),H(null);try{const u=await c().checkWslDistro({distro:f},I(a?.directory));z(u)}catch(u){z({installed:!1,resolvedPath:null,error:be(u)})}finally{L(!1)}}},_=async()=>{try{await r.system.copy(he()),Q(!0),setTimeout(()=>Q(!1),2e3)}catch{}},le=async()=>{if(!N()){H(null),G(!0);try{const f=await c().addProfile({name:l().trim(),...w().trim()?{id:w().trim()}:{},distro:D().trim()},I(a?.directory));V(f.profiles),T()&&setTimeout(()=>{kt(f.profile.id)},150),r.toast.show({title:`Added ${f.profile.name}`,description:f.warning?f.warning:`WSL2 (${f.profile.distro}) profile ready and hot-reloaded.`,variant:f.warning?"default":"success",duration:f.warning?12e3:5e3}),s.close()}catch(f){H(be(f))}finally{G(!1)}}};return e.createComponent(r.ui.Dialog,{title:"Add Antigravity Profile (WSL2)",description:"Run a second isolated Antigravity account concurrently inside WSL2 on Windows.",size:"normal",get children(){var f=mr(),u=f.firstChild,A=u.firstChild,q=A.nextSibling,J=u.nextSibling,ae=J.firstChild,ee=ae.nextSibling,ue=ee.nextSibling,pe=J.nextSibling,fe=pe.firstChild,we=fe.nextSibling,Ce=pe.nextSibling,ne=Ce.nextSibling;return e.insert(f,e.createComponent(n.Show,{get when(){return!F()},get children(){return fr()}}),u),e.insert(f,e.createComponent(n.Show,{get when(){return E()},children:C=>(()=>{var te=mt(),P=te.firstChild;return e.insert(P,C),te})()}),u),q.$$input=C=>x(C.currentTarget.value),ee.$$input=C=>y(C.currentTarget.value),e.insert(ue,()=>`Provider ID: ${X()||"(enter a name)"}`),e.insert(f,e.createComponent(n.Show,{get when(){return ge().length>0},get children(){var C=yr(),te=C.firstChild,P=te.nextSibling;return e.insert(P,e.createComponent(n.For,{get each(){return ge()},children:ye=>(()=>{var ie=br();return ie.$$click=()=>{Y(ye),z(null)},e.insert(ie,ye),e.effect(()=>e.setAttribute(ie,"aria-pressed",D()===ye)),ie})()})),C}}),pe),we.$$input=C=>{Y(C.currentTarget.value),z(null)},e.insert(Ce,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",get busy(){return W()},get disabled(){return!F()||!D().trim()},onClick:()=>{$()},children:"Check WSL agy"})),e.insert(f,e.createComponent(n.Show,{get when(){return Z()},children:C=>e.createComponent(n.Show,{get when(){return C().installed},get fallback(){return(()=>{var te=vr(),P=te.firstChild,ye=P.firstChild,ie=P.nextSibling,Se=ie.firstChild;return e.insert(ye,()=>C().error||"agy not found in this WSL2 distro. Install and sign in first:"),e.insert(Se,he),e.insert(ie,e.createComponent(r.ui.Button,{size:"small",variant:"ghost",onClick:()=>{_()},get children(){return k()?"Copied":"Copy"}}),null),te})()},get children(){var te=hr(),P=te.firstChild;return e.insert(P,()=>`Found agy in WSL2: ${C().resolvedPath}`),te}})}),ne),e.insert(f,e.createComponent(r.ui.Switch,{label:"Select in current composer",description:"Switch the active session's model selector to this profile after creating it.",get checked(){return T()},onChange:B}),ne),e.insert(ne,e.createComponent(r.ui.Button,{size:"small",variant:"ghost",onClick:()=>s.close(),children:"Cancel"}),null),e.insert(ne,e.createComponent(r.ui.Button,{size:"small",variant:"contrast",get busy(){return N()},get disabled(){return!F()||!l().trim()||!D().trim()},onClick:()=>{le()},children:"Add profile"}),null),e.effect(()=>e.setAttribute(ee,"placeholder",X()||"antigravity-acp-2")),e.effect(()=>q.value=l()),e.effect(()=>ee.value=w()),e.effect(()=>we.value=D()),f}})})};function ut(t){return(()=>{var a=wr(),s=a.firstChild;return e.insert(a,e.createComponent(n.Show,{get when(){return t.busy},get children(){return e.createComponent(r.ui.Loader,{size:"small"})}}),s),s.$$click=()=>t.onToggle(),e.effect(i=>{var l=t.checked,x=t.labelledBy,w=t.describedBy,y=t.busy||t.disabled;return l!==i.e&&e.setAttribute(s,"aria-checked",i.e=l),x!==i.t&&e.setAttribute(s,"aria-labelledby",i.t=x),w!==i.a&&e.setAttribute(s,"aria-describedby",i.a=w),y!==i.o&&(s.disabled=i.o=y),i},{e:void 0,t:void 0,a:void 0,o:void 0}),a})()}const _t=()=>{const t=De();at(t?.directory),b(a=>{const[s,i]=n.createSignal(null),[l,x]=n.createSignal(null),[w,y]=n.createSignal(void 0),[D,Y]=n.createSignal(null),[T,B]=n.createSignal(null),W=n.createUniqueId(),L=`${W}-tools`,Z=`${W}-tools-hint`,z=`${W}-mode`,N=`${W}-mode-hint`,G=`${W}-remember`,E=`${W}-remember-hint`,[H,k]=n.createSignal(!1),Q=async()=>{if(!(H()||r.signal.aborted)){Y(null),k(!0);try{const $=await c().getDefaults({},I(t?.directory));if(r.signal.aborted)return;y($),$t($)}catch($){r.signal.aborted||Y(be($))}finally{k(!1)}}};Q();const X=async($,_)=>{const le=w();if(!(T()!==null||!le||le[$]===_)){Y(null),B(()=>$);try{const f=await c().setDefaults({[$]:_},I(t?.directory));if(r.signal.aborted)return;y(f),$t(f);const u=De();u?.sessionID&&Me(u.sessionID,Ve(),u.directory,!0)}catch(f){r.signal.aborted||Y(be(f))}finally{B(null)}}},he=async $=>{if(!s()){x(null),i($.id);try{const _=await c().removeProfile({profileId:$.id},I(t?.directory));V(_.profiles),er($.id),r.toast.show({title:`Removed ${$.name}`,variant:"success"})}catch(_){x(be(_))}finally{i(null)}}};return e.createComponent(r.ui.Dialog,{title:"Manage Antigravity Profiles",description:"Switch between or manage isolated Antigravity ACP profiles.",size:"normal",get children(){var $=xr(),_=$.firstChild,le=_.nextSibling;le.firstChild;var f=le.nextSibling;return e.insert($,e.createComponent(n.Show,{get when(){return l()},children:u=>(()=>{var A=mt(),q=A.firstChild;return e.insert(q,u),A})()}),_),e.insert(_,e.createComponent(n.For,{get each(){return S()},children:u=>(()=>{var A=$r(),q=A.firstChild,J=q.firstChild,ae=J.firstChild,ee=ae.nextSibling,ue=J.nextSibling,pe=q.nextSibling;return e.insert(ae,()=>u.name),e.insert(ee,(()=>{var fe=e.memo(()=>u.runnerType==="wsl");return()=>fe()?`WSL2 · ${u.distro}`:"Native"})()),e.insert(ue,()=>`${u.id} · ${u.modelCount} models`),e.insert(pe,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",onClick:()=>{kt(u.id),a.close()},children:"Use"}),null),e.insert(pe,e.createComponent(n.Show,{get when(){return u.removable},get children(){return e.createComponent(r.ui.Button,{size:"small",variant:"ghost",get busy(){return s()===u.id},onClick:()=>{he(u)},children:"Remove"})}}),null),A})()})),e.insert(le,e.createComponent(n.Show,{get when(){return D()},children:u=>(()=>{var A=mt(),q=A.firstChild;return e.insert(q,u),e.insert(A,e.createComponent(n.Show,{get when(){return!w()},get children(){return e.createComponent(r.ui.Button,{size:"small",variant:"neutral",get busy(){return H()},onClick:()=>{Q()},children:"Retry"})}}),null),A})()}),null),e.insert(le,e.createComponent(n.Show,{get when(){return w()},get fallback(){return e.createComponent(n.Show,{get when(){return!D()},get children(){return e.createComponent(r.ui.Loader,{size:"small"})}})},children:u=>[(()=>{var A=Cr(),q=A.firstChild,J=q.nextSibling,ae=J.firstChild,ee=ae.firstChild,ue=ee.nextSibling,pe=J.nextSibling,fe=pe.firstChild,we=fe.nextSibling,Ce=we.nextSibling;return e.setAttribute(ee,"id",L),e.setAttribute(ue,"id",Z),e.insert(J,e.createComponent(ut,{get checked(){return u().codeModeEnabled},get busy(){return T()==="codeModeEnabled"},get disabled(){return T()!==null},labelledBy:L,describedBy:Z,onToggle:()=>{X("codeModeEnabled",!u().codeModeEnabled)}}),null),e.setAttribute(fe,"id",z),e.setAttribute(we,"aria-labelledby",z),e.insert(we,e.createComponent(n.For,{each:et,children:ne=>(()=>{var C=Gt(),te=C.firstChild;return C.$$click=()=>{X("mode",ne.id)},e.setAttribute(C,"aria-describedby",N),e.insert(te,()=>ne.label),e.insert(C,e.createComponent(n.Show,{get when(){return u().mode===ne.id},get children(){var P=Nt();return e.insert(P,e.createComponent(r.ui.Icon,{name:"check-small",size:"small"})),P}}),null),e.effect(P=>{var ye=u().mode===ne.id,ie=ne.detail,Se=T()!==null;return ye!==P.e&&e.setAttribute(C,"aria-pressed",P.e=ye),ie!==P.t&&e.setAttribute(C,"title",P.t=ie),Se!==P.a&&(C.disabled=P.a=Se),P},{e:void 0,t:void 0,a:void 0}),C})()})),e.setAttribute(Ce,"id",N),A})(),(()=>{var A=Sr(),q=A.firstChild,J=q.firstChild,ae=J.nextSibling;return e.setAttribute(J,"id",G),e.setAttribute(ae,"id",E),e.insert(A,e.createComponent(ut,{get checked(){return u().rememberLast},get busy(){return T()==="rememberLast"},get disabled(){return T()!==null},labelledBy:G,describedBy:E,onToggle:()=>{X("rememberLast",!u().rememberLast)}}),null),A})()]}),null),e.insert(f,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",onClick:()=>{a.close(),gt()},children:"+ Add profile"}),null),e.insert(f,e.createComponent(r.ui.Button,{size:"small",variant:"contrast",onClick:()=>a.close(),children:"Done"}),null),$}})})};function ar(t){const a=n.createUniqueId(),[s,i]=n.createSignal(null),[l,x]=n.createSignal(!1),[w,y]=n.createSignal(!1),[D,Y]=n.createSignal(void 0),[T,B]=n.createSignal(!1),[W,L]=n.createSignal(null),[Z,z]=n.createSignal(Date.now()),N=()=>t.session.id,G=()=>t.session.directory,E=()=>{const o=t.screen.composer.model()?.providerID;return m(o)?o:$e},H=()=>S().find(o=>o.id===E()),k=()=>Ae(v(N(),E()))[0](),Q=n.createMemo(()=>{const o=Qe(v(N(),E()))[0]()?.items??[];return new Map(o.map(d=>[d.id,d]))}),X=()=>[...Q().keys()],he=n.createMemo(()=>Q().size>0),$=n.createMemo(()=>[...Q().values()].filter(o=>o.kind==="command").length),[_,le]=n.createSignal(!1),f=n.createMemo(()=>he()&&_()),[u,A]=n.createSignal(Date.now());n.createEffect(()=>{if(!f())return;A(Date.now());const o=setInterval(()=>A(Date.now()),1e3);n.onCleanup(()=>clearInterval(o))});let q;const J=async(o=!1)=>{const d=E();if(!(T()&&q===d)){q=d,B(!0);try{const h=await c().getUsage({force:o,profileId:d},I(G()));if(!r.signal.aborted){if(lt(d,h),E()!==d)return;Y(h),z(Date.now())}}catch(h){!r.signal.aborted&&E()===d&&Y({fetchedAt:Date.now(),groups:[],error:be(h)})}finally{q===d&&(q=void 0,B(!1))}}};n.createEffect(()=>{const o=N(),d=E(),h=G();n.untrack(()=>{Me(o,d,h,!0),J(!1),wt(o,d,h)})}),n.createEffect(()=>{const o=k()?.cooldownUntil;if(!o||o<=Date.now())return;z(Date.now());const d=setInterval(()=>{const h=Date.now();z(h),h>=o&&clearInterval(d)},1e3);n.onCleanup(()=>clearInterval(d))});const ae=()=>k()?.mode??Pe().mode,ee=()=>k()?.codeModeEnabled??Pe().codeModeEnabled,ue=()=>N().length>0&&k()===void 0,pe=()=>et.find(o=>o.id===ae())??et[0],fe=()=>{const o=k()?.cooldownUntil;if(!o)return 0;const d=o-Z();return d>0?Math.ceil(d/1e3):0},we=()=>{const o=k();return o?.busy||o?.starting?"busy":fe()>0?"cooldown":o?.lastError?"error":o?.connected?"connected":"idle"},Ce=()=>{const o=k();if(o?.busy)return"Running";if(o?.starting)return"Starting...";const d=fe();return d>0?`Cooldown · ${d}s`:o?.lastError?"Error":o?.connected?"Connected":"Standby"},ne=()=>{const o=W();if(o)return{tone:"danger",text:o};const d=fe(),h=k();if(d>0)return{tone:"warning",text:`Circuit breaker paused requests for ${d}s after upstream API error${h?.lastError?`: ${h.lastError}`:"."}`};if(h?.lastError)return{tone:"danger",text:h.lastError}},C=()=>{const o=k();return o?o.codeModeEnabled?o.relayedToolCount>0?`OpenCode tools (${o.relayedToolCount})`:"OpenCode tools":"OpenCode tools off":Pe().codeModeEnabled?"OpenCode tools":"OpenCode tools off"},te=async o=>{if(s()!==null||ue()||ae()===o)return;const d=N(),h=E(),se=G();L(null),i(o);const Ue=Re(v(d,h));try{const de=await c().setMode({sessionID:d,profileId:h,mode:o},I(se));Be(d,h,de,Ue),Pe().rememberLast&&it(se)}catch(de){L(be(de))}finally{i(null)}},P=async o=>{if(l()||ue()||ee()===o)return;const d=N(),h=E(),se=G();L(null),x(!0);const Ue=Re(v(d,h));try{const de=await c().setCodeMode({sessionID:d,profileId:h,codeModeEnabled:o},I(se));Be(d,h,de,Ue),Pe().rememberLast&&it(se);const ke=Wt(de.stoppedCommands);r.toast.show({title:o?"OpenCode tools on":"OpenCode tools off",description:(o?"OpenCode subagents, execute, web tools and MCP are relayed to agy. This chat continues in a fresh agy session with a text handoff of the conversation.":"agy keeps only its own tools (questions still work). This chat continues in a fresh agy session with a text handoff of the conversation.")+(ke?` ${ke}`:""),variant:ke?"default":"success",...ke?{duration:1e4}:{}})}catch(de){L(be(de))}finally{x(!1)}},ye=async o=>{L(null);try{const d=await c().stopCommand({sessionID:N(),profileId:E(),id:o},I(G()));r.toast.show(d.asked?{title:"Asked Antigravity to stop this command",description:"Not guaranteed: agy stops it with its own task tool. The row goes away once the command ends.",variant:"default"}:{title:"Antigravity can't be asked right now",description:"The command may have ended, or agy is between steps. Try again in a moment.",variant:"error"})}catch(d){L(be(d))}},ie=async()=>{if(w())return;const o=N(),d=E(),h=G();L(null),y(!0);try{const se=await c().reloadModels({profileId:d},I(h));Me(o,d,h,!0),r.toast.show({title:"Antigravity models refreshed",description:`${se.modelCount} models available`,variant:"success"})}catch(se){L(be(se))}finally{y(!1)}},Se=`${a}-mode`,At=`${a}-mode-hint`,Pt=`${a}-bridge`,Mt=`${a}-bridge-hint`;return(()=>{var o=Pr(),d=o.firstChild,h=d.firstChild,se=h.firstChild,Ue=se.nextSibling,de=h.nextSibling,ke=de.firstChild,Ye=d.nextSibling,Dt=Ye.firstChild,nr=Dt.firstChild,pt=Dt.nextSibling,It=pt.nextSibling,zt=Ye.nextSibling,Et=zt.firstChild,qt=Et.firstChild,ft=qt.firstChild,ir=ft.nextSibling,Tt=zt.nextSibling,Lt=Tt.firstChild,sr=Lt.firstChild,Ze=sr.nextSibling,or=Ze.firstChild,lr=Lt.nextSibling,jt=Tt.nextSibling,Ot=jt.nextSibling;return e.insert(Ue,(()=>{var g=e.memo(()=>H()?.runnerType==="wsl");return()=>g()?`${H().name} · ${Ce()}`:Ce()})()),e.insert(de,e.createComponent(n.Show,{get when(){return H()?.runnerType==="wsl"},get children(){var g=kr();return e.insert(g,()=>`WSL2 · ${H().distro}`),g}}),ke),e.insert(ke,C),e.insert(o,e.createComponent(n.Show,{get when(){return ne()},children:g=>(()=>{var M=Mr(),K=M.firstChild,re=K.nextSibling;return e.insert(K,e.createComponent(r.ui.Icon,{get name(){return g().tone==="warning"?"warning":"circle-exclamation"},size:"small"})),e.insert(re,()=>g().text),e.effect(j=>{var O=g().tone,U=g().text;return O!==j.e&&e.setAttribute(M,"data-tone",j.e=O),U!==j.t&&e.setAttribute(M,"title",j.t=U),j},{e:void 0,t:void 0}),M})()}),Ye),e.insert(o,e.createComponent(n.Show,{get when(){return he()},get children(){var g=_r(),M=g.firstChild,K=M.firstChild,re=K.firstChild,j=K.nextSibling,O=j.firstChild;return e.setAttribute(g,"aria-labelledby",`${a}-running`),M.$$click=()=>le(!_()),e.setAttribute(K,"id",`${a}-running`),e.insert(j,()=>Q().size,O),e.insert(j,()=>Q().size===1?"agent":"agents",null),e.insert(g,e.createComponent(n.Show,{get when(){return _()},get children(){return e.createComponent(n.For,{get each(){return X()},children:U=>{const R=()=>Q().get(U);return(()=>{var ce=Ir(),Ie=ce.firstChild,ze=Ie.nextSibling;return e.insert(Ie,()=>R()?.label),e.insert(ze,()=>pr(u()-(R()?.startedAt??u())),null),e.insert(ze,(()=>{var me=e.memo(()=>(R()?.toolCount??0)>0);return()=>me()?` · ~${R()?.toolCount} ${R()?.toolCount===1?"tool":"tools"}`:""})(),null),e.insert(ce,e.createComponent(n.Show,{get when(){return R()?.lastAction},children:me=>(()=>{var Fe=zr();return e.insert(Fe,me),e.effect(()=>e.setAttribute(Fe,"title",me())),Fe})()}),null),e.insert(ce,e.createComponent(n.Show,{get when(){return R()?.kind==="command"},get children(){var me=Dr();return me.$$click=()=>{ye(U)},me}}),null),e.effect(()=>e.setAttribute(Ie,"title",R()?.description||R()?.label)),ce})()}})}}),null),e.effect(U=>{var R=_(),ce=_();return R!==U.e&&e.setAttribute(M,"aria-expanded",U.e=R),ce!==U.t&&e.setAttribute(re,"data-open",U.t=ce),U},{e:void 0,t:void 0}),g}}),Ye),e.setAttribute(nr,"id",Se),e.setAttribute(pt,"aria-labelledby",Se),e.insert(pt,e.createComponent(n.For,{each:et,children:g=>{const M=()=>ae()===g.id,K=()=>s()===g.id;return(()=>{var re=Gt(),j=re.firstChild;return re.$$click=()=>{te(g.id)},e.setAttribute(re,"aria-describedby",At),e.insert(j,()=>g.label),e.insert(re,e.createComponent(n.Show,{get when(){return!K()},get fallback(){return e.createComponent(r.ui.Loader,{size:"small"})},get children(){return e.createComponent(n.Show,{get when(){return M()},get children(){var O=Nt();return e.insert(O,e.createComponent(r.ui.Icon,{name:"check-small",size:"small"})),O}})}}),null),e.effect(O=>{var U=M(),R=s()!==null||ue();return U!==O.e&&e.setAttribute(re,"aria-pressed",O.e=U),R!==O.t&&(re.disabled=O.t=R),O},{e:void 0,t:void 0}),re})()}})),e.setAttribute(It,"id",At),e.insert(It,()=>pe().detail),e.setAttribute(ft,"id",Pt),e.insert(ft,(()=>{var g=e.memo(()=>!!(ee()&&(k()?.relayedToolCount??0)>0));return()=>g()?`OpenCode tools (${k().relayedToolCount})`:"OpenCode tools"})()),e.setAttribute(ir,"id",Mt),e.insert(qt,e.createComponent(n.Show,{get when(){return $()>0},get children(){var g=Ar();return e.insert(g,()=>`Switching stops the ${$()===1?"command":`${$()} commands`} Antigravity is running (see Running now).`),g}}),null),e.insert(Et,e.createComponent(ut,{get checked(){return ee()},get busy(){return l()},get disabled(){return ue()},labelledBy:Pt,describedBy:Mt,onToggle:()=>{P(!ee())}}),null),Ze.$$click=()=>{J(!0)},e.insert(Ze,e.createComponent(n.Show,{get when(){return T()},get fallback(){return e.createComponent(r.ui.Icon,{name:"refresh",size:"small"})},get children(){return e.createComponent(r.ui.Loader,{size:"small"})}}),or),e.insert(lr,e.createComponent(n.Show,{get when(){return D()},get fallback(){return(()=>{var g=Ht();return e.insert(g,()=>T()?"Loading quota...":"Click Refresh to load quota."),g})()},children:g=>e.createComponent(n.Show,{get when(){return e.memo(()=>!g().error)()&&g().groups.length>0},get fallback(){return(()=>{var M=Ht();return e.insert(M,()=>g().error??"No quota data available."),M})()},get children(){return e.createComponent(n.For,{get each(){return g().groups},children:M=>(()=>{var K=Er(),re=K.firstChild;return e.insert(re,()=>M.name),e.insert(K,e.createComponent(n.For,{get each(){return M.buckets},children:j=>{const O=bt(j),U=Or(O),R=()=>Zt(j.resetTime,Z());return(()=>{var ce=qr(),Ie=ce.firstChild,ze=Ie.firstChild,me=ze.firstChild,Fe=ze.nextSibling,dr=Ie.nextSibling,Rt=dr.firstChild;return e.insert(ze,()=>Yt(j.window,j.name),me),e.insert(me,`${O}% used`),e.insert(Fe,R),e.setAttribute(Rt,"data-tone",U),e.setStyleProperty(Rt,"width",`${O}%`),e.effect(()=>e.setAttribute(ce,"title",j.description)),ce})()}}),null),e.effect(()=>e.setAttribute(re,"title",M.description)),K})()})}})})),e.insert(jt,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",icon:"refresh",get busy(){return w()},class:"agy-action-btn",onClick:()=>{ie()},get children(){return`Models (${k()?.modelCount??9})`}})),e.insert(Ot,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",icon:"plus",onClick:()=>gt(),children:"Add profile"}),null),e.insert(Ot,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",onClick:()=>_t(),children:"Manage"}),null),e.effect(g=>{var M=we(),K=T();return M!==g.e&&e.setAttribute(se,"data-state",g.e=M),K!==g.t&&(Ze.disabled=g.t=K),g},{e:void 0,t:void 0}),o})()}return r.add(xe.ComposerPill,{id:"controls",order:1e3,show(t){const a=t.screen.composer.model();if(!m(a?.providerID))return;const s=a.providerID,i=t.session.id,l=t.session.directory,x=v(i,s),[w]=n.untrack(()=>Ae(x));tr(i,s,l),n.untrack(()=>rr(i,s,l));const y=w(),D=y?.mode??Pe().mode,Y=!!(y?.cooldownUntil&&y.cooldownUntil>Date.now());y?.starting&&n.untrack(()=>ct(i,s,l));const[T]=n.untrack(()=>Qe(x));i&&!vt.has(x)&&n.untrack(()=>{wt(i,s,l)});const B=T()?.items.length??0,W=B?`${B} ${B===1?"agent":"agents"} · ${Jt[D]}`:Jt[D],L=r.icons;let Z,z="Standby";y?.busy?(Z="success",z="Running"):y?.starting?z="Starting...":Y?(Z="warning",z="Cooldown"):y?.lastError?(Z="danger",z="Error"):y?.connected&&(Z="success",z="Connected");const G=`${S().find(_=>_.id===s)?.name??"Antigravity ACP"} - ${z}${B?` · ${B} ${B===1?"agent":"agents"}`:""}`;ot.has(s)||(ot.add(s),n.untrack(()=>Xt(s,l)));const[E]=n.untrack(()=>St(s)),H=E(),k=H?jr(H.groups,a?.modelID):void 0,Q=k?k.buckets:(H?.groups??[]).flatMap(_=>_.buckets);if(Q.length===0)return{icon:B?L.activity0:"brain",label:W,title:G,tone:Z};const X=Math.max(...Q.map(bt)),he=Math.min(100,Math.max(0,Math.round(X/tt)*tt)),$=X>=90?"danger":X>=75?"warning":void 0;return{icon:L[`${B?"activity":"quota"}${he}`]??"brain",label:X>=75?`${X}% · ${W}`:W,title:`${G}${k?` (${k.name})`:""}`,tone:$??Z}},menu:t=>ar(t)}),r.add(xe.Command,()=>({id:"add-profile",title:"Antigravity ACP: Add Profile",description:"Add a second isolated Antigravity account via WSL2 (Windows)",keywords:"antigravity agy profile wsl account add new setup",section:"model",slash:{name:"agy-add-profile",arguments:!0},run:t=>{gt(typeof t=="string"?t:void 0)}})),r.add(xe.Command,()=>({id:"profiles",title:"Antigravity ACP: Manage Profiles",description:"View, switch, or remove Antigravity ACP profiles",keywords:"antigravity agy profiles accounts manage wsl remove",section:"model",slash:{name:"agy-profiles"},run:()=>{_t()}})),r.add(xe.Command,()=>({id:"reset",title:"Antigravity ACP: Reset Session",section:"session",slash:{name:"agy-reset"},run:async()=>{const t=De();if(!t)return;const a=Ve(),s=Re(v(t.sessionID,a)),i=await c().resetSession({sessionID:t.sessionID,profileId:a},I(t.directory));Be(t.sessionID,a,i,s);const l=Wt(i.stoppedCommands);r.toast.show(l?{title:"Antigravity ACP session reset",description:l,variant:"default",duration:1e4}:{title:"Antigravity ACP session reset",variant:"success"})}})),r.add(xe.Command,()=>({id:"reload",title:"Antigravity ACP: Reload Models",section:"model",slash:{name:"agy-reload"},run:async()=>{const t=De(),a=Ve(),s=await c().reloadModels({profileId:a},I(t?.directory));t&&Me(t.sessionID,a,t.directory,!0),r.toast.show({title:"Antigravity models refreshed",description:`${s.modelCount} models available`,variant:"success"})}})),r.add(xe.Command,()=>({id:"usage",title:"Antigravity ACP: Show Quota & Resets",section:"session",slash:{name:"agy-usage"},run:async()=>{const t=De(),a=Ve(),s=await c().getUsage({force:!0,profileId:a},I(t?.directory));r.toast.show({title:s.error?"Antigravity quota error":"Antigravity Quota & Resets",description:Rr(s,Date.now()),variant:s.error?"error":"default",duration:1e4})}})),()=>{_e.clear(),Ne.clear(),Ee.clear(),qe.clear(),Te.clear(),Ge.clear(),He.clear(),Oe.clear();for(const t of Le.values())clearTimeout(t);Le.clear(),je.clear()}}});e.delegateEvents(["input","click"]);exports.default=Ur;
