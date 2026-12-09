// Ask: next to be built (it needs the model on the phone).
import { el, screen } from './ui.js';

export function askScreen() {
  const s = screen({ title: 'Ask', back: false });
  s.body.append(el(`<div class="soon"><b>Ask comes later</b>It will find a hadith or verse from your own words, on the phone. For now, use Search on the Home screen.</div>`));
  return s;
}
