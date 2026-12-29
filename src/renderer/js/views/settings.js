import { ask, button, call, field, h, icon, openDialog, plural, select, tabs, toast } from '../ui.js';
import { applyTheme, applyUpdate, state } from '../app.js';
import { openMoodle } from './moodle.js';
import { renderMarkdown } from '/shared/markdown.js';
import { applyConnectorPreset, CONNECTOR_PRESETS } from '/shared/presets.js';
import { THEME_GROUPS, THEME_LIST } from '/shared/themes.js';

const ENDPOINT_HINT = {
  messages: 'https://your-service.example/v1/messages',
  'chat-completions': 'https://your-service.example/v1/chat/completions',
  'generate-content': 'https://your-service.example/v1beta',
};

export async function settingsView() {
  const [saved, about, update] = await Promise.all([call('connector'), call('about'), call('updateState')]);
  const { feeds } = state.data;
  const updates = updatesBlock(update ?? {
    status: 'unpackaged', currentVersion: about.version, availableVersion: null, progress: null, error: null, packaged: false,
  });

  const themes = h('div', { class: 'theme-groups', role: 'radiogroup', 'aria-label': 'Theme' },
    THEME_GROUPS.map((group) => h('div', { class: 'theme-group' },
      h('h3', { class: 'theme-group-label' }, group.label),
      h('div', { class: 'themes' }, THEME_LIST.filter((t) => t.group === group.id).map((t) => h('label', { class: 'theme' },
        h('input', {
          type: 'radio', name: 'theme', value: t.id, checked: state.theme === t.id,
          onchange: async () => { applyTheme(t.id); await call('setTheme', t.id); },
        }),
        h('span', { class: 'theme-card' },
          h('span', { class: 'theme-art', data: { theme: t.id }, 'aria-hidden': 'true' },
            h('i', { class: 'a' }), h('i', { class: 'b' }), h('i', { class: 'c' }), h('i', { class: 'd' })),
          h('span', { class: 'theme-meta' },
            h('span', { class: 'theme-name' }, t.name),
            h('span', { class: 'theme-swatches', data: { theme: t.id }, 'aria-hidden': 'true' },
              h('i', { class: 'sw-bg' }), h('i', { class: 'sw-surface' }), h('i', { class: 'sw-accent' }))))))))));

  return { hold: true, onUpdate: updates.render, el: h('div', { class: 'page settings-page' },
    h('header', { class: 'page-head' }, h('h1', null, 'Settings')),
    h('section', { class: 'block' }, h('h2', null, 'Theme'), themes),
    h('section', { class: 'block' }, h('h2', null, 'Moodle Sync'),
      h('div', { class: 'setting' }, h('p', null, feeds.length ? `${plural(feeds.length, 'calendar')} connected.` : 'No calendar connected.'), button(feeds.length ? 'Manage' : 'Connect Moodle', () => openMoodle(), { iconName: 'sync' }))),
    connectorBlock(saved),
    updates.el,
    h('section', { class: 'block about-block' }, h('h2', null, 'About'),
      h('div', { class: 'setting' }, h('p', null, `School Aid ${about.version}. Your courses, readings and study material are stored on this PC in `, h('code', null, about.folder)), button('Open folder', () => call('openDataFolder'), { iconName: 'file' })),
      h('div', { class: 'legal-actions' },
        button('Privacy Notice', () => openLegalDoc('privacy'), { iconName: 'file' }),
        button('Terms of Use', () => openLegalDoc('terms'), { iconName: 'file' }),
        button('Third-Party Notices', () => openLegalDoc('notices'), { iconName: 'file' })))) };
}

async function openLegalDoc(id) {
  const doc = await call('legalDoc', id);
  const body = doc.body.replace(/^#\s+[^\r\n]+\r?\n+/, '');
  const d = openDialog({
    title: doc.title,
    cls: 'wide legal-dialog',
    body: h('div', { class: 'prose legal-prose', html: renderMarkdown(body) }),
    footer: button('Close', () => d.close(), { style: 'primary' }),
  });
}

function updatesBlock(initial) {
  const versionLine = h('p', { class: 'update-version' });
  const statusLine = h('p', { class: 'found', role: 'status' });
  const actions = h('div', { class: 'row' });

  const render = (u) => {
    versionLine.textContent = `Current version: ${u.currentVersion}`;
    statusLine.className = 'found';
    if (u.status === 'ready') {
      statusLine.className = 'found ok';
      statusLine.replaceChildren(icon('check', 16), `Version ${u.availableVersion} is ready to install.`);
      actions.replaceChildren(button('Restart to update', () => call('installUpdate'), {
        style: 'primary',
        iconName: 'download',
        title: `Installs version ${u.availableVersion} and opens School Aid again`,
      }));
      return;
    }
    if (u.status === 'checking') statusLine.textContent = 'Checking for updates…';
    else if (u.status === 'available') {
      const pct = typeof u.progress === 'number' && u.progress > 0 ? ` (${u.progress}%)` : '';
      statusLine.textContent = `Downloading version ${u.availableVersion ?? ''}${pct}…`.replace(' …', '…');
    } else if (u.status === 'up-to-date') {
      statusLine.className = 'found ok';
      statusLine.replaceChildren(icon('check', 16), 'You’re on the latest version.');
    } else if (u.status === 'error') {
      statusLine.className = 'found bad';
      statusLine.replaceChildren(icon('alert', 16), u.error || 'Could not check for updates right now.');
    } else if (!u.packaged || u.status === 'unpackaged') {
      statusLine.className = 'found muted';
      statusLine.textContent = 'Automatic updates run in the installed app.';
    } else {
      statusLine.className = 'found muted';
      statusLine.textContent = 'Checks automatically when School Aid opens and every few hours.';
    }

    const busy = u.status === 'checking' || u.status === 'available';
    actions.replaceChildren(button(busy ? 'Checking…' : 'Check for updates', async () => {
      const next = await call('checkForUpdates');
      applyUpdate(next);
    }, { iconName: 'sync', disabled: busy }));
  };

  render(initial);
  const el = h('section', { class: 'block updates-block' },
    h('h2', null, 'Updates'),
    h('div', { class: 'setting' },
      h('div', { class: 'update-info' }, versionLine, statusLine),
      actions));
  return { el, render };
}

function connectorBlock(saved) {
  const format = select(Object.entries(saved.formats), saved.format, (v) => { endpoint.placeholder = ENDPOINT_HINT[v]; });
  const endpoint = h('input', { type: 'url', value: saved.endpoint, placeholder: ENDPOINT_HINT[saved.format], spellcheck: false });
  const model = h('input', { type: 'text', value: saved.model, spellcheck: false, placeholder: 'The model name your service lists' });
  const key = h('input', { type: 'password', autocomplete: 'off', spellcheck: false, placeholder: saved.hasKey ? `Saved (${saved.keyHint})` : 'Paste your key' });
  const keyHeader = h('input', { type: 'text', value: saved.keyHeader, spellcheck: false, placeholder: 'Chosen by format' });
  const headers = h('textarea', { rows: 2, value: saved.extraHeaders, spellcheck: false, class: 'code', placeholder: 'Name: value' });
  const moreOptions = h('details', { class: 'more-options', open: Boolean(saved.keyHeader || saved.extraHeaders) }, h('summary', null, 'More options'),
    field('Key header', keyHeader, { hint: 'Only if your service wants the key under a different header name.' }),
    field('Extra headers', headers, { hint: 'One per line. Some services need a version header, listed in their API docs.' }));
  const status = h('p', { class: 'found', role: 'status' });
  let hasSavedKey = Boolean(saved.hasKey);
  const forget = button('Forget key', async () => {
    if (!await ask({ title: 'Forget the saved key?', message: 'The connector stops working until you enter a key again.', confirm: 'Forget' })) return;
    await call('saveConnector', { ...read(), key: '' });
    hasSavedKey = false;
    key.placeholder = 'Paste your key';
    forget.hidden = true;
    toast('Key removed from this PC.');
  }, { style: 'quiet' });
  forget.hidden = !hasSavedKey;

  const read = () => ({ endpoint: endpoint.value, format: format.value, model: model.value, keyHeader: keyHeader.value, extraHeaders: headers.value, ...(key.value ? { key: key.value } : {}) });
  const save = async () => {
    const out = await call('saveConnector', read());
    hasSavedKey = Boolean(out.hasKey);
    key.value = '';
    key.placeholder = out.hasKey ? `Saved (${out.keyHint})` : 'Paste your key';
    forget.hidden = !out.hasKey;
    return out;
  };
  const fillPreset = (preset) => {
    const next = applyConnectorPreset(read(), preset.id);
    format.value = next.format;
    endpoint.placeholder = ENDPOINT_HINT[next.format];
    endpoint.value = next.endpoint;
    model.value = next.model;
    keyHeader.value = next.keyHeader;
    headers.value = next.extraHeaders;
    if (next.keyHeader || next.extraHeaders) moreOptions.open = true;
    status.className = 'found';
    status.textContent = '';
    toast(hasSavedKey || key.value
      ? `Filled ${preset.label} settings. Click Save and test.`
      : `Filled ${preset.label} settings. Paste your API key and click Save and test.`);
  };

  return h('section', { class: 'block connector-block' }, h('h2', null, 'Connectors'),
    h('h3', null, 'External API connector'),
    h('p', { class: 'muted' }, 'Optional. Lets Study Studio send readings to an outside service you have a key for, and load back guides, flashcards, quizzes and hints. The service may charge you, and it sees the text you send. Everything else in the app works without this.'),
    connectorSetupGuides(fillPreset),
    h('div', { class: 'cols' }, field('Request format', format), field('Model ID', model)),
    field('Endpoint URL', endpoint),
    field('API key', key, { hint: 'Encrypted with your Windows account. Only the last four characters are ever shown.' }),
    moreOptions,
    h('div', { class: 'row' },
      button('Save', async () => { await save(); toast('Connector saved.'); }, { style: 'primary' }),
      button('Save and test', async () => {
        status.className = 'found';
        status.textContent = '';
        try {
          await save();
          status.textContent = 'Waiting for an answer…';
          await call('testConnector');
          status.className = 'found ok';
          status.replaceChildren(icon('check', 16), 'It works. Pick “Use a connector” when you make study material.');
        } catch (err) {
          status.className = 'found bad';
          status.replaceChildren(icon('alert', 16), err.message);
        }
      }), forget),
    status);
}

function extLink(href, text) {
  return h('a', { href, target: '_blank', rel: 'noreferrer' }, text);
}

function providerSteps(preset) {
  if (preset.id === 'gemini') {
    return h('ol', { class: 'provider-steps' },
      h('li', null, 'Open ', extLink(preset.consoleUrl, preset.consoleLabel), ', sign in with your Google account, click ', h('strong', null, 'Create API key'), ', and copy the key. No credit card is required for the Free Tier.'),
      h('li', null, h('strong', null, 'Free tier limits & data use: '), 'Free Tier usage is rate-limited by RPM, TPM, and RPD (check live quotas at ', extLink(preset.rateLimitUrl, 'aistudio.google.com/rate-limit'), '). On the Free Tier, Google may review and use prompts/responses to improve its products; linking a billing account for the Paid Tier turns off product-improvement training on API data and raises limits.'),
      h('li', null, 'Click ', h('strong', null, 'Fill settings'), ' above to populate ', h('code', null, 'Generate Content'), ', ', h('code', null, preset.endpoint), ', ', h('code', null, preset.model), ', and Key header ', h('code', null, preset.keyHeader), ' under ', h('strong', null, 'More options'), '.'),
      h('li', null, 'Paste your key into ', h('strong', null, 'API key'), ' below and click ', h('strong', null, 'Save and test'), '.'));
  }
  if (preset.id === 'claude') {
    return h('ol', { class: 'provider-steps' },
      h('li', null, 'A regular ', h('strong', null, '$20/month'), ' ', h('code', null, 'claude.ai'), ' subscription does ', h('strong', null, 'not'), ' include API credits. Open ', extLink(preset.consoleUrl, preset.consoleLabel), ', go to ', h('strong', null, 'Settings → Billing → Buy credits'), ', and load ', h('strong', null, '$5–$10'), ' with ', h('strong', null, 'Auto-reload OFF'), ' (and an optional monthly spend cap under ', h('strong', null, 'Limits'), ').'),
      h('li', null, 'Open ', h('strong', null, 'API Keys'), ', click ', h('strong', null, 'Create Key'), ', name it ', h('code', null, 'School Aid'), ', and copy the ', h('code', null, 'sk-ant-…'), ' key right away. Anthropic does not train on API data by default.'),
      h('li', null, 'Click ', h('strong', null, 'Fill settings'), ' above to populate ', h('code', null, 'Messages'), ', ', h('code', null, preset.endpoint), ', ', h('code', null, preset.model), ', and ', h('code', null, preset.extraHeaders), ' under ', h('strong', null, 'More options → Extra headers'), '.'),
      h('li', null, 'Paste your ', h('code', null, 'sk-ant-…'), ' key into ', h('strong', null, 'API key'), ' below and click ', h('strong', null, 'Save and test'), '.'));
  }
  return h('ol', { class: 'provider-steps' },
    h('li', null, 'A regular ', h('strong', null, '$20/month'), ' ChatGPT Plus subscription does ', h('strong', null, 'not'), ' include API credits. Open ', extLink(preset.consoleUrl, preset.consoleLabel), ', go to ', h('strong', null, 'Settings → Billing'), ', load ', h('strong', null, '$5–$10'), ' with ', h('strong', null, 'Auto-reload OFF'), ', and set a monthly ', h('strong', null, 'Usage limit'), ' under ', h('strong', null, 'Limits'), '.'),
    h('li', null, 'On ', h('strong', null, 'API keys'), ', click ', h('strong', null, 'Create new secret key'), ', name it ', h('code', null, 'School Aid'), ', and copy the ', h('code', null, 'sk-…'), ' key right away. OpenAI does not train on API data by default.'),
    h('li', null, 'Click ', h('strong', null, 'Fill settings'), ' above to populate ', h('code', null, 'Chat Completions'), ', ', h('code', null, preset.endpoint), ', and ', h('code', null, preset.model), ' (leaving ', h('strong', null, 'More options'), ' blank).'),
    h('li', null, 'Paste your ', h('code', null, 'sk-…'), ' key into ', h('strong', null, 'API key'), ' below and click ', h('strong', null, 'Save and test'), '.'));
}

function connectorSetupGuides(onFill) {
  let active = CONNECTOR_PRESETS[0].id;
  const tabHost = h('div');
  const panel = h('div', { class: 'provider-panel', role: 'tabpanel' });

  const render = () => {
    const preset = CONNECTOR_PRESETS.find((p) => p.id === active) ?? CONNECTOR_PRESETS[0];
    tabHost.replaceChildren(tabs(
      CONNECTOR_PRESETS.map((p) => [p.id, p.label]),
      preset.id,
      (id) => { active = id; render(); },
      'Provider setup guides',
    ));
    panel.replaceChildren(
      h('div', { class: 'provider-head' },
        h('div', { class: 'provider-title-wrap' },
          h('h4', { class: 'provider-title' }, preset.title),
          h('span', { class: 'provider-badge' }, preset.badge)),
        button('Fill settings', () => onFill(preset), { style: 'primary', iconName: 'bolt' })),
      providerSteps(preset),
      h('div', { class: 'provider-models' },
        h('p', { class: 'provider-models-label' }, 'Recommended Model IDs (', extLink(preset.modelsUrl, 'official list'), '):'),
        h('ul', { class: 'setup-notes' }, preset.models.map((m) => h('li', null, h('code', null, m.id), ' — ', m.note)))));
  };

  render();
  return h('details', { class: 'setup-guide' },
    h('summary', null, 'Setup guides (Gemini, Claude, ChatGPT)'),
    h('div', { class: 'setup-guide-body' },
      tabHost,
      panel,
      h('p', { class: 'fallback-note' },
        h('strong', null, 'Free fallback (no API key): '),
        'To use a regular free or $20/month chat subscription instead, pick ',
        h('strong', null, 'Copy a study prompt'),
        ' in Study Studio, paste it into Gemini, Claude, or ChatGPT, copy the full reply, and click ',
        h('strong', null, 'Import the reply'), '.')));
}
