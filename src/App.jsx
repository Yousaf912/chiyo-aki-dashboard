import { useEffect, useState } from 'react';
import Sidebar from './components/Sidebar.jsx';
import RunPage from './pages/RunPage.jsx';
import ResultsPage from './pages/ResultsPage.jsx';
import DealerPage from './pages/DealerPage.jsx';
import ComingSoon from './pages/ComingSoon.jsx';
import { useRoute } from './lib/router.js';
import { api } from './lib/api.js';
import { IconMenu, IconMoon, IconSun } from './components/Icons.jsx';

const SOON = {
  '/dashboard': 'Dashboard',
  '/find-customers': 'Find customers',
  '/facebook-reposts': 'Facebook reposts',
  '/whatsapp-sales-ai': 'WhatsApp sales AI',
  '/add-workflow': 'Add workflow',
};

export default function App() {
  const route = useRoute();
  const [status, setStatus] = useState(null);
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem('chiyoAkiTheme') === 'dark' ? 'dark' : 'light'; }
    catch { return 'light'; }
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try { return localStorage.getItem('chiyoAkiSidebarCollapsed') === 'true'; }
    catch { return false; }
  });

  useEffect(() => {
    let alive = true;
    const load = () => api.status().then((s) => alive && setStatus(s)).catch(() => alive && setStatus({ n8n: { ok: false, detail: 'Dashboard server not reachable' }, sheets: { ok: false, detail: '' }, demo: false }));
    load();
    const t = setInterval(load, 15000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    try { localStorage.setItem('chiyoAkiTheme', theme); } catch {}
  }, [theme]);

  const toggleSidebar = () => {
    setSidebarCollapsed((current) => {
      const next = !current;
      try { localStorage.setItem('chiyoAkiSidebarCollapsed', String(next)); } catch {}
      return next;
    });
  };
  let page;
  const [a, b, c, d] = route.parts;
  if (a === 'website-data' && b === 'results' && c) page = <DealerPage key={c} id={c} tab={d || 'overview'} />;
  else if (a === 'website-data' && b === 'results') page = <ResultsPage sheetUrl={status && status.sheetUrl} />;
  else if (a === 'website-data') page = <RunPage route={route} />;
  else if (SOON[route.path]) page = <ComingSoon title={SOON[route.path]} />;
  else page = <RunPage route={route} />;

  return (
    <div className={'app' + (sidebarCollapsed ? ' sidebar-collapsed' : '')}>
      <Sidebar route={route} status={status} collapsed={sidebarCollapsed} />
      <div className="workspace">
        <header className="topbar">
          <button
            type="button"
            className="topbar-menu"
            onClick={toggleSidebar}
            aria-label={sidebarCollapsed ? 'Expand menu' : 'Collapse menu'}
            aria-expanded={!sidebarCollapsed}
            aria-controls="main-navigation"
            title={sidebarCollapsed ? 'Expand menu' : 'Collapse menu'}
          >
            <IconMenu />
          </button>
          <div className="topbar-breadcrumbs" aria-label="Breadcrumb">
            <span>Workflows</span><span className="breadcrumb-separator">›</span>
            <span>{route.parts[0] === 'website-data' ? 'Website data' : 'Dashboard'}</span>
            {route.parts[0] === 'website-data' && route.parts[1] === 'results' && (
              <><span className="breadcrumb-separator">›</span><span>Results</span></>
            )}
          </div>
          <div className="topbar-actions">
            <span className="topbar-help">Help center</span>
            <div className="theme-switch" role="group" aria-label="Color theme">
              <button
                type="button"
                className={'theme-option' + (theme === 'light' ? ' active' : '')}
                onClick={() => setTheme('light')}
                aria-pressed={theme === 'light'}
              >
                <IconSun size={15} /> Light
              </button>
              <button
                type="button"
                className={'theme-option' + (theme === 'dark' ? ' active' : '')}
                onClick={() => setTheme('dark')}
                aria-pressed={theme === 'dark'}
              >
                <IconMoon size={15} /> Dark
              </button>
            </div>
            <span className="user-avatar" aria-label="Admin user">A</span>
          </div>
        </header>
        <main className="main">{page}</main>
      </div>
    </div>
  );
}
