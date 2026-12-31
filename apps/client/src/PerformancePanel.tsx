import { useEffect, useState } from 'react';
import { FrameSamples } from './frame-samples';

export interface Monitor {
  frames: FrameSamples;
  publish: (report: string) => void;
}
export function PerformancePanel({ sink, close }: { sink: { current: Monitor | null }; close: () => void }) {
  const [report, setReport] = useState('');
  const [copy, setCopy] = useState('');
  useEffect(() => {
    sink.current = { frames: new FrameSamples(), publish: setReport };
    const reset = () => sink.current?.frames.reset();
    document.addEventListener('visibilitychange', reset);
    return () => {
      sink.current = null;
      document.removeEventListener('visibilitychange', reset);
    };
  }, [sink]);
  return (
    <aside className="perf-panel" aria-label="Battlefield performance">
      <div>
        <strong>Performance · F3</strong>
        <button aria-label="Close performance overlay" onClick={close}>
          ×
        </button>
      </div>
      <pre>{report || 'Sampling frames…'}</pre>
      <div>
        <button
          onClick={() => {
            sink.current?.frames.reset();
            setReport('');
            setCopy('');
          }}
        >
          Reset statistics
        </button>
        <button
          disabled={!report}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(report);
              setCopy('Copied');
            } catch {
              setCopy('Clipboard unavailable. Select the text below.');
            }
          }}
        >
          Copy Performance Report
        </button>
      </div>
      {copy && <small>{copy}</small>}
      {copy.startsWith('Clipboard') && (
        <textarea readOnly aria-label="Performance report" value={report} onFocus={(e) => e.target.select()} />
      )}
    </aside>
  );
}
