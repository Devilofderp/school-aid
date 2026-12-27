import { ask, button, call, field, h, icon, openDialog, plural, toast } from '../ui.js';
import { refresh } from '../app.js';
import { fullDateTime } from '/shared/dates.js';

export function describeSync(r) {
  if (!r) return '';
  if (!r.total) return 'The calendar is empty right now. New due dates will show up on the next sync.';
  const parts = [r.added && `${r.added} added`, r.updated && `${r.updated} updated`, r.coursesAdded && `${plural(r.coursesAdded, 'course')} created`].filter(Boolean);
  const extra = [
    r.missing && `${r.missing} no longer in Moodle, kept and marked`,
    r.repeating && `${plural(r.repeating, 'repeating event')} added with the first date only`,
    r.skipped && `${plural(r.skipped, 'event')} without a readable date skipped`,
  ].filter(Boolean);
  return `${parts.length ? parts.join(', ') : 'Already up to date'}.${extra.length ? ` ${extra.join('. ')}.` : ''}`;
}

export function openMoodle() {
  const saved = h('div');
  const url = h('input', { type: 'url', placeholder: 'https://moodle.yourschool.edu/calendar/export_execute.php?…', spellcheck: false, autocomplete: 'off', 'aria-label': 'Moodle calendar URL' });
  const make = h('input', { type: 'checkbox', checked: true });
  const auto = h('input', { type: 'checkbox', checked: true });
  const result = h('p', { class: 'found', role: 'status' });
  const show = (r) => { result.className = 'found ok'; result.replaceChildren(icon('check', 16), describeSync(r)); };
  const fail = (err) => { result.className = 'found bad'; result.replaceChildren(icon('alert', 16), err.message); };
  const attempt = async (fn) => {
    result.className = 'found';
    result.textContent = 'Syncing…';
    try {
      const r = await fn();
      if (r) show(r); else result.textContent = '';
    } catch (err) { fail(err); }
    await refresh();
    await drawSaved();
  };

  const connect = () => attempt(async () => {
    if (!url.value.trim()) throw new Error('Paste your Moodle calendar URL first.');
    const out = await call('addFeedUrl', { url: url.value, autoSync: auto.checked, createCourses: make.checked });
    url.value = '';
    return out.result;
  });

  async function drawSaved() {
    const feeds = await call('feeds');
    guide.open = !feeds.length;
    saved.replaceChildren(...feeds.map((f) => h('div', { class: 'feed' },
      h('div', { class: 'feed-text' }, h('b', null, f.kind === 'url' ? f.url_hint.replace('/…', '') : f.url_hint), h('span', { class: 'muted' }, f.last_sync_at ? `${f.kind === 'url' ? 'Last synced' : 'Imported'} ${fullDateTime(f.last_sync_at)}, ${plural(f.item_count, 'item')}` : 'Not synced yet'), f.last_error && h('span', { class: 'warn' }, f.last_error)),
      f.kind === 'url' && h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: Boolean(f.auto_sync), onchange: (e) => call('setFeedAutoSync', f.id, e.target.checked) }), h('span', null, 'Sync by itself')),
      h('div', { class: 'row' }, f.kind === 'url' && button('Sync now', () => attempt(() => call('syncFeed', f.id)), { iconName: 'sync' }),
        button('Remove', async () => {
          const answer = await ask({ title: 'Remove this calendar?', message: 'It stops syncing. The assignments it added stay unless you delete them too.', confirm: 'Remove', option: 'Also delete the assignments it added, with their notes and files' });
          if (!answer) return;
          await call('deleteFeed', f.id, { removeItems: answer.option });
          toast('Calendar removed.');
          await refresh();
          await drawSaved();
        }, { style: 'quiet' })))));
  }

  const step = (n, title, text) => h('li', null, h('span', { class: 'step-n', 'aria-hidden': 'true' }, String(n)), h('div', null, h('b', null, title), h('p', null, text)));
  const guide = h('details', { class: 'how' }, h('summary', null, 'How to get your calendar URL'),
    h('ol', { class: 'how-steps' },
      step(1, 'Open the export page', ['In Moodle, open ', h('b', null, 'Calendar'), ' and click ', h('b', null, 'Import or export calendars'), ', then ', h('b', null, 'Export calendar'), '. The button is near the bottom of the calendar page.']),
      step(2, 'Pick everything', ['Choose ', h('b', null, 'All events'), ' and ', h('b', null, 'Recent and next 60 days'), '.']),
      step(3, 'Copy the URL', ['Click ', h('b', null, 'Get calendar URL'), ', copy the address it shows, and paste it below.'])),
    h('p', { class: 'hint' }, 'The address is private to you, like a password for your calendar. School Aid keeps it encrypted on this PC and never asks for your school login.'));

  const d = openDialog({
    title: 'Moodle Sync', cls: 'wide moodle',
    body: [
      saved, guide,
      h('form', { class: 'connect', onsubmit: (e) => { e.preventDefault(); d.dialog.querySelector('.connect .btn').click(); } }, h('div', { class: 'grow' }, field('Calendar URL', url)), button('Connect', connect, { style: 'primary', iconName: 'sync' }), h('button', { hidden: true })),
      h('div', { class: 'checks' }, h('label', { class: 'check' }, make, h('span', null, 'Create a course for any Moodle course I haven’t added')), h('label', { class: 'check' }, auto, h('span', null, 'Sync by itself when the app opens and every two hours'))),
      result,
    ],
    footer: [
      button('Import an .ics file instead', () => attempt(async () => (await call('chooseCalendar', { createCourses: make.checked }))?.result), { style: 'quiet', iconName: 'file' }),
      h('span', { class: 'grow' }), button('Done', () => d.close()),
    ],
  });
  drawSaved();
}
