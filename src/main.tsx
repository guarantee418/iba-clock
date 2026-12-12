import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import { installSliders } from './motion';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);

// Micro-interactions: the gold tab underline slides to the open tab.
installSliders('.tabs', '.active');
