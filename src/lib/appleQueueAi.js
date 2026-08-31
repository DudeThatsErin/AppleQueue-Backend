const PROVIDERS = new Set(['openai', 'anthropic', 'gemini', 'ollama']);
const PROVIDER_TIMEOUT_MS = 85_000;

async function fetchWithTimeout(input, init = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error(`AI provider timed out after ${Math.round(PROVIDER_TIMEOUT_MS / 1000)} seconds`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function required(value, label) {
  const out = String(value || '').trim();
  if (!out) throw new Error(`${label} is required`);
  return out;
}

async function readJsonOrText(response) {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return { raw: text };
  }
}

function providerError(provider, status, data) {
  const detail = data?.error?.message || data?.error || data?.message || data?.raw || `HTTP ${status}`;
  return new Error(`${provider}: ${String(detail).slice(0, 500)}`);
}

function extractOpenAiText(data) {
  if (typeof data?.output_text === 'string' && data.output_text.trim()) return data.output_text.trim();
  const parts = [];
  for (const item of data?.output || []) {
    for (const content of item?.content || []) {
      if (typeof content?.text === 'string') parts.push(content.text);
      if (typeof content?.output_text === 'string') parts.push(content.output_text);
    }
  }
  return parts.join('\n').trim();
}

export function validateAiConfig(input) {
  const config = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const provider = required(config.provider, 'AI provider').toLowerCase();
  if (!PROVIDERS.has(provider)) throw new Error(`Unsupported AI provider: ${provider}`);
  const model = required(config.model, 'AI model');
  const apiKey = String(config.apiKey || '').trim();
  const baseUrl = String(config.baseUrl || '').trim().replace(/\/+$/, '');

  if (provider !== 'ollama' && !apiKey) {
    const label = provider === 'openai' ? 'OpenAI' : provider === 'anthropic' ? 'Anthropic' : 'Gemini';
    throw new Error(`${label} API key is required`);
  }
  if (provider === 'ollama' && !baseUrl) throw new Error('Ollama base URL is required');

  return { provider, model, apiKey, baseUrl };
}

export async function callAiProvider(input, systemPrompt, userPrompt) {
  const config = validateAiConfig(input);

  if (config.provider === 'openai') {
    const response = await fetchWithTimeout('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { authorization: `Bearer ${config.apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: config.model,
        input: [
          { role: 'system', content: [{ type: 'input_text', text: systemPrompt }] },
          { role: 'user', content: [{ type: 'input_text', text: userPrompt }] },
        ],
        max_output_tokens: 1200,
      }),
      cache: 'no-store',
    });
    const data = await readJsonOrText(response);
    if (!response.ok) throw providerError('OpenAI', response.status, data);
    const text = extractOpenAiText(data);
    if (!text) throw new Error('OpenAI returned no text');
    return text;
  }

  if (config.provider === 'anthropic') {
    const response = await fetchWithTimeout('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': config.apiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: config.model,
        max_tokens: 1200,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
      }),
      cache: 'no-store',
    });
    const data = await readJsonOrText(response);
    if (!response.ok) throw providerError('Anthropic', response.status, data);
    const text = (data?.content || [])
      .filter((part) => part?.type === 'text')
      .map((part) => part.text)
      .join('\n')
      .trim();
    if (!text) throw new Error('Anthropic returned no text');
    return text;
  }

  if (config.provider === 'gemini') {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent`;
    const response = await fetchWithTimeout(endpoint, {
      method: 'POST',
      headers: {
        'x-goog-api-key': config.apiKey,
        'content-type': 'application/json',
        'x-goog-api-client': 'apple-queue/1.8.0',
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: { maxOutputTokens: 1200 },
      }),
      cache: 'no-store',
    });
    const data = await readJsonOrText(response);
    if (!response.ok) throw providerError('Gemini', response.status, data);
    const text = (data?.candidates || [])
      .flatMap((candidate) => candidate?.content?.parts || [])
      .map((part) => part?.text || '')
      .join('\n')
      .trim();
    if (!text) throw new Error('Gemini returned no text');
    return text;
  }

  const endpoint = config.baseUrl.endsWith('/api') ? `${config.baseUrl}/chat` : `${config.baseUrl}/api/chat`;
  const response = await fetchWithTimeout(endpoint, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(config.apiKey ? { authorization: `Bearer ${config.apiKey}` } : {}),
    },
    body: JSON.stringify({
      model: config.model,
      stream: false,
      keep_alive: '30m',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
    cache: 'no-store',
  });
  const data = await readJsonOrText(response);
  if (!response.ok) throw providerError('Ollama', response.status, data);
  const text = String(data?.message?.content || '').trim();
  if (!text) throw new Error('Ollama returned no text');
  return text;
}
