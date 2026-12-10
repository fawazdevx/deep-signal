// Error boundary: without one, ANY render throw (e.g. the Zama SDK config
// throwing in main.tsx) unmounts the whole React tree and the user sees
// nothing but the blank blue page background. This catches the throw and
// shows what actually went wrong, with a way back — so a crash is
// diagnosable instead of a mystery blank page.
import { Component, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: { componentStack: string }) {
    // Raw error goes to the console only — never rendered raw elsewhere.
    console.error("DEEP SIGNAL crashed:", error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    const message = this.state.error.message || "Something went wrong.";
    return (
      <div className="mx-auto flex min-h-screen w-full max-w-xl flex-col items-start justify-center px-5 py-10">
        <p className="text-sm font-semibold tracking-wide text-scarlet-bright">Something broke</p>
        <h1 className="mt-2 font-display text-2xl font-bold">The page crashed instead of loading</h1>
        <p className="mt-2 text-sm text-muted">
          This is a bug, not your wallet. Copy the error below and send it to the team — it is what we need to fix it.
        </p>
        <pre className="mt-4 w-full overflow-x-auto rounded-xl border border-stone-light/25 bg-deep p-4 text-xs text-ink">
          {message}
        </pre>
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-xl bg-egyptian px-4 py-2.5 text-sm font-semibold text-white"
          >
            Reload the page
          </button>
          <button
            type="button"
            onClick={() => {
              this.setState({ error: null });
              window.location.href = "/";
            }}
            className="rounded-xl border border-stone-light/25 px-4 py-2.5 text-sm font-semibold"
          >
            Back to home
          </button>
        </div>
      </div>
    );
  }
}
