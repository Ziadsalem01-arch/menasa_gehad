import { useEffect, useRef } from 'react';

interface UseRunnerBackGuardOptions {
  /** True while the quiz/exam is actively running (not yet finished). */
  isInProgress: boolean;
  /** Called when browser/mobile Back button is pressed while in progress. */
  onRequestExitConfirm: () => void;
  /** Called when browser/mobile Back button is pressed after completion (or in viewer). */
  onBackAfterFinish: () => void;
}

/**
 * Intercepts the browser/mobile hardware Back button (`popstate`) while a quiz/exam runner is mounted.
 * Instead of navigating out of the application, it keeps the user in the runner and opens
 * the exit confirmation dialog when the runner is in progress.
 */
export function useRunnerBackGuard({
  isInProgress,
  onRequestExitConfirm,
  onBackAfterFinish,
}: UseRunnerBackGuardOptions): void {
  const isInProgressRef = useRef(isInProgress);
  isInProgressRef.current = isInProgress;

  const onRequestExitConfirmRef = useRef(onRequestExitConfirm);
  onRequestExitConfirmRef.current = onRequestExitConfirm;

  const onBackAfterFinishRef = useRef(onBackAfterFinish);
  onBackAfterFinishRef.current = onBackAfterFinish;

  const guardActiveRef = useRef(false);

  useEffect(() => {
    const guardId = `gehad_runner_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    try {
      window.history.pushState({ __gehadRunnerGuard: guardId }, '');
      guardActiveRef.current = true;
    } catch {
      guardActiveRef.current = false;
      return;
    }

    const handlePopState = () => {
      if (!guardActiveRef.current) return;

      if (!isInProgressRef.current) {
        guardActiveRef.current = false;
        onBackAfterFinishRef.current();
        return;
      }

      try {
        window.history.pushState({ __gehadRunnerGuard: guardId }, '');
      } catch {
        // Ignore history restrictions
      }
      onRequestExitConfirmRef.current();
    };

    window.addEventListener('popstate', handlePopState);

    return () => {
      window.removeEventListener('popstate', handlePopState);
      if (guardActiveRef.current) {
        guardActiveRef.current = false;
        try {
          const state = window.history.state as { __gehadRunnerGuard?: string } | null;
          if (state && state.__gehadRunnerGuard === guardId) {
            window.history.back();
          }
        } catch {
          // Ignore
        }
      }
    };
  }, []);
}
