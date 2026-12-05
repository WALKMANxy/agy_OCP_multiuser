"use strict";Object.defineProperties(exports,{__esModule:{value:!0},[Symbol.toStringTag]:{value:"Module"}});const e=require("solid-js/web"),n=require("solid-js"),ve=require("@opencode/plugin/gui"),nr=require("@opencode/plugin/rpc");function ir(r){const p=(()=>Date.now()),G=new Set,R=new Map,ne=new Map,oe=m=>!!m&&(m.starting||m.warmed||m.connected),fe=m=>{const h=Math.min((ne.get(m)?.ms??3e4)*2,9e5);ne.set(m,{until:p()+h,ms:h}),R.delete(m)};return{shouldRequest(m,h){if(G.has(m)||h?.starting||h?.connected)return!1;const xe=p();return h?.warmed&&(R.get(m)??0)>xe||(ne.get(m)?.until??0)>xe?!1:(G.add(m),!0)},reply(m,h){if(G.delete(m),!oe(h))return fe(m);ne.delete(m),R.set(m,p()+3e5)},fail(m){G.delete(m),fe(m)},update(m,h){oe(h)||R.delete(m)},clear(){G.clear(),R.clear(),ne.clear()}}}const Ft=["auto","accept-edits","default","plan"],Et={type:"object",properties:{codeModeEnabled:{type:"boolean"},mode:{type:"string",enum:Ft},rememberLast:{type:"boolean"}},required:["codeModeEnabled","mode","rememberLast"],additionalProperties:!1},dt={type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"}},required:["sessionID"],additionalProperties:!1},qt={type:"array",items:{type:"object",properties:{id:{type:"string"},kind:{type:"string",enum:["subagent"]},label:{type:"string"},description:{type:"string"},startedAt:{type:"number"},toolCount:{type:"integer",minimum:0},lastAction:{type:"string"}},required:["id","kind","label","description","startedAt","toolCount"],additionalProperties:!1}},Te={type:"object",properties:{sessionID:{type:"string"},mode:{type:"string",enum:["auto","accept-edits","default","plan"]},codeModeEnabled:{type:"boolean"},starting:{type:"boolean"},acpSessionId:{anyOf:[{type:"string"},{type:"null"}]},connected:{type:"boolean"},warmed:{type:"boolean"},busy:{type:"boolean"},modelCount:{type:"number"},relayedToolCount:{type:"number"},lastError:{anyOf:[{type:"string"},{type:"null"}]},cooldownUntil:{anyOf:[{type:"number"},{type:"null"}]}},required:["sessionID","mode","codeModeEnabled","starting","acpSessionId","connected","warmed","busy","modelCount","relayedToolCount","lastError","cooldownUntil"],additionalProperties:!1},He={type:"object",properties:{id:{type:"string"},name:{type:"string"},runnerType:{type:"string",enum:["native","wsl"]},distro:{anyOf:[{type:"string"},{type:"null"}]},binaryPath:{anyOf:[{type:"string"},{type:"null"}]},source:{type:"string",enum:["builtin","option","registry"]},removable:{type:"boolean"},modelCount:{type:"number"}},required:["id","name","runnerType","distro","binaryPath","source","removable","modelCount"],additionalProperties:!1},Lt={type:"object",properties:{fetchedAt:{type:"number"},groups:{type:"array",items:{type:"object",properties:{name:{type:"string"},description:{type:"string"},buckets:{type:"array",items:{type:"object",properties:{id:{type:"string"},name:{type:"string"},window:{type:"string"},remainingFraction:{type:"number"},resetTime:{anyOf:[{type:"string"},{type:"null"}]},description:{type:"string"}},required:["id","name","window","remainingFraction","resetTime","description"],additionalProperties:!1}}},required:["name","description","buckets"],additionalProperties:!1}},error:{anyOf:[{type:"string"},{type:"null"}]}},required:["fetchedAt","groups","error"],additionalProperties:!1},sr=nr.Rpc.define({id:"antigravity-acp",methods:{getState:{input:dt,output:Te},setMode:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"},mode:{type:"string",enum:["auto","accept-edits","default","plan"]}},required:["sessionID","mode"],additionalProperties:!1},output:Te},setCodeMode:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"},codeModeEnabled:{type:"boolean"}},required:["sessionID","codeModeEnabled"],additionalProperties:!1},output:Te},resetSession:{input:dt,output:Te},warmSession:{input:{type:"object",properties:{sessionID:{type:"string"},profileId:{type:"string"}},additionalProperties:!1},output:Te},reloadModels:{input:{type:"object",properties:{profileId:{type:"string"}},additionalProperties:!1},output:{type:"object",properties:{modelCount:{type:"number"}},required:["modelCount"],additionalProperties:!1}},getUsage:{input:{type:"object",properties:{force:{type:"boolean"},profileId:{type:"string"}},additionalProperties:!1},output:Lt},getActivity:{input:{...dt,required:["sessionID","profileId"]},output:{type:"object",properties:{items:qt},required:["items"],additionalProperties:!1}},listProfiles:{input:{type:"object",properties:{},additionalProperties:!1},output:{type:"object",properties:{profiles:{type:"array",items:He},platform:{type:"string"},wslSupported:{type:"boolean"},wslDistros:{type:"array",items:{type:"string"}}},required:["profiles","platform","wslSupported","wslDistros"],additionalProperties:!1}},checkWslDistro:{input:{type:"object",properties:{distro:{type:"string"},binaryPath:{type:"string"}},required:["distro"],additionalProperties:!1},output:{type:"object",properties:{installed:{type:"boolean"},resolvedPath:{anyOf:[{type:"string"},{type:"null"}]},error:{anyOf:[{type:"string"},{type:"null"}]}},required:["installed","resolvedPath","error"],additionalProperties:!1}},addProfile:{input:{type:"object",properties:{name:{type:"string"},id:{type:"string"},distro:{type:"string"},binaryPath:{type:"string"}},required:["name","distro"],additionalProperties:!1},output:{type:"object",properties:{profile:He,profiles:{type:"array",items:He},agyInstalled:{type:"boolean"},agyPath:{anyOf:[{type:"string"},{type:"null"}]},warning:{anyOf:[{type:"string"},{type:"null"}]}},required:["profile","profiles","agyInstalled","agyPath","warning"],additionalProperties:!1}},getDefaults:{input:{type:"object",properties:{},additionalProperties:!1},output:Et},setDefaults:{input:{type:"object",properties:{codeModeEnabled:{type:"boolean"},mode:{type:"string",enum:Ft},rememberLast:{type:"boolean"}},additionalProperties:!1},output:Et},removeProfile:{input:{type:"object",properties:{profileId:{type:"string"}},required:["profileId"],additionalProperties:!1},output:{type:"object",properties:{removedId:{type:"string"},profiles:{type:"array",items:He}},required:["removedId","profiles"],additionalProperties:!1}}},events:{activityChanged:{schema:{type:"object",properties:{profileId:{type:"string"},sessionID:{type:"string"},items:qt},required:["profileId","sessionID","items"],additionalProperties:!1}},usageChanged:{schema:{type:"object",properties:{profileId:{type:"string"},usage:Lt},required:["profileId","usage"],additionalProperties:!1}}}});function or(r){const p=Math.max(0,Math.floor(r/1e3)),v=Math.floor(p/60);return v?`${v}m ${p%60}s`:`${p}s`}var lr=e.template("<div role=alert class=agy-alert data-tone=warning><span class=agy-alert-body>Adding a WSL2 Antigravity profile is currently supported on Windows only."),dr=e.template("<div class=agy-sec><span class=agy-sec-title>Detected WSL2 distributions</span><div class=agy-distro-chips>"),cr=e.template('<div class=agy-dialog-body><label class=agy-field><span class=agy-field-label>Display name</span><input type=text class=agy-input placeholder="Antigravity 2 (WSL)"></label><label class=agy-field><span class=agy-field-label>Profile ID</span><input type=text class=agy-input><span class=agy-field-hint></span></label><label class=agy-field><span class=agy-field-label>WSL2 distribution</span><input type=text class=agy-input placeholder=Ubuntu></label><div class=agy-actions-row></div><div class=agy-dialog-footer>'),ct=e.template("<div role=alert class=agy-alert data-tone=danger><span class=agy-alert-body>"),gr=e.template("<button type=button class=agy-distro-chip>"),ur=e.template('<div class=agy-alert data-tone=warning style="background:rgba(74, 222, 128, 0.12);border-color:rgba(74, 222, 128, 0.3);color:#86efac"><span class=agy-alert-body>'),pr=e.template("<div class=agy-sec><div role=alert class=agy-alert data-tone=warning><span class=agy-alert-body></span></div><div class=agy-cmd-box><span>"),fr=e.template("<span class=agy-switch-wrap><button type=button role=switch class=agy-switch><span class=agy-switch-thumb aria-hidden=true>"),yr=e.template("<div class=agy-dialog-body><div class=agy-profile-list></div><div class=agy-settings><span class=agy-settings-title>Settings</span></div><div class=agy-dialog-footer>"),mr=e.template("<div class=agy-profile-row><div class=agy-profile-meta><div class=agy-profile-title><span></span><span class=agy-chip></span></div><span class=agy-profile-sub></span></div><div class=agy-profile-actions>"),br=e.template(`<div class=agy-settings-group><div class=agy-settings-group-head><span class=agy-sec-title>Defaults for new chats</span><span class=agy-hint>All profiles. Existing chats keep their own settings.</span></div><div class=agy-switch-row><div class=agy-switch-text><span class=agy-switch-label>OpenCode tools</span><span class=agy-hint>The model also gets OpenCode's own tools, relayed over the plugin's local MCP relay: OpenCode subagents on any model, execute, OpenCode's web tools, and your MCP servers. File and shell tools are not relayed: agy keeps using its own. Questions work either way (agy's question form is shown through OpenCode). The tool list is added to the context once per chat (about 2,000 tokens with the usual tools, then read from cache). Switching it mid-chat makes agy rebuild the conversation (a fresh session with a text handoff, a full-price context rebuild), so pick it before you start.</span></div></div><div class=agy-sec><span class=agy-switch-label>Approval mode</span><div role=group class="agy-mode-grid agy-mode-grid-4"></div><p class=agy-hint>Ask and Accept edits stop unattended subagents at a permission prompt.`),vr=e.template("<div class=agy-switch-row><div class=agy-switch-text><span class=agy-switch-label>Remember my last choice</span><span class=agy-hint>When on, what you pick in the chat popover (OpenCode tools, approval mode) becomes the default for the next new chat. When off, new chats always use the defaults above."),Tt=e.template("<span class=agy-check-icon aria-hidden=true>"),Ot=e.template("<button type=button class=agy-seg-btn><span>"),hr=e.template("<span class=agy-chip>"),wr=e.template("<section class=agy-sec><span class=agy-sec-title>Running now"),xr=e.template("<div class=agy-pop><div class=agy-status><div class=agy-status-main><span class=agy-dot aria-hidden=true></span><span class=agy-status-text></span></div><div class=agy-meta-chips><span class=agy-chip></span></div></div><div class=agy-sec><div class=agy-sec-head><span class=agy-sec-title>Approval mode</span></div><div role=group class=agy-mode-grid></div><p class=agy-hint></p></div><div class=agy-sec><div class=agy-switch-row><div class=agy-switch-text><span class=agy-switch-label></span><span class=agy-hint>Subagents, execute, MCP</span></div></div></div><div class=agy-sec><div class=agy-sec-head><span class=agy-sec-title>Quota &amp; resets</span><button type=button class=agy-usage-refresh><span>Refresh</span></button></div><div class=agy-usage-card></div></div><div class=agy-actions></div><div class=agy-actions-row>"),$r=e.template("<div role=alert class=agy-alert><span class=agy-alert-icon aria-hidden=true></span><span class=agy-alert-body>"),Cr=e.template("<div class=agy-activity-row><span class=agy-activity-label></span><span class=agy-activity-stats>"),Sr=e.template("<span class=agy-activity-action>"),jt=e.template("<p class=agy-hint>"),kr=e.template("<div class=agy-usage-group><span class=agy-usage-group-title>"),_r=e.template("<div class=agy-usage-bucket><div class=agy-usage-row><span class=agy-usage-label><span class=agy-usage-pct></span></span><span class=agy-usage-reset></span></div><div class=agy-usage-track><div class=agy-usage-fill>");const he="antigravity-acp",Bt=1e4,Rt={auto:"Auto","accept-edits":"Accept edits",default:"Ask",plan:"Plan"},Qe=[{id:"auto",label:"Auto",detail:"Approves edits and shell commands automatically."},{id:"accept-edits",label:"Accept edits",detail:"Approves file edits; prompts before shell commands."},{id:"default",label:"Ask",detail:"Prompts before file edits and shell commands."},{id:"plan",label:"Plan",detail:"Creates a plan before executing changes."}];function pe(r){if(r instanceof Error)return r.message;if(typeof r=="string")return r;if(r&&typeof r=="object"&&typeof r.message=="string")return r.message;try{const p=JSON.stringify(r);return p===void 0?String(r):p}catch{return String(r)}}function Ar(r){const p=r.trim().toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").replace(/-{2,}/g,"-");return p?p===he||p.startsWith(`${he}-`)?p.slice(0,48).replace(/-+$/,""):`${he}-${p}`.slice(0,48).replace(/-+$/,""):""}function Wt(r,p){return r==="5h"?"5-hour":r==="weekly"?"Weekly":p}function Nt(r,p){if(!r)return"";const v=Date.parse(r);if(!Number.isFinite(v))return"";const f=v-p,C=new Date(v),R=C.getFullYear()===new Date(p).getFullYear()&&C.getMonth()===new Date(p).getMonth()&&C.getDate()===new Date(p).getDate()?C.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}):C.toLocaleDateString([],{month:"short",day:"numeric"})+" "+C.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});if(f<=0)return`resets ${R}`;const ne=Math.max(1,Math.round(f/6e4)),oe=Math.floor(ne/1440),fe=Math.floor(ne%1440/60),m=ne%60,h=oe>0?`${oe}d ${fe}h`:fe>0?`${fe}h ${m}m`:`${m}m`;return`resets ${R} (${h})`}const Je=5;function Ut(r,p=!1){const v=p?'<circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="27 14" stroke-linecap="round"><animateTransform attributeName="transform" type="rotate" from="0 8 8" to="360 8 8" dur="0.9s" repeatCount="indefinite"/></circle>':'<circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.5"/>';if(r<=0)return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${v}</svg>`;if(r>=100)return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${v}<circle cx="8" cy="8" r="4.75" fill="currentColor"/></svg>`;const f=2.375,C=2*Math.PI*f,G=(r/100*C).toFixed(3);return`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${v}<circle cx="8" cy="8" r="${f}" fill="none" stroke="currentColor" stroke-width="${2*f}" stroke-dasharray="${G} ${C.toFixed(3)}" transform="rotate(-90 8 8)"/></svg>`}const Pr=Object.fromEntries(Array.from({length:100/Je+1},(r,p)=>{const v=p*Je;return[[`quota${v}`,Ut(v)],[`activity${v}`,Ut(v,!0)]]}).flat());function gt(r){return Math.max(0,Math.min(100,Math.ceil((1-r.remainingFraction)*100-1e-9)))}function Mr(r,p){const v=(p??"").toLowerCase(),f=v.includes("claude")||v.includes("gpt")?/claude|gpt/i:v.includes("gemini")||v.includes("orchestrator")?/gemini|orchestrator/i:null;if(f)return r.find(C=>f.test(C.name))??r.find(C=>f.test(C.description))}function Dr(r){return r>=90?"low":r>=75?"warn":"ok"}function Ir(r,p){return r.error?r.error:r.groups.map(v=>{const f=v.buckets.map(C=>{const G=gt(C),R=Nt(C.resetTime,p);return`${Wt(C.window,C.name)} ${G}% used${R?` (${R})`:""}`});return`${v.name}: ${f.join(" · ")}`}).join(`
`)}const zr=`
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
`,Er=ve.Plugin.define({icons:Pr,setup(r){r.add(ve.Style,zr);const p=n.getOwner(),v=(t,a)=>n.runWithOwner(p,()=>r.dialogs.open(t,a)),f=()=>r.client.rpc(sr),[C,G]=n.createSignal([{id:he,name:"Antigravity (ACP)",runnerType:"native",distro:null,binaryPath:null,source:"builtin",removable:!1,modelCount:9}]),[R,ne]=n.createSignal(!0),[oe,fe]=n.createSignal([]),m=t=>t?t===he||t.startsWith(`${he}-`)?!0:C().some(a=>a.id===t):!1,h=(t,a)=>`${a}:${t}`,xe=new Map,Oe=new Set,Ae=new Set,Pe=new Map,Me=ir(),De=new Map,Ie=new Map,je=new Map,Be=new Map,ze=new Map,Ee=t=>{const a=(je.get(t)??0)+1;return je.set(t,a),a},$e=t=>{let a=xe.get(t);return a||(a=n.createSignal(void 0),xe.set(t,a)),a},E=t=>({...t?{location:{directory:t}}:{},signal:r.signal}),ut=new Map,pt=new Set,Ke=new Set,Re=t=>{let a=ut.get(t);return a||(a=n.createSignal(),ut.set(t,a)),a},ft=async(t,a,o)=>{const s=h(t,a);if(!t||r.signal.aborted||Ke.has(s))return;pt.add(s),Ke.add(s);const[l,$]=Re(s),w=l();try{const y=await f().getActivity({sessionID:t,profileId:a},E(o));!r.signal.aborted&&l()===w&&$(y)}catch{}finally{Ke.delete(s)}},Ve=async t=>{if(!r.signal.aborted)try{const a=await f().listProfiles({},E(t));return r.signal.aborted||(G(a.profiles),ne(a.wslSupported),fe(a.wslDistros)),a}catch{return}};Ve();const[Ce,yt]=n.createSignal({codeModeEnabled:!0,mode:"auto",rememberLast:!1});let Ye=0;const Ze=async t=>{if(r.signal.aborted)return;const a=++Ye;try{const o=await f().getDefaults({},E(t));!r.signal.aborted&&a===Ye&&yt(o)}catch{}},mt=t=>{Ye++,yt(t)};Ze();const qe=(t,a,o,s)=>{const l=h(t,a);if(s!==void 0){const y=Be.get(l)??0;if(s<y)return;Be.set(l,s)}else Be.set(l,je.get(l)??0);const[$,w]=$e(l);n.untrack($),Oe.add(l),Pe.delete(l),w(o),Me.update(l,o),o.starting||Ie.delete(l),o.starting&&!r.signal.aborted&&n.untrack(()=>at(t,a,void 0))},Se=(t,a,o,s=!1)=>{if(!t||r.signal.aborted)return Promise.resolve();const l=h(t,a);if(!s){if(Oe.has(l)||Ae.has(l))return Promise.resolve();const y=Pe.get(l);if(y!==void 0&&Date.now()-y<Bt)return Promise.resolve()}const $=Ee(l);Ae.add(l);const w=f().getState({sessionID:t,profileId:a},E(o)).then(y=>{r.signal.aborted||qe(t,a,y,$)}).catch(()=>{Pe.set(l,Date.now())}).finally(()=>{Ae.delete(l)});return ze.set(l,w),w.finally(()=>{ze.get(l)===w&&ze.delete(l)}),w},Xe=new Map,Ue=new Set,et=new Set,Fe=new Map,bt=new Map,vt=t=>{let a=Xe.get(t);return a||(a=n.createSignal(void 0),Xe.set(t,a)),a},tt=(t,a)=>{if(a.error||a.groups.length===0||a.fetchedAt<(bt.get(t)??0))return;const[o,s]=vt(t);(!o()||a.fetchedAt>=o().fetchedAt)&&s(a)},Gt=(t,a)=>{if(Ue.has(t)||r.signal.aborted)return;Ue.add(t);const o=Fe.get(t)??0,s=()=>(Fe.get(t)??0)===o;queueMicrotask(()=>{f().getUsage({force:!1,profileId:t},E(a)).then(l=>{!r.signal.aborted&&s()&&tt(t,l)}).catch(()=>{}).finally(()=>{s()&&Ue.delete(t)})})},rt=f().events;rt?.on&&rt.on("usageChanged",t=>{const a=t?.data;a?.profileId&&a.usage&&tt(a.profileId,a.usage)},{signal:r.signal}),rt?.on("activityChanged",({data:t})=>{Re(h(t.sessionID,t.profileId))[1]({items:t.items})},{signal:r.signal});const Ht=t=>{Fe.set(t,(Fe.get(t)??0)+1),bt.set(t,Date.now()),Ue.delete(t),Xe.get(t)?.[1](void 0),et.delete(t)},Qt=(t,a,o)=>{const s=h(t,a);if(!t||Oe.has(s)||Ae.has(s))return;const l=Pe.get(s);l!==void 0&&Date.now()-l<Bt||queueMicrotask(()=>{n.untrack(()=>Se(t,a,o,!1))})},Jt=(t,a,o)=>{if(!t||r.signal.aborted)return;const s=h(t,a);if(!Me.shouldRequest(s,n.untrack(()=>$e(s)[0]())))return;const l=Ee(s);f().warmSession({sessionID:t,profileId:a},E(o)).then($=>{Me.reply(s,$),!r.signal.aborted&&qe(t,a,$,l)}).catch(()=>{Me.fail(s)})},at=(t,a,o)=>{const s=h(t,a);if(!t||r.signal.aborted||De.has(s))return;const l=Ie.get(s)??0;Ie.set(s,l+1);const $=Math.min(1500*Math.pow(2,l),12e3);De.set(s,setTimeout(()=>{if(De.delete(s),r.signal.aborted)return;if(!n.untrack(()=>$e(s)[0]())?.starting){Ie.delete(s);return}const y=()=>Se(t,a,o,!0),M=ze.get(s);(M?M.then(y,y):y()).finally(()=>{if(r.signal.aborted)return;n.untrack(()=>$e(s)[0]())?.starting&&n.untrack(()=>at(t,a,o))})},$))},ke=()=>{const t=r.sessions.current();if(!t)return;const a=t.directory??t.location?.directory;return{sessionID:t.id,directory:a}},ht=t=>{const a=r.screen.current();if(!a?.composer?.setModel)return!1;const o=["gemini-4-neon","gemini-4-argon","claude-sonnet-5-5","claude-opus-5-5"];for(const s of o)if(a.composer.setModel({providerID:t,modelID:s}))return!0;return!1},We=()=>{const a=r.screen.current()?.composer?.model()?.providerID;return m(a)?a:he},nt=t=>{const a=ke();Ve(a?.directory),v(o=>{const s=t?.trim()||"Antigravity 2 (WSL)",[l,$]=n.createSignal(s),[w,y]=n.createSignal(""),[M,H]=n.createSignal(oe()[0]??"Ubuntu"),[T,B]=n.createSignal(!0),[U,F]=n.createSignal(!1),[Q,q]=n.createSignal(null),[J,K]=n.createSignal(!1),[O,W]=n.createSignal(null),[_,ee]=n.createSignal(!1);n.createEffect(()=>{const g=oe();g.length>0&&!M().trim()&&H(g[0])});const V=()=>w().trim()||Ar(l()),ge=()=>`wsl -d ${/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(M().trim())?M().trim():"Ubuntu"} -- bash -lc "curl -fsSL https://antigravity.google/cli/install.sh | bash && agy acp --login"`,S=async()=>{const g=M().trim();if(!(!g||U())){F(!0),W(null);try{const c=await f().checkWslDistro({distro:g},E(a?.directory));q(c)}catch(c){q({installed:!1,resolvedPath:null,error:pe(c)})}finally{F(!1)}}},D=async()=>{try{await r.system.copy(ge()),ee(!0),setTimeout(()=>ee(!1),2e3)}catch{}},Y=async()=>{if(!J()){W(null),K(!0);try{const g=await f().addProfile({name:l().trim(),...w().trim()?{id:w().trim()}:{},distro:M().trim()},E(a?.directory));G(g.profiles),T()&&setTimeout(()=>{ht(g.profile.id)},150),r.toast.show({title:`Added ${g.profile.name}`,description:g.warning?g.warning:`WSL2 (${g.profile.distro}) profile ready and hot-reloaded.`,variant:g.warning?"default":"success",duration:g.warning?12e3:5e3}),o.close()}catch(g){W(pe(g))}finally{K(!1)}}};return e.createComponent(r.ui.Dialog,{title:"Add Antigravity Profile (WSL2)",description:"Run a second isolated Antigravity account concurrently inside WSL2 on Windows.",size:"normal",get children(){var g=cr(),c=g.firstChild,k=c.firstChild,L=k.nextSibling,Z=c.nextSibling,te=Z.firstChild,ie=te.nextSibling,ye=ie.nextSibling,le=Z.nextSibling,me=le.firstChild,be=me.nextSibling,_e=le.nextSibling,re=_e.nextSibling;return e.insert(g,e.createComponent(n.Show,{get when(){return!R()},get children(){return lr()}}),c),e.insert(g,e.createComponent(n.Show,{get when(){return O()},children:x=>(()=>{var N=ct(),A=N.firstChild;return e.insert(A,x),N})()}),c),L.$$input=x=>$(x.currentTarget.value),ie.$$input=x=>y(x.currentTarget.value),e.insert(ye,()=>`Provider ID: ${V()||"(enter a name)"}`),e.insert(g,e.createComponent(n.Show,{get when(){return oe().length>0},get children(){var x=dr(),N=x.firstChild,A=N.nextSibling;return e.insert(A,e.createComponent(n.For,{get each(){return oe()},children:se=>(()=>{var i=gr();return i.$$click=()=>{H(se),q(null)},e.insert(i,se),e.effect(()=>e.setAttribute(i,"aria-pressed",M()===se)),i})()})),x}}),le),be.$$input=x=>{H(x.currentTarget.value),q(null)},e.insert(_e,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",get busy(){return U()},get disabled(){return!R()||!M().trim()},onClick:()=>{S()},children:"Check WSL agy"})),e.insert(g,e.createComponent(n.Show,{get when(){return Q()},children:x=>e.createComponent(n.Show,{get when(){return x().installed},get fallback(){return(()=>{var N=pr(),A=N.firstChild,se=A.firstChild,i=A.nextSibling,d=i.firstChild;return e.insert(se,()=>x().error||"agy not found in this WSL2 distro. Install and sign in first:"),e.insert(d,ge),e.insert(i,e.createComponent(r.ui.Button,{size:"small",variant:"ghost",onClick:()=>{D()},get children(){return _()?"Copied":"Copy"}}),null),N})()},get children(){var N=ur(),A=N.firstChild;return e.insert(A,()=>`Found agy in WSL2: ${x().resolvedPath}`),N}})}),re),e.insert(g,e.createComponent(r.ui.Switch,{label:"Select in current composer",description:"Switch the active session's model selector to this profile after creating it.",get checked(){return T()},onChange:B}),re),e.insert(re,e.createComponent(r.ui.Button,{size:"small",variant:"ghost",onClick:()=>o.close(),children:"Cancel"}),null),e.insert(re,e.createComponent(r.ui.Button,{size:"small",variant:"contrast",get busy(){return J()},get disabled(){return!R()||!l().trim()||!M().trim()},onClick:()=>{Y()},children:"Add profile"}),null),e.effect(()=>e.setAttribute(ie,"placeholder",V()||"antigravity-acp-2")),e.effect(()=>L.value=l()),e.effect(()=>ie.value=w()),e.effect(()=>be.value=M()),g}})})};function it(t){return(()=>{var a=fr(),o=a.firstChild;return e.insert(a,e.createComponent(n.Show,{get when(){return t.busy},get children(){return e.createComponent(r.ui.Loader,{size:"small"})}}),o),o.$$click=()=>t.onToggle(),e.effect(s=>{var l=t.checked,$=t.labelledBy,w=t.describedBy,y=t.busy||t.disabled;return l!==s.e&&e.setAttribute(o,"aria-checked",s.e=l),$!==s.t&&e.setAttribute(o,"aria-labelledby",s.t=$),w!==s.a&&e.setAttribute(o,"aria-describedby",s.a=w),y!==s.o&&(o.disabled=s.o=y),s},{e:void 0,t:void 0,a:void 0,o:void 0}),a})()}const wt=()=>{const t=ke();Ve(t?.directory),v(a=>{const[o,s]=n.createSignal(null),[l,$]=n.createSignal(null),[w,y]=n.createSignal(void 0),[M,H]=n.createSignal(null),[T,B]=n.createSignal(null),U=n.createUniqueId(),F=`${U}-tools`,Q=`${U}-tools-hint`,q=`${U}-mode`,J=`${U}-mode-hint`,K=`${U}-remember`,O=`${U}-remember-hint`,[W,_]=n.createSignal(!1),ee=async()=>{if(!(W()||r.signal.aborted)){H(null),_(!0);try{const S=await f().getDefaults({},E(t?.directory));if(r.signal.aborted)return;y(S),mt(S)}catch(S){r.signal.aborted||H(pe(S))}finally{_(!1)}}};ee();const V=async(S,D)=>{const Y=w();if(!(T()!==null||!Y||Y[S]===D)){H(null),B(()=>S);try{const g=await f().setDefaults({[S]:D},E(t?.directory));if(r.signal.aborted)return;y(g),mt(g);const c=ke();c?.sessionID&&Se(c.sessionID,We(),c.directory,!0)}catch(g){r.signal.aborted||H(pe(g))}finally{B(null)}}},ge=async S=>{if(!o()){$(null),s(S.id);try{const D=await f().removeProfile({profileId:S.id},E(t?.directory));G(D.profiles),Ht(S.id),r.toast.show({title:`Removed ${S.name}`,variant:"success"})}catch(D){$(pe(D))}finally{s(null)}}};return e.createComponent(r.ui.Dialog,{title:"Manage Antigravity Profiles",description:"Switch between or manage isolated Antigravity ACP profiles.",size:"normal",get children(){var S=yr(),D=S.firstChild,Y=D.nextSibling;Y.firstChild;var g=Y.nextSibling;return e.insert(S,e.createComponent(n.Show,{get when(){return l()},children:c=>(()=>{var k=ct(),L=k.firstChild;return e.insert(L,c),k})()}),D),e.insert(D,e.createComponent(n.For,{get each(){return C()},children:c=>(()=>{var k=mr(),L=k.firstChild,Z=L.firstChild,te=Z.firstChild,ie=te.nextSibling,ye=Z.nextSibling,le=L.nextSibling;return e.insert(te,()=>c.name),e.insert(ie,(()=>{var me=e.memo(()=>c.runnerType==="wsl");return()=>me()?`WSL2 · ${c.distro}`:"Native"})()),e.insert(ye,()=>`${c.id} · ${c.modelCount} models`),e.insert(le,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",onClick:()=>{ht(c.id),a.close()},children:"Use"}),null),e.insert(le,e.createComponent(n.Show,{get when(){return c.removable},get children(){return e.createComponent(r.ui.Button,{size:"small",variant:"ghost",get busy(){return o()===c.id},onClick:()=>{ge(c)},children:"Remove"})}}),null),k})()})),e.insert(Y,e.createComponent(n.Show,{get when(){return M()},children:c=>(()=>{var k=ct(),L=k.firstChild;return e.insert(L,c),e.insert(k,e.createComponent(n.Show,{get when(){return!w()},get children(){return e.createComponent(r.ui.Button,{size:"small",variant:"neutral",get busy(){return W()},onClick:()=>{ee()},children:"Retry"})}}),null),k})()}),null),e.insert(Y,e.createComponent(n.Show,{get when(){return w()},get fallback(){return e.createComponent(n.Show,{get when(){return!M()},get children(){return e.createComponent(r.ui.Loader,{size:"small"})}})},children:c=>[(()=>{var k=br(),L=k.firstChild,Z=L.nextSibling,te=Z.firstChild,ie=te.firstChild,ye=ie.nextSibling,le=Z.nextSibling,me=le.firstChild,be=me.nextSibling,_e=be.nextSibling;return e.setAttribute(ie,"id",F),e.setAttribute(ye,"id",Q),e.insert(Z,e.createComponent(it,{get checked(){return c().codeModeEnabled},get busy(){return T()==="codeModeEnabled"},get disabled(){return T()!==null},labelledBy:F,describedBy:Q,onToggle:()=>{V("codeModeEnabled",!c().codeModeEnabled)}}),null),e.setAttribute(me,"id",q),e.setAttribute(be,"aria-labelledby",q),e.insert(be,e.createComponent(n.For,{each:Qe,children:re=>(()=>{var x=Ot(),N=x.firstChild;return x.$$click=()=>{V("mode",re.id)},e.setAttribute(x,"aria-describedby",J),e.insert(N,()=>re.label),e.insert(x,e.createComponent(n.Show,{get when(){return c().mode===re.id},get children(){var A=Tt();return e.insert(A,e.createComponent(r.ui.Icon,{name:"check-small",size:"small"})),A}}),null),e.effect(A=>{var se=c().mode===re.id,i=re.detail,d=T()!==null;return se!==A.e&&e.setAttribute(x,"aria-pressed",A.e=se),i!==A.t&&e.setAttribute(x,"title",A.t=i),d!==A.a&&(x.disabled=A.a=d),A},{e:void 0,t:void 0,a:void 0}),x})()})),e.setAttribute(_e,"id",J),k})(),(()=>{var k=vr(),L=k.firstChild,Z=L.firstChild,te=Z.nextSibling;return e.setAttribute(Z,"id",K),e.setAttribute(te,"id",O),e.insert(k,e.createComponent(it,{get checked(){return c().rememberLast},get busy(){return T()==="rememberLast"},get disabled(){return T()!==null},labelledBy:K,describedBy:O,onToggle:()=>{V("rememberLast",!c().rememberLast)}}),null),k})()]}),null),e.insert(g,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",onClick:()=>{a.close(),nt()},children:"+ Add profile"}),null),e.insert(g,e.createComponent(r.ui.Button,{size:"small",variant:"contrast",onClick:()=>a.close(),children:"Done"}),null),S}})})};function Kt(t){const a=n.createUniqueId(),[o,s]=n.createSignal(null),[l,$]=n.createSignal(!1),[w,y]=n.createSignal(!1),[M,H]=n.createSignal(void 0),[T,B]=n.createSignal(!1),[U,F]=n.createSignal(null),[Q,q]=n.createSignal(Date.now()),J=()=>t.session.id,K=()=>t.session.directory,O=()=>{const i=t.screen.composer.model()?.providerID;return m(i)?i:he},W=()=>C().find(i=>i.id===O()),_=()=>$e(h(J(),O()))[0](),ee=n.createMemo(()=>{const i=Re(h(J(),O()))[0]()?.items??[];return new Map(i.map(d=>[d.id,d]))}),V=()=>[...ee().keys()],ge=n.createMemo(()=>ee().size>0),[S,D]=n.createSignal(Date.now());n.createEffect(()=>{if(!ge())return;D(Date.now());const i=setInterval(()=>D(Date.now()),1e3);n.onCleanup(()=>clearInterval(i))});let Y;const g=async(i=!1)=>{const d=O();if(!(T()&&Y===d)){Y=d,B(!0);try{const b=await f().getUsage({force:i,profileId:d},E(K()));if(!r.signal.aborted){if(tt(d,b),O()!==d)return;H(b),q(Date.now())}}catch(b){!r.signal.aborted&&O()===d&&H({fetchedAt:Date.now(),groups:[],error:pe(b)})}finally{Y===d&&(Y=void 0,B(!1))}}};n.createEffect(()=>{const i=J(),d=O(),b=K();n.untrack(()=>{Se(i,d,b,!0),g(!1),ft(i,d,b)})}),n.createEffect(()=>{const i=_()?.cooldownUntil;if(!i||i<=Date.now())return;q(Date.now());const d=setInterval(()=>{const b=Date.now();q(b),b>=i&&clearInterval(d)},1e3);n.onCleanup(()=>clearInterval(d))});const c=()=>_()?.mode??Ce().mode,k=()=>_()?.codeModeEnabled??Ce().codeModeEnabled,L=()=>J().length>0&&_()===void 0,Z=()=>Qe.find(i=>i.id===c())??Qe[0],te=()=>{const i=_()?.cooldownUntil;if(!i)return 0;const d=i-Q();return d>0?Math.ceil(d/1e3):0},ie=()=>{const i=_();return i?.busy||i?.starting?"busy":te()>0?"cooldown":i?.lastError?"error":i?.connected?"connected":"idle"},ye=()=>{const i=_();if(i?.busy)return"Running";if(i?.starting)return"Starting...";const d=te();return d>0?`Cooldown · ${d}s`:i?.lastError?"Error":i?.connected?"Connected":"Standby"},le=()=>{const i=U();if(i)return{tone:"danger",text:i};const d=te(),b=_();if(d>0)return{tone:"warning",text:`Circuit breaker paused requests for ${d}s after upstream API error${b?.lastError?`: ${b.lastError}`:"."}`};if(b?.lastError)return{tone:"danger",text:b.lastError}},me=()=>{const i=_();return i?i.codeModeEnabled?i.relayedToolCount>0?`OpenCode tools (${i.relayedToolCount})`:"OpenCode tools":"OpenCode tools off":Ce().codeModeEnabled?"OpenCode tools":"OpenCode tools off"},be=async i=>{if(o()!==null||L()||c()===i)return;const d=J(),b=O(),ae=K();F(null),s(i);const Le=Ee(h(d,b));try{const de=await f().setMode({sessionID:d,profileId:b,mode:i},E(ae));qe(d,b,de,Le),Ce().rememberLast&&Ze(ae)}catch(de){F(pe(de))}finally{s(null)}},_e=async i=>{if(l()||L()||k()===i)return;const d=J(),b=O(),ae=K();F(null),$(!0);const Le=Ee(h(d,b));try{const de=await f().setCodeMode({sessionID:d,profileId:b,codeModeEnabled:i},E(ae));qe(d,b,de,Le),Ce().rememberLast&&Ze(ae),r.toast.show({title:i?"OpenCode tools on":"OpenCode tools off",description:i?"OpenCode subagents, execute, web tools and MCP are relayed to agy. This chat continues in a fresh agy session with a text handoff of the conversation.":"agy keeps only its own tools (questions still work). This chat continues in a fresh agy session with a text handoff of the conversation.",variant:"success"})}catch(de){F(pe(de))}finally{$(!1)}},re=async()=>{if(w())return;const i=J(),d=O(),b=K();F(null),y(!0);try{const ae=await f().reloadModels({profileId:d},E(b));Se(i,d,b,!0),r.toast.show({title:"Antigravity models refreshed",description:`${ae.modelCount} models available`,variant:"success"})}catch(ae){F(pe(ae))}finally{y(!1)}},x=`${a}-mode`,N=`${a}-mode-hint`,A=`${a}-bridge`,se=`${a}-bridge-hint`;return(()=>{var i=xr(),d=i.firstChild,b=d.firstChild,ae=b.firstChild,Le=ae.nextSibling,de=b.nextSibling,xt=de.firstChild,Ne=d.nextSibling,$t=Ne.firstChild,Vt=$t.firstChild,st=$t.nextSibling,Ct=st.nextSibling,St=Ne.nextSibling,kt=St.firstChild,Yt=kt.firstChild,ot=Yt.firstChild,Zt=ot.nextSibling,_t=St.nextSibling,At=_t.firstChild,Xt=At.firstChild,Ge=Xt.nextSibling,er=Ge.firstChild,tr=At.nextSibling,Pt=_t.nextSibling,Mt=Pt.nextSibling;return e.insert(Le,(()=>{var u=e.memo(()=>W()?.runnerType==="wsl");return()=>u()?`${W().name} · ${ye()}`:ye()})()),e.insert(de,e.createComponent(n.Show,{get when(){return W()?.runnerType==="wsl"},get children(){var u=hr();return e.insert(u,()=>`WSL2 · ${W().distro}`),u}}),xt),e.insert(xt,me),e.insert(i,e.createComponent(n.Show,{get when(){return le()},children:u=>(()=>{var I=$r(),X=I.firstChild,P=X.nextSibling;return e.insert(X,e.createComponent(r.ui.Icon,{get name(){return u().tone==="warning"?"warning":"circle-exclamation"},size:"small"})),e.insert(P,()=>u().text),e.effect(j=>{var z=u().tone,ce=u().text;return z!==j.e&&e.setAttribute(I,"data-tone",j.e=z),ce!==j.t&&e.setAttribute(I,"title",j.t=ce),j},{e:void 0,t:void 0}),I})()}),Ne),e.insert(i,e.createComponent(n.Show,{get when(){return ge()},get children(){var u=wr(),I=u.firstChild;return e.setAttribute(u,"aria-labelledby",`${a}-running`),e.setAttribute(I,"id",`${a}-running`),e.insert(u,e.createComponent(n.For,{get each(){return V()},children:X=>{const P=()=>ee().get(X);return(()=>{var j=Cr(),z=j.firstChild,ce=z.nextSibling;return e.insert(z,()=>P()?.label),e.insert(ce,()=>or(S()-(P()?.startedAt??S())),null),e.insert(ce,(()=>{var ue=e.memo(()=>(P()?.toolCount??0)>0);return()=>ue()?` · ~${P()?.toolCount} ${P()?.toolCount===1?"tool":"tools"}`:""})(),null),e.insert(j,e.createComponent(n.Show,{get when(){return P()?.lastAction},children:ue=>(()=>{var we=Sr();return e.insert(we,ue),e.effect(()=>e.setAttribute(we,"title",ue())),we})()}),null),e.effect(()=>e.setAttribute(z,"title",P()?.description||P()?.label)),j})()}}),null),u}}),Ne),e.setAttribute(Vt,"id",x),e.setAttribute(st,"aria-labelledby",x),e.insert(st,e.createComponent(n.For,{each:Qe,children:u=>{const I=()=>c()===u.id,X=()=>o()===u.id;return(()=>{var P=Ot(),j=P.firstChild;return P.$$click=()=>{be(u.id)},e.setAttribute(P,"aria-describedby",N),e.insert(j,()=>u.label),e.insert(P,e.createComponent(n.Show,{get when(){return!X()},get fallback(){return e.createComponent(r.ui.Loader,{size:"small"})},get children(){return e.createComponent(n.Show,{get when(){return I()},get children(){var z=Tt();return e.insert(z,e.createComponent(r.ui.Icon,{name:"check-small",size:"small"})),z}})}}),null),e.effect(z=>{var ce=I(),ue=o()!==null||L();return ce!==z.e&&e.setAttribute(P,"aria-pressed",z.e=ce),ue!==z.t&&(P.disabled=z.t=ue),z},{e:void 0,t:void 0}),P})()}})),e.setAttribute(Ct,"id",N),e.insert(Ct,()=>Z().detail),e.setAttribute(ot,"id",A),e.insert(ot,(()=>{var u=e.memo(()=>!!(k()&&(_()?.relayedToolCount??0)>0));return()=>u()?`OpenCode tools (${_().relayedToolCount})`:"OpenCode tools"})()),e.setAttribute(Zt,"id",se),e.insert(kt,e.createComponent(it,{get checked(){return k()},get busy(){return l()},get disabled(){return L()},labelledBy:A,describedBy:se,onToggle:()=>{_e(!k())}}),null),Ge.$$click=()=>{g(!0)},e.insert(Ge,e.createComponent(n.Show,{get when(){return T()},get fallback(){return e.createComponent(r.ui.Icon,{name:"refresh",size:"small"})},get children(){return e.createComponent(r.ui.Loader,{size:"small"})}}),er),e.insert(tr,e.createComponent(n.Show,{get when(){return M()},get fallback(){return(()=>{var u=jt();return e.insert(u,()=>T()?"Loading quota...":"Click Refresh to load quota."),u})()},children:u=>e.createComponent(n.Show,{get when(){return e.memo(()=>!u().error)()&&u().groups.length>0},get fallback(){return(()=>{var I=jt();return e.insert(I,()=>u().error??"No quota data available."),I})()},get children(){return e.createComponent(n.For,{get each(){return u().groups},children:I=>(()=>{var X=kr(),P=X.firstChild;return e.insert(P,()=>I.name),e.insert(X,e.createComponent(n.For,{get each(){return I.buckets},children:j=>{const z=gt(j),ce=Dr(z),ue=()=>Nt(j.resetTime,Q());return(()=>{var we=_r(),Dt=we.firstChild,lt=Dt.firstChild,It=lt.firstChild,rr=lt.nextSibling,ar=Dt.nextSibling,zt=ar.firstChild;return e.insert(lt,()=>Wt(j.window,j.name),It),e.insert(It,`${z}% used`),e.insert(rr,ue),e.setAttribute(zt,"data-tone",ce),e.setStyleProperty(zt,"width",`${z}%`),e.effect(()=>e.setAttribute(we,"title",j.description)),we})()}}),null),e.effect(()=>e.setAttribute(P,"title",I.description)),X})()})}})})),e.insert(Pt,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",icon:"refresh",get busy(){return w()},class:"agy-action-btn",onClick:()=>{re()},get children(){return`Models (${_()?.modelCount??9})`}})),e.insert(Mt,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",icon:"plus",onClick:()=>nt(),children:"Add profile"}),null),e.insert(Mt,e.createComponent(r.ui.Button,{size:"small",variant:"neutral",onClick:()=>wt(),children:"Manage"}),null),e.effect(u=>{var I=ie(),X=T();return I!==u.e&&e.setAttribute(ae,"data-state",u.e=I),X!==u.t&&(Ge.disabled=u.t=X),u},{e:void 0,t:void 0}),i})()}return r.add(ve.ComposerPill,{id:"controls",order:1e3,show(t){const a=t.screen.composer.model();if(!m(a?.providerID))return;const o=a.providerID,s=t.session.id,l=t.session.directory,$=h(s,o),[w]=n.untrack(()=>$e($));Qt(s,o,l),n.untrack(()=>Jt(s,o,l));const y=w(),M=y?.mode??Ce().mode,H=!!(y?.cooldownUntil&&y.cooldownUntil>Date.now());y?.starting&&n.untrack(()=>at(s,o,l));const[T]=n.untrack(()=>Re($));s&&!pt.has($)&&n.untrack(()=>{ft(s,o,l)});const B=T()?.items.length??0,U=B?`${B} ${B===1?"agent":"agents"} · ${Rt[M]}`:Rt[M],F=r.icons;let Q,q="Standby";y?.busy?(Q="success",q="Running"):y?.starting?q="Starting...":H?(Q="warning",q="Cooldown"):y?.lastError?(Q="danger",q="Error"):y?.connected&&(Q="success",q="Connected");const K=`${C().find(D=>D.id===o)?.name??"Antigravity ACP"} - ${q}${B?` · ${B} ${B===1?"agent":"agents"}`:""}`;et.has(o)||(et.add(o),n.untrack(()=>Gt(o,l)));const[O]=n.untrack(()=>vt(o)),W=O(),_=W?Mr(W.groups,a?.modelID):void 0,ee=_?_.buckets:(W?.groups??[]).flatMap(D=>D.buckets);if(ee.length===0)return{icon:B?F.activity0:"brain",label:U,title:K,tone:Q};const V=Math.max(...ee.map(gt)),ge=Math.min(100,Math.max(0,Math.round(V/Je)*Je)),S=V>=90?"danger":V>=75?"warning":void 0;return{icon:F[`${B?"activity":"quota"}${ge}`]??"brain",label:V>=75?`${V}% · ${U}`:U,title:`${K}${_?` (${_.name})`:""}`,tone:S??Q}},menu:t=>Kt(t)}),r.add(ve.Command,()=>({id:"add-profile",title:"Antigravity ACP: Add Profile",description:"Add a second isolated Antigravity account via WSL2 (Windows)",keywords:"antigravity agy profile wsl account add new setup",section:"model",slash:{name:"agy-add-profile",arguments:!0},run:t=>{nt(typeof t=="string"?t:void 0)}})),r.add(ve.Command,()=>({id:"profiles",title:"Antigravity ACP: Manage Profiles",description:"View, switch, or remove Antigravity ACP profiles",keywords:"antigravity agy profiles accounts manage wsl remove",section:"model",slash:{name:"agy-profiles"},run:()=>{wt()}})),r.add(ve.Command,()=>({id:"reset",title:"Antigravity ACP: Reset Session",section:"session",slash:{name:"agy-reset"},run:async()=>{const t=ke();if(!t)return;const a=We(),o=Ee(h(t.sessionID,a)),s=await f().resetSession({sessionID:t.sessionID,profileId:a},E(t.directory));qe(t.sessionID,a,s,o),r.toast.show({title:"Antigravity ACP session reset",variant:"success"})}})),r.add(ve.Command,()=>({id:"reload",title:"Antigravity ACP: Reload Models",section:"model",slash:{name:"agy-reload"},run:async()=>{const t=ke(),a=We(),o=await f().reloadModels({profileId:a},E(t?.directory));t&&Se(t.sessionID,a,t.directory,!0),r.toast.show({title:"Antigravity models refreshed",description:`${o.modelCount} models available`,variant:"success"})}})),r.add(ve.Command,()=>({id:"usage",title:"Antigravity ACP: Show Quota & Resets",section:"session",slash:{name:"agy-usage"},run:async()=>{const t=ke(),a=We(),o=await f().getUsage({force:!0,profileId:a},E(t?.directory));r.toast.show({title:o.error?"Antigravity quota error":"Antigravity Quota & Resets",description:Ir(o,Date.now()),variant:o.error?"error":"default",duration:1e4})}})),()=>{xe.clear(),Oe.clear(),Ae.clear(),Pe.clear(),Me.clear(),je.clear(),Be.clear(),ze.clear();for(const t of De.values())clearTimeout(t);De.clear(),Ie.clear()}}});e.delegateEvents(["input","click"]);exports.default=Er;
