import './polyfills';
import '@fontsource-variable/vazirmatn/index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { loadAppFonts } from './lib/fonts';

loadAppFonts();
document.addEventListener('contextmenu', event => event.preventDefault());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
