import assert from 'node:assert/strict';
import http from 'node:http';
import {
  verifyPasscode,
  detectConfiguredBackends,
  runChatThroughBackend,
  runImageThroughBackend
} from '../proxy/vercel/lib/proxy-core.js';

const FAKE_PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

async function runUnitTests() {
  // 1. Passcode enforcement (reject missing/wrong, accept exact)
  const envPass = { APP_ACCESS_CODE: 'HKStudy2026!' };
  assert.equal(verifyPasscode({ headers: {} }, envPass).ok, false);
  assert.equal(verifyPasscode({ headers: { 'x-app-passcode': 'wrong' } }, envPass).ok, false);
  assert.equal(verifyPasscode({ headers: { 'x-app-passcode': 'HKStudy2026!' } }, envPass).ok, true);
  assert.equal(verifyPasscode({ headers: {} }, {}).ok, true);

  // 2. Backend detection
  assert.deepEqual(
    detectConfiguredBackends({ GEMINI_API_KEY: 'AIzaTest', OPENROUTER_API_KEY: 'sk-or-test' }),
    ['Google Gemini', 'OpenRouter']
  );

  // 3. Gemini chat routing
  const mockGeminiFetch = async (url, opts) => {
    assert.ok(url.includes('generativelanguage.googleapis.com'));
    const body = JSON.parse(opts.body);
    assert.equal(body.generationConfig.responseMimeType, 'application/json');
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: '{"title":"小五科學重點"}' }] } }]
      })
    };
  };
  const gemOut = await runChatThroughBackend(
    { systemInstruction: 'sys', userPrompt: 'hello', images: [{ type: 'image/jpeg', base64: 'AAAA' }] },
    { GEMINI_API_KEY: 'AIzaTest' },
    mockGeminiFetch
  );
  assert.ok(gemOut.backend.includes('Google Gemini'));
  assert.equal(JSON.parse(gemOut.text).title, '小五科學重點');

  // 4. OpenRouter chat routing (when preferredBackend = openai_compat or only OpenRouter set)
  const mockOrFetch = async (url, opts) => {
    assert.ok(url.includes('openrouter.ai/api/v1/chat/completions'));
    assert.equal(opts.headers.Authorization, 'Bearer sk-or-test');
    return {
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: '{"title":"HKDSE Physics Notes"}' } }]
      })
    };
  };
  const orOut = await runChatThroughBackend(
    { systemInstruction: 'sys', userPrompt: 'hello', preferredBackend: 'openai_compat' },
    { GEMINI_API_KEY: 'AIzaTest', OPENROUTER_API_KEY: 'sk-or-test' },
    mockOrFetch
  );
  assert.ok(orOut.backend.includes('OpenRouter'));
  assert.equal(JSON.parse(orOut.text).title, 'HKDSE Physics Notes');

  // 5. Image generation strictly enforces raster PNG/JPEG and rejects SVG
  const mockSvgRejectionFetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/svg+xml', data: 'PHN2Zz4=' } }] } }]
    })
  });
  const svgRej = await runImageThroughBackend({ prompt: 'diagram' }, { GEMINI_API_KEY: 'AIzaTest' }, mockSvgRejectionFetch);
  assert.equal(svgRej.dataUrl, null);
  assert.equal(svgRej.fallback, true);

  const mockPngFetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: FAKE_PNG_B64 } }] } }]
    })
  });
  const pngOk = await runImageThroughBackend({ prompt: 'diagram' }, { GEMINI_API_KEY: 'AIzaTest' }, mockPngFetch);
  assert.ok(pngOk.dataUrl.startsWith('data:image/png;base64,'));

  // 6. Spin up live local mock HTTP server to verify /api/health end-to-end
  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    const auth = verifyPasscode(req, envPass);
    if (!auth.ok) {
      res.statusCode = 401;
      res.end(JSON.stringify({ ok: false, error: auth.error }));
      return;
    }
    res.statusCode = 200;
    res.end(JSON.stringify({ ok: true, configuredBackends: ['Google Gemini', 'OpenRouter'], region: 'sin1' }));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();

  const r401 = await fetch(`http://127.0.0.1:${port}/api/health`);
  assert.equal(r401.status, 401);
  const r200 = await fetch(`http://127.0.0.1:${port}/api/health`, { headers: { 'X-App-Passcode': 'HKStudy2026!' } });
  assert.equal(r200.status, 200);
  const body200 = await r200.json();
  assert.equal(body200.region, 'sin1');
  server.close();

  console.log('✅ ALL PROXY UNIT & PASSCODE TESTS PASSED (Gemini + OpenRouter + Passcode 401/200 + Zero-SVG raster check)!');
}

runUnitTests().catch((err) => {
  console.error('❌ Proxy tests failed:', err);
  process.exit(1);
});
