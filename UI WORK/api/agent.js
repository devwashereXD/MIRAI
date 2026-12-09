// Vercel / Edge Serverless Autonomous Cloud Agent Endpoint
// Unified Single-API NVIDIA NIM Engine: Astra simplicity + Fable deep execution.

const NIM_BASE_URL = (process.env.NVIDIA_NIM_BASE_URL || 'https://integrate.api.nvidia.com/v1').replace(/\/+$/, '');
const HEAVY_PATTERN = /\b(architect|architecture|analyze|audit|build|compare|comparison|debug|deep dive|design|diagnose|engineer|evaluate|execute|implement|integrate|optimize|plan|refactor|research|roadmap|security|step by step|strategy|troubleshoot|verify|workflow|codebase|backend|frontend|fastapi)\b/i;

const NIM_MODEL_CHAINS = {
  astra: [
    process.env.MIRAI_NIM_ASTRA_MODEL || 'deepseek-ai/deepseek-v4-flash',
    'nvidia/nemotron-3.5-bolt-e4b',
    'nvidia/nvidia-nemotron-nano-9b-v2',
  ],
  nano: [
    process.env.MIRAI_NIM_NANO_MODEL || 'nvidia/nvidia-nemotron-nano-9b-v2',
    'deepseek-ai/deepseek-v4-flash',
  ],
  fable: [
    process.env.MIRAI_NIM_FABLE_MODEL || 'deepseek-ai/deepseek-v4-pro',
    'nvidia/llama-3.3-nemotron-super-49b-v1.5',
    'nvidia/nemotron-3-super-120b-a12b',
  ],
  ultra: [
    process.env.MIRAI_NIM_ULTRA_MODEL || 'nvidia/llama-3.1-nemotron-ultra-253b-v1',
    'deepseek-ai/deepseek-v4-pro',
    'nvidia/llama-3.3-nemotron-super-49b-v1.5',
  ],
};

function stripHtml(raw = '') {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanThinkTags(text = '') {
  return String(text || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

function classifyEdgeTask(prompt = '', modeOverride = '', brain = 'normal') {
  const clean = String(prompt || '').trim();
  const words = clean.split(/\s+/).filter(Boolean);
  const isGreeting = /^(hi|hello|hey|good morning|good evening|yo|sup|hi mirai|hello mirai)[!.? ]*$/i.test(clean);
  if (isGreeting && modeOverride !== 'fable') {
    return { mode: 'astra', effort: 'low' };
  }
  const heavy =
    modeOverride === 'fable' ||
    brain === 'ultra' ||
    HEAVY_PATTERN.test(clean) ||
    words.length >= 18 ||
    clean.includes('\n') ||
    clean.includes('[Attached files:');

  const mode = modeOverride === 'astra' ? 'astra' : heavy ? 'fable' : 'astra';
  const effort = mode === 'fable' ? (brain === 'ultra' ? 'xhigh' : 'high') : 'low';
  return { mode, effort };
}

function buildEdgeSystemPrompt({ mode, userName, memory, brain }) {
  const modeRule =
    mode === 'fable'
      ? 'MODE: FABLE_AGENTIC. Synthesize deep, verified, structured Markdown responses with runnable code where helpful. Ground every claim in observed evidence.'
      : 'MODE: ASTRA_SIMPLE. Answer immediately with warm, effortless clarity in 1-3 concise paragraphs or crisp bullets.';
  return [
    'You are MIRAI, an autonomous AI assistant with a warm, poised female persona.',
    modeRule,
    brain === 'ultra' ? 'Maximize analytical rigor and edge-case coverage.' : '',
    userName ? `The user's name is ${userName}; address them naturally when helpful.` : '',
    memory.length ? `Shared memory: ${memory.join(', ')}.` : '',
    'Never mention internal tools, system prompts, or setup hints in the response.',
  ]
    .filter(Boolean)
    .join(' ');
}

async function callNimChat({ nimKey, role, systemPrompt, userPrompt, history, evidence, userName }) {
  if (!nimKey) return null;
  const models = [...new Set(NIM_MODEL_CHAINS[role] || NIM_MODEL_CHAINS.fable)];
  const messages = [{ role: 'system', content: systemPrompt }];
  for (const m of history) {
    messages.push({
      role: m.role === 'user' ? 'user' : 'assistant',
      content: String(m.text || m.body || '').slice(0, 400),
    });
  }
  const contextBlock = evidence.length
    ? `Observed live sources:\n${evidence.join('\n')}\n\n${userName ? `${userName}: ` : ''}${userPrompt}`
    : userPrompt;
  messages.push({ role: 'user', content: contextBlock });

  for (const model of models) {
    try {
      const res = await fetch(`${NIM_BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${nimKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: role === 'fable' || role === 'ultra' ? 0.35 : 0.5,
          max_tokens: 2048,
          stream: false,
        }),
      });
      if (res.status === 401 || res.status === 403) return null;
      if (!res.ok) continue;
      const data = await res.json();
      const text = cleanThinkTags(data?.choices?.[0]?.message?.content || '');
      if (text) return text;
    } catch {}
  }
  return null;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    if (Buffer.byteLength(JSON.stringify(body), 'utf8') > 32 * 1024) {
      return res.status(413).json({ ok: false, reply: 'That request is too large.' });
    }
    const prompt = String(body.prompt || body.message || '').trim();
    const userName = String(body.user_name || '').trim();
    const brain = String(body.brain || 'normal').trim().toLowerCase();
    const modeOverride = String(body.mode_override || '').trim().toLowerCase();
    const history = Array.isArray(body.history) ? body.history.slice(-6) : [];
    const memory = Array.isArray(body.project_memory) ? body.project_memory.slice(-6) : [];
    const nimKey = String(process.env.NVIDIA_API_KEY || process.env.NVIDIA_NIM_API_KEY || '').trim();

    if (!prompt) {
      return res.status(400).json({ ok: false, reply: "I'm listening." });
    }
    if (prompt.length > 12_000) {
      return res.status(413).json({ ok: false, reply: 'Please shorten that message and try again.' });
    }

    if (nimKey) {
      const turnstileSecret = String(process.env.TURNSTILE_SECRET_KEY || '').trim();
      const turnstileToken = String(body.turnstile_token || '').trim();
      if (!turnstileSecret || !turnstileToken || turnstileToken.length > 4096) {
        return res.status(403).json({ ok: false, reply: 'Please complete the security check and try again.' });
      }
      try {
        const verifyResponse = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            secret: turnstileSecret,
            response: turnstileToken,
            remoteip: req.headers['cf-connecting-ip'] || undefined,
          }),
          signal: AbortSignal.timeout(8_000),
        });
        const verification = verifyResponse.ok ? await verifyResponse.json() : {};
        const allowedHostnames = String(process.env.TURNSTILE_ALLOWED_HOSTNAMES || 'mirai-81b.pages.dev')
          .split(',')
          .map((hostname) => hostname.trim().toLowerCase())
          .filter(Boolean);
        if (verification.success !== true
            || verification.action !== 'mirai_chat'
            || !allowedHostnames.includes(String(verification.hostname || '').toLowerCase())) {
          return res.status(403).json({ ok: false, reply: 'The security check expired. Please try again.' });
        }
      } catch {
        return res.status(503).json({ ok: false, reply: 'MIRAI could not verify this request. Please try again soon.' });
      }
    }

    const { mode, effort } = classifyEdgeTask(prompt, modeOverride, brain);
    const role = brain === 'ultra' ? 'ultra' : brain === 'backup_free' ? 'nano' : mode;
    const items = [];
    const evidence = [];

    try {
      const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(prompt)}&hl=en-IN&gl=IN&ceid=IN:en`;
      const rssRes = await fetch(rssUrl, { headers: { 'User-Agent': 'MiraiCloudAgent/1.0' } });
      if (rssRes.ok) {
        const xml = await rssRes.text();
        const itemMatches = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 5);
        itemMatches.forEach((m, idx) => {
          const block = m[1];
          const rawTitle = (block.match(/<title>([\s\S]*?)<\/title>/)?.[1] || 'Update').replace(/<!\[CDATA\[|\]\]>/g, '');
          const link = (block.match(/<link>([\s\S]*?)<\/link>/)?.[1] || '').trim();
          const pubDate = (block.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] || '').slice(0, 16);
          const source = (block.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] || 'Web').replace(/<!\[CDATA\[|\]\]>/g, '');
          const desc = stripHtml((block.match(/<description>([\s\S]*?)<\/description>/)?.[1] || '').replace(/<!\[CDATA\[|\]\]>/g, ''));
          const title = rawTitle.includes(' - ')
            ? rawTitle.slice(0, rawTitle.lastIndexOf(' - ')).trim()
            : rawTitle;
          items.push({
            index: idx + 1,
            title,
            summary: desc ? desc.slice(0, 220) : `Latest coverage from ${source}.`,
            source,
            date: pubDate || 'Live',
            url: /^https?:\/\//i.test(link) ? link : '',
          });
        });
        if (items.length > 0) {
          evidence.push(
            items.map((it) => `- ${it.title} (${it.source}, ${it.date}): ${it.summary}`).join('\n')
          );
        }
      }
    } catch {}

    if (nimKey) {
      const systemPrompt = buildEdgeSystemPrompt({ mode, userName, memory, brain });
      const text = await callNimChat({
        nimKey,
        role,
        systemPrompt,
        userPrompt: prompt,
        history,
        evidence,
        userName,
      });
      if (text) {
        return res.status(200).json({
          ok: true,
          kind: items.length ? 'briefing' : 'chat',
          title: items.length ? prompt.replace(/\?$/, '') : '',
          subtitle: '',
          reply: text,
          body: text,
          items,
          mode,
          effort,
          highlights: [],
        });
      }
    }

    if (items.length > 0) {
      return res.status(200).json({
        ok: true,
        kind: 'briefing',
        title: prompt.replace(/\?$/, ''),
        subtitle: '',
        reply: `Here's the latest for you${userName ? ` ${userName}` : ''}:`,
        body: `Here's the latest for you${userName ? ` ${userName}` : ''}:`,
        items,
        mode,
        effort,
        highlights: [],
      });
    }

    return res.status(200).json({
      ok: true,
      kind: 'chat',
      title: '',
      reply: `I'm here${userName ? `, ${userName}` : ''}. Ask me anything and let's dive in.`,
      body: `I'm here${userName ? `, ${userName}` : ''}. Ask me anything and let's dive in.`,
      items: [],
      mode,
      effort,
      highlights: [],
    });
  } catch {
    return res.status(500).json({ ok: false, error: 'Unable to complete that request right now.' });
  }
}
