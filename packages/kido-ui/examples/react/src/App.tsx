import { useState } from "react";
import { KidoRenderer, useKidoEngine } from "@itio/kido-ui/react";
import {
  createExampleEngine,
  exampleAdapters,
  formatAction,
  prettyJson,
  type ExampleStyleAdapterId,
} from "../../shared/exampleEngine";

const engine = createExampleEngine();

export function App() {
  const { snapshot } = useKidoEngine(engine);
  const [adapterId, setAdapterId] = useState<ExampleStyleAdapterId>("css-vars");

  const setAdapter = (id: ExampleStyleAdapterId) => {
    setAdapterId(id);
    engine.setStyleAdapter(exampleAdapters[id]);
  };

  return (
    <div className="example-shell" data-example-framework="react">
      <header className="example-toolbar">
        <h1>Kido UI Example</h1>
        <span className="example-framework">React 18/19</span>
        <div className="example-group" role="group" aria-label="Style adapter">
          <button type="button" data-adapter="css-vars" aria-pressed={adapterId === "css-vars"} onClick={() => setAdapter("css-vars")}>CSS Variables</button>
          <button type="button" data-adapter="tailwind" aria-pressed={adapterId === "tailwind"} onClick={() => setAdapter("tailwind")}>Tailwind CSS</button>
        </div>
        <span className="example-valid" data-valid={String(snapshot.valid)} data-testid="validity">
          {snapshot.valid ? "Data valid" : `${snapshot.errors.length} validation error(s)`}
        </span>
      </header>
      <main className="example-main">
        <KidoRenderer engine={engine} />
        <aside className="example-side">
          <section className="example-card">
            <h2>Live Data</h2>
            <pre data-testid="live-data">{prettyJson(snapshot.data)}</pre>
          </section>
          <section className="example-card">
            <h2>Action Log</h2>
            {snapshot.actionLog.length === 0 ? (
              <p className="example-empty">No actions dispatched yet.</p>
            ) : (
              <ol data-testid="action-log">
                {snapshot.actionLog.map((ev, i) => (
                  <li key={`${ev.timestamp}-${i}`}>{formatAction(ev)}</li>
                ))}
              </ol>
            )}
          </section>
        </aside>
      </main>
    </div>
  );
}
