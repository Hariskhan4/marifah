// Sharing a verse or hadith as words, through the phone's share sheet (the copy in a PC browser).
import { toast } from './ui.js';

export async function share(text) {
  const S = window.Capacitor?.Plugins?.Share;
  try {
    text += '\n\nShared from Marifah · معرفة';
    if (S) await S.share({ text });
    else { await navigator.clipboard.writeText(text); toast('Copied'); }
  } catch { /* shut without sharing */ }
}
