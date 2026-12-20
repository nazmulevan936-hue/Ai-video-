import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Andes Studio ErrorBoundary caught:', error, info.componentStack);
  }

  private handleReload = () => {
    try {
      if ('serviceWorker' in navigator && navigator.serviceWorker.getRegistrations) {
        void navigator.serviceWorker.getRegistrations().then((regs) => {
          regs.forEach((r) => {
            try {
              void r.unregister();
            } catch {
              // ignore
            }
          });
          window.location.reload();
        });
        return;
      }
    } catch {
      // ignore
    }
    window.location.reload();
  };

  private handleResetLocal = () => {
    try {
      localStorage.removeItem('andes_active_project_id');
      if (typeof indexedDB !== 'undefined') {
        indexedDB.deleteDatabase('andes_video_studio_db');
      }
    } catch {
      // ignore
    }
    this.handleReload();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#060911] px-5 py-10 text-center text-[#f1f5fb]">
        <div className="w-full max-w-md rounded-xl border border-[#1d2942] bg-[#0b111e] p-6">
          <h1 className="font-display text-xl font-bold text-[#fcd378]">
            Andes Studio encountered an error
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#cbd5e1]">
            {this.state.errorMessage}
          </p>
          <p className="mt-2 text-xs text-[#94a3b8]">
            Try reloading the studio. If a saved local project caused the issue, you can reset the browser project cache below.
          </p>
          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
            <button
              type="button"
              onClick={this.handleReload}
              className="min-h-[44px] flex-1 rounded-lg bg-[#f5b942] px-4 text-sm font-semibold text-[#060911] hover:bg-[#fcd378] cursor-pointer"
            >
              Reload Studio
            </button>
            <button
              type="button"
              onClick={this.handleResetLocal}
              className="min-h-[44px] flex-1 rounded-lg border border-[#1d2942] bg-[#111a2d] px-4 text-xs font-medium text-[#cbd5e1] hover:border-[#f5b942]/60 cursor-pointer"
            >
              Reset Local Cache
            </button>
          </div>
        </div>
      </div>
    );
  }
}
