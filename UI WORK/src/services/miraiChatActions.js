import { BROWSER_CONNECTORS } from '../components/ConnectorsPanel';
import {
  ACTIVE_SKILL_KEY,
  ACTIVE_SKILL_PROMPT_KEY,
  SKILL_PRESETS,
  compileSkillPrompt,
} from '../components/SkillStudioPanel';

const PERM_LABELS = {
  browser_automation: 'Browser Automation (Reader mode)',
  system_telemetry: 'System Telemetry (Stats & Pulse)',
  web_search: 'Web Search (News, Weather, Wikipedia)',
  workspace_read: 'Workspace Files (Repo read & graph)',
  screen_vision: 'Screen Vision (Screen capture)',
  voice_audio: 'Voice Input (Microphone)',
  device_control: 'Device Control (PC actions)',
};

const PERM_MATCHERS = [
  { key: 'browser_automation', re: /\b(browser automation|browser reader|reader mode)\b/i },
  { key: 'system_telemetry', re: /\b(system telemetry|telemetry|cpu stats|ram stats|stats overview)\b/i },
  { key: 'web_search', re: /\b(web search|live search|internet search)\b/i },
  { key: 'workspace_read', re: /\b(workspace files|workspace read|repo files|brain graph)\b/i },
  { key: 'screen_vision', re: /\b(screen vision|screen capture)\b/i },
  { key: 'voice_audio', re: /\b(voice input|microphone|mic permission|\bmic\b)\b/i },
  { key: 'device_control', re: /\b(device control|pc control|accessibility)\b/i },
];

const THEME_MATCHERS = [
  { id: 'electric_yellow', label: 'Electric Yellow', re: /\belectric yellow\b/i },
  { id: 'deep_red', label: 'Deep Red', re: /\bdeep red\b/i },
  { id: 'bw_fusion', label: 'B&W Fusion', re: /\b(b&w fusion|black and white fusion|bw fusion|monochrome)\b/i },
  { id: 'fusion', label: 'Fusion', re: /\bfusion\b/i },
  { id: 'blue', label: 'Blue', re: /\bblue\b/i },
  { id: 'red', label: 'Red', re: /\bred\b/i },
];

function applySkillProfile(profile) {
  const compiled = profile.enabled ? compileSkillPrompt(profile) : '';
  try {
    localStorage.setItem(ACTIVE_SKILL_KEY, JSON.stringify(profile));
    localStorage.setItem(ACTIVE_SKILL_PROMPT_KEY, compiled);
  } catch {
    /* ignore storage quota */
  }
  window.dispatchEvent(new CustomEvent('mirai:skill-updated'));
}

function loadSkillProfile() {
  try {
    const raw = JSON.parse(localStorage.getItem(ACTIVE_SKILL_KEY) || 'null');
    if (raw && typeof raw === 'object') return raw;
  } catch {
    /* fallback */
  }
  return { ...SKILL_PRESETS[0], enabled: false };
}

/**
 * Matches explicit command-style prompts to activate MIRAI features right from chat.
 * Returns null for normal questions so they proceed untouched to the LLM.
 */
export function runLocalChatAction(rawPrompt, ctx) {
  const text = String(rawPrompt || '').trim();
  if (!text || text.length > 140) return null;
  const low = text.toLowerCase();

  // Never hijack explanatory questions like "what is camera mode?" or "how does skill studio work?"
  if (/^(what is|what are|how do|how does|why is|why does|explain|tell me about)\b/i.test(low)) {
    return null;
  }

  // 1. Permission enable / disable via chat (enabling uses an inline Approve/Deny confirmation card!)
  const wantsEnable = /\b(enable|turn on|activate|allow|grant|unlock)\b/i.test(low);
  const wantsDisable = /\b(disable|turn off|deactivate|revoke|block)\b/i.test(low);
  if (wantsEnable || wantsDisable) {
    for (const pm of PERM_MATCHERS) {
      if (pm.re.test(low)) {
        const label = PERM_LABELS[pm.key] || pm.key;
        if (wantsDisable) {
          ctx.setBackendPerm?.(pm.key, false);
          return {
            body: `Turned off **${label}**.`,
            effort: 'low',
          };
        }
        return {
          body: `Ready to enable **${label}** — tap **Approve** below to turn it on.`,
          effort: 'low',
          pendingPermGrant: { key: pm.key, label },
        };
      }
    }
  }

  // 2. Skill Studio enable / disable / preset switch / reset
  if (/\b(reset skill|reset custom skill|clear skill)\b/i.test(low)) {
    applySkillProfile({ ...SKILL_PRESETS[0], enabled: false });
    return { body: 'Reset **Skill Studio** back to default MIRAI.', effort: 'low' };
  }
  if (/\b(turn off|disable|deactivate)\b.*\b(custom skill|skill studio|skill)\b/i.test(low)) {
    applySkillProfile({ ...loadSkillProfile(), enabled: false });
    return { body: 'Turned off your custom **Skill Studio** profile.', effort: 'low' };
  }
  for (const preset of SKILL_PRESETS) {
    const shortName = preset.name.toLowerCase();
    const keyHit =
      low.includes(shortName) ||
      (preset.id === 'reviewer' && /\bcode reviewer\b/.test(low)) ||
      (preset.id === 'tutor' && /\b(exam tutor|study tutor)\b/.test(low)) ||
      (preset.id === 'strategist' && /\bstrategist\b/.test(low)) ||
      (preset.id === 'exec' && /\bexecutive\b/.test(low)) ||
      (preset.id === 'researcher' && /\bresearcher\b/.test(low)) ||
      (preset.id === 'balanced' && /\bjarvis\b/.test(low));
    if (keyHit && /\b(activate|enable|turn on|use|switch|apply|set|shape)\b/.test(low)) {
      applySkillProfile({ ...preset, enabled: true });
      return {
        body: `Activated **${preset.name}** in Skill Studio — every reply now uses that style.`,
        effort: 'low',
      };
    }
  }
  if (/\b(turn on|enable|activate)\b.*\b(custom skill|skill studio|my skill)\b/i.test(low)) {
    const cur = loadSkillProfile();
    applySkillProfile({ ...cur, enabled: true });
    ctx.openHub?.('skill_studio');
    return {
      body: `Enabled **Skill Studio** (${cur.name || 'Custom'}) and opened the panel so you can tweak rules.`,
      effort: 'low',
    };
  }
  if (/\b(open|show|launch|go to)\b.*\b(skill studio|my skill|shape mirai)\b/i.test(low)) {
    ctx.openHub?.('skill_studio');
    return { body: 'Opened **Skill Studio**.', effort: 'low' };
  }

  // 3. Connectors show / hide / open Browser (10)
  if (/\b(hide|collapse)\b.*\bconnectors?\b/i.test(low)) {
    ctx.openHub?.('connectors');
    setTimeout(() => window.dispatchEvent(new CustomEvent('mirai:connectors-visibility', { detail: { show: false } })), 80);
    return { body: 'Hidden all 20 system/app connectors.', effort: 'low' };
  }
  if (/\b(show|reveal|unhide|list)\b.*\b(all |20 )?connectors?\b/i.test(low)) {
    ctx.openHub?.('connectors');
    setTimeout(() => window.dispatchEvent(new CustomEvent('mirai:connectors-visibility', { detail: { show: true } })), 80);
    return { body: 'Opened Workspace Hub and revealed all 20 connectors.', effort: 'low' };
  }
  if (/\b(open|show)\b.*\bbrowser connectors?\b/i.test(low)) {
    ctx.openHub?.('connectors');
    return { body: 'Opened **Browser (10)** connectors.', effort: 'low' };
  }

  // 4. Search inside a Browser Connector (e.g. "search google for React hooks")
  const searchMatch = text.match(/^(?:search|look up)\s+(google|youtube|github|wikipedia|reddit)\s+(?:for\s+)?(.+)$/i);
  if (searchMatch) {
    const targetName = searchMatch[1].toLowerCase();
    const query = searchMatch[2].trim();
    const bc = BROWSER_CONNECTORS.find((b) => b.id === targetName);
    if (bc && bc.searchable) {
      const url = `${bc.url}${encodeURIComponent(query)}`;
      ctx.openBrowser?.(url, bc.mode === 'Live Frame' ? 'embed' : 'reader');
      return { body: `Opened **${bc.name}** searching for "${query}".`, effort: 'low' };
    }
  }

  // 5. Open any of the 10 Browser Connectors directly
  if (/^(?:open|launch|go to)\s+(?:the\s+)?/i.test(low)) {
    for (const bc of BROWSER_CONNECTORS) {
      const matchRe = new RegExp(`\\b${bc.id === 'gdrive' ? '(?:google drive|gdrive|drive)' : bc.name.toLowerCase().replace(' search', '')}\\b`, 'i');
      if (matchRe.test(low)) {
        if (bc.mode === 'New Tab') {
          window.open(bc.home, '_blank', 'noopener,noreferrer');
          return { body: `Opened **${bc.name}** in a new browser tab.`, effort: 'low' };
        }
        ctx.openBrowser?.(bc.home, bc.mode === 'Live Frame' ? 'embed' : 'reader');
        return { body: `Opened **${bc.name}** inside MIRAI Browser (${bc.mode}).`, effort: 'low' };
      }
    }
  }

  // 6. Camera Mode, Built-in Browser, Obsidian Downloader, RIYA, Hub, Settings
  if (/\b(open|start|activate|turn on|launch|enable)\b.*\bcamera\b/i.test(low)) {
    ctx.openCamera?.();
    return { body: 'Opened **Live Camera Mode** — tap **Start Camera** to turn on your webcam.', effort: 'low' };
  }
  if (/\b(open|launch|show)\b.*\b(built[- ]?in browser|inbuilt browser|mirai browser|\bbrowser\b)\b/i.test(low)) {
    ctx.openBrowser?.('', 'embed');
    return { body: 'Opened **MIRAI Built-in Browser**.', effort: 'low' };
  }
  if (/\b(download|export|open)\b.*\b(obsidian|vault)\b/i.test(low)) {
    ctx.openHub?.('vault');
    const base = ctx.apiBase || '';
    const zipLine = base ? `\n- Direct zip download: [mirai-obsidian-vault.zip](${base}/api/obsidian/export.zip)` : '';
    return {
      body: `Opened **Skills & Vault** with the **Obsidian Vault Downloader**.${zipLine}`,
      effort: 'low',
    };
  }
  if (/\b(open|start|launch)\b.*\b(riya|voice mode|voice conversation|conversation mode)\b/i.test(low)) {
    ctx.openRiya?.();
    return { body: 'Opened **RIYA** voice conversation mode.', effort: 'low' };
  }
  if (/\b(open|show)\b.*\b(workspace hub|stats & channels|stats panel)\b/i.test(low)) {
    ctx.openHub?.('overview');
    return { body: 'Opened **Workspace Hub**.', effort: 'low' };
  }
  if (/\b(open|show)\b.*\bscreen vision\b/i.test(low)) {
    ctx.openHub?.('vision');
    return { body: 'Opened **Screen Vision** in Workspace Hub.', effort: 'low' };
  }
  if (/\b(open|show)\b.*\bagents?\b/i.test(low)) {
    ctx.openHub?.('agents');
    return { body: 'Opened **Agents & Autonomy**.', effort: 'low' };
  }
  if (/\b(open|show)\b.*\b(settings|customize)\b/i.test(low)) {
    ctx.openSettings?.('look');
    return { body: 'Opened **Settings**.', effort: 'low' };
  }
  if (/\b(open|show)\b.*\bpermissions?\b/i.test(low)) {
    ctx.openSettings?.('permissions');
    return { body: 'Opened **Settings → Permissions**.', effort: 'low' };
  }
  if (/\b(open|show)\b.*\b(routines?|reminders?|focus timer)\b/i.test(low)) {
    ctx.openSettings?.('routines');
    return { body: 'Opened **Settings → Routines & Focus**.', effort: 'low' };
  }

  // 7. Agentic Cursor toggle & Theme switching & Home / New Chat
  if (/\b(disable|turn off|hide)\b.*\bagentic cursor\b/i.test(low)) {
    ctx.setAgentCursor?.(false);
    return { body: 'Disabled **Agentic Cursor**.', effort: 'low' };
  }
  if (/\b(enable|turn on|show|activate)\b.*\bagentic cursor\b/i.test(low)) {
    ctx.setAgentCursor?.(true);
    return { body: 'Enabled **Agentic Cursor**.', effort: 'low' };
  }
  if (/\b(switch|change|set)\b.*\btheme\b/i.test(low)) {
    for (const t of THEME_MATCHERS) {
      if (t.re.test(low)) {
        ctx.setTheme?.(t.id);
        return { body: `Switched theme to **${t.label}**.`, effort: 'low' };
      }
    }
  }
  if (/^(go home|back to home|home screen)$/i.test(low)) {
    ctx.goHome?.();
    return { body: '', effort: 'low', silent: true };
  }
  if (/^(new chat|start new chat)$/i.test(low)) {
    ctx.createNewChat?.();
    return { body: '', effort: 'low', silent: true };
  }

  return null;
}
