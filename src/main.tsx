import { createRoot } from 'react-dom/client';
import '@fontsource-variable/cormorant-garamond/index.css';
import '@fontsource-variable/cormorant-garamond/wght-italic.css';
import '@fontsource-variable/manrope/index.css';
import '@fontsource-variable/jetbrains-mono/index.css';
import '@fontsource-variable/noto-serif-sc/index.css';
import './styles/base.css';
import './styles/interface.css';
import './styles/fallback.css';
import './styles/flight.css';
import './styles/flight-hud.css';
import './styles/flight-deck.css';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';

const container = document.getElementById('root');
if (!container) throw new Error('Root element was not found.');

createRoot(container).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);

// Remove the inline boot splash after React has committed its first frame.
requestAnimationFrame(() => {
  requestAnimationFrame(() => {
    document.getElementById('boot-splash')?.classList.add('is-gone');
    window.setTimeout(() => document.getElementById('boot-splash')?.remove(), 500);
  });
});
