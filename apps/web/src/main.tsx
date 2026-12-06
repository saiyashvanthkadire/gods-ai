import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import { registerSW } from 'virtual:pwa-register';
import { App } from './shell/App';
import { i18n } from './i18n';
import './styles.css';
import './refresh.css';
import 'leaflet/dist/leaflet.css';
import 'leaflet/dist/leaflet.css';

registerSW({ immediate: true });

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode><I18nextProvider i18n={i18n}><BrowserRouter><App /></BrowserRouter></I18nextProvider></React.StrictMode>
);
