import { useState } from 'react';
import { IconAlert, IconCheck, IconCopy } from './Icons.jsx';
import { cap, copyText } from '../lib/format.js';

export function Spinner() { return <span className="spinner" aria-hidden="true" />; }

export function Chip({ tone = 'mute', children }) { return <span className={'chip chip-' + tone}>{children}</span>; }

export function ConfidenceChip({ value }) {
  const v = String(value || 'unknown').toLowerCase();
  const tone = v === 'high' ? 'ok' : v === 'medium' ? 'warn' : v === 'low' ? 'bad' : 'mute';
  return <Chip tone={tone}>{cap(v)}</Chip>;
}

export function RunStatusChip({ status }) {
  if (status === 'running') return <Chip tone="info"><Spinner /> Running</Chip>;
  if (status === 'completed') return <Chip tone="ok">Completed</Chip>;
  return <Chip tone="bad">Failed</Chip>;
}

export function Alert({ tone = 'warn', children }) {
  return (
    <div className={'alert alert-' + tone} role={tone === 'bad' ? 'alert' : 'status'}>
      {tone === 'ok' ? <IconCheck /> : <IconAlert />}
      <div>{children}</div>
    </div>
  );
}

export function CopyButton({ text, label = 'Copy', className = 'btn btn-secondary' }) {
  const [done, setDone] = useState(false);
  const onClick = async () => {
    const ok = await copyText(text);
    if (ok) { setDone(true); setTimeout(() => setDone(false), 1800); }
  };
  return (
    <button type="button" className={className} onClick={onClick}>
      {done ? <IconCheck size={16} /> : <IconCopy size={16} />}
      {done ? 'Copied' : label}
    </button>
  );
}

export function Loading({ children = 'Loading...' }) {
  return <div className="loading"><Spinner /> <span style={{ marginLeft: 8 }}>{children}</span></div>;
}

export function StepList({ steps }) {
  return (
    <div className="steps">
      {steps.map((s, i) => (
        <div key={s.key} className={'step ' + s.state}>
          <span className={'step-num ' + s.state}>{s.state === 'running' ? <Spinner /> : i + 1}</span>
          <div className="step-text">
            <span className="step-title">{s.title}</span>
            <span className="step-detail">{s.detail || (s.state === 'running' ? 'Working...' : s.state === 'pending' ? 'Waiting' : s.state === 'failed' ? 'Stopped here' : '')}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
