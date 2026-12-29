// Verified connector presets for the in-app Setup guides (December 2026).

export const CONNECTOR_PRESETS = [
  {
    id: 'gemini',
    label: 'Gemini',
    title: 'Google Gemini (Google AI Studio)',
    badge: 'Free tier available',
    format: 'generate-content',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-3.8-flash',
    keyHeader: 'x-goog-api-key',
    extraHeaders: '',
    consoleUrl: 'https://aistudio.google.com/apikey',
    consoleLabel: 'aistudio.google.com/apikey',
    rateLimitUrl: 'https://aistudio.google.com/rate-limit',
    modelsUrl: 'https://ai.google.dev/gemini-api/docs/models',
    models: [
      { id: 'gemini-3.8-flash', note: 'Recommended — Free Tier available; fast, strong study quality' },
      { id: 'gemini-3.1-flash-lite', note: 'Free Tier available; lightest and lowest paid cost' },
      { id: 'gemini-helium', note: 'Free Tier available; high-efficiency everyday model' },
    ],
  },
  {
    id: 'claude',
    label: 'Claude',
    title: 'Claude (Anthropic Console)',
    badge: '$5–$10 prepaid',
    format: 'messages',
    endpoint: 'https://api.anthropic.com/v1',
    model: 'claude-haiku-5-5',
    keyHeader: '',
    extraHeaders: 'anthropic-version: 2023-06-01',
    consoleUrl: 'https://console.anthropic.com/',
    consoleLabel: 'console.anthropic.com',
    modelsUrl: 'https://docs.anthropic.com/en/docs/about-claude/models/overview',
    models: [
      { id: 'claude-haiku-5-5', note: 'Recommended — from $0.10 / 1M input, $0.50 / 1M output ($5 covers thousands of runs)' },
      { id: 'claude-sonnet-5-6', note: 'Deeper explanations — $2.00 / 1M input, $10.00 / 1M output (~3–5¢/chapter)' },
    ],
  },
  {
    id: 'chatgpt',
    label: 'ChatGPT',
    title: 'ChatGPT (OpenAI Platform)',
    badge: '$5–$10 prepaid',
    format: 'chat-completions',
    endpoint: 'https://api.openai.com/v1',
    model: 'gpt-6-luna',
    keyHeader: '',
    extraHeaders: '',
    consoleUrl: 'https://platform.openai.com/api-keys',
    consoleLabel: 'platform.openai.com/api-keys',
    modelsUrl: 'https://platform.openai.com/docs/models',
    models: [
      { id: 'gpt-6-luna', note: 'Recommended — $0.10 / 1M input, $0.50 / 1M output ($5 covers a semester)' },
      { id: 'gpt-6.1-terra', note: 'Balanced writing & reasoning — $1.00 / 1M input, $5.00 / 1M output' },
      { id: 'gpt-6.2-sol', note: 'Deeper explanations — $2.00 / 1M input, $10.00 / 1M output' },
    ],
  },
];

export const CONNECTOR_PRESET_MAP = Object.fromEntries(CONNECTOR_PRESETS.map((p) => [p.id, p]));

// Applies a provider's connection fields while preserving any existing or typed API key.
export function applyConnectorPreset(current, presetId) {
  const preset = Object.hasOwn(CONNECTOR_PRESET_MAP, presetId) ? CONNECTOR_PRESET_MAP[presetId] : null;
  if (!preset) throw new Error('Unknown connector preset.');
  return {
    ...current,
    format: preset.format,
    endpoint: preset.endpoint,
    model: preset.model,
    keyHeader: preset.keyHeader,
    extraHeaders: preset.extraHeaders,
  };
}
