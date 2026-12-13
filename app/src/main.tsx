import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { App } from './App';
import { startAutoRefresh } from './data/repo';
import { loadChecks } from './data/checks';

startAutoRefresh();
loadChecks();
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
