// Optional connection to an outside study service the user picks. Nothing is sent until an
// address and key are saved in Settings and a request is started by hand.

const TIMEOUT = 5 * 60_000;
export const FORMATS = {
  messages: 'Messages',
  'chat-completions': 'Chat Completions',
  'generate-content': 'Generate Content',
};
const isLocal = (host) => /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/i.test(host);

export const maskKey = (key) => (key ? `••••${key.length >= 12 ? key.slice(-4) : ''}` : '');

export function parseHeaders(source) {
  const out = {};
  for (const raw of String(source ?? '').split('\n')) {
    if (!raw.trim()) continue;
    const m = /^\s*([A-Za-z0-9!#$%&'*+.^_`|~-]+)\s*:\s*(.*?)\s*$/.exec(raw);
    if (!m) throw new Error(`Extra headers need one "Name: value" per line. This line doesn’t fit: ${raw.trim().slice(0, 40)}`);
    out[m[1]] = m[2];
  }
  return out;
}

export function checkEndpoint(raw) {
  let url;
  try { url = new URL(String(raw ?? '').trim()); } catch { throw new Error('Enter the full endpoint address, starting with https://'); }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocal(url.hostname))) {
    throw new Error('The endpoint has to start with https:// so your key stays private. Plain http:// only works for a service on this PC.');
  }
  if (url.username || url.password) throw new Error('Put the key in the API key box, not in the address.');
  return url;
}

// Accepts either the full request address or just the base address of the service.
export function requestUrl({ endpoint, format, model }) {
  const url = checkEndpoint(endpoint);
  const tail = { messages: '/messages', 'chat-completions': '/chat/completions' }[format];
  let path = url.pathname.replace(/\/+$/, '');
  if (format === 'generate-content') {
    path = decodeURIComponent(path).replaceAll('{model}', model);
    if (!/:\w+$/.test(path)) {
      const name = model.replace(/^models\//, '');
      if (!/\/models(\/|$)/.test(path)) path += '/models';
      if (/\/models$/.test(path)) path += `/${name}`;
      path += ':generateContent';
    }
  } else if (!path.endsWith(tail)) path += tail;
  url.pathname = path;
  return url;
}

export function buildRequest(config, prompt) {
  const { format, model, key, keyHeader, extraHeaders } = config;
  if (!FORMATS[format]) throw new Error('Pick a request format in Settings.');
  if (!String(model ?? '').trim()) throw new Error('Enter a model ID in Settings.');
  const url = requestUrl({ ...config, model: model.trim() });
  const headers = { 'content-type': 'application/json', accept: 'application/json', ...parseHeaders(extraHeaders) };
  if (key) {
    if (keyHeader?.trim()) headers[keyHeader.trim()] = /^authorization$/i.test(keyHeader.trim()) ? `Bearer ${key}` : key;
    else if (format === 'messages') headers['x-api-key'] = key;
    else if (format === 'chat-completions') headers.authorization = `Bearer ${key}`;
    else url.searchParams.set('key', key);
  }
  const body = {
    messages: { model, max_tokens: 16_000, messages: [{ role: 'user', content: prompt }] },
    'chat-completions': { model, messages: [{ role: 'user', content: prompt }] },
    'generate-content': { contents: [{ role: 'user', parts: [{ text: prompt }] }] },
  }[format];
  return { url: url.href, headers, body: JSON.stringify(body) };
}

export function readReply(format, data) {
  const texts = (parts) => (parts ?? []).filter((p) => typeof p?.text === 'string' && !p.thought && (p.type === undefined || p.type === 'text')).map((p) => p.text).join('');
  let text = '';
  let end = '';
  if (format === 'messages') {
    text = texts(data?.content);
    end = data?.stop_reason;
  } else if (format === 'chat-completions') {
    const c = data?.choices?.[0];
    text = Array.isArray(c?.message?.content) ? texts(c.message.content) : c?.message?.content ?? '';
    end = c?.finish_reason;
  } else {
    const c = data?.candidates?.[0];
    text = texts(c?.content?.parts);
    end = c?.finishReason;
  }
  const cut = /^(max_tokens|length|max_output_tokens)$/i.test(String(end ?? ''));
  if (!String(text).trim()) throw new Error(cut ? 'The reply ran out of room before it wrote anything. Pick fewer pages and try again.' : 'The service answered, but with no text in it. Check that the request format matches the service.');
  return { text, cut };
}

// Removes the key and any private header value from text before it is shown or saved.
export function scrub(message, secrets) {
  let out = String(message ?? '');
  for (const s of secrets) {
    if (!s || s.length < 4) continue;
    for (const form of new Set([s, encodeURIComponent(s)])) out = out.replaceAll(form, '••••');
  }
  return out.replace(/([?&]key=)[^&\s"']+/gi, '$1••••').replace(/(bearer\s+)[\w.~+/=-]{8,}/gi, '$1••••');
}

export async function askService(config, prompt, { fetcher = fetch, signal } = {}) {
  const request = buildRequest(config, prompt);
  const secrets = [config.key, ...Object.values(parseHeaders(config.extraHeaders)).filter((v) => v.length >= 12)];
  const timeout = AbortSignal.timeout(config.timeout ?? TIMEOUT);
  let res;
  let raw;
  try {
    // A redirect could carry the key to another site, so it counts as a failure.
    res = await fetcher(request.url, { method: 'POST', headers: request.headers, body: request.body, redirect: 'manual', signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    raw = await res.text();
  } catch (err) {
    if (signal?.aborted) throw new Error('Canceled.');
    if (timeout.aborted) throw new Error('The service took too long to answer.');
    throw new Error(scrub(`Could not reach the service. ${err?.cause?.message ?? err?.message ?? ''}`.trim(), secrets));
  }
  if (res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400)) throw new Error('The service sent the request somewhere else. Use its final address in Settings.');
  let data = null;
  try { data = JSON.parse(raw); } catch { /* handled below */ }
  if (!res.ok) {
    const detail = scrub(data?.error?.message ?? data?.message ?? (typeof data?.error === 'string' ? data.error : ''), secrets).slice(0, 400);
    const why = { 401: 'The key was not accepted.', 403: 'This key isn’t allowed to do that.', 404: 'Nothing found at that address, or the model ID is wrong.', 429: 'The service says you’ve hit its limit. Wait a bit and try again.' }[res.status]
      ?? (res.status >= 500 ? 'The service is having trouble. Try again in a minute.' : 'The service refused the request.');
    throw new Error([`${why} (${res.status})`, detail].filter(Boolean).join(' '));
  }
  if (!data) throw new Error('The service did not answer with JSON. Check the endpoint address.');
  return readReply(config.format, data);
}
