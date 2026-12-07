import { lazy, Suspense, useEffect, useState } from 'react';
import { chooseFoundationCommand } from '@star-realms/ai';
import type { Command } from '@star-realms/protocol';
import { loadCatalog, LocalMatchAdapter, Match } from '@star-realms/simulation';
import type { Catalog } from '@star-realms/simulation';
const PlaceholderScene = lazy(() => import('./scene'));

const catalogResult = loadCatalog();
const localPlayer = 'a';

function Foundation({ catalog }: { catalog: Catalog }) {
  const [match] = useState(() => new LocalMatchAdapter(
    new Match({ matchId: 'local-foundation', seed: 2026, balance: catalog.balance }),
  ));
  const [view, setView] = useState(() => match.getProjection(localPlayer));
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const aiInput = chooseFoundationCommand(match.getProjection('b'));
      if (aiInput) match.submit('b', aiInput);
      match.step();
      setView(match.getProjection(localPlayer));
      setPending(false);
    }, 1000 / match.tickRate);
    return () => window.clearInterval(timer);
  }, [match]);

  function runProbe() {
    const current = match.getProjection(localPlayer);
    const command: Command = {
      playerId: localPlayer,
      matchId: current.matchId,
      sequence: current.own.nextSequence,
      tick: current.tick,
      payload: { type: 'probe' },
    };
    const result = match.submit(localPlayer, command);
    setError(result.accepted ? undefined : result.reason);
    setPending(result.accepted);
  }

  return (
    <>
      <div className="match-status">
        <h2>Local match</h2>
        <span className="live"><i aria-hidden="true" /> Running</span>
      </div>
      <dl className="stats">
        <div><dt>Authority</dt><dd>{view.own.authority}</dd></div>
        <div><dt>Trade</dt><dd>{view.own.trade}</dd></div>
        <div><dt>Capacity</dt><dd>{view.own.capacity}</dd></div>
      </dl>
      <div className="readout">
        <div><span>Simulation tick</span><strong data-testid="simulation-tick">{view.tick}</strong></div>
        <div><span>Tick rate</span><strong>{view.tickRate} Hz</strong></div>
      </div>
      <div className="probe">
        <button disabled={pending} onClick={runProbe}>Run simulation probe <span aria-hidden="true">→</span></button>
        <p role="status">
          {error ? `Probe rejected: ${error}` : view.own.lastProbe !== null ? `Probe processed · ${view.own.lastProbe.toString(16).toUpperCase()}` : 'Sends a test command through the local adapter.'}
        </p>
      </div>
    </>
  );
}

export function App() {
  return (
    <main className="shell">
      <header className="brand">
        <span className="brand-mark" aria-hidden="true">✦</span>
        <h1>Star Realms <span>RTS</span></h1>
      </header>
      <div className="workspace">
        <section className="viewport" aria-labelledby="scene-title">
          <header className="panel-heading"><h2 id="scene-title">Placeholder scene</h2></header>
          <Suspense fallback={<div className="scene" aria-busy="true" />}><PlaceholderScene /></Suspense>
        </section>
        <section className="telemetry" aria-label="Match status">
          {catalogResult.success ? (
            <>
              <Foundation catalog={catalogResult.data} />
              <footer className="catalog">
                <h3><span aria-hidden="true">✓</span> Catalog validated</h3>
                <p>{catalogResult.data.units.length} unit designs · {catalogResult.data.finiteQuantity} finite market cards</p>
              </footer>
            </>
          ) : (
            <div className="probe" role="alert">
              <h2>Catalog validation failed</h2>
              <ul>{catalogResult.error.issues.map((issue, index) => (
                <li key={index}>{issue.path.join('.')}: {issue.message}</li>
              ))}</ul>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
