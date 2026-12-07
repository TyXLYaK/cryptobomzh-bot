import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {reloadOnceForChunkError} from './utils/lazyRetry';

// Recover cleanly when Vite serves new chunk hashes after an update or dev restart
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  reloadOnceForChunkError();
});

createRoot(document.getElementById('root')!).render(<App />);
