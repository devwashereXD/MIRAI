// MIRAI Autonomous Cloud Agent Engine
// Unified single-API NVIDIA NIM routing + seamless local/browser execution
// without exposing internal tools or developer hints to the user.

import {
  buildDayPlanByPersona,
  buildGreetingByPersona,
  getPersona,
} from './miraiPersonas';
import { requestMiraiTurnstileToken } from './miraiTurnstile';

const STOPWORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'to', 'of', 'and', 'or', 'in', 'on',
  'at', 'for', 'with', 'about', 'me', 'my', 'help', 'can', 'you', 'please', 'tell',
  'what', 'how', 'why', 'when', 'where', 'who', 'do', 'does', 'did', 'make', 'give',
  'today', 'now', 'right', 'latest', 'some', 'this', 'that',
]);

function extractKeywords(query) {
  return (String(query || '').toLowerCase().match(/[a-z0-9]{3,}/g) || []).filter(
    (w) => !STOPWORDS.has(w)
  );
}

function isEncyclopedicQuery(query) {
  const low = String(query || '').toLowerCase().trim();
  if (/\b(plan|schedule|code|react|javascript|python|debug|audit|bug|file|news|weather|device|cpu|ram)\b/.test(low)) {
    return false;
  }
  return /^(?:who is|who was|what is|what are|where is|when was|define|history of|explain|tell me about)\b/.test(low);
}

const HEAVY_PROMPT_RE =
  /\b(architect|architecture|analyze|audit|build|compare|comparison|debug|deep dive|design|diagnose|engineer|evaluate|execute|implement|integrate|optimize|plan|refactor|research|reverse engineer|roadmap|security|step by step|strategy|troubleshoot|verify|workflow|codebase|backend|frontend|fastapi)\b/i;
const DEFAULT_MIRAI_CLOUD_URL = 'https://mirai-81b.pages.dev';

function withTimeout(parentSignal, ms = 10000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new Error('timeout')), ms);
  const onParentAbort = () => ctrl.abort(parentSignal?.reason);
  if (parentSignal) {
    if (parentSignal.aborted) ctrl.abort(parentSignal.reason);
    else parentSignal.addEventListener('abort', onParentAbort, { once: true });
  }
  const cleanup = () => {
    clearTimeout(timer);
    parentSignal?.removeEventListener('abort', onParentAbort);
  };
  return { signal: ctrl.signal, cleanup };
}

export function safeEvaluateMath(raw) {
  const cleaned = String(raw || '')
    .replace(/\^/g, '**')
    .replace(/\s+/g, '');
  if (!cleaned || cleaned.length > 64 || !/^[\d.+\-*/()%]+$/.test(cleaned)) {
    return null;
  }
  let pos = 0;

  function parseExpr() {
    let left = parseTerm();
    while (pos < cleaned.length && (cleaned[pos] === '+' || cleaned[pos] === '-')) {
      const op = cleaned[pos++];
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm() {
    let left = parsePower();
    while (pos < cleaned.length && (cleaned[pos] === '*' || cleaned[pos] === '/' || cleaned[pos] === '%')) {
      if (cleaned.slice(pos, pos + 2) === '**') break;
      const op = cleaned[pos++];
      const right = parsePower();
      if (op === '/' && right === 0) throw new Error('div0');
      left = op === '*' ? left * right : op === '/' ? left / right : left % right;
    }
    return left;
  }

  function parsePower() {
    const base = parseFactor();
    if (cleaned.slice(pos, pos + 2) === '**') {
      pos += 2;
      const exp = parsePower();
      if (Math.abs(exp) > 100) throw new Error('exp');
      return base ** exp;
    }
    return base;
  }

  function parseFactor() {
    if (cleaned[pos] === '+') {
      pos++;
      return parseFactor();
    }
    if (cleaned[pos] === '-') {
      pos++;
      return -parseFactor();
    }
    if (cleaned[pos] === '(') {
      pos++;
      const val = parseExpr();
      if (cleaned[pos] !== ')') throw new Error('paren');
      pos++;
      return val;
    }
    const start = pos;
    while (pos < cleaned.length && /[\d.]/.test(cleaned[pos])) pos++;
    if (start === pos) throw new Error('nan');
    const num = Number(cleaned.slice(start, pos));
    if (!Number.isFinite(num)) throw new Error('inf');
    return num;
  }

  try {
    const val = parseExpr();
    if (pos !== cleaned.length || !Number.isFinite(val)) return null;
    return Number.isInteger(val) ? String(val) : String(Number(val.toFixed(6)));
  } catch {
    return null;
  }
}

async function fetchBrowserWeather(city, parentSignal) {
  if (!city) return null;
  const { signal, cleanup } = withTimeout(parentSignal, 6000);
  try {
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en`,
      { signal }
    );
    if (!geoRes.ok) return null;
    const geoData = await geoRes.json();
    const place = geoData?.results?.[0];
    if (!place) return null;

    const wRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,apparent_temperature,wind_speed_10m`,
      { signal }
    );
    if (!wRes.ok) return null;
    const wData = await wRes.json();
    const cur = wData?.current;
    if (!cur) return null;
    return {
      city: [place.name, place.country].filter(Boolean).join(', '),
      tempC: cur.temperature_2m,
      feelsC: cur.apparent_temperature,
      windKmh: cur.wind_speed_10m,
    };
  } catch {
    return null;
  } finally {
    cleanup();
  }
}

async function fetchWikipediaSummary(query, parentSignal) {
  const { signal, cleanup } = withTimeout(parentSignal, 6000);
  const kws = extractKeywords(query);
  try {
    const cleanQ = String(query || '')
      .replace(/^(what is|what are|who is|who was|tell me about|explain|define|history of)\s+/i, '')
      .trim();
    if (!cleanQ) return null;
    const searchRes = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&origin=*&srlimit=3&srsearch=${encodeURIComponent(cleanQ)}`,
      { signal }
    );
    if (!searchRes.ok) return null;
    const sJson = await searchRes.json();
    const top = sJson?.query?.search?.[0];
    if (!top?.title) return null;

    const sumRes = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(top.title.replace(/\s+/g, '_'))}`,
      { signal }
    );
    if (!sumRes.ok) return null;
    const sumData = await sumRes.json();
    if (!sumData?.extract) return null;
    const title = sumData.title || top.title;
    const hay = `${title} ${sumData.extract.slice(0, 240)}`.toLowerCase();
    if (kws.length > 0 && !kws.some((k) => hay.includes(k))) {
      return null;
    }
    return {
      title,
      extract: sumData.extract,
      url: sumData?.content_urls?.desktop?.page || '',
    };
  } catch {
    return null;
  } finally {
    cleanup();
  }
}

async function fetchHackerNews(query, parentSignal) {
  const { signal, cleanup } = withTimeout(parentSignal, 5500);
  const kws = extractKeywords(query);
  try {
    const res = await fetch(
      `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&hitsPerPage=8`,
      { signal }
    );
    if (!res.ok) return [];
    const data = await res.json();
    return (data?.hits || [])
      .filter((h) => h.title && h.url && (kws.length === 0 || kws.some((k) => h.title.toLowerCase().includes(k))))
      .slice(0, 4)
      .map((h, i) => ({
        index: i + 1,
        title: h.title,
        summary: `${h.points ?? 0} points · ${h.num_comments ?? 0} comments`,
        source: h.author ? `HN · ${h.author}` : 'Hacker News',
        date: h.created_at ? String(h.created_at).slice(0, 10) : 'Live',
        url: h.url,
      }));
  } catch {
    return [];
  } finally {
    cleanup();
  }
}

export function classifyMiraiMode(prompt = '', attachText = '', brain = 'normal') {
  const clean = String(prompt || '').trim();
  const words = clean.split(/\s+/).filter(Boolean);
  const isGreet = /^(hi|hello|hey|good morning|good evening|yo|sup|hi mirai|hello mirai)[!.? ]*$/i.test(clean);
  if (isGreet && !attachText) {
    return { mode: 'astra', effort: 'low' };
  }
  const heavy =
    Boolean(attachText) ||
    brain === 'ultra' ||
    HEAVY_PROMPT_RE.test(clean) ||
    words.length >= 18 ||
    clean.includes('\n');
  const mode = heavy ? 'fable' : 'astra';
  const effort = mode === 'fable' ? (brain === 'ultra' ? 'xhigh' : 'high') : 'low';
  return { mode, effort };
}

export function normalizeConversationHistory(messages = []) {
  return (Array.isArray(messages) ? messages : [])
    .slice(-8)
    .map((message) => ({
      role: message?.role === 'user' ? 'user' : 'assistant',
      text: String(message?.text || message?.body || '').trim().slice(0, 800),
    }))
    .filter((message) => message.text);
}

export function buildConversationPrefixes({ userName, persona = 'casual', activeProject, activeThread, liveSearchData }) {
  const personaPrefix =
    `[Identity: You are MIRAI, an intelligent, warm, concise AI assistant with a female persona. Persona Mode: ${persona}. ` +
    (userName ? `The user's name is ${userName}; address them naturally by name when appropriate. ` : '') +
    `Format answers cleanly with clear structure, Markdown headings, and lists.]\n`;

  const memPrefix =
    activeProject && activeProject.sharedMemory?.length > 0
      ? `[Project ${activeProject.name} shared memory: ${activeProject.sharedMemory.slice(-6).join(', ')}]\n`
      : '';

  const historySlice = normalizeConversationHistory(activeThread?.messages || []);
  const historyPrefix =
    historySlice.length > 0
      ? `[Recent conversation context:\n${historySlice
          .map((m) => `${m.role === 'user' ? userName || 'User' : 'Mirai'}: ${(m.text || m.body || '').slice(0, 300)}`)
          .join('\n')}]\n`
      : '';

  const searchPrefix =
    liveSearchData?.items?.length > 0
      ? `[Live web headlines already fetched:\n${liveSearchData.items
          .map((it) => `- ${it.title} (${it.source}, ${it.date}): ${it.summary}`)
          .join('\n')}]\n`
      : '';

  return personaPrefix + memPrefix + historyPrefix + searchPrefix;
}

function readActiveCustomSkillPrompt() {
  try {
    return String(localStorage.getItem('mirai_custom_skill_prompt_v1') || '').trim().slice(0, 1200);
  } catch {
    return '';
  }
}

export async function runMiraiCloudAgent({
  prompt,
  attachText = '',
  userName = '',
  persona = 'casual',
  activeProject = null,
  activeThread = null,
  cloudConfig = {},
  brain = 'normal',
  localApiBase = 'http://127.0.0.1:8000',
  localSearchBase = 'http://127.0.0.1:8765',
  needsWeb = false,
  onStep,
  onToken,
  signal,
}) {
  const isTeamBuild = import.meta?.env?.VITE_MIRAI_TEAM_MODE === 'true';
  const mode = isTeamBuild ? 'cloud' : cloudConfig.mode || 'auto'; // 'auto' | 'cloud' | 'local'
  const rawCloudUrl = String(isTeamBuild ? '' : cloudConfig.cloudUrl || import.meta?.env?.VITE_MIRAI_API_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const cleanCloudUrl = /^https?:\/\/[a-z0-9.-]+/i.test(rawCloudUrl) ? rawCloudUrl : '';
  const isHostedOrigin =
    typeof window !== 'undefined' &&
    !['localhost', '127.0.0.1', ''].includes(window.location.hostname);
  const isAndroidAssetOrigin =
    typeof window !== 'undefined' && window.location.hostname === 'appassets.androidplatform.net';

  const cloudEndpoint =
    cleanCloudUrl
      ? `${cleanCloudUrl}/api/agent`
      : isAndroidAssetOrigin
        ? `${DEFAULT_MIRAI_CLOUD_URL}/api/agent`
        : isHostedOrigin
          ? '/api/agent'
          : '';

  const headers = { 'Content-Type': 'application/json' };
  const route = classifyMiraiMode(prompt, attachText, brain);
  const requestHistory = normalizeConversationHistory(activeThread?.messages || []);

  // 1. Hosted Cloud Relay / Edge Endpoint
  if (mode !== 'local' && cloudEndpoint) {
    onStep?.('Thinking...');
    const { signal: reqSig, cleanup } = withTimeout(signal, 120000);
    try {
      const turnstileToken = isTeamBuild ? '' : await requestMiraiTurnstileToken({ signal: reqSig });
      const cloudBody = {
        prompt: prompt + attachText,
        user_name: userName,
        persona,
        custom_skill: readActiveCustomSkillPrompt(),
      };
      if (isTeamBuild) {
        cloudBody.history = requestHistory;
      } else {
        cloudBody.project_memory = activeProject?.sharedMemory || [];
        cloudBody.history = requestHistory;
        cloudBody.brain = brain;
        cloudBody.turnstile_token = turnstileToken;
      }
      const res = await fetch(cloudEndpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(cloudBody),
        signal: reqSig,
      });
      if (res.ok) {
        const data = await res.json();
        return {
          title: data.title || '',
          subtitle: '',
          body: data.reply || data.body || 'Done.',
          items: data.items || [],
          highlights: [getPersona(persona).label],
          mode: data.mode || route.mode,
          effort: data.effort || route.effort,
          pendingConfirmation: data.pending_confirmation || null,
          transport: 'cloud-relay',
        };
      }
      // Keep safe browser-native responses available when the hosted relay is
      // unavailable. This preserves greetings, planning, math, time, and
      // device diagnostics instead of turning a transient cloud failure into
      // a dead chat surface.
    } catch {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      // Continue to the bounded local/browser fallbacks below. Never expose
      // transport details or make a transient relay outage fatal to the UI.
    } finally {
      cleanup();
    }
  }

  // 2. Local v4 MIRAI NIM MoA Core (port 8765) first, then quick optional 8000 fallback
  if (mode !== 'cloud') {
    onStep?.('Thinking...');

    // 2a. Token streaming over the local WebSocket when the caller renders
    // deltas. Any failure (origin gate, offline backend, timeout) falls
    // through to the POST flow below unchanged.
    if (onToken && typeof WebSocket !== 'undefined' && localSearchBase) {
      const wsBase = String(localSearchBase)
        .replace(/^http:/i, 'ws:')
        .replace(/^https:/i, 'wss:')
        .replace(/\/+$/, '');
      const wsResult = await new Promise((resolve) => {
        const { signal: wsSig, cleanup: wsCleanup } = withTimeout(signal, 22000);
        let settled = false;
        let ws;
        const finish = (value) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          wsCleanup();
          resolve(value);
        };
        try {
          ws = new WebSocket(`${wsBase}/ws/ultron`);
        } catch {
          finish(null);
          return;
        }
        const timer = setTimeout(() => {
          try { ws.close(); } catch { /* noop */ }
          finish(null);
        }, 22000);
        ws.onopen = () => {
          ws.send(
            JSON.stringify({
              prompt: prompt + attachText,
              userName,
              projectMemory: activeProject?.sharedMemory || [],
              history: requestHistory,
              modeOverride: '',
              persona,
              customSkill: readActiveCustomSkillPrompt(),
            })
          );
        };
        ws.onmessage = (ev) => {
          try {
            const data = JSON.parse(ev.data);
            if (data.phase === 'token' && typeof data.delta === 'string') {
              onToken(data.delta);
            } else if (data.phase === 'results' && data.result) {
              finish({
                title: data.result.title || '',
                subtitle: data.result.subtitle || '',
                body: data.result.body || data.result.reply || 'Done.',
                items: data.result.items || [],
                highlights: [getPersona(persona).label],
                mode: data.result.mode || route.mode,
                effort: data.result.effort || route.effort,
                pendingConfirmation: data.result.pending_confirmation || null,
                transport: 'local-nim-ws-stream',
              });
              try { ws.close(); } catch { /* noop */ }
            }
          } catch {
            /* ignore malformed frames */
          }
        };
        ws.onerror = () => finish(null);
        ws.onclose = () => finish(null);
        wsSig.addEventListener?.('abort', () => {
          try { ws.close(); } catch { /* noop */ }
          finish(null);
        });
      });
      if (wsResult) return wsResult;
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    }

    const { signal: v4Sig, cleanup: v4Clean } = withTimeout(signal, 22000);
    try {
      const res = await fetch(`${localSearchBase}/api/agent`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          prompt: prompt + attachText,
          user_name: userName,
          persona,
          project_memory: activeProject?.sharedMemory || [],
          history: requestHistory,
          brain,
          thread_id: activeThread?.id || 'default',
          custom_skill: readActiveCustomSkillPrompt(),
        }),
        signal: v4Sig,
      });
      if (res.ok) {
        const data = await res.json();
        return {
          title: data.title || '',
          subtitle: data.subtitle || '',
          body: data.reply || data.body || 'Done.',
          items: data.items || [],
          highlights: [getPersona(persona).label],
          mode: data.mode || route.mode,
          effort: data.effort || route.effort,
          pendingConfirmation: data.pending_confirmation || null,
          transport: 'local-nim-v4',
        };
      }
    } catch {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    } finally {
      v4Clean();
    }

    // Fast fallback to legacy 8000 only if 8765 was offline (bounded 1.5s so UI never stalls)
    const { signal: cSig, cleanup } = withTimeout(signal, 1500);
    try {
      const prefix = buildConversationPrefixes({
        userName,
        persona,
        activeProject,
        activeThread,
      });
      const res = await fetch(`${localApiBase}/chat`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          message: prefix + prompt + attachText,
          prompt: prompt + attachText,
          user_name: userName,
          persona,
          brain,
        }),
        signal: cSig,
      });
      if (res.ok) {
        const data = await res.json();
        return {
          title: data.title || '',
          subtitle: '',
          body: data.reply || data.error || 'Done.',
          items: data.items || [],
          highlights: [getPersona(persona).label],
          mode: data.mode || route.mode,
          effort: data.effort || route.effort,
          pendingConfirmation: data.pending_confirmation || null,
          transport: 'local-core',
        };
      }
    } catch {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    } finally {
      cleanup();
    }
  }

  // 3. Browser-Native Autonomous Agent (Internet Only — strictly relevant tools, zero random Wikipedia spam)
  if (mode !== 'local') {
    onStep?.('Thinking...');
    const evidenceLines = [];
    const items = [];
    const low = prompt.toLowerCase().trim();

    if (/^(hi|hello|hey|good morning|good afternoon|good evening|yo|sup|hi mirai|hello mirai)[!.? ]*$/i.test(low)) {
      return {
        title: '',
        subtitle: '',
        body: buildGreetingByPersona(persona, userName),
        items: [],
        highlights: [getPersona(persona).label],
        transport: 'browser-internet',
      };
    }

    const isPlanning = /\b(plan my day|plan the day|daily plan|my schedule|routine)\b/i.test(low);
    if (isPlanning) {
      evidenceLines.push(buildDayPlanByPersona(persona, userName));
    }

    if (/\b(device status|system status|cpu|ram|battery|hardware|diagnostics)\b/i.test(low)) {
      const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || '--' : '--';
      const mem = typeof navigator !== 'undefined' ? navigator.deviceMemory || '--' : '--';
      const conn = typeof navigator !== 'undefined' && navigator.connection
        ? `${navigator.connection.effectiveType || 'online'} (${navigator.connection.downlink || '--'} Mbps)`
        : 'Online';
      evidenceLines.push(
        `### Device Telemetry\n- Logical CPU Cores: **${cores}**\n- Browser Memory Estimate: **${mem} GB**\n- Network Link: **${conn}**`
      );
    }

    const mathMatch = prompt.match(/(?:calculate|compute|what is|solve)?\s*([\d(][\d\s+\-*/().%^]{1,56}[\d)])/i);
    if (mathMatch && /[+\-*/%^]/.test(mathMatch[1])) {
      const result = safeEvaluateMath(mathMatch[1]);
      if (result !== null) {
        evidenceLines.push(`\`${mathMatch[1].trim()}\` = **${result}**`);
      }
    }

    if (/\b(time|date|day today|what day is)\b/i.test(low) && !isPlanning) {
      const now = new Date();
      evidenceLines.push(
        `Current time: **${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}**, ${now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}`
      );
    }

    const wMatch = prompt.match(/weather(?:\s+in|\s+at|\s+for)?\s+([a-zA-Z\s,.-]{2,40})/i);
    if (wMatch) {
      const city = wMatch[1].replace(/\b(today|now|right now|please)\b/gi, '').replace(/[?.,]+$/g, '').trim();
      const weather = await fetchBrowserWeather(city, signal);
      if (weather) {
        evidenceLines.push(
          `### ${weather.city}\n- Temperature: **${weather.tempC}°C** (feels like **${weather.feelsC}°C**)\n- Wind: **${weather.windKmh} km/h**`
        );
      }
    }

    let wiki = null;
    if (needsWeb && !isPlanning && !wMatch) {
      onStep?.('Searching live sources...');
      const hnItems = await fetchHackerNews(prompt, signal);
      if (hnItems.length > 0) items.push(...hnItems);
    } else if (evidenceLines.length === 0 && isEncyclopedicQuery(prompt)) {
      wiki = await fetchWikipediaSummary(prompt, signal);
      if (wiki) {
        evidenceLines.push(`### ${wiki.title}\n${wiki.extract}`);
        if (wiki.url) {
          items.push({
            index: items.length + 1,
            title: wiki.title,
            summary: wiki.extract.slice(0, 180) + (wiki.extract.length > 180 ? '...' : ''),
            source: 'Wikipedia',
            date: 'Live',
            url: wiki.url,
          });
        }
      }
    }

    if (evidenceLines.length > 0 || items.length > 0) {
      return {
        title: wiki?.title || (items.length ? prompt.replace(/\?$/, '') : ''),
        subtitle: '',
        body:
          evidenceLines.length > 0
            ? evidenceLines.join('\n\n')
            : `Here are matching live discussions for "${prompt}":`,
        items,
        mode: route.mode,
        effort: route.effort,
        highlights: [getPersona(persona).label],
        transport: 'browser-internet',
      };
    }

    return {
      title: '',
      subtitle: '',
      body: 'Hosted AI is not configured for this deployment yet. Add the Cloudflare Turnstile site and secret keys, then redeploy MIRAI. Local greetings and offline tools are still available.',
      items: [],
      mode: route.mode,
      effort: route.effort,
      highlights: [getPersona(persona).label],
      transport: 'configuration-required',
    };
  }

  return null;
}
