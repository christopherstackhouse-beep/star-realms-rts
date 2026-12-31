import { useRef } from 'react';
import type { CSSProperties, ReactNode } from 'react';

const tools = [
  { id: 'fleet', label: 'Fleet commands' },
  { id: 'recovery', label: 'Recovery' },
  { id: 'formation', label: 'Fleet formations' },
  { id: 'camera', label: 'Camera controls' },
  { id: 'settings', label: 'Settings' },
] as const;

const reservedTools = [
  { id: 'construction', label: 'Base construction' },
  { id: 'objectives', label: 'Strategic objectives' },
] as const;

export type PanelId = (typeof tools)[number]['id'];
type Icon = PanelId | (typeof reservedTools)[number]['id'] | 'close';

const paths: Record<Icon, string> = {
  fleet: 'M12 2 16 11 12 9 8 11ZM5 11 8 20 5 18 2 20Zm14 0 3 9-3-2-3 2Z',
  formation: 'M12 3v3m-4 5v3m8-3v3M4 18v3m8-3v3m8-3v3',
  camera: 'M4 6h16v12H4zM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0m0-6 1-2h4l1 2',
  settings: 'M4 6h16m-16 6h16m-16 6h16M8 4v4m8 2v4m-6 2v4',
  recovery: 'M12 5a7 7 0 1 1-6.5 4.5M4 5v5h5m3-2v8m-4-4h8',
  construction: 'm4 8 8-4 8 4-8 4Zm0 0v8l8 4 8-4V8m-8 4v8',
  objectives: 'M12 2v5m0 10v5M2 12h5m10 0h5m-17 0a7 7 0 1 0 14 0 7 7 0 1 0-14 0',
  close: 'm6 6 12 12M18 6 6 18',
};

function HudIcon({ name }: { name: Icon }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65"
    strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}

export function HudTools({ active, onChange, children, badge }: {
  badge: number;
  active: PanelId | null;
  onChange(panel: PanelId | null): void;
  children: ReactNode;
}) {
  const triggers = useRef<Partial<Record<PanelId, HTMLButtonElement | null>>>({});
  const current = tools.find(tool => tool.id === active);

  return (
    <>
      <nav className="hud-toolbar" aria-label="Battlefield toolbar">
        {tools.map(({ id, label }) => (
          <button key={id} ref={button => { triggers.current[id] = button; }} type="button"
            className="hud-icon" aria-label={label} title={label} aria-expanded={id === active}
            aria-controls={id === active ? 'hud-panel' : undefined}
            onClick={() => onChange(id === active ? null : id)}>
            <HudIcon name={id} />
            {id === 'recovery' && badge > 0 && <span className="repair-count" title="Ships in recovery">{badge}</span>}
          </button>
        ))}
        {reservedTools.map(({ id, label }) => (
          <span key={id} className="hud-icon hud-icon-reserved" role="img" aria-label={`${label} (reserved)`}>
            <HudIcon name={id} />
          </span>
        ))}
      </nav>
      {current && (
        <section id="hud-panel" className="hud-panel" aria-labelledby="hud-panel-title"
          style={{ '--tool-index': tools.indexOf(current) } as CSSProperties}>
          <header className="panel-heading">
            <h2 id="hud-panel-title">{current.label}</h2>
            <button className="hud-icon" type="button" aria-label={`Close ${current.label}`} title={`Close ${current.label}`} onClick={() => {
              onChange(null);
              triggers.current[current.id]?.focus();
            }}><HudIcon name="close" /></button>
          </header>
          {children}
        </section>
      )}
    </>
  );
}
