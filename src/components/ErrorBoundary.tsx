import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { extractFriendlyError } from '../utils/platformHelpers';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: extractFriendlyError(
        error,
        'حدث خطأ غير متوقع أثناء تحميل البيانات من قاعدة البيانات المحلية.'
      ),
    };
  }

  componentDidCatch(error: unknown) {
    console.error('Unhandled application error:', error);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        dir="rtl"
        className="min-h-screen bg-[#131314] text-[#EAECEF] flex items-center justify-center p-6"
      >
        <div className="max-w-md w-full bg-[#202124] border border-[#313337] rounded-3xl p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#F87171]/15 border border-[#F87171]/35 text-[#F87171] flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-extrabold text-[#EAECEF]">
            تعذر إتمام العملية
          </h1>
          <p className="text-xs sm:text-sm text-[#A6ABB2] leading-relaxed">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-[44px] px-5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>إعادة تحميل المنصة</span>
          </button>
        </div>
      </div>
    );
  }
}
