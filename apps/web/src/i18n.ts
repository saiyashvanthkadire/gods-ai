import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import te from './locales/te.json';
import hi from './locales/hi.json';
import tenglish from './locales/tenglish.json';

const stored = localStorage.getItem('amma-language');
const language = stored && ['en', 'te', 'hi', 'tenglish'].includes(stored) ? stored : 'en';
i18n.use(initReactI18next).init({ resources: { en: { translation: en }, te: { translation: te }, hi: { translation: hi }, tenglish: { translation: tenglish } }, lng: language, fallbackLng: 'en', interpolation: { escapeValue: false }, returnNull: false });
i18n.on('languageChanged', (lng) => localStorage.setItem('amma-language', lng));
export { i18n };
