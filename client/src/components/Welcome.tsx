export function Welcome({ sessionCount }: { sessionCount: number }) {
  return (
    <section className="welcome" aria-labelledby="welcome-title">
      <p className="eyebrow">Local-first · replayable · zero cloud</p>
      <h1 id="welcome-title">The flight recorder for AI coding agents.</h1>
      <p className="lead">
        Import OpenCode, Claude Code or hook logs. Replay every tool call, inspect file changes, and estimate tokens
        and cost — all from a SQLite file on your machine.
      </p>
      {sessionCount > 0 ? (
        <p className="hint">Pick a session on the left to replay it.</p>
      ) : (
        <div className="quickstart">
          <h2>Start recording</h2>
          <pre className="code-block">
            <code>{`agenttrace import path/to/session.jsonl\nagenttrace serve`}</code>
          </pre>
          <p className="muted">
            Or wire the hook: <code>cat event.json | agenttrace hook</code>
          </p>
        </div>
      )}
      <p className="privacy-note">
        Nothing is uploaded. Secrets, API keys and emails are redacted before anything is written to disk.
      </p>
    </section>
  );
}
