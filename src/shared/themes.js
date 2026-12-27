export const THEME_GROUPS = [
  { id: 'dark', label: 'Dark' },
  { id: 'light', label: 'Light' },
];

export const THEME_LIST = [
  { id: 'midnight', name: 'Midnight', group: 'dark', look: { back: '#0f1118', bar: '#0f1118', symbols: '#c3c7d9' } },
  { id: 'crimson', name: 'Crimson', group: 'dark', look: { back: '#120d0f', bar: '#120d0f', symbols: '#d6c4ca' } },
  { id: 'forest', name: 'Forest', group: 'dark', look: { back: '#0d1411', bar: '#0d1411', symbols: '#bfd3c8' } },
  { id: 'ocean', name: 'Ocean', group: 'dark', look: { back: '#0c121b', bar: '#0c121b', symbols: '#c0cde0' } },
  { id: 'plum', name: 'Plum', group: 'dark', look: { back: '#130f18', bar: '#130f18', symbols: '#cec2dc' } },
  { id: 'daylight', name: 'Daylight', group: 'light', look: { back: '#f6f7fb', bar: '#f6f7fb', symbols: '#3b4156' } },
  { id: 'rose', name: 'Rose', group: 'light', look: { back: '#fcf6f7', bar: '#fcf6f7', symbols: '#50383e' } },
  { id: 'sage', name: 'Sage', group: 'light', look: { back: '#f4f9f6', bar: '#f4f9f6', symbols: '#344d41' } },
  { id: 'sky', name: 'Sky', group: 'light', look: { back: '#f4f8fc', bar: '#f4f8fc', symbols: '#35485d' } },
  { id: 'lavender', name: 'Lavender', group: 'light', look: { back: '#f8f5fc', bar: '#f8f5fc', symbols: '#463959' } },
];

export const THEMES = THEME_LIST.map((t) => t.id);
export const DEFAULT_THEME = THEME_LIST[0].id;
export const THEME_LOOK = Object.fromEntries(THEME_LIST.map((t) => [t.id, t.look]));
