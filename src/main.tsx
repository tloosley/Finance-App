import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './ui/App.tsx';

// Asks the browser not to clear this app's data when space runs low.
void navigator.storage?.persist?.().catch(() => false);

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
