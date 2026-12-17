import { IconGlobe, IconUsers, IconRepeat, IconChat, IconPlus, IconKey, IconCar, IconCalc, IconImage } from './Icons.jsx';

function Dot({ ok }) { return <span className={'dot ' + (ok === true ? '' : ok === false ? 'off' : 'unknown')} />; }

const OTHER_BEFORE_EDIT_STUDIO = [
  { path: '/market-research', label: 'Market research', Icon: IconGlobe },
  { path: '/japan-cnf', label: 'Japan price (CNF)', Icon: IconCalc },
  { path: '/facebook-reposts', label: 'Facebook reposts', Icon: IconRepeat },
];

const OTHER_AFTER_EDIT_STUDIO = [
  { path: '/whatsapp', label: 'WhatsApp sales AI', Icon: IconChat },
];

export default function Sidebar({ route, status, collapsed }) {
  const inWebsite = route.parts[0] === 'website-data';
  const inStock = route.parts[0] === 'stock';
  const inFind = route.parts[0] === 'find-customers';
  const inEditStudio = route.parts[0] === 'car-video' || route.parts[0] === 'photo-studio';
  const section = route.parts[1];
  const link = (path, label, extra = {}) => (
    <a className={(extra.variant || 'nav') + ((route.path === path || route.path.startsWith(path + '/')) ? ' active' : '') + (extra.className ? ' ' + extra.className : '')} href={'#' + path} aria-label={label} title={collapsed ? label : undefined} aria-current={(route.path === path || route.path.startsWith(path + '/')) ? 'page' : undefined}>
      {extra.Icon ? <extra.Icon /> : null}<span className="nav-text">{label}</span>
    </a>
  );
  return (
    <aside className={'side' + (collapsed ? ' collapsed' : '')}>
      <div className="brand">
        <div className="brand-logo-wrap" aria-label="Chiyo Aki">
          <img className="brand-logo brand-logo-light" src="/logo-light.png" alt="Chiyo Aki logo" />
          <img className="brand-logo brand-logo-dark" src="/logo-dark.png" alt="Chiyo Aki logo" />
        </div>
      </div>
      <nav id="main-navigation" aria-label="Main" className="nav-list">
        <div className="nav-label">WORKFLOWS</div>
        <a className={'nav' + (inFind ? ' active' : '')} href="#/find-customers/find" aria-label="Find customers" title={collapsed ? 'Find customers' : undefined}><IconUsers /><span className="nav-text">Find customers</span></a>
        {inFind && (
          <>
            <a className={'sub' + (section === 'find' ? ' active' : '')} href="#/find-customers/find" aria-current={section === 'find' ? 'page' : undefined}><span className="nav-text">Find customers</span></a>
            <a className={'sub' + (section === 'social' ? ' active' : '')} href="#/find-customers/social" aria-current={section === 'social' ? 'page' : undefined}><span className="nav-text">Social media search</span></a>
            <a className={'sub' + (section === 'social-leads' ? ' active' : '')} href="#/find-customers/social-leads" aria-current={section === 'social-leads' ? 'page' : undefined}><span className="nav-text">Social media leads</span></a>
            <a className={'sub' + (section === 'all' ? ' active' : '')} href="#/find-customers/all" aria-current={section === 'all' ? 'page' : undefined}><span className="nav-text">All customers</span></a>
          </>
        )}
        <a className={'nav' + (inWebsite ? ' active' : '')} href="#/website-data/run" aria-label="Website data" title={collapsed ? 'Website data' : undefined}><IconGlobe /><span className="nav-text">Website data</span></a>
        {inWebsite && (
          <>
            <a className={'sub' + (section === 'run' ? ' active' : '')} href="#/website-data/run" aria-current={section === 'run' ? 'page' : undefined}><span className="nav-text">Run workflow</span></a>
            <a className={'sub' + (section === 'results' ? ' active' : '')} href="#/website-data/results" aria-current={section === 'results' ? 'page' : undefined}><span className="nav-text">Results</span></a>
          </>
        )}
        <a className={'nav' + (inStock ? ' active' : '')} href="#/stock/upload" aria-label="Stock" title={collapsed ? 'Stock' : undefined}><IconCar /><span className="nav-text">Stock</span></a>
        {inStock && (
          <>
            <a className={'sub' + (section !== 'list' ? ' active' : '')} href="#/stock/upload" aria-current={section !== 'list' ? 'page' : undefined}><span className="nav-text">Upload stock</span></a>
            <a className={'sub' + (section === 'list' ? ' active' : '')} href="#/stock/list" aria-current={section === 'list' ? 'page' : undefined}><span className="nav-text">Stock list</span></a>
          </>
        )}
        {OTHER_BEFORE_EDIT_STUDIO.map(({ path, label, Icon }) => <div key={path} style={{ display: 'contents' }}>{link(path, label, { Icon })}</div>)}
        <div className="nav-group" role="group" aria-label="Edit Studio">
          <a className={'nav' + (inEditStudio ? ' active' : '')} href="#/car-video" aria-label="Edit Studio" title={collapsed ? 'Edit Studio' : undefined}>
            <IconImage /><span className="nav-text">Edit Studio</span>
          </a>
          {inEditStudio && (
            <>
              {link('/car-video', 'Creat Video', { variant: 'sub' })}
              {link('/photo-studio', 'Edit Photo', { variant: 'sub' })}
            </>
          )}
        </div>
        {OTHER_AFTER_EDIT_STUDIO.map(({ path, label, Icon }) => <div key={path} style={{ display: 'contents' }}>{link(path, label, { Icon })}</div>)}
        {link('/settings', 'Settings', { Icon: IconKey })}
        {link('/add-workflow', 'Add workflow', { Icon: IconPlus, className: 'dashed' })}
      </nav>
      <div className="sidebar-footer">
        <div className="conn" aria-label="Connections">
          <div className="conn-row" title={status ? status.n8n.detail : ''}><Dot ok={status ? status.n8n.ok : null} /><span className="conn-text">{status ? (status.n8n.ok ? 'n8n connected' : 'n8n not reachable') : 'Checking n8n...'}</span></div>
          <div className="conn-row" title={status ? status.sheets.detail : ''}><Dot ok={status ? status.sheets.ok : null} /><span className="conn-text">{status ? (status.sheets.ok ? 'Google Sheets connected' : 'Google Sheets not connected') : 'Checking Google Sheets...'}</span></div>
          {status && status.demo && <div className="conn-row demo-status"><span className="conn-text">Demo mode: sample data</span></div>}
        </div>
        <div className="sidebar-user">
          <span className="sidebar-user-avatar">A</span>
          <span className="sidebar-user-label"><strong>Admin user</strong><small>Workspace admin</small></span>
          <span className="sidebar-user-more" aria-hidden="true">···</span>
        </div>
      </div>
    </aside>
  );
}
