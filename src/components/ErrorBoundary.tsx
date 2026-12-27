import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { TriyugaLogo } from './TriyugaLogo';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = { hasError: false };

  public static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('TRIYUGA SHARE encountered an unexpected error:', error, info);
  }

  private handleReload = (): void => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-[100dvh] w-full flex flex-col items-center justify-center p-6 bg-[#FFFFFF] dark:bg-[#000000] text-[#000000] dark:text-[#FFFFFF]">
          <div className="w-full max-w-sm rounded-[28px] border border-black/[0.10] dark:border-white/[0.16] bg-[#FFFFFF]/95 dark:bg-[#0A0A0A]/95 p-7 text-center shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-full bg-black/[0.06] dark:bg-white/[0.08] flex items-center justify-center mb-4">
              <TriyugaLogo className="w-7 h-7" strokeWidth={2.2} />
            </div>
            <h1 className="text-lg font-semibold tracking-tight">Something went wrong</h1>
            <p className="text-xs text-[#666666] dark:text-[#8A8A8A] mt-1.5 leading-relaxed">
              TRIYUGA SHARE ran into an unexpected hiccup. Reload to pick up where you left off.
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="mt-5 w-full min-h-[44px] px-5 rounded-full text-sm font-semibold bg-[#000000] dark:bg-[#FFFFFF] text-[#FFFFFF] dark:text-[#000000] cursor-pointer"
            >
              Reload TRIYUGA SHARE
            </button>
            <p className="mt-4 text-[10px] font-medium uppercase tracking-[0.18em] text-[#666666]/80 dark:text-[#8A8A8A]/80">
              Made by Ayush
            </p>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
