import crypto from 'node:crypto';

/**
 * Timing-safe passcode verification so outsiders cannot brute-force or abuse your AI quota.
 */
export function verifyPasscode(req, env = process.env) {
  const expected = String(env.APP_ACCESS_CODE || '').trim();
  if (!expected) return { ok: true, protected: false };

  const headerVal =
    req.headers?.['x-app-passcode'] ||
    req.headers?.['X-App-Passcode'] ||
    (typeof req.headers?.get === 'function' ? req.headers.get('x-app-passcode') : '') ||
    '';
  const provided = String(headerVal).trim();
  if (!provided) {
    return { ok: false, protected: true, error: '需要輸入 App 存取密碼（X-App-Passcode）' };
  }

  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, protected: true, error: 'App 存取密碼錯誤，請檢查設定。' };
  }
  return { ok: true, protected: true };
}

export function applyCorsHeaders(req, res, env = process.env) {
  const allowedRaw = String(env.ALLOWED_ORIGINS || '*').trim();
  const origin = req.headers?.origin || '';
  if (allowedRaw === '*') {
    res.setHeader('Access-Control-Allow-Origin', origin || '*');
  } else {
    const allowedList = allowedRaw.split(',').map((s) => s.trim()).filter(Boolean);
    const nativeOrigins = ['capacitor://localhost', 'https://localhost', 'http://localhost', 'ionic://localhost'];
    if (allowedList.includes(origin) || nativeOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
    }
  }
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-App-Passcode');
  res.setHeader('Access-Control-Max-Age', '86400');
}

export function detectConfiguredBackends(env = process.env) {
  const list = [];
  if (env.GEMINI_API_KEY) list.push('Google Gemini');
  if (env.OPENROUTER_API_KEY) list.push('OpenRouter');
  if (env.OPENAI_API_KEY) list.push('OpenAI');
  if (env.QWEN_API_KEY) list.push('Qwen 通義千問');
  if (env.DEEPSEEK_API_KEY) list.push('DeepSeek');
  if (env.CUSTOM_AI_BASE_URL && env.CUSTOM_AI_API_KEY) list.push('Custom OpenAI-Compat');
  return list;
}

export function resolveOpenAiCompatConfig(env = process.env) {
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

export async function runChatThroughBackend(body, env = process.env, fetchImpl = fetch) {
  const {
    systemInstruction = '',
    userPrompt = '',
    images = [],
    temperature = 0.35,
    maxTokens = 8192,
    preferredBackend = 'auto',
    fastMode = false
  } = body || {};

  if (!userPrompt || typeof userPrompt !== 'string') {
    const err = new Error('缺少 userPrompt 內容');
    err.statusCode = 400;
    throw err;
  }

  const safeImages = Array.isArray(images) ? images.slice(0, 30) : [];
  const hasGemini = Boolean(env.GEMINI_API_KEY && env.GEMINI_API_KEY.trim());
  const openAiCompat = resolveOpenAiCompatConfig(env);

  let chosen = null;
  if (preferredBackend === 'gemini' && hasGemini) chosen = 'gemini';
  else if (preferredBackend === 'openai_compat' && openAiCompat) chosen = 'openai_compat';
  else if (hasGemini) chosen = 'gemini';
  else if (openAiCompat) chosen = 'openai_compat';

  if (!chosen) {
    const err = new Error('代理伺服器尚未設定任何 AI API Key（請在 Vercel / Cloudflare 設定 GEMINI_API_KEY 或 OPENROUTER_API_KEY 等環境變數）。');
    err.statusCode = 500;
    throw err;
  }

  if (chosen === 'gemini') {
    const rawRequested = (env.GEMINI_CHAT_MODEL || 'gemini-3.8-flash').trim();
    const baseModel = /^gemini-2\.[05]-/i.test(rawRequested) ? 'gemini-3.8-flash' : rawRequested;
    // fastMode（例如多頁 OCR 預提取）優先用極速模型，一般重點整理／出卷用 3.8-flash + 低思考延遲
    const candidateModels = fastMode
      ? Array.from(new Set(['gemini-3.5-flash-lite', baseModel, 'gemini-3.8-flash', 'gemini-4-hydrogen']))
      : Array.from(new Set([baseModel, 'gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen', 'gemini-3.6-flash']));

    const parts = [{ text: userPrompt }];
    for (const img of safeImages) {
      if (img && img.base64) {
        parts.push({
          inlineData: {
            mimeType: img.type || 'image/jpeg',
            data: img.base64
          }
        });
      }
    }

    const buildGeminiPayload = (modelId, minimal = false) => {
      const isG4 = /^gemini-4-/i.test(modelId);
      const isG3OrG4 = /^gemini-[34]/i.test(modelId);
      if (minimal) {
        return {
          contents: [{ parts }],
          systemInstruction: { parts: [{ text: systemInstruction }] },
          generationConfig: { responseMimeType: 'application/json' }
        };
      }
      const genConfig = {
        responseMimeType: 'application/json',
        maxOutputTokens: Math.max(8192, Number(maxTokens) || 8192)
      };
      if (!isG4) {
        genConfig.temperature = Number(temperature) || 0.35;
      }
      // 降低 Gemini 3 / 4 預設深度思考耗時（由 medium/high 降至 low），大幅加快 2-3 倍反應速度
      if (isG3OrG4) {
        genConfig.thinkingConfig = { thinkingLevel: 'low' };
      }
      return {
        contents: [{ parts }],
        systemInstruction: { parts: [{ text: systemInstruction }] },
        generationConfig: genConfig
      };
    };

    let lastErr = null;
    for (const modelId of candidateModels) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY.trim())}`;
      let resp = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildGeminiPayload(modelId, false))
      });
      let data = await resp.json().catch(() => ({}));
      if (!resp.ok && resp.status === 400) {
        resp = await fetchImpl(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(buildGeminiPayload(modelId, true))
        });
        data = await resp.json().catch(() => ({}));
      }
      if (resp.ok) {
        const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
        if (text) return { backend: `Google Gemini (${modelId})`, text };
        lastErr = new Error(`Gemini (${modelId}) 未有回傳文字內容`);
        lastErr.statusCode = 502;
        continue;
      }
      lastErr = new Error(data.error?.message || `Gemini (${modelId}) 上游請求失敗 (HTTP ${resp.status})`);
      lastErr.statusCode = resp.status >= 400 && resp.status < 600 ? resp.status : 502;
      // 若為模型已停用/找不到 (404) 或暫時繁忙 (503) 或 429 免費層單模型限速，自動嘗試下一個現役模型
      if (![404, 400, 429, 503].includes(resp.status)) break;
    }
    throw lastErr || new Error('Gemini 上游請求失敗');
  }

  // OpenAI-compatible (OpenRouter / OpenAI / Qwen / DeepSeek / Custom)
  const userContent = [{ type: 'text', text: userPrompt }];
  for (const img of safeImages) {
    if (img && img.base64) {
      const mime = img.type || 'image/jpeg';
      userContent.push({
        type: 'image_url',
        image_url: { url: `data:${mime};base64,${img.base64}` }
      });
    }
  }
  const payload = {
    model: openAiCompat.model,
    messages: [
      {
        role: 'system',
        content: `${systemInstruction}\n\n嚴格要求：只輸出合法的純 JSON 物件，不要加任何額外說明文字或 Markdown 標記。`
      },
      { role: 'user', content: userContent }
    ],
    temperature: Number(temperature) || 0.35,
    max_tokens: Number(maxTokens) || 8192
  };
  if (openAiCompat.supportsJsonMode) {
    payload.response_format = { type: 'json_object' };
  }

  const resp = await fetchImpl(openAiCompat.baseUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${openAiCompat.apiKey}`,
      ...openAiCompat.extraHeaders
    },
    body: JSON.stringify(payload)
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const err = new Error(data.error?.message || `${openAiCompat.name} 上游請求失敗 (HTTP ${resp.status})`);
    err.statusCode = resp.status >= 400 && resp.status < 600 ? resp.status : 502;
    throw err;
  }
  const text = data.choices?.[0]?.message?.content || '';
  if (!text) {
    const err = new Error(`${openAiCompat.name} 未有回傳文字內容`);
    err.statusCode = 502;
    throw err;
  }
  return { backend: `${openAiCompat.name} (${openAiCompat.model})`, text };
}

function isStrictRasterMime(mime) {
  return /^image\/(png|jpeg|jpg|webp)$/i.test(String(mime || '').trim());
}

export async function runImageThroughBackend(body, env = process.env, fetchImpl = fetch) {
  const { prompt = '', preferredBackend = 'auto' } = body || {};
  if (!prompt || typeof prompt !== 'string') {
    const err = new Error('缺少插圖描述 prompt');
    err.statusCode = 400;
    throw err;
  }

  const hasGemini = Boolean(env.GEMINI_API_KEY && env.GEMINI_API_KEY.trim());
  const hasOpenAi = Boolean(env.OPENAI_API_KEY && env.OPENAI_API_KEY.trim());

  // 1. Try Gemini Native Image (PNG raster only, zero SVG) with active 2026 model fallback
  if (hasGemini && preferredBackend !== 'openai_compat') {
    const primaryImgModel = (env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-lite-image').trim();
    const imgCandidates = Array.from(new Set([primaryImgModel, 'gemini-3.1-flash-lite-image', 'gemini-3-pro-image', 'gemini-2.5-flash-image']));
    for (const imgModel of imgCandidates) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(imgModel)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY.trim())}`;
      const resp = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${prompt} (Strictly photorealistic or painted raster PNG illustration, NO SVG, NO vector wireframe.)` }] }],
          generationConfig: { responseModalities: ['IMAGE'] }
        })
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok) {
        const parts = data.candidates?.[0]?.content?.parts || [];
        for (const p of parts) {
          const inline = p.inlineData || p.inline_data;
          const mime = inline?.mimeType || inline?.mime_type || '';
          if (inline?.data && isStrictRasterMime(mime)) {
            return {
              dataUrl: `data:${mime};base64,${inline.data}`,
              sourceLabel: `AI 代理・Gemini 點陣插圖 (${mime.split('/')[1].toUpperCase()})`
            };
          }
        }
      }
      if (![404, 400, 429, 503].includes(resp.status)) break;
    }
  }

  // 2. Try OpenAI Image (PNG raster only, zero SVG)
  if (hasOpenAi) {
    const imgModel = (env.OPENAI_IMAGE_MODEL || 'gpt-image-1').trim();
    const payload = {
      model: imgModel,
      prompt: `${prompt} Strictly raster painted textbook illustration, NO SVG.`,
      size: '1024x1024',
      n: 1
    };
    if (imgModel !== 'gpt-image-1') payload.response_format = 'b64_json';
    const resp = await fetchImpl('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.OPENAI_API_KEY.trim()}`
      },
      body: JSON.stringify(payload)
    });
    const data = await resp.json().catch(() => ({}));
    if (resp.ok && data.data?.[0]?.b64_json) {
      return {
        dataUrl: `data:image/png;base64,${data.data[0].b64_json}`,
        sourceLabel: `AI 代理・${imgModel} (PNG)`
      };
    }
  }

  // No upstream image model available — client will gracefully fall back to high-DPI local PNG canvas engine
  return { dataUrl: null, sourceLabel: null, fallback: true };
}
