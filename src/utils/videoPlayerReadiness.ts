export const SLOW_CONNECTION_THRESHOLD_MS = 5500;
export const LOAD_FAILURE_TIMEOUT_MS = 18000;
export const YOUTUBE_MOBILE_AUTOPLAY_GRACE_MS = 1800;

export interface PlayerReadinessSnapshot {
  isOpen: boolean;
  isPlayableSource: boolean;
  currentSourceKey: string;
  readySourceKey: string;
  errorSourceKey: string | null;
  slowSourceKey: string;
  bufferingSourceKey: string;
  blackoutActive: boolean;
}

export interface PlayerOverlayFlags {
  hasLoadError: boolean;
  isPlayerReady: boolean;
  showInitialLoader: boolean;
  isSlowConnection: boolean;
  showMidBuffering: boolean;
}

export function buildPlayerSourceKey(
  isOpen: boolean,
  lessonKey: string,
  sourceUrl: string,
  retryNonce: number
): string {
  if (!isOpen || !sourceUrl) return '';
  return `${lessonKey}::${sourceUrl}::${retryNonce}`;
}

export function resolvePlayerOverlayFlags(
  snapshot: PlayerReadinessSnapshot
): PlayerOverlayFlags {
  const {
    isOpen,
    isPlayableSource,
    currentSourceKey,
    readySourceKey,
    errorSourceKey,
    slowSourceKey,
    bufferingSourceKey,
    blackoutActive,
  } = snapshot;

  if (!isOpen || !isPlayableSource || !currentSourceKey) {
    return {
      hasLoadError: false,
      isPlayerReady: false,
      showInitialLoader: false,
      isSlowConnection: false,
      showMidBuffering: false,
    };
  }

  const hasLoadError = errorSourceKey === currentSourceKey;
  const isPlayerReady = readySourceKey === currentSourceKey && !hasLoadError;
  const showInitialLoader = !isPlayerReady && !hasLoadError && !blackoutActive;
  const isSlowConnection = showInitialLoader && slowSourceKey === currentSourceKey;
  const showMidBuffering =
    isPlayerReady && !hasLoadError && bufferingSourceKey === currentSourceKey && !blackoutActive;

  return {
    hasLoadError,
    isPlayerReady,
    showInitialLoader,
    isSlowConnection,
    showMidBuffering,
  };
}

export function canMarkHtmlVideoReady(params: {
  loadedData: boolean;
  canPlay: boolean;
  readyState: number;
}): boolean {
  const { loadedData, canPlay, readyState } = params;
  // Require both HTML5 readiness milestones (`loadeddata` + `canplay`),
  // or `canplay` / `loadeddata` combined with verified browser readyState >= HAVE_FUTURE_DATA (3) / HAVE_CURRENT_DATA (2).
  if (loadedData && canPlay) return true;
  if (canPlay && readyState >= 2) return true;
  if (loadedData && readyState >= 3) return true;
  return false;
}

export interface YouTubeStateEval {
  markReady: boolean;
  scheduleCuedSettleCheck: boolean;
  isPlaying: boolean | null;
  isBuffering: boolean;
  markEnded: boolean;
}

export function evaluateYouTubeStateTransition(params: {
  apiReady: boolean;
  playerState: number;
  alreadyReady: boolean;
}): YouTubeStateEval {
  const { apiReady, playerState, alreadyReady } = params;

  switch (playerState) {
    case 1: // YT.PlayerState.PLAYING
      return {
        markReady: true,
        scheduleCuedSettleCheck: false,
        isPlaying: true,
        isBuffering: false,
        markEnded: false,
      };
    case 2: // YT.PlayerState.PAUSED
      return {
        markReady: apiReady || alreadyReady,
        scheduleCuedSettleCheck: false,
        isPlaying: false,
        isBuffering: false,
        markEnded: false,
      };
    case 5: // YT.PlayerState.CUED
      return {
        markReady: false,
        scheduleCuedSettleCheck: apiReady && !alreadyReady,
        isPlaying: false,
        isBuffering: false,
        markEnded: false,
      };
    case 3: // YT.PlayerState.BUFFERING
      return {
        markReady: false,
        scheduleCuedSettleCheck: false,
        isPlaying: alreadyReady ? true : null,
        isBuffering: alreadyReady,
        markEnded: false,
      };
    case 0: // YT.PlayerState.ENDED
      return {
        markReady: true,
        scheduleCuedSettleCheck: false,
        isPlaying: false,
        isBuffering: false,
        markEnded: true,
      };
    default: // -1 UNSTARTED or unknown
      return {
        markReady: false,
        scheduleCuedSettleCheck: false,
        isPlaying: false,
        isBuffering: false,
        markEnded: false,
      };
  }
}

export function getYouTubeErrorMessage(errorCode?: number): string {
  switch (errorCode) {
    case 2:
      return 'تعذر تشغيل الفيديو بسبب معرّف فيديو غير صالح.';
    case 5:
      return 'تعذر تشغيل الفيديو داخل مشغل المتصفح الحالي.';
    case 100:
      return 'هذا الفيديو غير متاح حالياً أو تم ضبطه كفيديو خاص.';
    case 101:
    case 150:
      return 'تم تقييد تشغيل هذا الفيديو مضمّناً. يمكنك المحاولة مجدداً أو فتحه في YouTube.';
    default:
      return 'تعذر تحميل الفيديو حالياً. تحقق من اتصال الإنترنت ثم أعد المحاولة.';
  }
}
