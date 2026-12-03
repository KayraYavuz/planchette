import '@fontsource/im-fell-english/400.css';
import '@fontsource/im-fell-english/400-italic.css';
import '@fontsource/spectral/400.css';
import '@fontsource/spectral/400-italic.css';
import '@fontsource/spectral/600.css';
import '@fontsource/vt323/400.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/board.css';
import './styles/results.css';
import './styles/sections.css';
import { mountApp } from './ui/app';

mountApp(document.getElementById('app')!);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      /* offline support is a bonus; ignore registration failures */
    });
  });
}
