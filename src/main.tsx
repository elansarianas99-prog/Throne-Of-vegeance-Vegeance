import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

window.addEventListener('vite:preloadError', (event) => {
  try {
    const key = 'atlas_preload_reload';
    if (!sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, '1');
      event.preventDefault();
      window.location.reload();
    }
  } catch {
    // ignore storage errors
  }
});

createRoot(document.getElementById('root')!).render(<App />);
