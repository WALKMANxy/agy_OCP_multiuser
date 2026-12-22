"use strict";Object.defineProperties(exports,{__esModule:{value:!0},[Symbol.toStringTag]:{value:"Module"}});const e=require("solid-js/web"),n=require("solid-js"),$e=require("@opencode/plugin/gui"),cr=require("@opencode/plugin/rpc");function gr(r){const c=(()=>Date.now()),U=new Set,W=new Map,ge=new Map,ue=m=>!!m&&(m.starting||m.warmed||m.connected),we=m=>{const v=Math.min((ge.get(m)?.ms??3e4)*2,9e5);ge.set(m,{until:c()+v,ms:v}),W.delete(m)};return{shouldRequest(m,v){if(U.has(m)||v?.starting||v?.connected)return!1;const he=c();return v?.warmed&&(W.get(m)??0)>he||(ge.get(m)?.until??0)>he?!1:(U.add(m),!0)},reply(m,v){if(U.delete(m),!ue(v))return we(m);ge.delete(m),W.set(m,c()+3e5)},fail(m){U.delete(m),we(m)},update(m,v){ue(v)||W.delete(m)},clear(){U.clear(),W.clear(),ge.clear()}}}const Vt=["auto","accept-edits","default","plan"],Bt={type:"object",properties:{codeModeEnabled:{type:"boolean"},mode:{type:"string",enum:Vt},rememberLast:{type:"boolean"}},required:["codeModeEnabled","mode","rememberLast"],additionalProperties:!1},yt={type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"}},required:["sessionID"],additionalProperties:!1},Ft={type:"array",items:{type:"object",properties:{id:{type:"string"},kind:{type:"string",enum:["subagent","command"]},label:{type:"string"},description:{type:"string"},startedAt:{type:"number"},toolCount:{type:"integer",minimum:0},lastAction:{type:"string"}},required:["id","kind","label","description","startedAt","toolCount"],additionalProperties:!1}},Ne={type:"object",properties:{sessionID:{type:"string"},mode:{type:"string",enum:["auto","accept-edits","default","plan"]},codeModeEnabled:{type:"boolean"},starting:{type:"boolean"},acpSessionId:{anyOf:[{type:"string"},{type:"null"}]},connected:{type:"boolean"},warmed:{type:"boolean"},busy:{type:"boolean"},modelCount:{type:"number"},relayedToolCount:{type:"number"},lastError:{anyOf:[{type:"string"},{type:"null"}]},cooldownUntil:{anyOf:[{type:"number"},{type:"null"}]},stoppedCommands:{type:"array",items:{type:"string"}}},required:["sessionID","mode","codeModeEnabled","starting","acpSessionId","connected","warmed","busy","modelCount","relayedToolCount","lastError","cooldownUntil"],additionalProperties:!1},Xe={type:"object",properties:{id:{type:"string"},name:{type:"string"},runnerType:{type:"string",enum:["native","wsl"]},distro:{anyOf:[{type:"string"},{type:"null"}]},binaryPath:{anyOf:[{type:"string"},{type:"null"}]},source:{type:"string",enum:["builtin","option","registry"]},removable:{type:"boolean"},modelCount:{type:"number"}},required:["id","name","runnerType","distro","binaryPath","source","removable","modelCount"],additionalProperties:!1},Ut={type:"object",properties:{fetchedAt:{type:"number"},groups:{type:"array",items:{type:"object",properties:{name:{type:"string"},description:{type:"string"},buckets:{type:"array",items:{type:"object",properties:{id:{type:"string"},name:{type:"string"},window:{type:"string"},remainingFraction:{type:"number"},resetTime:{anyOf:[{type:"string"},{type:"null"}]},description:{type:"string"}},required:["id","name","window","remainingFraction","resetTime","description"],additionalProperties:!1}}},required:["name","description","buckets"],additionalProperties:!1}},error:{anyOf:[{type:"string"},{type:"null"}]}},required:["fetchedAt","groups","error"],additionalProperties:!1},ur=cr.Rpc.define({id:"antigravity-acp",methods:{getState:{input:yt,output:Ne},setMode:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"},mode:{type:"string",enum:["auto","accept-edits","default","plan"]}},required:["sessionID","mode"],additionalProperties:!1},output:Ne},setCodeMode:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"},codeModeEnabled:{type:"boolean"}},required:["sessionID","codeModeEnabled"],additionalProperties:!1},output:Ne},resetSession:{input:yt,output:Ne},warmSession:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"}},additionalProperties:!1},output:Ne},refreshModels:{input:{type:"object",properties:{},additionalProperties:!1},output:{type:"object",properties:{profiles:{type:"array",items:{type:"object",properties:{profileId:{type:"string"},name:{type:"string"},updated:{type:"boolean"},modelCount:{type:"number"}},required:["profileId","name","updated","modelCount"],additionalProperties:!1}}},required:["profiles"],additionalProperties:!1}},reloadModels:{input:{type:"object",properties:{profileId:{type:"string"}},additionalProperties:!1},output:{type:"object",properties:{modelCount:{type:"number"}},required:["modelCount"],additionalProperties:!1}},getUsage:{input:{type:"object",properties:{force:{type:"boolean"},profileId:{type:"string"}},additionalProperties:!1},output:Ut},stopCommand:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"},id:{type:"string"}},required:["sessionID","profileId","id"],additionalProperties:!1},output:{type:"object",properties:{asked:{type:"boolean"}},required:["asked"],additionalProperties:!1}},getActivity:{input:{...yt,required:["sessionID","profileId"]},output:{type:"object",properties:{items:Ft},required:["items"],additionalProperties:!1}},listProfiles:{input:{type:"object",properties:{},additionalProperties:!1},output:{type:"object",properties:{profiles:{type:"array",items:Xe},platform:{type:"string"},wslSupported:{type:"boolean"},wslDistros:{type:"array",items:{type:"string"}}},required:["profiles","platform","wslSupported","wslDistros"],additionalProperties:!1}},checkWslDistro:{input:{type:"object",properties:{distro:{type:"string"},binaryPath:{type:"string"}},required:["distro"],additionalProperties:!1},output:{type:"object",properties:{installed:{type:"boolean"},resolvedPath:{anyOf:[{type:"string"},{type:"null"}]},error:{anyOf:[{type:"string"},{type:"null"}]}},required:["installed","resolvedPath","error"],additionalProperties:!1}},addProfile:{input:{type:"object",properties:{name:{type:"string"},id:{type:"string"},distro:{type:"string"},binaryPath:{type:"string"}},required:["name","distro"],additionalProperties:!1},output:{type:"object",properties:{profile:Xe,profiles:{type:"array",items:Xe},agyInstalled:{type:"boolean"},agyPath:{anyOf:[{type:"string"},{type:"null"}]},warning:{anyOf:[{type:"string"},{type:"null"}]}},required:["profile","profiles","agyInstalled","agyPath","warning"],additionalProperties:!1}},getDefaults:{input:{type:"object",properties:{},additionalProperties:!1},output:Bt},setDefaults:{input:{type:"object",properties:{codeModeEnabled:{type:"boolean"},mode:{type:"string",enum:Vt},rememberLast:{type:"boolean"}},additionalProperties:!1},output:Bt},removeProfile:{input:{type:"object",properties:{profileId:{type:"string"}},required:["profileId"],additionalProperties:!1},output:{type:"object",properties:{removedId:{type:"string"},profiles:{type:"array",items:Xe}},required:["removedId","profiles"],additionalProperties:!1}}},events:{activityChanged:{schema:{type:"object",properties:{profileId:{type:"string"},sessionID:{type:"string"},items:Ft},required:["profileId","sessionID","items"],additionalProperties:!1}},usageChanged:{schema:{type:"object",properties:{profileId:{type:"string"},usage:Ut},required:["profileId","usage"],additionalProperties:!1}}}});function pr(r){const c=Math.max(0,Math.floor(r/1e3)),b=Math.floor(c/60);return b?`${b}m ${c%60}s`:`${c}s`}function Wt(r){if(!r?.length)return"";const c=r.slice(0,3).map(g=>g.length>80?`${g.slice(0,79)}…`:g).join(", "),b=r.length>3?` and ${r.length-3} more`:"";return`Stopped ${r.length===1?"the command":`${r.length} commands`} Antigravity was running: ${c}${b}.`}var fr=e.template("<div role=alert class=agy-alert data-tone=warning><span class=agy-alert-body>Adding a WSL2 Antigravity profile is currently supported on Windows only."),yr=e.template("<div class=agy-sec><span class=agy-sec-title>Detected WSL2 distributions</span><div class=agy-distro-chips>"),mr=e.template('<div class=agy-dialog-body><label class=agy-field><span class=agy-field-label>Display name</span><input type=text class=agy-input placeholder="Antigravity 2 (WSL)"></label><label class=agy-field><span class=agy-field-label>Profile ID</span><input type=text class=agy-input><span class=agy-field-hint></span></label><label class=agy-field><span class=agy-field-label>WSL2 distribution</span><input type=text class=agy-input placeholder=Ubuntu></label><div class=agy-actions-row></div><div class=agy-dialog-footer>'),mt=e.template("<div role=alert class=agy-alert data-tone=danger><span class=agy-alert-body>"),br=e.template("<button type=button class=agy-distro-chip>"),hr=e.template('<div class=agy-alert data-tone=warning style="background:rgba(74, 222, 128, 0.12);border-color:rgba(74, 222, 128, 0.3);color:#86efac"><span class=agy-alert-body>'),vr=e.template("<div class=agy-sec><div role=alert class=agy-alert data-tone=warning><span class=agy-alert-body></span></div><div class=agy-cmd-box><span>"),wr=e.template("<span class=agy-switch-wrap><button type=button role=switch class=agy-switch><span class=agy-switch-thumb aria-hidden=true>"),xr=e.template("<div class=agy-dialog-body><div class=agy-profile-list></div><div class=agy-settings><span class=agy-settings-title>Settings</span></div><div class=agy-dialog-footer>"),$r=e.template("<div class=agy-profile-row><div class=agy-profile-meta><div class=agy-profile-title><span></span><span class=agy-chip></span></div><span class=agy-profile-sub></span></div><div class=agy-profile-actions>"),Cr=e.template(`<div class=agy-settings-group><div class=agy-settings-group-head><span class=agy-sec-title>Defaults for new chats</span><span class=agy-hint>All profiles. Existing chats keep their own settings.</span></div><div class=agy-switch-row><div class=agy-switch-text><span class=agy-switch-label>OpenCode tools</span><span class=agy-hint>The model also gets OpenCode's own tools, relayed over the plugin's local MCP relay: OpenCode subagents on any model, execute, OpenCode's web tools, and your MCP servers. File and shell tools are not relayed: agy keeps using its own. Questions work either way (agy's question form is shown through OpenCode). The tool list is added to the context once per chat (about 2,000 tokens with the usual tools, then read from cache). Switching it mid-chat makes agy rebuild the conversation (a fresh session with a text handoff, a full-price context rebuild), so pick it before you start.</span></div></div><div class=agy-sec><span class=agy-switch-label>Approval mode</span><div role=group class="agy-mode-grid agy-mode-grid-4"></div><p class=agy-hint>Ask and Accept edits stop unattended subagents at a permission prompt.`),Sr=e.template("<div class=agy-switch-row><div class=agy-switch-text><span class=agy-switch-label>Remember my last choice</span><span class=agy-hint>When on, what you pick in the chat popover (OpenCode tools, approval mode) becomes the default for the next new chat. When off, new chats always use the defaults above."),Nt=e.template("<span class=agy-check-icon aria-hidden=true>"),Ht=e.template("<button type=button class=agy-seg-btn><span>"),kr=e.template("<span class=agy-chip>"),Ar=e.template('<section class=agy-sec><button type=button class="agy-sec-head agy-sec-toggle"><span class=agy-sec-title><span class=agy-caret aria-hidden=true>▸</span> Running now</span><span class=agy-sec-title> '),_r=e.template('<span class="agy-hint agy-hint-warn"role=note>'),Pr=e.template("<div class=agy-pop><div class=agy-status><div class=agy-status-main><span class=agy-dot aria-hidden=true></span><span class=agy-status-text></span></div><div class=agy-meta-chips><span class=agy-chip></span></div></div><div class=agy-sec><div class=agy-sec-head><span class=agy-sec-title>Approval mode</span></div><div role=group class=agy-mode-grid></div><p class=agy-hint></p></div><div class=agy-sec><div class=agy-switch-row><div class=agy-switch-text><span class=agy-switch-label></span><span class=agy-hint>Subagents, execute, MCP</span></div></div></div><div class=agy-sec><div class=agy-sec-head><span class=agy-sec-title>Quota &amp; resets</span><button type=button class=agy-usage-refresh><span>Refresh</span></button></div><div class=agy-usage-card></div></div><div class=agy-actions></div><div class=agy-actions-row>"),Mr=e.template("<div role=alert class=agy-alert><span class=agy-alert-icon aria-hidden=true></span><span class=agy-alert-body>"),Dr=e.template('<button type=button class="agy-usage-refresh agy-activity-stop"title="Ask Antigravity to stop this command (not guaranteed); its other commands keep running">Stop'),Ir=e.template("<div class=agy-activity-row><span class=agy-activity-label></span><span class=agy-activity-stats>"),zr=e.template("<span class=agy-activity-action>"),Gt=e.template("<p class=agy-hint>"),Er=e.template("<div class=agy-usage-group><span class=agy-usage-group-title>"),qr=e.template("<div class=agy-usage-bucket><div class=agy-usage-row><span class=agy-usage-label><span class=agy-usage-pct></span></span><span class=agy-usage-reset></span></div><div class=agy-usage-track><div class=agy-usage-fill>");const Ce="antigravity-acp",Jt=1e4,Qt={auto:"Auto","accept-edits":"Accept edits",default:"Ask",plan:"Plan"},et=[{id:"auto",label:"Auto",detail:"Approves edits and shell commands automatically."},{id:"accept-edits",label:"Accept edits",detail:"Approves file edits; prompts before shell commands."},{id:"default",label:"Ask",detail:"Prompts before file edits and shell commands."},{id:"plan",label:"Plan",detail:"Creates a plan before executing changes."}];function ce(r){if(r instanceof Error)return r.message;if(typeof r=="string")return r;if(r&&typeof r=="object"&&typeof r.message=="string")return r.message;try{const c=JSON.stringify(r);return c===void 0?String(r):c}catch{return String(r)}}function Tr(r){const c=r.trim().toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").replace(/-{2,}/g,"-");return c?c===Ce||c.startsWith(`${Ce}-`)?c.slice(0,48).replace(/-+$/,""):`${Ce}-${c}`.slice(0,48).replace(/-+$/,""):""}function Yt(r,c){return r==="5h"?"5-hour":r==="weekly"?"Weekly":c}const jr=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];function Zt(r,c){if(!r)return"";const b=Date.parse(r);if(!Number.isFinite(b))return"";const g=b-c,x=new Date(b),U=x.getFullYear()===new Date(c).getFullYear()&&x.getMonth()===new Date(c).getMonth()&&x.getDate()===new Date(c).getDate(),W=Se=>String(Se).padStart(2,"0"),ge=`${W(x.getHours())}:${W(x.getMinutes())}`,ue=U?ge:`${jr[x.getMonth()]} ${x.getDate()} ${ge}`;if(g<=0)return`resets ${ue}`;const we=Math.max(1,Math.round(g/6e4)),m=Math.floor(we/1440),v=Math.floor(we%1440/60),he=we%60,Pe=m>0?`${m}d ${v}h`:v>0?`${v}h ${he}m`:`${he}m`;return`resets ${ue} (${Pe})`}const tt=5;function Kt(r,c=!1){const b=c?'<circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="27 14" stroke-linecap="round"><animateTransform attributeName="transform" type="rotate" from="0 8 8" to="360 8 8" dur="0.9s" repeatCount="indefinite"/></circle>':'<circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.5"/>';if(r<=0)return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${b}</svg>`;if(r>=100)return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${b}<circle cx="8" cy="8" r="4.75" fill="currentColor"/></svg>`;const g=2.375,x=2*Math.PI*g,U=(r/100*x).toFixed(3);return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${b}<circle cx="8" cy="8" r="${g}" fill="none" stroke="currentColor" stroke-width="${2*g}" stroke-dasharray="${U} ${x.toFixed(3)}" transform="rotate(-90 8 8)"/></svg>`}const Or=Object.fromEntries(Array.from({length:100/tt+1},(r,c)=>{const b=c*tt;return[[`quota${b}`,Kt(b)],[`activity${b}`,Kt(b,!0)]]}).flat());function bt(r){return Math.max(0,Math.min(100,Math.ceil((1-r.remainingFraction)*100-1e-9)))}function Lr(r,c){const b=(c??"").toLowerCase(),g=b.includes("claude")||b.includes("gpt")?/claude|gpt/i:b.includes("gemini")||b.includes("orchestrator")?/gemini|orchestrator/i:null;if(g)return r.find(x=>g.test(x.name))??r.find(x=>g.test(x.description))}function Rr(r){return r>=90?"low":r>=75?"warn":"ok"}function Br(r){return r.map(c=>c.updated?`${c.name}: ${c.modelCount} models`:`${c.name}: no answer, list unchanged`).join(`
`)||"No Antigravity profiles configured."}function Fr(r,c){return r.error?r.error:r.groups.map(b=>{const g=b.buckets.map(x=>{const U=bt(x),W=Zt(x.resetTime,c);return`${Yt(x.window,x.name)} ${U}% used${W?` (${W})`:""}`});return`${b.name}: ${g.join(" · ")}`}).join(`
`)}const Ur=`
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
`,Wr=$e.Plugin.define({icons:Or,setup(r){r.add($e.Style,Ur);const c=n.getOwner(),b=(t,a)=>n.runWithOwner(c,()=>r.dialogs.open(t,a)),g=()=>r.client.rpc(ur),[x,U]=n.createSignal([{id:Ce,name:"Antigravity (ACP)",runnerType:"native",distro:null,binaryPath:null,source:"builtin",removable:!1,modelCount:9}]),[W,ge]=n.createSignal(!0),[ue,we]=n.createSignal([]),m=t=>t?t===Ce||t.startsWith(`${Ce}-`)?!0:x().some(a=>a.id===t):!1,v=(t,a)=>`${a}:${t}`,he=new Map,Pe=new Set,Se=new Set,Te=new Map,je=gr(),Oe=new Map,Le=new Map,He=new Map,Ge=new Map,Re=new Map,Be=t=>{const a=(He.get(t)??0)+1;return He.set(t,a),a},Me=t=>{let a=he.get(t);return a||(a=n.createSignal(void 0),he.set(t,a)),a},I=t=>({...t?{location:{directory:t}}:{},signal:r.signal}),ht=new Map,vt=new Set,rt=new Set,Je=t=>{let a=ht.get(t);return a||(a=n.createSignal(),ht.set(t,a)),a},wt=async(t,a,s)=>{const i=v(t,a);if(!t||r.signal.aborted||rt.has(i))return;vt.add(i),rt.add(i);const[l,$]=Je(i),w=l();try{const y=await g().getActivity({sessionID:t,profileId:a},I(s));!r.signal.aborted&&l()===w&&$(y)}catch{}finally{rt.delete(i)}},at=async t=>{if(!r.signal.aborted)try{const a=await g().listProfiles({},I(t));return r.signal.aborted||(U(a.profiles),ge(a.wslSupported),we(a.wslDistros)),a}catch{return}};at();const[De,xt]=n.createSignal({codeModeEnabled:!0,mode:"auto",rememberLast:!1});let nt=0;const it=async t=>{if(r.signal.aborted)return;const a=++nt;try{const s=await g().getDefaults({},I(t));!r.signal.aborted&&a===nt&&xt(s)}catch{}},$t=t=>{nt++,xt(t)};it();const Fe=(t,a,s,i)=>{const l=v(t,a);if(i!==void 0){const y=Ge.get(l)??0;if(i<y)return;Ge.set(l,i)}else Ge.set(l,He.get(l)??0);const[$,w]=Me(l);n.untrack($),Pe.add(l),Te.delete(l),w(s),je.update(l,s),s.starting||Le.delete(l),s.starting&&!r.signal.aborted&&n.untrack(()=>ct(t,a,void 0))},Ie=(t,a,s,i=!1)=>{if(!t||r.signal.aborted)return Promise.resolve();const l=v(t,a);if(!i){if(Pe.has(l)||Se.has(l))return Promise.resolve();const y=Te.get(l);if(y!==void 0&&Date.now()-y<Jt)return Promise.resolve()}const $=Be(l);Se.add(l);const w=g().getState({sessionID:t,profileId:a},I(s)).then(y=>{r.signal.aborted||Fe(t,a,y,$)}).catch(()=>{Te.set(l,Date.now())}).finally(()=>{Se.delete(l)});return Re.set(l,w),w.finally(()=>{Re.get(l)===w&&Re.delete(l)}),w},st=new Map,Qe=new Set,ot=new Set,Ke=new Map,Ct=new Map,St=t=>{let a=st.get(t);return a||(a=n.createSignal(void 0),st.set(t,a)),a},lt=(t,a)=>{if(a.error||a.groups.length===0||a.fetchedAt<(Ct.get(t)??0))return;const[s,i]=St(t);(!s()||a.fetchedAt>=s().fetchedAt)&&i(a)},Xt=(t,a)=>{if(Qe.has(t)||r.signal.aborted)return;Qe.add(t);const s=Ke.get(t)??0,i=()=>(Ke.get(t)??0)===s;queueMicrotask(()=>{g().getUsage({force:!1,profileId:t},I(a)).then(l=>{!r.signal.aborted&&i()&&lt(t,l)}).catch(()=>{}).finally(()=>{i()&&Qe.delete(t)})})},dt=g().events;dt?.on&&dt.on("usageChanged",t=>{const a=t?.data;a?.profileId&&a.usage&&lt(a.profileId,a.usage)},{signal:r.signal}),dt?.on("activityChanged",({data:t})=>{Je(v(t.sessionID,t.profileId))[1]({items:t.items})},{signal:r.signal});const er=t=>{Ke.set(t,(Ke.get(t)??0)+1),Ct.set(t,Date.now()),Qe.delete(t),st.get(t)?.[1](void 0),ot.delete(t)},tr=(t,a,s)=>{const i=v(t,a);if(!t||Pe.has(i)||Se.has(i))return;const l=Te.get(i);l!==void 0&&Date.now()-l<Jt||queueMicrotask(()=>{n.untrack(()=>Ie(t,a,s,!1))})},rr=(t,a,s)=>{if(!t||r.signal.aborted)return;const i=v(t,a);if(!je.shouldRequest(i,n.untrack(()=>Me(i)[0]())))return;const l=Be(i);g().warmSession({sessionID:t,profileId:a},I(s)).then($=>{je.reply(i,$),!r.signal.aborted&&Fe(t,a,$,l)}).catch(()=>{je.fail(i)})},ct=(t,a,s)=>{const i=v(t,a);if(!t||r.signal.aborted||Oe.has(i))return;const l=Le.get(i)??0;Le.set(i,l+1);const $=Math.min(1500*Math.pow(2,l),12e3);Oe.set(i,setTimeout(()=>{if(Oe.delete(i),r.signal.aborted)return;if(!n.untrack(()=>Me(i)[0]())?.starting){Le.delete(i);return}const y=()=>Ie(t,a,s,!0),D=Re.get(i);(D?D.then(y,y):y()).finally(()=>{if(r.signal.aborted)return;n.untrack(()=>Me(i)[0]())?.starting&&n.untrack(()=>ct(t,a,s))})},$))},ze=()=>{const t=r.sessions.current();if(!t)return;const a=t.directory??t.location?.directory;return{sessionID:t.id,directory:a}},kt=t=>{const a=r.screen.current();if(!a?.composer?.setModel)return!1;const s=["gemini-4-neon","gemini-4-argon","claude-sonnet-5-5","claude-opus-5-5"];for(const i of s)if(a.composer.setModel({providerID:t,modelID:i}))return!0;return!1},Ve=()=>{const a=r.screen.current()?.composer?.model()?.providerID;return m(a)?a:Ce},gt=t=>{const a=ze();at(a?.directory),b(s=>{const i=t?.trim()||"Antigravity 2 (WSL)",[l,$]=n.createSignal(i),[w,y]=n.createSignal(""),[D,Y]=n.createSignal(ue()[0]??"Ubuntu"),[T,B]=n.createSignal(!0),[N,j]=n.createSignal(!1),[Z,z]=n.createSignal(null),[H,G]=n.createSignal(!1),[E,J]=n.createSignal(null),[k,Q]=n.createSignal(!1);n.createEffect(()=>{const f=ue();f.length>0&&!D().trim()&&Y(f[0])});const X=()=>w().trim()||Tr(l()),ve=()=>`wsl -d ${/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(D().trim())?D().trim():"Ubuntu"} -- bash -lc "curl -fsSL https://antigravity.google/cli/install.sh | bash && agy acp --login"`,C=async()=>{const f=D().trim();if(!(!f||N())){j(!0),J(null);try{const p=await g().checkWslDistro({distro:f},I(a?.directory));z(p)}catch(p){z({installed:!1,resolvedPath:null,error:ce(p)})}finally{j(!1)}}},A=async()=>{try{await r.system.copy(ve()),Q(!0),setTimeout(()=>Q(!1),2e3)}catch{}},oe=async()=>{if(!H()){J(null),G(!0);try{const f=await g().addProfile({name:l().trim(),...w().trim()?{id:w().trim()}:{},distro:D().trim()},I(a?.directory));U(f.profiles),T()&&setTimeout(()=>{kt(f.profile.id)},150),r.toast.show({title:`Added ${f.profile.name}`,description:f.warning?f.warning:`WSL2 (${f.profile.distro}) profile ready and hot-reloaded.`,variant:f.warning?"default":"success",duration:f.warning?12e3:5e3}),s.close()}catch(f){J(ce(f))}finally{G(!1)}}};return e.createComponent(r.ui.Dialog,{title:"Add Antigravity Profile (WSL2)",description:"Run a second isolated Antigravity account concurrently inside WSL2 on Windows.",size:"normal",get children(){var f=mr(),p=f.firstChild,_=p.firstChild,q=_.nextSibling,K=p.nextSibling,ae=K.firstChild,ee=ae.nextSibling,pe=ee.nextSibling,fe=K.nextSibling,ye=fe.firstChild,xe=ye.nextSibling,ke=fe.nextSibling,ne=ke.nextSibling;return e.insert(f,e.createComponent(n.Show,{get when(){return!W()},get children(){return fr()}}),p),e.insert(f,e.createComponent(n.Show,{get when(){return E()},children:S=>(()=>{var te=mt(),P=te.firstChild;return e.insert(P,S),te})()}),p),q.$$input=S=>$(S.currentTarget.value),ee.$$input=S=>y(S.currentTarget.value),e.insert(pe,()=>`Provider ID: ${X()||"(enter a name)"}`),e.insert(f,e.createComponent(n.Show,{get when(){return ue().length>0},get children(){var S=yr(),te=S.firstChild,P=te.nextSibling;return e.insert(P,e.createComponent(n.For,{get each(){return ue()},children:me=>(()=>{var ie=br();return ie.$$click=()=>{Y(me),z(null)},e.insert(ie,me),e.effect(()=>e.setAttribute(ie,"aria-pressed",D()===me)),ie})()})),S}}),fe),xe.$$input=S=>{Y(S.currentTarget.value),z(null)},e.insert(ke,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",get busy(){return N()},get disabled(){return!W()||!D().trim()},onClick:()=>{C()},children:"Check WSL agy"})),e.insert(f,e.createComponent(n.Show,{get when(){return Z()},children:S=>e.createComponent(n.Show,{get when(){return S().installed},get fallback(){return(()=>{var te=vr(),P=te.firstChild,me=P.firstChild,ie=P.nextSibling,Ae=ie.firstChild;return e.insert(me,()=>S().error||"agy not found in this WSL2 distro. Install and sign in first:"),e.insert(Ae,ve),e.insert(ie,e.createComponent(r.ui.Button,{size:"small",variant:"ghost",onClick:()=>{A()},get children(){return k()?"Copied":"Copy"}}),null),te})()},get children(){var te=hr(),P=te.firstChild;return e.insert(P,()=>`Found agy in WSL2: ${S().resolvedPath}`),te}})}),ne),e.insert(f,e.createComponent(r.ui.Switch,{label:"Select in current composer",description:"Switch the active session's model selector to this profile after creating it.",get checked(){return T()},onChange:B}),ne),e.insert(ne,e.createComponent(r.ui.Button,{size:"small",variant:"ghost",onClick:()=>s.close(),children:"Cancel"}),null),e.insert(ne,e.createComponent(r.ui.Button,{size:"small",variant:"contrast",get busy(){return H()},get disabled(){return!W()||!l().trim()||!D().trim()},onClick:()=>{oe()},children:"Add profile"}),null),e.effect(()=>e.setAttribute(ee,"placeholder",X()||"antigravity-acp-2")),e.effect(()=>q.value=l()),e.effect(()=>ee.value=w()),e.effect(()=>xe.value=D()),f}})})};function ut(t){return(()=>{var a=wr(),s=a.firstChild;return e.insert(a,e.createComponent(n.Show,{get when(){return t.busy},get children(){return e.createComponent(r.ui.Loader,{size:"small"})}}),s),s.$$click=()=>t.onToggle(),e.effect(i=>{var l=t.checked,$=t.labelledBy,w=t.describedBy,y=t.busy||t.disabled;return l!==i.e&&e.setAttribute(s,"aria-checked",i.e=l),$!==i.t&&e.setAttribute(s,"aria-labelledby",i.t=$),w!==i.a&&e.setAttribute(s,"aria-describedby",i.a=w),y!==i.o&&(s.disabled=i.o=y),i},{e:void 0,t:void 0,a:void 0,o:void 0}),a})()}const At=()=>{const t=ze();at(t?.directory),b(a=>{const[s,i]=n.createSignal(null),[l,$]=n.createSignal(null),[w,y]=n.createSignal(void 0),[D,Y]=n.createSignal(null),[T,B]=n.createSignal(null),N=n.createUniqueId(),j=`${N}-tools`,Z=`${N}-tools-hint`,z=`${N}-mode`,H=`${N}-mode-hint`,G=`${N}-remember`,E=`${N}-remember-hint`,[J,k]=n.createSignal(!1),Q=async()=>{if(!(J()||r.signal.aborted)){Y(null),k(!0);try{const C=await g().getDefaults({},I(t?.directory));if(r.signal.aborted)return;y(C),$t(C)}catch(C){r.signal.aborted||Y(ce(C))}finally{k(!1)}}};Q();const X=async(C,A)=>{const oe=w();if(!(T()!==null||!oe||oe[C]===A)){Y(null),B(()=>C);try{const f=await g().setDefaults({[C]:A},I(t?.directory));if(r.signal.aborted)return;y(f),$t(f);const p=ze();p?.sessionID&&Ie(p.sessionID,Ve(),p.directory,!0)}catch(f){r.signal.aborted||Y(ce(f))}finally{B(null)}}},ve=async C=>{if(!s()){$(null),i(C.id);try{const A=await g().removeProfile({profileId:C.id},I(t?.directory));U(A.profiles),er(C.id),r.toast.show({title:`Removed ${C.name}`,variant:"success"})}catch(A){$(ce(A))}finally{i(null)}}};return e.createComponent(r.ui.Dialog,{title:"Manage Antigravity Profiles",description:"Switch between or manage isolated Antigravity ACP profiles.",size:"normal",get children(){var C=xr(),A=C.firstChild,oe=A.nextSibling;oe.firstChild;var f=oe.nextSibling;return e.insert(C,e.createComponent(n.Show,{get when(){return l()},children:p=>(()=>{var _=mt(),q=_.firstChild;return e.insert(q,p),_})()}),A),e.insert(A,e.createComponent(n.For,{get each(){return x()},children:p=>(()=>{var _=$r(),q=_.firstChild,K=q.firstChild,ae=K.firstChild,ee=ae.nextSibling,pe=K.nextSibling,fe=q.nextSibling;return e.insert(ae,()=>p.name),e.insert(ee,(()=>{var ye=e.memo(()=>p.runnerType==="wsl");return()=>ye()?`WSL2 · ${p.distro}`:"Native"})()),e.insert(pe,()=>`${p.id} · ${p.modelCount} models`),e.insert(fe,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",onClick:()=>{kt(p.id),a.close()},children:"Use"}),null),e.insert(fe,e.createComponent(n.Show,{get when(){return p.removable},get children(){return e.createComponent(r.ui.Button,{size:"small",variant:"ghost",get busy(){return s()===p.id},onClick:()=>{ve(p)},children:"Remove"})}}),null),_})()})),e.insert(oe,e.createComponent(n.Show,{get when(){return D()},children:p=>(()=>{var _=mt(),q=_.firstChild;return e.insert(q,p),e.insert(_,e.createComponent(n.Show,{get when(){return!w()},get children(){return e.createComponent(r.ui.Button,{size:"small",variant:"neutral",get busy(){return J()},onClick:()=>{Q()},children:"Retry"})}}),null),_})()}),null),e.insert(oe,e.createComponent(n.Show,{get when(){return w()},get fallback(){return e.createComponent(n.Show,{get when(){return!D()},get children(){return e.createComponent(r.ui.Loader,{size:"small"})}})},children:p=>[(()=>{var _=Cr(),q=_.firstChild,K=q.nextSibling,ae=K.firstChild,ee=ae.firstChild,pe=ee.nextSibling,fe=K.nextSibling,ye=fe.firstChild,xe=ye.nextSibling,ke=xe.nextSibling;return e.setAttribute(ee,"id",j),e.setAttribute(pe,"id",Z),e.insert(K,e.createComponent(ut,{get checked(){return p().codeModeEnabled},get busy(){return T()==="codeModeEnabled"},get disabled(){return T()!==null},labelledBy:j,describedBy:Z,onToggle:()=>{X("codeModeEnabled",!p().codeModeEnabled)}}),null),e.setAttribute(ye,"id",z),e.setAttribute(xe,"aria-labelledby",z),e.insert(xe,e.createComponent(n.For,{each:et,children:ne=>(()=>{var S=Ht(),te=S.firstChild;return S.$$click=()=>{X("mode",ne.id)},e.setAttribute(S,"aria-describedby",H),e.insert(te,()=>ne.label),e.insert(S,e.createComponent(n.Show,{get when(){return p().mode===ne.id},get children(){var P=Nt();return e.insert(P,e.createComponent(r.ui.Icon,{name:"check-small",size:"small"})),P}}),null),e.effect(P=>{var me=p().mode===ne.id,ie=ne.detail,Ae=T()!==null;return me!==P.e&&e.setAttribute(S,"aria-pressed",P.e=me),ie!==P.t&&e.setAttribute(S,"title",P.t=ie),Ae!==P.a&&(S.disabled=P.a=Ae),P},{e:void 0,t:void 0,a:void 0}),S})()})),e.setAttribute(ke,"id",H),_})(),(()=>{var _=Sr(),q=_.firstChild,K=q.firstChild,ae=K.nextSibling;return e.setAttribute(K,"id",G),e.setAttribute(ae,"id",E),e.insert(_,e.createComponent(ut,{get checked(){return p().rememberLast},get busy(){return T()==="rememberLast"},get disabled(){return T()!==null},labelledBy:G,describedBy:E,onToggle:()=>{X("rememberLast",!p().rememberLast)}}),null),_})()]}),null),e.insert(f,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",onClick:()=>{a.close(),gt()},children:"+ Add profile"}),null),e.insert(f,e.createComponent(r.ui.Button,{size:"small",variant:"contrast",onClick:()=>a.close(),children:"Done"}),null),C}})})};function ar(t){const a=n.createUniqueId(),[s,i]=n.createSignal(null),[l,$]=n.createSignal(!1),[w,y]=n.createSignal(!1),[D,Y]=n.createSignal(void 0),[T,B]=n.createSignal(!1),[N,j]=n.createSignal(null),[Z,z]=n.createSignal(Date.now()),H=()=>t.session.id,G=()=>t.session.directory,E=()=>{const o=t.screen.composer.model()?.providerID;return m(o)?o:Ce},J=()=>x().find(o=>o.id===E()),k=()=>Me(v(H(),E()))[0](),Q=n.createMemo(()=>{const o=Je(v(H(),E()))[0]()?.items??[];return new Map(o.map(d=>[d.id,d]))}),X=()=>[...Q().keys()],ve=n.createMemo(()=>Q().size>0),C=n.createMemo(()=>[...Q().values()].filter(o=>o.kind==="command").length),[A,oe]=n.createSignal(!1),f=n.createMemo(()=>ve()&&A()),[p,_]=n.createSignal(Date.now());n.createEffect(()=>{if(!f())return;_(Date.now());const o=setInterval(()=>_(Date.now()),1e3);n.onCleanup(()=>clearInterval(o))});let q;const K=async(o=!1)=>{const d=E();if(!(T()&&q===d)){q=d,B(!0);try{const h=await g().getUsage({force:o,profileId:d},I(G()));if(!r.signal.aborted){if(lt(d,h),E()!==d)return;Y(h),z(Date.now())}}catch(h){!r.signal.aborted&&E()===d&&Y({fetchedAt:Date.now(),groups:[],error:ce(h)})}finally{q===d&&(q=void 0,B(!1))}}};n.createEffect(()=>{const o=H(),d=E(),h=G();n.untrack(()=>{Ie(o,d,h,!0),K(!1),wt(o,d,h)})}),n.createEffect(()=>{const o=k()?.cooldownUntil;if(!o||o<=Date.now())return;z(Date.now());const d=setInterval(()=>{const h=Date.now();z(h),h>=o&&clearInterval(d)},1e3);n.onCleanup(()=>clearInterval(d))});const ae=()=>k()?.mode??De().mode,ee=()=>k()?.codeModeEnabled??De().codeModeEnabled,pe=()=>H().length>0&&k()===void 0,fe=()=>et.find(o=>o.id===ae())??et[0],ye=()=>{const o=k()?.cooldownUntil;if(!o)return 0;const d=o-Z();return d>0?Math.ceil(d/1e3):0},xe=()=>{const o=k();return o?.busy||o?.starting?"busy":ye()>0?"cooldown":o?.lastError?"error":o?.connected?"connected":"idle"},ke=()=>{const o=k();if(o?.busy)return"Running";if(o?.starting)return"Starting...";const d=ye();return d>0?`Cooldown · ${d}s`:o?.lastError?"Error":o?.connected?"Connected":"Standby"},ne=()=>{const o=N();if(o)return{tone:"danger",text:o};const d=ye(),h=k();if(d>0)return{tone:"warning",text:`Circuit breaker paused requests for ${d}s after upstream API error${h?.lastError?`: ${h.lastError}`:"."}`};if(h?.lastError)return{tone:"danger",text:h.lastError}},S=()=>{const o=k();return o?o.codeModeEnabled?o.relayedToolCount>0?`OpenCode tools (${o.relayedToolCount})`:"OpenCode tools":"OpenCode tools off":De().codeModeEnabled?"OpenCode tools":"OpenCode tools off"},te=async o=>{if(s()!==null||pe()||ae()===o)return;const d=H(),h=E(),se=G();j(null),i(o);const Ue=Be(v(d,h));try{const le=await g().setMode({sessionID:d,profileId:h,mode:o},I(se));Fe(d,h,le,Ue),De().rememberLast&&it(se)}catch(le){j(ce(le))}finally{i(null)}},P=async o=>{if(l()||pe()||ee()===o)return;const d=H(),h=E(),se=G();j(null),$(!0);const Ue=Be(v(d,h));try{const le=await g().setCodeMode({sessionID:d,profileId:h,codeModeEnabled:o},I(se));Fe(d,h,le,Ue),De().rememberLast&&it(se);const _e=Wt(le.stoppedCommands);r.toast.show({title:o?"OpenCode tools on":"OpenCode tools off",description:(o?"OpenCode subagents, execute, web tools and MCP are relayed to agy. This chat continues in a fresh agy session with a text handoff of the conversation.":"agy keeps only its own tools (questions still work). This chat continues in a fresh agy session with a text handoff of the conversation.")+(_e?` ${_e}`:""),variant:_e?"default":"success",..._e?{duration:1e4}:{}})}catch(le){j(ce(le))}finally{$(!1)}},me=async o=>{j(null);try{const d=await g().stopCommand({sessionID:H(),profileId:E(),id:o},I(G()));r.toast.show(d.asked?{title:"Asked Antigravity to stop this command",description:"Not guaranteed: agy stops it with its own task tool. The row goes away once the command ends.",variant:"default"}:{title:"Antigravity can't be asked right now",description:"The command may have ended, or agy is between steps. Try again in a moment.",variant:"error"})}catch(d){j(ce(d))}},ie=async()=>{if(w())return;const o=H(),d=E(),h=G();j(null),y(!0);try{const se=await g().reloadModels({profileId:d},I(h));Ie(o,d,h,!0),r.toast.show({title:"Antigravity models refreshed",description:`${se.modelCount} models available`,variant:"success"})}catch(se){j(ce(se))}finally{y(!1)}},Ae=`${a}-mode`,_t=`${a}-mode-hint`,Pt=`${a}-bridge`,Mt=`${a}-bridge-hint`;return(()=>{var o=Pr(),d=o.firstChild,h=d.firstChild,se=h.firstChild,Ue=se.nextSibling,le=h.nextSibling,_e=le.firstChild,Ye=d.nextSibling,Dt=Ye.firstChild,nr=Dt.firstChild,pt=Dt.nextSibling,It=pt.nextSibling,zt=Ye.nextSibling,Et=zt.firstChild,qt=Et.firstChild,ft=qt.firstChild,ir=ft.nextSibling,Tt=zt.nextSibling,jt=Tt.firstChild,sr=jt.firstChild,Ze=sr.nextSibling,or=Ze.firstChild,lr=jt.nextSibling,Ot=Tt.nextSibling,Lt=Ot.nextSibling;return e.insert(Ue,(()=>{var u=e.memo(()=>J()?.runnerType==="wsl");return()=>u()?`${J().name} · ${ke()}`:ke()})()),e.insert(le,e.createComponent(n.Show,{get when(){return J()?.runnerType==="wsl"},get children(){var u=kr();return e.insert(u,()=>`WSL2 · ${J().distro}`),u}}),_e),e.insert(_e,S),e.insert(o,e.createComponent(n.Show,{get when(){return ne()},children:u=>(()=>{var M=Mr(),V=M.firstChild,re=V.nextSibling;return e.insert(V,e.createComponent(r.ui.Icon,{get name(){return u().tone==="warning"?"warning":"circle-exclamation"},size:"small"})),e.insert(re,()=>u().text),e.effect(O=>{var L=u().tone,F=u().text;return L!==O.e&&e.setAttribute(M,"data-tone",O.e=L),F!==O.t&&e.setAttribute(M,"title",O.t=F),O},{e:void 0,t:void 0}),M})()}),Ye),e.insert(o,e.createComponent(n.Show,{get when(){return ve()},get children(){var u=Ar(),M=u.firstChild,V=M.firstChild,re=V.firstChild,O=V.nextSibling,L=O.firstChild;return e.setAttribute(u,"aria-labelledby",`${a}-running`),M.$$click=()=>oe(!A()),e.setAttribute(V,"id",`${a}-running`),e.insert(O,()=>Q().size,L),e.insert(O,()=>Q().size===1?"agent":"agents",null),e.insert(u,e.createComponent(n.Show,{get when(){return A()},get children(){return e.createComponent(n.For,{get each(){return X()},children:F=>{const R=()=>Q().get(F);return(()=>{var de=Ir(),Ee=de.firstChild,qe=Ee.nextSibling;return e.insert(Ee,()=>R()?.label),e.insert(qe,()=>pr(p()-(R()?.startedAt??p())),null),e.insert(qe,(()=>{var be=e.memo(()=>(R()?.toolCount??0)>0);return()=>be()?` · ~${R()?.toolCount} ${R()?.toolCount===1?"tool":"tools"}`:""})(),null),e.insert(de,e.createComponent(n.Show,{get when(){return R()?.lastAction},children:be=>(()=>{var We=zr();return e.insert(We,be),e.effect(()=>e.setAttribute(We,"title",be())),We})()}),null),e.insert(de,e.createComponent(n.Show,{get when(){return R()?.kind==="command"},get children(){var be=Dr();return be.$$click=()=>{me(F)},be}}),null),e.effect(()=>e.setAttribute(Ee,"title",R()?.description||R()?.label)),de})()}})}}),null),e.effect(F=>{var R=A(),de=A();return R!==F.e&&e.setAttribute(M,"aria-expanded",F.e=R),de!==F.t&&e.setAttribute(re,"data-open",F.t=de),F},{e:void 0,t:void 0}),u}}),Ye),e.setAttribute(nr,"id",Ae),e.setAttribute(pt,"aria-labelledby",Ae),e.insert(pt,e.createComponent(n.For,{each:et,children:u=>{const M=()=>ae()===u.id,V=()=>s()===u.id;return(()=>{var re=Ht(),O=re.firstChild;return re.$$click=()=>{te(u.id)},e.setAttribute(re,"aria-describedby",_t),e.insert(O,()=>u.label),e.insert(re,e.createComponent(n.Show,{get when(){return!V()},get fallback(){return e.createComponent(r.ui.Loader,{size:"small"})},get children(){return e.createComponent(n.Show,{get when(){return M()},get children(){var L=Nt();return e.insert(L,e.createComponent(r.ui.Icon,{name:"check-small",size:"small"})),L}})}}),null),e.effect(L=>{var F=M(),R=s()!==null||pe();return F!==L.e&&e.setAttribute(re,"aria-pressed",L.e=F),R!==L.t&&(re.disabled=L.t=R),L},{e:void 0,t:void 0}),re})()}})),e.setAttribute(It,"id",_t),e.insert(It,()=>fe().detail),e.setAttribute(ft,"id",Pt),e.insert(ft,(()=>{var u=e.memo(()=>!!(ee()&&(k()?.relayedToolCount??0)>0));return()=>u()?`OpenCode tools (${k().relayedToolCount})`:"OpenCode tools"})()),e.setAttribute(ir,"id",Mt),e.insert(qt,e.createComponent(n.Show,{get when(){return C()>0},get children(){var u=_r();return e.insert(u,()=>`Switching stops the ${C()===1?"command":`${C()} commands`} Antigravity is running (see Running now).`),u}}),null),e.insert(Et,e.createComponent(ut,{get checked(){return ee()},get busy(){return l()},get disabled(){return pe()},labelledBy:Pt,describedBy:Mt,onToggle:()=>{P(!ee())}}),null),Ze.$$click=()=>{K(!0)},e.insert(Ze,e.createComponent(n.Show,{get when(){return T()},get fallback(){return e.createComponent(r.ui.Icon,{name:"refresh",size:"small"})},get children(){return e.createComponent(r.ui.Loader,{size:"small"})}}),or),e.insert(lr,e.createComponent(n.Show,{get when(){return D()},get fallback(){return(()=>{var u=Gt();return e.insert(u,()=>T()?"Loading quota...":"Click Refresh to load quota."),u})()},children:u=>e.createComponent(n.Show,{get when(){return e.memo(()=>!u().error)()&&u().groups.length>0},get fallback(){return(()=>{var M=Gt();return e.insert(M,()=>u().error??"No quota data available."),M})()},get children(){return e.createComponent(n.For,{get each(){return u().groups},children:M=>(()=>{var V=Er(),re=V.firstChild;return e.insert(re,()=>M.name),e.insert(V,e.createComponent(n.For,{get each(){return M.buckets},children:O=>{const L=bt(O),F=Rr(L),R=()=>Zt(O.resetTime,Z());return(()=>{var de=qr(),Ee=de.firstChild,qe=Ee.firstChild,be=qe.firstChild,We=qe.nextSibling,dr=Ee.nextSibling,Rt=dr.firstChild;return e.insert(qe,()=>Yt(O.window,O.name),be),e.insert(be,`${L}% used`),e.insert(We,R),e.setAttribute(Rt,"data-tone",F),e.setStyleProperty(Rt,"width",`${L}%`),e.effect(()=>e.setAttribute(de,"title",O.description)),de})()}}),null),e.effect(()=>e.setAttribute(re,"title",M.description)),V})()})}})})),e.insert(Ot,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",icon:"refresh",get busy(){return w()},class:"agy-action-btn",onClick:()=>{ie()},get children(){return`Models (${k()?.modelCount??9})`}})),e.insert(Lt,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",icon:"plus",onClick:()=>gt(),children:"Add profile"}),null),e.insert(Lt,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",onClick:()=>At(),children:"Manage"}),null),e.effect(u=>{var M=xe(),V=T();return M!==u.e&&e.setAttribute(se,"data-state",u.e=M),V!==u.t&&(Ze.disabled=u.t=V),u},{e:void 0,t:void 0}),o})()}return r.add($e.ComposerPill,{id:"controls",order:1e3,show(t){const a=t.screen.composer.model();if(!m(a?.providerID))return;const s=a.providerID,i=t.session.id,l=t.session.directory,$=v(i,s),[w]=n.untrack(()=>Me($));tr(i,s,l),n.untrack(()=>rr(i,s,l));const y=w(),D=y?.mode??De().mode,Y=!!(y?.cooldownUntil&&y.cooldownUntil>Date.now());y?.starting&&n.untrack(()=>ct(i,s,l));const[T]=n.untrack(()=>Je($));i&&!vt.has($)&&n.untrack(()=>{wt(i,s,l)});const B=T()?.items.length??0,N=B?`${B} ${B===1?"agent":"agents"} · ${Qt[D]}`:Qt[D],j=r.icons;let Z,z="Standby";y?.busy?(Z="success",z="Running"):y?.starting?z="Starting...":Y?(Z="warning",z="Cooldown"):y?.lastError?(Z="danger",z="Error"):y?.connected&&(Z="success",z="Connected");const G=`${x().find(A=>A.id===s)?.name??"Antigravity ACP"} - ${z}${B?` · ${B} ${B===1?"agent":"agents"}`:""}`;ot.has(s)||(ot.add(s),n.untrack(()=>Xt(s,l)));const[E]=n.untrack(()=>St(s)),J=E(),k=J?Lr(J.groups,a?.modelID):void 0,Q=k?k.buckets:(J?.groups??[]).flatMap(A=>A.buckets);if(Q.length===0)return{icon:B?j.activity0:"brain",label:N,title:G,tone:Z};const X=Math.max(...Q.map(bt)),ve=Math.min(100,Math.max(0,Math.round(X/tt)*tt)),C=X>=90?"danger":X>=75?"warning":void 0;return{icon:j[`${B?"activity":"quota"}${ve}`]??"brain",label:X>=75?`${X}% · ${N}`:N,title:`${G}${k?` (${k.name})`:""}`,tone:C??Z}},menu:t=>ar(t)}),r.add($e.Command,()=>({id:"add-profile",title:"Antigravity ACP: Add Profile",description:"Add a second isolated Antigravity account via WSL2 (Windows)",keywords:"antigravity agy profile wsl account add new setup",section:"model",slash:{name:"agy-add-profile",arguments:!0},run:t=>{gt(typeof t=="string"?t:void 0)}})),r.add($e.Command,()=>({id:"profiles",title:"Antigravity ACP: Manage Profiles",description:"View, switch, or remove Antigravity ACP profiles",keywords:"antigravity agy profiles accounts manage wsl remove",section:"model",slash:{name:"agy-profiles"},run:()=>{At()}})),r.add($e.Command,()=>({id:"reset",title:"Antigravity ACP: Reset Session",section:"session",slash:{name:"agy-reset"},run:async()=>{const t=ze();if(!t)return;const a=Ve(),s=Be(v(t.sessionID,a)),i=await g().resetSession({sessionID:t.sessionID,profileId:a},I(t.directory));Fe(t.sessionID,a,i,s);const l=Wt(i.stoppedCommands);r.toast.show(l?{title:"Antigravity ACP session reset",description:l,variant:"default",duration:1e4}:{title:"Antigravity ACP session reset",variant:"success"})}})),r.add($e.Command,()=>({id:"reload",title:"Antigravity ACP: Refresh Models",section:"model",slash:{name:"agy-refresh-models"},run:async()=>{const t=ze(),a=Ve(),s=r.toast.show({title:"Refreshing Antigravity models...",variant:"loading",persistent:!0});try{const{profiles:i}=await g().refreshModels({},I(t?.directory));t&&Ie(t.sessionID,a,t.directory,!0),r.toast.show({title:i.some(l=>!l.updated)?"Some Antigravity models weren't refreshed":"Antigravity models refreshed",description:Br(i),variant:"default",duration:1e4})}catch(i){r.toast.show({title:"Couldn't refresh the models",description:ce(i),variant:"error"})}finally{s.dismiss()}}})),r.add($e.Command,()=>({id:"usage",title:"Antigravity ACP: Show Quota & Resets",section:"session",slash:{name:"agy-usage"},run:async()=>{const t=ze(),a=Ve(),s=await g().getUsage({force:!0,profileId:a},I(t?.directory));r.toast.show({title:s.error?"Antigravity quota error":"Antigravity Quota & Resets",description:Fr(s,Date.now()),variant:s.error?"error":"default",duration:1e4})}})),()=>{he.clear(),Pe.clear(),Se.clear(),Te.clear(),je.clear(),He.clear(),Ge.clear(),Re.clear();for(const t of Oe.values())clearTimeout(t);Oe.clear(),Le.clear()}}});e.delegateEvents(["input","click"]);exports.default=Wr;
