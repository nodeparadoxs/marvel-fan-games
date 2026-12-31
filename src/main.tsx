import IncursionV2 from './IncursionV2';
import Incursion from './Incursion';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

// Keep previously issued cooperative invites playable after V2 becomes the default.
const legacyRoom = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(new URLSearchParams(location.search).get('room')||'');
const isIncursion = /^\/incursion(?:\/|$)/.test(location.pathname);
const legacy = isIncursion && (location.pathname.startsWith('/incursion/legacy') || legacyRoom);
if(legacy && location.pathname !== '/incursion/legacy') history.replaceState(null,'','/incursion/legacy'+location.search);
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isIncursion ? legacy ? <Incursion /> : <IncursionV2 /> : <App />}
  </React.StrictMode>
);
