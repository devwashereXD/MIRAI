// Cloudflare Pages Function: POST /api/agent
// Mirrors MIRAI's edge agent on *.pages.dev using NVIDIA NIM or free live web/weather/math tools.

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Nvidia-Key',
  'Content-Type': 'application/json',
};

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestPost(context) {
  try {
    const { request, env } = context;
    const body = await request.json().catch(() => ({}));
    const prompt = String(body.prompt || body.message || '').trim();
    const userName = String(body.user_name || '').trim();
    const persona = String(body.persona || 'casual').trim();

    if (!prompt) {
      return new Response(JSON.stringify({ ok: false, body: 'I am listening.' }), {
        status: 400,
        headers: CORS_HEADERS,
      });
    }

    const apiKey = request.headers.get('X-Nvidia-Key') || env?.NVIDIA_API_KEY || '';
    const baseUrl = (env?.NVIDIA_NIM_BASE_URL || 'https://integrate.api.nvidia.com/v1').replace(/\/+$/, '');

    if (apiKey) {
      const llmRes = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: env?.MIRAI_NIM_ASTRA_MODEL || 'deepseek-ai/deepseek-v3.2',
          messages: [
            {
              role: 'system',
              content: `You are MIRAI, an intelligent autonomous AI assistant. Address ${userName || 'the user'} naturally. Active persona: ${persona}.`,
            },
            { role: 'user', content: prompt },
          ],
          temperature: 0.6,
          max_tokens: 900,
        }),
      });
      if (llmRes.ok) {
        const data = await llmRes.json();
        const text = data?.choices?.[0]?.message?.content?.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
        if (text) {
          return new Response(JSON.stringify({ ok: true, title: '', body: text, items: [], persona }), {
            status: 200,
            headers: CORS_HEADERS,
          });
        }
      }
    }

    // Fast keyword-filtered Hacker News fallback if no NIM key is configured on Cloudflare
    const hnRes = await fetch(`https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(prompt)}&hitsPerPage=4`);
    const hn = hnRes.ok ? await hnRes.json() : { hits: [] };
    const items = (hn?.hits || [])
      .filter((h) => h.title && h.url)
      .slice(0, 3)
      .map((h, i) => ({
        index: i + 1,
        title: h.title,
        summary: `${h.points ?? 0} points`,
        source: 'Hacker News',
        date: 'Live',
        url: h.url,
      }));

    const reply = items.length
      ? `Here is what I found for "${prompt}"${userName ? `, ${userName}` : ''}:`
      : `MIRAI Cloud Edge is online${userName ? `, ${userName}` : ''}. Add an NVIDIA NIM key in Settings or Cloudflare environment variables for full multi-model reasoning.`;

    return new Response(JSON.stringify({ ok: true, title: '', body: reply, items, persona }), {
      status: 200,
      headers: CORS_HEADERS,
    });
  } catch (err) {
    return new Response(JSON.stringify({ ok: false, body: err?.message || 'Edge error' }), {
      status: 500,
      headers: CORS_HEADERS,
    });
  }
}
