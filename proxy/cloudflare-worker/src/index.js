/**
 * 香港中小學 AI 溫習助手 — Cloudflare Workers 備選中轉代理
 *
 * ⚠️ 香港地區重要提示：
 * - 如果你使用【OpenRouter / DeepSeek / 通義千問 Qwen / OpenAI】，直接部署本 Worker 即可在香港免 VPN 使用！
 * - 如果你想直連【Google Gemini API】，因為 Cloudflare Workers 在香港會於 HKG 節點執行，
 *   Google 會攔截香港 IP；直連 Gemini 請優先使用同專案中的 `proxy/vercel`（已鎖定新加坡 sin1 節點）！
 */

function corsHeaders(request, env) {
  const allowedRaw = String(env.ALLOWED_ORIGINS || '*').trim();
  const origin = request.headers.get('Origin') || '';
  let allowOrigin = '*';
  if (allowedRaw !== '*') {
    const list = allowedRaw.split(',').map((s) => s.trim()).filter(Boolean);
    const nativeOrigins = ['capacitor://localhost', 'https://localhost', 'http://localhost', 'ionic://localhost'];
    allowOrigin = list.includes(origin) || nativeOrigins.includes(origin) ? origin : '';
  } else if (origin) {
    allowOrigin = origin;
  }
  const h = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-App-Passcode',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  };
  if (allowOrigin) h['Access-Control-Allow-Origin'] = allowOrigin;
  return h;
}

function jsonResp(data, status, request, env) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders(request, env)
    }
  });
}

async function timingSafeEqualStr(a, b) {
  const enc = new TextEncoder();
  const ha = await crypto.subtle.digest('SHA-256', enc.encode(a));
  const hb = await crypto.subtle.digest('SHA-256', enc.encode(b));
  const va = new Uint8Array(ha);
  const vb = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < va.length; i++) diff |= va[i] ^ vb[i];
  return diff === 0 && a.length === b.length;
}

async function verifyPasscode(request, env) {
  const expected = String(env.APP_ACCESS_CODE || '').trim();
  if (!expected) return { ok: true, protected: false };
  const provided = String(request.headers.get('X-App-Passcode') || '').trim();
  if (!provided) return { ok: false, protected: true, error: '需要輸入 App 存取密碼（X-App-Passcode）' };
  const match = await timingSafeEqualStr(provided, expected);
  if (!match) return { ok: false, protected: true, error: 'App 存取密碼錯誤，請檢查設定。' };
  return { ok: true, protected: true };
}

function detectBackends(env) {
  const out = [];
  if (env.OPENROUTER_API_KEY) out.push('OpenRouter');
  if (env.OPENAI_API_KEY) out.push('OpenAI');
  if (env.QWEN_API_KEY) out.push('Qwen 通義千問');
  if (env.DEEPSEEK_API_KEY) out.push('DeepSeek');
  if (env.GEMINI_API_KEY) out.push('Google Gemini (建議改用 Vercel sin1)');
  if (env.CUSTOM_AI_BASE_URL && env.CUSTOM_AI_API_KEY) out.push('Custom OpenAI-Compat');
  return out;
}

function resolveOpenAiCompat(env) {
  if (env.OPENROUTER_API_KEY) {
    return {
      name: 'OpenRouter',
      baseUrl: 'https://openrouter.ai/api/v1/chat/completions',
      apiKey: env.OPENROUTER_API_KEY.trim(),
      model: (env.OPENROUTER_MODEL || 'google/gemini-2.5-flash').trim(),
      extraHeaders: {
        'HTTP-Referer': 'https://hk-ai-study-assistant.app',
        'X-Title': 'HK AI Study Assistant'
      },
      supportsJsonMode: false
    };
  }
  if (env.OPENAI_API_KEY) {
    return {
      name: 'OpenAI',
      baseUrl: 'https://api.openai.com/v1/chat/completions',
      apiKey: env.OPENAI_API_KEY.trim(),
      model: (env.OPENAI_MODEL || 'gpt-4o-mini').trim(),
      extraHeaders: {},
      supportsJsonMode: true
    };
  }
  if (env.QWEN_API_KEY) {
    return {
      name: 'Qwen',
      baseUrl: (env.QWEN_BASE_URL || 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions').trim(),
      apiKey: env.QWEN_API_KEY.trim(),
      model: (env.QWEN_MODEL || 'qwen-vl-max').trim(),
      extraHeaders: {},
      supportsJsonMode: false
    };
  }
  if (env.DEEPSEEK_API_KEY) {
    return {
      name: 'DeepSeek',
      baseUrl: 'https://api.deepseek.com/chat/completions',
      apiKey: env.DEEPSEEK_API_KEY.trim(),
      model: (env.DEEPSEEK_MODEL || 'deepseek-chat').trim(),
      extraHeaders: {},
      supportsJsonMode: true
    };
  }
  if (env.CUSTOM_AI_BASE_URL && env.CUSTOM_AI_API_KEY) {
    return {
      name: 'Custom',
      baseUrl: env.CUSTOM_AI_BASE_URL.trim(),
      apiKey: env.CUSTOM_AI_API_KEY.trim(),
      model: (env.CUSTOM_AI_MODEL || 'gpt-4o-mini').trim(),
      extraHeaders: {},
      supportsJsonMode: false
    };
  }
  return null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }

    const auth = await verifyPasscode(request, env);
    if (!auth.ok) {
      return jsonResp({ ok: false, error: auth.error }, 401, request, env);
    }

    if (url.pathname === '/api/health' && request.method === 'GET') {
      return jsonResp(
        {
          ok: true,
          passcodeProtected: auth.protected,
          configuredBackends: detectBackends(env),
          region: request.cf?.colo || 'CF-Edge',
          timestamp: new Date().toISOString()
        },
        200,
        request,
        env
      );
    }

    if (url.pathname === '/api/chat' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const {
        systemInstruction = '',
        userPrompt = '',
        images = [],
        temperature = 0.35,
        maxTokens = 8192,
        preferredBackend = 'auto'
      } = body;

      if (!userPrompt) {
        return jsonResp({ error: '缺少 userPrompt' }, 400, request, env);
      }

      const openAiCompat = resolveOpenAiCompat(env);
      const hasGemini = Boolean(env.GEMINI_API_KEY);
      const useGemini = (preferredBackend === 'gemini' && hasGemini) || (!openAiCompat && hasGemini);

      if (!openAiCompat && !hasGemini) {
        return jsonResp({ error: 'Worker 尚未設定任何 AI API Key Secret。' }, 500, request, env);
      }

      if (useGemini) {
        const model = (env.GEMINI_CHAT_MODEL || 'gemini-2.5-flash').trim();
        const parts = [{ text: userPrompt }];
        for (const img of (Array.isArray(images) ? images.slice(0, 30) : [])) {
          if (img?.base64) parts.push({ inlineData: { mimeType: img.type || 'image/jpeg', data: img.base64 } });
        }
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY.trim())}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts }],
              systemInstruction: { parts: [{ text: systemInstruction }] },
              generationConfig: { responseMimeType: 'application/json', temperature, maxOutputTokens: Math.max(8192, maxTokens) }
            })
          }
        );
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) return jsonResp({ error: data.error?.message || `Gemini HTTP ${resp.status}` }, resp.status, request, env);
        const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
        return jsonResp({ backend: `Google Gemini (${model})`, text }, 200, request, env);
      }

      const userContent = [{ type: 'text', text: userPrompt }];
      for (const img of (Array.isArray(images) ? images.slice(0, 30) : [])) {
        if (img?.base64) {
          userContent.push({ type: 'image_url', image_url: { url: `data:${img.type || 'image/jpeg'};base64,${img.base64}` } });
        }
      }
      const payload = {
        model: openAiCompat.model,
        messages: [
          { role: 'system', content: `${systemInstruction}\n\n嚴格要求：只輸出合法的純 JSON 物件，不要加任何額外說明文字或 Markdown 標記。` },
          { role: 'user', content: userContent }
        ],
        temperature,
        max_tokens: maxTokens
      };
      if (openAiCompat.supportsJsonMode) payload.response_format = { type: 'json_object' };

      const resp = await fetch(openAiCompat.baseUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openAiCompat.apiKey}`,
          ...openAiCompat.extraHeaders
        },
        body: JSON.stringify(payload)
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) return jsonResp({ error: data.error?.message || `${openAiCompat.name} HTTP ${resp.status}` }, resp.status, request, env);
      const text = data.choices?.[0]?.message?.content || '';
      return jsonResp({ backend: `${openAiCompat.name} (${openAiCompat.model})`, text }, 200, request, env);
    }

    if (url.pathname === '/api/image' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const prompt = body.prompt || '';
      if (!prompt) return jsonResp({ error: '缺少 prompt' }, 400, request, env);

      if (env.OPENAI_API_KEY) {
        const imgModel = (env.OPENAI_IMAGE_MODEL || 'gpt-image-1').trim();
        const payload = {
          model: imgModel,
          prompt: `${prompt} Strictly raster painted textbook illustration, NO SVG.`,
          size: '1024x1024',
          n: 1
        };
        if (imgModel !== 'gpt-image-1') payload.response_format = 'b64_json';
        const resp = await fetch('https://api.openai.com/v1/images/generations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.OPENAI_API_KEY.trim()}` },
          body: JSON.stringify(payload)
        });
        const data = await resp.json().catch(() => ({}));
        if (resp.ok && data.data?.[0]?.b64_json) {
          return jsonResp(
            { dataUrl: `data:image/png;base64,${data.data[0].b64_json}`, sourceLabel: `CF 代理・${imgModel} (PNG)` },
            200,
            request,
            env
          );
        }
      }
      return jsonResp({ dataUrl: null, sourceLabel: null, fallback: true }, 200, request, env);
    }

    return jsonResp({ error: 'Not Found' }, 404, request, env);
  }
};
