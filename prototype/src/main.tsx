import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import App from './App';
import './styles/index.css';

// A link straight into a PDF: start pdf.js, its worker and the file now, alongside the notes screen's
// own chunk, instead of after it has loaded and mounted.
const deep = location.pathname.slice(import.meta.env.BASE_URL.length - 1).match(/^\/notes\/([^/]+)\/?$/);
if (deep) {
  void import('./features/notes/pdf-early').then((m) => {
    m.warmReader().catch(() => {});
    m.fetchPdf(decodeURIComponent(deep[1]), () => {}).bytes.catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
