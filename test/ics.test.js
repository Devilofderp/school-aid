import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCalendar, parseLine, unescapeText } from '../src/main/ics.js';
import { makeIcs } from './support/samples.js';

const lines = (...l) => l.flat().join('\r\n');
const cal = (...body) => lines('BEGIN:VCALENDAR', 'VERSION:2.0', ...body, 'END:VCALENDAR', '');
const event = (...body) => cal('BEGIN:VEVENT', 'UID:1', 'SUMMARY:Test', ...body, 'END:VEVENT');
const when = (l) => parseCalendar(event(l)).events[0]?.at;

test('a Moodle export: folded lines, escapes and categories', () => {
  const text = 'Read chapters 3, 4 and 5; then write: “Über die Zellen” in 500 words.\nBring a printed copy, please. '.repeat(3).trim();
  const at = Date.UTC(2027, 0, 5, 4, 59);
  const { events } = parseCalendar(makeIcs([{ uid: 7, title: 'Résumé, part 1; draft is due', text, at, course: 'ENG-210, Writing' }]));
  assert.deepEqual(events, [{
    uid: '7@moodle.example.edu', summary: 'Résumé, part 1; draft is due', description: text, categories: ['ENG-210, Writing'], url: '', at, allDay: false, repeats: false,
  }]);
});

test('lines folded in the middle of a character are put back together', () => {
  const long = `${'x'.repeat(66)}é${'ü'.repeat(60)}日本`;
  assert.equal(parseCalendar(makeIcs([{ uid: 1, title: long, at: 0 }])).events[0].summary, long);
});

test('parameters may hold quoted colons and semicolons', () => {
  assert.deepEqual(parseLine('DTSTART;TZID="A:B;C";VALUE=DATE-TIME:20270105T090000'), { name: 'DTSTART', params: { TZID: 'A:B;C', VALUE: 'DATE-TIME' }, value: '20270105T090000' });
  assert.equal(unescapeText('a\\, b\\; c\\\\n \\n d'), 'a, b; c\\n \n d');
});

test('time zones: UTC, named, Windows names, prefixed, floating and all day', () => {
  assert.equal(when('DTSTART:20270105T045900Z'), Date.UTC(2027, 0, 5, 4, 59));
  assert.equal(when('DTSTART;TZID=America/New_York:20270105T090000'), Date.UTC(2027, 0, 5, 14));
  assert.equal(when('DTSTART;TZID=America/New_York:20270705T090000'), Date.UTC(2027, 6, 5, 13), 'summer time');
  assert.equal(when('DTSTART;TZID=Eastern Standard Time:20270705T090000'), Date.UTC(2027, 6, 5, 13));
  assert.equal(when('DTSTART;TZID=/mozilla.org/20050126_1/Europe/London:20270705T090000'), Date.UTC(2027, 6, 5, 8));
  assert.equal(when('DTSTART:20270105T090000'), new Date(2027, 0, 5, 9).getTime());
  const { events: [day] } = parseCalendar(event('DTSTART;VALUE=DATE:20270105'));
  assert.deepEqual([day.at, day.allDay], [new Date(2027, 0, 5, 23, 59).getTime(), true]);
});

test('an unknown zone follows the rules written in the file', () => {
  const zone = [
    'BEGIN:VTIMEZONE', 'TZID:Campus',
    'BEGIN:DAYLIGHT', 'DTSTART:20070311T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU', 'TZOFFSETFROM:-0500', 'TZOFFSETTO:-0400', 'END:DAYLIGHT',
    'BEGIN:STANDARD', 'DTSTART:20071104T020000', 'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU', 'TZOFFSETFROM:-0400', 'TZOFFSETTO:-0500', 'END:STANDARD',
    'END:VTIMEZONE',
  ];
  const at = (stamp) => parseCalendar(cal(...zone, 'BEGIN:VEVENT', 'UID:1', 'SUMMARY:T', `DTSTART;TZID=Campus:${stamp}`, 'END:VEVENT')).events[0].at;
  assert.equal(at('20270705T090000'), Date.UTC(2027, 6, 5, 13));
  assert.equal(at('20270115T090000'), Date.UTC(2027, 0, 15, 14));
  assert.equal(at('20270314T010000'), Date.UTC(2027, 2, 14, 6), 'an hour before the change');
  assert.equal(at('20270314T040000'), Date.UTC(2027, 2, 14, 8), 'just after the change');
});

test('alarms inside an event do not overwrite it', () => {
  const { events } = parseCalendar(event('DTSTART:20270105T045900Z', 'DESCRIPTION:Real', 'BEGIN:VALARM', 'DESCRIPTION:Reminder', 'TRIGGER:-PT15M', 'END:VALARM'));
  assert.equal(events[0].description, 'Real');
});

test('bad input: broken dates are counted, canceled events dropped, other files refused', () => {
  assert.equal(parseCalendar(event('DTSTART:20271345T990000Z')).skipped, 1);
  assert.equal(parseCalendar(event('DTSTART:20270105T045900Z', 'STATUS:CANCELLED')).events.length, 0);
  assert.equal(parseCalendar(cal()).events.length, 0);
  assert.throws(() => parseCalendar('<!doctype html><title>Just a moment</title>'), /not a calendar/);
});
