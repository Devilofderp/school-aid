import { ask, button, call, field, h, icon, plural, select, toast } from '../ui.js';
import { applyTheme, applyUpdate, state } from '../app.js';
import { openMoodle } from './moodle.js';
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
    h('section', { class: 'block' }, h('h2', null, 'About'),
      h('div', { class: 'setting' }, h('p', null, `School Aid ${about.version}. Your courses, readings and study material are stored on this PC in `, h('code', null, about.folder)), button('Open folder', () => call('openDataFolder'), { iconName: 'file' })))) };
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
  const status = h('p', { class: 'found', role: 'status' });
  const forget = button('Forget key', async () => {
    if (!await ask({ title: 'Forget the saved key?', message: 'The connector stops working until you enter a key again.', confirm: 'Forget' })) return;
    await call('saveConnector', { ...read(), key: '' });
    key.placeholder = 'Paste your key';
    forget.hidden = true;
    toast('Key removed from this PC.');
  }, { style: 'quiet' });
  forget.hidden = !saved.hasKey;

  const read = () => ({ endpoint: endpoint.value, format: format.value, model: model.value, keyHeader: keyHeader.value, extraHeaders: headers.value, ...(key.value ? { key: key.value } : {}) });
  const save = async () => {
    const out = await call('saveConnector', read());
    key.value = '';
    key.placeholder = out.hasKey ? `Saved (${out.keyHint})` : 'Paste your key';
    forget.hidden = !out.hasKey;
    return out;
  };

  return h('section', { class: 'block' }, h('h2', null, 'Connectors'),
    h('h3', null, 'External API connector'),
    h('p', { class: 'muted' }, 'Optional. Lets Study Studio send readings to an outside service you have a key for, and load back guides, flashcards, quizzes and hints. The service may charge you, and it sees the text you send. Everything else in the app works without this.'),
    h('div', { class: 'cols' }, field('Request format', format), field('Model ID', model)),
    field('Endpoint URL', endpoint),
    field('API key', key, { hint: 'Encrypted with your Windows account. Only the last four characters are ever shown.' }),
    h('details', { class: 'more-options', open: Boolean(saved.keyHeader || saved.extraHeaders) }, h('summary', null, 'More options'),
      field('Key header', keyHeader, { hint: 'Only if your service wants the key under a different header name.' }),
      field('Extra headers', headers, { hint: 'One per line. Some services need a version header, listed in their API docs.' })),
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
