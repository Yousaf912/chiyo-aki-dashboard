import { useEffect, useState } from 'react';

function parse() {
  const raw = window.location.hash.replace(/^#/, '') || '/website-data/run';
  const [pathPart, queryPart = ''] = raw.split('?');
  const parts = pathPart.split('/').filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch { return p; } });
  return { path: '/' + parts.join('/'), parts, query: Object.fromEntries(new URLSearchParams(queryPart)) };
}

export function useRoute() {
  const [route, setRoute] = useState(parse);
  useEffect(() => {
    const onChange = () => { setRoute(parse()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

export function href(path, query) {
  const q = query ? '?' + new URLSearchParams(query).toString() : '';
  return '#' + path + q;
}

export function navigate(path, query) {
  window.location.hash = href(path, query).slice(1);
}

export const resultPath = (id, tab) => '/website-data/results/' + encodeURIComponent(id) + (tab && tab !== 'overview' ? '/' + tab : '');
