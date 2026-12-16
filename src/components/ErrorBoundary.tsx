import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Fallback } from './Fallback';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : '页面渲染发生未知错误。',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[DSV] React error boundary:', error, info.componentStack);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return <Fallback kind="error" reason={this.state.message} onRetry={() => window.location.reload()} />;
    }
    return this.props.children;
  }
}
