import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  ExternalLink,
  HelpCircle,
  KeyRound,
  Lock,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Settings2,
  ShieldAlert,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { detectVideoSource } from '../../data/defaults';
import {
  buildPlayerSourceKey,
  canMarkHtmlVideoReady,
  evaluateYouTubeStateTransition,
  getYouTubeErrorMessage,
  LOAD_FAILURE_TIMEOUT_MS,
  resolvePlayerOverlayFlags,
  SLOW_CONNECTION_THRESHOLD_MS,
  YOUTUBE_MOBILE_AUTOPLAY_GRACE_MS,
} from '../../utils/videoPlayerReadiness';
import { computeWatchProgressPct, shouldReportWatchProgress } from '../../utils/quizAndProgress';

declare global {
  interface Window {
    YT?: {
      Player: new (
        elementId: string | HTMLElement,
        options: {
          width?: number | string;
          height?: number | string;
          videoId: string;
          playerVars?: Record<string, number | string>;
          events?: {
            onReady?: (ev: { target: YTPlayerInstance }) => void;
            onStateChange?: (ev: { data: number }) => void;
            onError?: (ev: { data: number }) => void;
          };
        }
      ) => YTPlayerInstance;
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  getPlayerState: () => number;
  getCurrentTime: () => number;
  getDuration: () => number;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setPlaybackRate: (rate: number) => void;
  getVolume?: () => number;
  setVolume?: (volume: number) => void;
  isMuted?: () => boolean;
  mute?: () => void;
  unMute?: () => void;
  getPlaybackQuality?: () => string;
  setPlaybackQuality?: (quality: string) => void;
  getAvailableQualityLevels?: () => string[];
  destroy: () => void;
}

export interface VideoPlaylistItem {
  key: string;
  title: string;
  url: string;
  chapterNum?: number;
  chapterName?: string;
  lessonNum?: number;
  unlocked: boolean;
  completed?: boolean;
  watchedPct?: number;
  questionCount?: number;
}

export interface VideoPlayerModalProps {
  isOpen: boolean;
  lessonKey: string;
  title: string;
  videoUrl: string;
  lessonQuestionCount?: number;
  subjectName?: string;
  gradeName?: string;
  chapterName?: string;
  isCompleted?: boolean;
  initialWatchedPct?: number;
  playlistItems?: VideoPlaylistItem[];
  onReportProgress: (lessonKey: string, watchedPct: number) => void;
  onOpenLessonQuiz?: () => void;
  onSelectLesson?: (item: VideoPlaylistItem) => void;
  onRequestCode?: (label: string) => void;
  onClose: () => void;
}

const PLAYBACK_RATES = [0.5, 1, 1.25, 1.5, 2] as const;

const QUALITY_LABELS: Record<string, string> = {
  auto: 'تلقائي',
  highres: '4K',
  hd2160: '2160p',
  hd1440: '1440p',
  hd1080: '1080p',
  hd720: '720p',
  large: '480p',
  medium: '360p',
  small: '240p',
  tiny: '144p',
};

const DURATION_CACHE_KEY = 'gehad_lesson_durations_v1';

function loadCachedDurations(): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(DURATION_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, number>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveCachedDuration(lessonKey: string, durationSec: number): void {
  if (!lessonKey || !Number.isFinite(durationSec) || durationSec <= 0) return;
  try {
    const current = loadCachedDurations();
    current[lessonKey] = Math.round(durationSec);
    window.localStorage.setItem(DURATION_CACHE_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage quota errors
  }
}

function formatMediaTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const LessonVideoPlayerModal: React.FC<VideoPlayerModalProps> = ({
  isOpen,
  lessonKey,
  title,
  videoUrl,
  lessonQuestionCount = 0,
  subjectName,
  gradeName,
  chapterName,
  isCompleted = false,
  initialWatchedPct = 0,
  playlistItems = [],
  onReportProgress,
  onOpenLessonQuiz,
  onSelectLesson,
  onRequestCode,
  onClose,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const scrubberRef = useRef<HTMLDivElement>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const htmlVideoRef = useRef<HTMLVideoElement | null>(null);

  const latestPctRef = useRef<number>(Math.max(0, Math.round(initialWatchedPct || 0)));
  const lastReportedPctRef = useRef<number>(Math.max(0, Math.round(initialWatchedPct || 0)));
  const reportedRef = useRef<boolean>(Boolean(isCompleted || initialWatchedPct >= 80));
  const hideControlsTimerRef = useRef<number | undefined>(undefined);
  const seekFeedbackTimerRef = useRef<number | undefined>(undefined);
  const pendingSeekRef = useRef<{ targetSec: number; ts: number } | null>(null);
  const skipClickToggleUntilRef = useRef<number>(0);

  const detectedSource = detectVideoSource(videoUrl);
  const videoId = detectedSource.kind === 'youtube' ? detectedSource.videoId || null : null;
  const isNativeVideo = detectedSource.kind === 'direct';
  const hasExternalUrl = detectedSource.kind === 'external';
  const isTrackableLesson = Boolean(lessonKey && !lessonKey.startsWith('live_'));

  const [isPlaying, setIsPlaying] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [progress, setProgress] = useState(Math.max(0, Math.round(initialWatchedPct || 0)));
  const [highestWatchedPct, setHighestWatchedPct] = useState(
    Math.max(0, Math.round(initialWatchedPct || 0))
  );
  const [isDraggingScrubber, setIsDraggingScrubber] = useState(false);
  const [dragPct, setDragPct] = useState<number | null>(null);

  const [volume, setVolume] = useState(100);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [availableQualities, setAvailableQualities] = useState<string[]>([]);
  const [selectedQuality, setSelectedQuality] = useState<string>('auto');

  const [controlsVisible, setControlsVisible] = useState(true);
  const [openMenu, setOpenMenu] = useState<'speed' | 'quality' | 'volume' | null>(null);
  const [seekFeedback, setSeekFeedback] = useState<{ delta: number; key: number } | null>(null);

  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [isTheaterFullscreen, setIsTheaterFullscreen] = useState(false);
  const [blackoutActive, setBlackoutActive] = useState(false);
  const [useFallbackIframe, setUseFallbackIframe] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);

  const isPlayableSource = Boolean(videoId || isNativeVideo);
  const currentSourceKey = isPlayableSource
    ? buildPlayerSourceKey(isOpen, lessonKey, detectedSource.url, retryNonce)
    : '';

  const [readySourceKey, setReadySourceKey] = useState('');
  const [errorSourceState, setErrorSourceState] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const [slowSourceKey, setSlowSourceKey] = useState('');
  const [bufferingSourceKey, setBufferingSourceKey] = useState('');

  const [markedCompleted, setMarkedCompleted] = useState(isCompleted || initialWatchedPct >= 100);
  const [cachedDurations, setCachedDurations] = useState<Record<string, number>>(() =>
    loadCachedDurations()
  );

  // Synchronous readiness evaluation prevents any blank black frame when opening or switching lessons
  const {
    hasLoadError,
    isPlayerReady,
    showInitialLoader,
    isSlowConnection,
    showMidBuffering,
  } = resolvePlayerOverlayFlags({
    isOpen,
    isPlayableSource,
    currentSourceKey,
    readySourceKey,
    errorSourceKey: errorSourceState?.key ?? null,
    slowSourceKey,
    bufferingSourceKey,
    blackoutActive,
  });

  const currentSourceKeyRef = useRef(currentSourceKey);
  currentSourceKeyRef.current = currentSourceKey;
  const readySourceKeyRef = useRef(readySourceKey);
  readySourceKeyRef.current = readySourceKey;
  const ytApiReadyKeyRef = useRef('');
  const htmlLoadedDataKeyRef = useRef('');
  const htmlCanPlayKeyRef = useRef('');
  const fallbackSettleTimerRef = useRef<number | undefined>(undefined);

  const isFullscreen = isNativeFullscreen || isTheaterFullscreen;
  const hasCustomPlayer = isNativeVideo && !hasLoadError;

  const markSourceReady = useCallback((sourceKey: string) => {
    if (!sourceKey || sourceKey !== currentSourceKeyRef.current) return;
    readySourceKeyRef.current = sourceKey;
    setReadySourceKey(sourceKey);
    setSlowSourceKey((prev) => (prev === sourceKey ? '' : prev));
    setBufferingSourceKey((prev) => (prev === sourceKey ? '' : prev));
  }, []);

  const markSourceError = useCallback((sourceKey: string, message: string) => {
    if (!sourceKey || sourceKey !== currentSourceKeyRef.current) return;
    setIsPlaying(false);
    setSlowSourceKey((prev) => (prev === sourceKey ? '' : prev));
    setBufferingSourceKey((prev) => (prev === sourceKey ? '' : prev));
    setErrorSourceState({ key: sourceKey, message });
  }, []);

  const handleRetryLoad = useCallback(() => {
    ytApiReadyKeyRef.current = '';
    htmlLoadedDataKeyRef.current = '';
    htmlCanPlayKeyRef.current = '';
    readySourceKeyRef.current = '';
    setReadySourceKey('');
    setErrorSourceState(null);
    setSlowSourceKey('');
    setBufferingSourceKey('');
    setUseFallbackIframe(false);
    setIsPlaying(true);
    setRetryNonce((n) => n + 1);
  }, []);

  const clearHideTimer = useCallback(() => {
    if (hideControlsTimerRef.current) {
      window.clearTimeout(hideControlsTimerRef.current);
      hideControlsTimerRef.current = undefined;
    }
  }, []);

  const scheduleAutoHide = useCallback(() => {
    clearHideTimer();
    if (!isPlaying || isDraggingScrubber || openMenu !== null || !hasCustomPlayer) return;
    hideControlsTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
    }, 3000);
  }, [clearHideTimer, isPlaying, isDraggingScrubber, openMenu, hasCustomPlayer]);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    scheduleAutoHide();
  }, [scheduleAutoHide]);

  useEffect(() => {
    if (!isPlaying || isDraggingScrubber || openMenu !== null) {
      clearHideTimer();
      setControlsVisible(true);
    } else {
      scheduleAutoHide();
    }
    return clearHideTimer;
  }, [isPlaying, isDraggingScrubber, openMenu, clearHideTimer, scheduleAutoHide]);

  useEffect(() => {
    setMarkedCompleted(isCompleted || initialWatchedPct >= 100);
  }, [lessonKey, isCompleted, initialWatchedPct]);

  useEffect(() => {
    const onFsChange = () => {
      const stage = stageRef.current;
      setIsNativeFullscreen(Boolean(document.fullscreenElement && document.fullscreenElement === stage));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Monitor slow connection and load timeout without hiding the loader prematurely
  useEffect(() => {
    if (!isOpen || !isPlayableSource || !currentSourceKey || isPlayerReady || hasLoadError) {
      return;
    }

    const activeKey = currentSourceKey;
    const slowTimer = window.setTimeout(() => {
      if (currentSourceKeyRef.current === activeKey && readySourceKeyRef.current !== activeKey) {
        setSlowSourceKey(activeKey);
      }
    }, SLOW_CONNECTION_THRESHOLD_MS);

    const offlineTimer =
      typeof navigator !== 'undefined' && navigator.onLine === false
        ? window.setTimeout(() => {
            if (currentSourceKeyRef.current === activeKey && readySourceKeyRef.current !== activeKey) {
              markSourceError(
                activeKey,
                'يبدو أن جهازك غير متصل بالإنترنت. تحقق من الشبكة ثم اضغط إعادة المحاولة.'
              );
            }
          }, 2500)
        : undefined;

    const failTimer = window.setTimeout(() => {
      if (currentSourceKeyRef.current === activeKey && readySourceKeyRef.current !== activeKey) {
        markSourceError(
          activeKey,
          'استغرق تحميل الحصة وقتاً أطول من المعتاد بسبب بطء الاتصال. أعد المحاولة الآن.'
        );
      }
    }, LOAD_FAILURE_TIMEOUT_MS);

    return () => {
      window.clearTimeout(slowTimer);
      if (offlineTimer) window.clearTimeout(offlineTimer);
      window.clearTimeout(failTimer);
    };
  }, [isOpen, isPlayableSource, currentSourceKey, isPlayerReady, hasLoadError, markSourceError]);

  // Verify already-cached HTML5 media readiness (handles instant browser cache hits)
  useEffect(() => {
    if (!isOpen || !isNativeVideo || !currentSourceKey || isPlayerReady || hasLoadError) return;
    const vid = htmlVideoRef.current;
    if (!vid) return;
    if (vid.readyState >= 3) {
      htmlLoadedDataKeyRef.current = currentSourceKey;
      htmlCanPlayKeyRef.current = currentSourceKey;
      markSourceReady(currentSourceKey);
      setIsPlaying(!vid.paused);
    }
  }, [isOpen, isNativeVideo, currentSourceKey, isPlayerReady, hasLoadError, markSourceReady]);

  // Initialize player whenever modal opens, lesson changes, or user retries
  useEffect(() => {
    if (!isOpen) return;

    const activeKey = currentSourceKey;
    ytApiReadyKeyRef.current = '';
    htmlLoadedDataKeyRef.current = '';
    htmlCanPlayKeyRef.current = '';
    readySourceKeyRef.current = '';

    const initialPct = Math.max(0, Math.round(initialWatchedPct || 0));
    setBlackoutActive(false);
    setCurrentTime(0);
    setDuration(0);
    setProgress(initialPct);
    setHighestWatchedPct(initialPct);
    setDragPct(null);
    setIsDraggingScrubber(false);
    setPlaybackRate(1);
    setAvailableQualities([]);
    setSelectedQuality('auto');
    setOpenMenu(null);
    setControlsVisible(true);
    setSeekFeedback(null);
    pendingSeekRef.current = null;
    latestPctRef.current = initialPct;
    lastReportedPctRef.current = initialPct;
    reportedRef.current = Boolean(isCompleted || initialWatchedPct >= 80);
    setIsPlaying(true);
    setUseFallbackIframe(false);
    setReadySourceKey('');
    setErrorSourceState(null);
    setSlowSourceKey('');
    setBufferingSourceKey('');

    if (!videoId || !activeKey) {
      return;
    }

    let progressTimer: number | undefined;
    let autoplayGraceTimer: number | undefined;
    let cuedSettleTimer: number | undefined;
    let apiScriptWaitTimer: number | undefined;
    let qualityChecks = 0;

    const clearYtTimers = () => {
      if (progressTimer) window.clearInterval(progressTimer);
      if (autoplayGraceTimer) window.clearTimeout(autoplayGraceTimer);
      if (cuedSettleTimer) window.clearTimeout(cuedSettleTimer);
      if (apiScriptWaitTimer) window.clearTimeout(apiScriptWaitTimer);
      if (fallbackSettleTimerRef.current) {
        window.clearTimeout(fallbackSettleTimerRef.current);
        fallbackSettleTimerRef.current = undefined;
      }
    };

    const initPlayer = () => {
      if (currentSourceKeyRef.current !== activeKey) return;
      if (!window.YT || !window.YT.Player) {
        setUseFallbackIframe(true);
        return;
      }
      const mount = document.getElementById('ytPlayerMountTarget');
      if (!mount) return;
      mount.innerHTML = '<div id="ytInnerPlayerDiv"></div>';

      ytPlayerRef.current = new window.YT.Player('ytInnerPlayerDiv', {
        width: '100%',
        height: '100%',
        videoId,
        playerVars: {
          autoplay: 1,
          controls: 1,
          rel: 0,
          playsinline: 1,
          enablejsapi: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: (ev) => {
            if (currentSourceKeyRef.current !== activeKey) return;
            ytApiReadyKeyRef.current = activeKey;

            if (typeof ev.target.setVolume === 'function') {
              ev.target.setVolume(volume);
            }
            if (isMuted && typeof ev.target.mute === 'function') {
              ev.target.mute();
            }
            ev.target.playVideo();

            const initialState =
              typeof ev.target.getPlayerState === 'function' ? ev.target.getPlayerState() : -1;
            const initialEval = evaluateYouTubeStateTransition({
              apiReady: true,
              playerState: initialState,
              alreadyReady: false,
            });
            if (initialEval.markReady) {
              markSourceReady(activeKey);
              if (initialEval.isPlaying !== null) setIsPlaying(initialEval.isPlaying);
            } else {
              // Mobile browsers may block unmuted autoplay after onReady leaving player in CUED (5) or UNSTARTED (-1).
              // If still ready & not actively buffering after brief grace period, reveal player cleanly.
              autoplayGraceTimer = window.setTimeout(() => {
                if (
                  currentSourceKeyRef.current !== activeKey ||
                  readySourceKeyRef.current === activeKey
                ) {
                  return;
                }
                const p = ytPlayerRef.current;
                const st = p && typeof p.getPlayerState === 'function' ? p.getPlayerState() : -1;
                if (st === 1 || st === 2 || st === 5 || st === -1) {
                  markSourceReady(activeKey);
                  setIsPlaying(st === 1);
                }
              }, YOUTUBE_MOBILE_AUTOPLAY_GRACE_MS);
            }

            progressTimer = window.setInterval(() => {
              const player = ytPlayerRef.current;
              if (!player || typeof player.getCurrentTime !== 'function') return;

              const dur = player.getDuration() || 0;
              const cur = player.getCurrentTime() || 0;

              if (dur > 0) {
                setDuration((prev) => {
                  if (Math.abs(prev - dur) >= 1) {
                    saveCachedDuration(lessonKey, dur);
                    setCachedDurations((map) => ({ ...map, [lessonKey]: Math.round(dur) }));
                  }
                  return dur;
                });

                const pct = computeWatchProgressPct(cur, dur);
                if (!pendingSeekRef.current || Date.now() - pendingSeekRef.current.ts > 650) {
                  setCurrentTime(cur);
                  setProgress(pct);
                }
                if (pct > latestPctRef.current) {
                  latestPctRef.current = pct;
                  setHighestWatchedPct((prev) => Math.max(prev, pct));
                }
                if (pct >= 80) {
                  setMarkedCompleted(true);
                }
                if (
                  isTrackableLesson &&
                  shouldReportWatchProgress(lastReportedPctRef.current, latestPctRef.current, false)
                ) {
                  lastReportedPctRef.current = latestPctRef.current;
                  if (latestPctRef.current >= 80) reportedRef.current = true;
                  onReportProgress(lessonKey, latestPctRef.current);
                }
              }

              // Poll available quality levels briefly after playback starts
              if (qualityChecks < 6 && typeof player.getAvailableQualityLevels === 'function') {
                qualityChecks += 1;
                const levels = player.getAvailableQualityLevels() || [];
                if (levels.length > 1) {
                  setAvailableQualities(levels);
                }
              }
            }, 500);
          },
          onStateChange: (ev) => {
            if (currentSourceKeyRef.current !== activeKey) return;
            const transition = evaluateYouTubeStateTransition({
              apiReady: ytApiReadyKeyRef.current === activeKey,
              playerState: ev.data,
              alreadyReady: readySourceKeyRef.current === activeKey,
            });

            if (transition.markReady) {
              if (autoplayGraceTimer) window.clearTimeout(autoplayGraceTimer);
              if (cuedSettleTimer) window.clearTimeout(cuedSettleTimer);
              markSourceReady(activeKey);
            } else if (transition.scheduleCuedSettleCheck) {
              if (cuedSettleTimer) window.clearTimeout(cuedSettleTimer);
              cuedSettleTimer = window.setTimeout(() => {
                if (
                  currentSourceKeyRef.current !== activeKey ||
                  readySourceKeyRef.current === activeKey
                ) {
                  return;
                }
                const p = ytPlayerRef.current;
                const st = p && typeof p.getPlayerState === 'function' ? p.getPlayerState() : 5;
                if (st === 5 || st === 2) {
                  markSourceReady(activeKey);
                  setIsPlaying(false);
                }
              }, 450);
            }

            if (transition.isPlaying !== null) {
              setIsPlaying(transition.isPlaying);
              if (
                transition.isPlaying === false &&
                isTrackableLesson &&
                shouldReportWatchProgress(lastReportedPctRef.current, latestPctRef.current, true)
              ) {
                lastReportedPctRef.current = latestPctRef.current;
                onReportProgress(lessonKey, latestPctRef.current);
              }
            }

            if (transition.isBuffering) {
              setBufferingSourceKey(activeKey);
            } else {
              setBufferingSourceKey((prev) => (prev === activeKey ? '' : prev));
            }

            if (transition.markEnded) {
              setProgress(100);
              latestPctRef.current = 100;
              lastReportedPctRef.current = 100;
              setHighestWatchedPct(100);
              setMarkedCompleted(true);
              if (isTrackableLesson) {
                reportedRef.current = true;
                onReportProgress(lessonKey, 100);
              }
            }
          },
          onError: (ev) => {
            if (currentSourceKeyRef.current !== activeKey) return;
            clearYtTimers();
            markSourceError(activeKey, getYouTubeErrorMessage(ev.data));
          },
        },
      });
    };

    const handleScriptFailure = () => {
      if (currentSourceKeyRef.current !== activeKey) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        markSourceError(
          activeKey,
          'تعذر الاتصال بخادم YouTube. تأكد من اتصالك بالإنترنت ثم أعد المحاولة.'
        );
      } else {
        setUseFallbackIframe(true);
      }
    };

    if (window.YT && window.YT.Player) {
      initPlayer();
    } else {
      const existingScript = document.querySelector<HTMLScriptElement>(
        'script[src="https://www.youtube.com/iframe_api"]'
      );
      if (!existingScript) {
        const tag = document.createElement('script');
        tag.src = 'https://www.youtube.com/iframe_api';
        tag.async = true;
        tag.onerror = handleScriptFailure;
        document.body.appendChild(tag);
      } else {
        existingScript.addEventListener('error', handleScriptFailure, { once: true });
      }

      apiScriptWaitTimer = window.setTimeout(() => {
        if (window.YT && window.YT.Player) initPlayer();
        else handleScriptFailure();
      }, 6500);

      window.onYouTubeIframeAPIReady = () => {
        if (apiScriptWaitTimer) window.clearTimeout(apiScriptWaitTimer);
        initPlayer();
      };
    }

    return () => {
      clearYtTimers();
      if (ytPlayerRef.current && typeof ytPlayerRef.current.destroy === 'function') {
        ytPlayerRef.current.destroy();
        ytPlayerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, videoId, videoUrl, lessonKey, retryNonce]);

  // Pause & blackout when user hides tab/window while watching protected lesson
  useEffect(() => {
    if (!isOpen || (!videoId && !isNativeVideo)) return;
    const handleVisibility = () => {
      if (document.hidden) {
        setBlackoutActive(true);
        if (ytPlayerRef.current && typeof ytPlayerRef.current.pauseVideo === 'function') {
          ytPlayerRef.current.pauseVideo();
        }
        if (htmlVideoRef.current && !htmlVideoRef.current.paused) {
          htmlVideoRef.current.pause();
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [isOpen, videoId, isNativeVideo]);

  // Keyboard shortcuts & Escape
  const handleClose = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
    setIsTheaterFullscreen(false);
    if (
      isTrackableLesson &&
      shouldReportWatchProgress(lastReportedPctRef.current, latestPctRef.current, true)
    ) {
      lastReportedPctRef.current = latestPctRef.current;
      onReportProgress(lessonKey, latestPctRef.current);
    }
    onClose();
  }, [isTrackableLesson, onReportProgress, lessonKey, onClose]);

  const togglePlayPause = useCallback(() => {
    revealControls();
    if (isNativeVideo && htmlVideoRef.current) {
      if (htmlVideoRef.current.paused) {
        void htmlVideoRef.current.play().catch(() => {});
        setIsPlaying(true);
      } else {
        htmlVideoRef.current.pause();
        setIsPlaying(false);
      }
      return;
    }
    const player = ytPlayerRef.current;
    if (!player || typeof player.getPlayerState !== 'function') return;
    const state = player.getPlayerState();
    if (state === 1) {
      player.pauseVideo();
      setIsPlaying(false);
    } else {
      player.playVideo();
      setIsPlaying(true);
    }
  }, [isNativeVideo, revealControls]);

  const seekRelative = useCallback(
    (sec: number) => {
      revealControls();
      const now = Date.now();
      const activeDur =
        isNativeVideo && htmlVideoRef.current
          ? htmlVideoRef.current.duration || duration
          : ytPlayerRef.current?.getDuration?.() || duration;
      const activeCur =
        isNativeVideo && htmlVideoRef.current
          ? htmlVideoRef.current.currentTime
          : ytPlayerRef.current?.getCurrentTime?.() ?? currentTime;

      const baseSec =
        pendingSeekRef.current && now - pendingSeekRef.current.ts < 700
          ? pendingSeekRef.current.targetSec
          : activeCur;
      const target =
        activeDur > 0
          ? Math.max(0, Math.min(activeDur, baseSec + sec))
          : Math.max(0, baseSec + sec);

      pendingSeekRef.current = { targetSec: target, ts: now };
      setCurrentTime(target);
      if (activeDur > 0) {
        setProgress(Math.min(100, Math.round((target / activeDur) * 100)));
      }

      if (isNativeVideo && htmlVideoRef.current) {
        htmlVideoRef.current.currentTime = target;
      } else if (ytPlayerRef.current && typeof ytPlayerRef.current.seekTo === 'function') {
        ytPlayerRef.current.seekTo(target, true);
      }

      // Accumulate visual seek badge for rapid consecutive clicks
      setSeekFeedback((prev) => {
        const accumulated =
          prev && Math.sign(prev.delta) === Math.sign(sec) ? prev.delta + sec : sec;
        return { delta: accumulated, key: now };
      });
      if (seekFeedbackTimerRef.current) window.clearTimeout(seekFeedbackTimerRef.current);
      seekFeedbackTimerRef.current = window.setTimeout(() => {
        setSeekFeedback(null);
      }, 750);
    },
    [isNativeVideo, duration, currentTime, revealControls]
  );

  const toggleMute = useCallback(() => {
    revealControls();
    if (isNativeVideo && htmlVideoRef.current) {
      const nextMuted = !htmlVideoRef.current.muted;
      htmlVideoRef.current.muted = nextMuted;
      setIsMuted(nextMuted);
      return;
    }
    const player = ytPlayerRef.current;
    if (!player) return;
    if (isMuted) {
      player.unMute?.();
      const restored = volume > 0 ? volume : 80;
      player.setVolume?.(restored);
      setVolume(restored);
      setIsMuted(false);
    } else {
      player.mute?.();
      setIsMuted(true);
    }
  }, [isNativeVideo, isMuted, volume, revealControls]);

  const toggleFullscreen = useCallback(() => {
    revealControls();
    if (isTheaterFullscreen) {
      setIsTheaterFullscreen(false);
      return;
    }
    const stage = stageRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> })
      | null;
    if (!stage) return;

    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
      return;
    }

    const req = stage.requestFullscreen || stage.webkitRequestFullscreen;
    if (typeof req === 'function') {
      Promise.resolve(req.call(stage)).catch(() => {
        setIsTheaterFullscreen(true);
      });
    } else {
      setIsTheaterFullscreen(true);
    }
  }, [isTheaterFullscreen, revealControls]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.key === 'Escape') {
        if (openMenu) {
          setOpenMenu(null);
        } else if (isTheaterFullscreen) {
          setIsTheaterFullscreen(false);
        } else if (!document.fullscreenElement) {
          handleClose();
        }
      } else if (hasCustomPlayer) {
        if (e.key === ' ' || e.key.toLowerCase() === 'k') {
          e.preventDefault();
          togglePlayPause();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          seekRelative(-10);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          seekRelative(10);
        } else if (e.key.toLowerCase() === 'm') {
          toggleMute();
        } else if (e.key.toLowerCase() === 'f') {
          toggleFullscreen();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isOpen,
    openMenu,
    isTheaterFullscreen,
    hasCustomPlayer,
    handleClose,
    togglePlayPause,
    seekRelative,
    toggleMute,
    toggleFullscreen,
  ]);

  if (!isOpen) return null;

  const seekToPercent = (pct: number) => {
    const clamped = Math.max(0, Math.min(100, pct));
    const rounded = Math.round(clamped);
    setProgress(clamped);
    if (rounded > latestPctRef.current) {
      latestPctRef.current = rounded;
      setHighestWatchedPct((prev) => Math.max(prev, rounded));
    }
    const activeDur =
      isNativeVideo && htmlVideoRef.current
        ? htmlVideoRef.current.duration || duration
        : ytPlayerRef.current?.getDuration?.() || duration;

    if (activeDur > 0) {
      const sec = (clamped / 100) * activeDur;
      pendingSeekRef.current = { targetSec: sec, ts: Date.now() };
      setCurrentTime(sec);
      if (isNativeVideo && htmlVideoRef.current) {
        htmlVideoRef.current.currentTime = sec;
      } else if (ytPlayerRef.current && typeof ytPlayerRef.current.seekTo === 'function') {
        ytPlayerRef.current.seekTo(sec, true);
      }
    }
  };

  const computeScrubberPct = (clientX: number): number => {
    const el = scrubberRef.current;
    if (!el) return progress;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return progress;
    const raw = ((clientX - rect.left) / rect.width) * 100;
    return Math.max(0, Math.min(100, raw));
  };

  const handleScrubberPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    setOpenMenu(null);
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDraggingScrubber(true);
    setDragPct(computeScrubberPct(e.clientX));
    setControlsVisible(true);
  };

  const handleScrubberPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingScrubber) return;
    e.stopPropagation();
    setDragPct(computeScrubberPct(e.clientX));
  };

  const handleScrubberPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingScrubber) return;
    e.stopPropagation();
    const finalPct = computeScrubberPct(e.clientX);
    setIsDraggingScrubber(false);
    setDragPct(null);
    seekToPercent(finalPct);
    scheduleAutoHide();
  };

  const handleChangeVolume = (nextVol: number) => {
    const safeVol = Math.max(0, Math.min(100, nextVol));
    setVolume(safeVol);
    const mutedNow = safeVol === 0;
    setIsMuted(mutedNow);
    if (isNativeVideo && htmlVideoRef.current) {
      htmlVideoRef.current.volume = safeVol / 100;
      htmlVideoRef.current.muted = mutedNow;
    } else if (ytPlayerRef.current) {
      if (mutedNow) ytPlayerRef.current.mute?.();
      else {
        ytPlayerRef.current.unMute?.();
        ytPlayerRef.current.setVolume?.(safeVol);
      }
    }
    revealControls();
  };

  const handleSelectSpeed = (rate: number) => {
    setPlaybackRate(rate);
    setOpenMenu(null);
    if (isNativeVideo && htmlVideoRef.current) {
      htmlVideoRef.current.playbackRate = rate;
    } else if (ytPlayerRef.current && typeof ytPlayerRef.current.setPlaybackRate === 'function') {
      ytPlayerRef.current.setPlaybackRate(rate);
    }
    revealControls();
  };

  const handleSelectQuality = (q: string) => {
    setSelectedQuality(q);
    setOpenMenu(null);
    if (ytPlayerRef.current && typeof ytPlayerRef.current.setPlaybackQuality === 'function') {
      ytPlayerRef.current.setPlaybackQuality(q);
    }
    revealControls();
  };

  const handleMarkCompleted = () => {
    if (!isTrackableLesson) return;
    latestPctRef.current = 100;
    reportedRef.current = true;
    setMarkedCompleted(true);
    onReportProgress(lessonKey, 100);
  };

  const resumeFromBlackout = () => {
    setBlackoutActive(false);
    if (isNativeVideo && htmlVideoRef.current) {
      void htmlVideoRef.current.play().catch(() => {});
      setIsPlaying(true);
    } else if (ytPlayerRef.current && typeof ytPlayerRef.current.playVideo === 'function') {
      ytPlayerRef.current.playVideo();
      setIsPlaying(true);
    }
  };

  const handleStageTap = () => {
    if (openMenu) {
      setOpenMenu(null);
      return;
    }
    if (Date.now() < skipClickToggleUntilRef.current) return;
    if (!isPlaying) {
      setControlsVisible(true);
      return;
    }
    setControlsVisible((prev) => {
      const next = !prev;
      if (next) scheduleAutoHide();
      else clearHideTimer();
      return next;
    });
  };

  const effectivePct = dragPct !== null ? dragPct : progress;
  const effectiveTime =
    dragPct !== null && duration > 0 ? (dragPct / 100) * duration : currentTime;

  const displayWatchedPct = markedCompleted
    ? 100
    : Math.min(100, Math.max(0, highestWatchedPct, Math.round(progress)));

  const VolumeIcon = isMuted || volume === 0 ? VolumeX : volume < 50 ? Volume1 : Volume2;

  const activePlaylistIndex = playlistItems.findIndex((item) => item.key === lessonKey);
  const completedInPlaylist = playlistItems.filter((item) =>
    item.key === lessonKey ? markedCompleted : item.completed
  ).length;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0A0B0D] sm:bg-[#0A0B0D]/95 sm:backdrop-blur-md overflow-y-auto overflow-x-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="video-player-title"
    >
      {/* Sleek Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-white/8 bg-[#0D0F12]/90 backdrop-blur-md pt-safe">
        <div className="max-w-6xl mx-auto px-2.5 sm:px-6 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={handleClose}
              aria-label="العودة"
              className="min-w-[44px] min-h-[44px] px-2.5 sm:px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[#F1F5F9] inline-flex items-center justify-center gap-1.5 text-xs font-bold cursor-pointer transition-colors shrink-0"
            >
              <ArrowRight className="w-4 h-4" />
              <span className="hidden sm:inline">رجوع</span>
            </button>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold text-[#F1F5F9] truncate">{title}</p>
              {(subjectName || gradeName) && (
                <p className="hidden sm:block text-[11px] text-[#9AA0A6] truncate">
                  {[subjectName, gradeName].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {isTrackableLesson && (
              <button
                type="button"
                onClick={handleMarkCompleted}
                className={`min-h-[44px] px-2.5 sm:px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 ${
                  markedCompleted
                    ? 'bg-[#34D399]/15 border border-[#34D399]/40 text-[#34D399]'
                    : 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{markedCompleted ? 'مكتمل' : 'إتمام الدرس'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleClose}
              aria-label="إغلاق المشغل"
              className="w-11 h-11 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[#CBD5E1] hover:text-white flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Responsive Container */}
      <div className="max-w-6xl mx-auto px-2.5 sm:px-6 pt-3 pb-10 sm:py-6 grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
        {/* Left/Primary Column: Video Stage + Lesson Info + Practice Quiz */}
        <div
          className={`min-w-0 ${
            playlistItems.length > 0 ? 'lg:col-span-8' : 'lg:col-span-12 max-w-4xl mx-auto w-full'
          } space-y-4`}
        >
          {/* 16:9 Charcoal Video Stage */}
          <div
            ref={stageRef}
            onMouseMove={
              hasCustomPlayer
                ? () => {
                    if (window.matchMedia('(pointer: fine)').matches) {
                      revealControls();
                    }
                  }
                : undefined
            }
            onClick={hasCustomPlayer && isPlayerReady ? handleStageTap : undefined}
            className={
              isTheaterFullscreen
                ? 'fixed inset-0 z-[70] w-screen h-dvh bg-[#121316] overflow-hidden select-none flex items-center justify-center'
                : `relative w-full max-w-full aspect-video bg-[#121316] shadow-2xl overflow-hidden select-none ${
                    isNativeFullscreen ? 'rounded-none' : 'rounded-2xl sm:rounded-3xl'
                  }`
            }
          >
            <div
              className={
                isTheaterFullscreen
                  ? 'relative w-full max-h-full aspect-video bg-[#121316] overflow-hidden'
                  : 'relative w-full h-full bg-[#121316]'
              }
            >
              {videoId && !hasLoadError ? (
                <div
                  key={currentSourceKey}
                  className="absolute inset-0 pointer-events-auto bg-[#121316]"
                >
                  {useFallbackIframe ? (
                    <iframe
                      src={`https://www.youtube.com/embed/${videoId}?autoplay=1&controls=1&rel=0&playsinline=1`}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                      allowFullScreen
                      onLoad={() => {
                        const targetKey = currentSourceKey;
                        if (fallbackSettleTimerRef.current) {
                          window.clearTimeout(fallbackSettleTimerRef.current);
                        }
                        fallbackSettleTimerRef.current = window.setTimeout(() => {
                          markSourceReady(targetKey);
                        }, 250);
                      }}
                      onError={() => {
                        markSourceError(
                          currentSourceKey,
                          'تعذر تحميل مشغل YouTube. تحقق من اتصالك بالإنترنت ثم أعد المحاولة.'
                        );
                      }}
                      className="w-full h-full border-0"
                      title={title}
                    />
                  ) : (
                    <div
                      id="ytPlayerMountTarget"
                      className="w-full h-full [&_iframe]:w-full [&_iframe]:h-full [&_iframe]:border-0"
                    />
                  )}
                </div>
              ) : isNativeVideo && !hasLoadError ? (
                <video
                  key={currentSourceKey || detectedSource.url}
                  ref={htmlVideoRef}
                  src={detectedSource.url}
                  autoPlay
                  playsInline
                  preload="auto"
                  onLoadedMetadata={(e) => {
                    const vid = e.currentTarget;
                    const dur = vid.duration || 0;
                    if (dur > 0) {
                      setDuration(dur);
                      saveCachedDuration(lessonKey, dur);
                      setCachedDurations((map) => ({ ...map, [lessonKey]: Math.round(dur) }));
                    }
                  }}
                  onLoadedData={(e) => {
                    const vid = e.currentTarget;
                    const activeKey = currentSourceKeyRef.current;
                    htmlLoadedDataKeyRef.current = activeKey;
                    if (
                      canMarkHtmlVideoReady({
                        loadedData: true,
                        canPlay: htmlCanPlayKeyRef.current === activeKey,
                        readyState: vid.readyState,
                      })
                    ) {
                      markSourceReady(activeKey);
                      setIsPlaying(!vid.paused);
                    }
                  }}
                  onCanPlay={(e) => {
                    const vid = e.currentTarget;
                    const activeKey = currentSourceKeyRef.current;
                    htmlCanPlayKeyRef.current = activeKey;
                    setBufferingSourceKey((prev) => (prev === activeKey ? '' : prev));
                    if (
                      canMarkHtmlVideoReady({
                        loadedData: htmlLoadedDataKeyRef.current === activeKey,
                        canPlay: true,
                        readyState: vid.readyState,
                      })
                    ) {
                      markSourceReady(activeKey);
                      if (vid.paused) {
                        void vid.play().catch(() => {
                          setIsPlaying(false);
                        });
                      } else {
                        setIsPlaying(true);
                      }
                    }
                  }}
                  onCanPlayThrough={() => {
                    const activeKey = currentSourceKeyRef.current;
                    setBufferingSourceKey((prev) => (prev === activeKey ? '' : prev));
                  }}
                  onWaiting={() => {
                    const activeKey = currentSourceKeyRef.current;
                    if (readySourceKeyRef.current === activeKey) {
                      setBufferingSourceKey(activeKey);
                    }
                  }}
                  onStalled={(e) => {
                    const activeKey = currentSourceKeyRef.current;
                    if (readySourceKeyRef.current === activeKey && !e.currentTarget.paused) {
                      setBufferingSourceKey(activeKey);
                    }
                  }}
                  onPlaying={(e) => {
                    const vid = e.currentTarget;
                    const activeKey = currentSourceKeyRef.current;
                    setBufferingSourceKey((prev) => (prev === activeKey ? '' : prev));
                    setIsPlaying(true);
                    if (
                      vid.readyState >= 2 &&
                      (htmlLoadedDataKeyRef.current === activeKey ||
                        htmlCanPlayKeyRef.current === activeKey ||
                        vid.readyState >= 3)
                    ) {
                      markSourceReady(activeKey);
                    }
                  }}
                  onSeeked={() => {
                    const activeKey = currentSourceKeyRef.current;
                    setBufferingSourceKey((prev) => (prev === activeKey ? '' : prev));
                  }}
                  onTimeUpdate={(e) => {
                    const vid = e.currentTarget;
                    const dur = vid.duration || 0;
                    const cur = vid.currentTime || 0;
                    setCurrentTime(cur);
                    if (dur > 0) {
                      const pct = computeWatchProgressPct(cur, dur);
                      setProgress(pct);
                      if (pct > latestPctRef.current) {
                        latestPctRef.current = pct;
                        setHighestWatchedPct((prev) => Math.max(prev, pct));
                      }
                      if (pct >= 80) {
                        setMarkedCompleted(true);
                      }
                      if (
                        isTrackableLesson &&
                        shouldReportWatchProgress(
                          lastReportedPctRef.current,
                          latestPctRef.current,
                          false
                        )
                      ) {
                        lastReportedPctRef.current = latestPctRef.current;
                        if (latestPctRef.current >= 80) reportedRef.current = true;
                        onReportProgress(lessonKey, latestPctRef.current);
                      }
                    }
                  }}
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => {
                    const activeKey = currentSourceKeyRef.current;
                    setIsPlaying(false);
                    setBufferingSourceKey((prev) => (prev === activeKey ? '' : prev));
                    if (
                      isTrackableLesson &&
                      shouldReportWatchProgress(
                        lastReportedPctRef.current,
                        latestPctRef.current,
                        true
                      )
                    ) {
                      lastReportedPctRef.current = latestPctRef.current;
                      onReportProgress(lessonKey, latestPctRef.current);
                    }
                  }}
                  onError={() => {
                    markSourceError(
                      currentSourceKeyRef.current,
                      'تعذر تشغيل ملف الفيديو. تحقق من اتصال الإنترنت أو صلاحية الرابط ثم أعد المحاولة.'
                    );
                  }}
                  onEnded={() => {
                    const activeKey = currentSourceKeyRef.current;
                    setIsPlaying(false);
                    setBufferingSourceKey((prev) => (prev === activeKey ? '' : prev));
                    setProgress(100);
                    latestPctRef.current = 100;
                    lastReportedPctRef.current = 100;
                    setHighestWatchedPct(100);
                    setMarkedCompleted(true);
                    if (isTrackableLesson) {
                      reportedRef.current = true;
                      onReportProgress(lessonKey, 100);
                    }
                  }}
                  className="w-full h-full object-contain bg-[#121316]"
                />
              ) : isPlayableSource && hasLoadError ? (
                <div
                  role="alert"
                  onClick={(e) => e.stopPropagation()}
                  className="w-full h-full flex flex-col items-center justify-center text-center p-4 sm:p-6 gap-2.5 sm:gap-3 bg-[radial-gradient(circle_at_50%_40%,rgba(248,113,113,0.08),rgba(24,26,31,0.98)_52%,#121316_100%)]"
                >
                  <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-[#F87171]/12 border border-[#F87171]/30 flex items-center justify-center text-[#F87171]">
                    <AlertCircle className="w-5 h-5 sm:w-6 sm:h-6" />
                  </div>
                  <div className="space-y-1 max-w-md px-2">
                    <h3 className="text-sm sm:text-base font-bold text-[#F1F5F9]">
                      تعذر تحميل الحصة
                    </h3>
                    <p className="text-[11px] sm:text-xs text-[#9AA0A6] leading-relaxed">
                      {errorSourceState?.message ||
                        'حدث مشكلة أثناء تحميل الفيديو. تأكد من اتصالك بالإنترنت وأعد المحاولة.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={handleRetryLoad}
                      className="min-h-[44px] px-4 sm:px-5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition-colors shadow-lg shadow-[#2563EB]/20"
                    >
                      <RefreshCw className="w-4 h-4 shrink-0" />
                      <span>إعادة المحاولة</span>
                    </button>
                    <a
                      href={videoId ? `https://www.youtube.com/watch?v=${videoId}` : detectedSource.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 sm:px-4 rounded-xl bg-[#22252C] hover:bg-[#2B2F37] border border-white/12 text-[#F1F5F9] text-xs font-bold transition-colors"
                    >
                      <span>{videoId ? 'فتح في YouTube' : 'فتح الفيديو'}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                  </div>
                </div>
              ) : hasExternalUrl ? (
                <div className="w-full h-full flex flex-col items-center justify-center text-center p-5 gap-3.5 bg-[#121316]">
                  <div className="w-14 h-14 rounded-2xl bg-white/[0.06] border border-white/12 flex items-center justify-center text-[#38BDF8]">
                    <ExternalLink className="w-6 h-6" />
                  </div>
                  <div className="space-y-1 max-w-md">
                    <h3 className="text-sm sm:text-base font-bold text-[#F1F5F9]">
                      الحصة متاحة عبر رابط خارجي
                    </h3>
                    <p className="text-xs text-[#9AA0A6]">
                      اضغط أدناه لفتح الحصة مباشرة في المتصفح أو التطبيق المرتبط.
                    </p>
                  </div>
                  <a
                    href={videoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs sm:text-sm font-bold transition-colors"
                  >
                    <span>فتح الحصة الآن</span>
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-center p-6 gap-3 bg-[#121316]">
                  <div className="w-12 h-12 rounded-2xl bg-white/[0.06] border border-white/10 flex items-center justify-center text-[#9AA0A6]">
                    <Play className="w-5 h-5" />
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-[#F1F5F9]">
                    لم يُضف رابط فيديو لهذا الدرس بعد
                  </h3>
                  <p className="text-xs text-[#9AA0A6] max-w-md">
                    سيظهر الفيديو هنا فور رفعه من إدارة المنصة.
                  </p>
                </div>
              )}

              {/* Charcoal Loading Overlay — Always shown synchronously before readiness & across lesson switches */}
              {isPlayableSource && !hasLoadError && !blackoutActive && (
                <div
                  aria-live="polite"
                  aria-busy={showInitialLoader}
                  onClick={(e) => e.stopPropagation()}
                  className={`absolute inset-0 z-30 flex flex-col items-center justify-center gap-2.5 sm:gap-3.5 px-4 text-center bg-[radial-gradient(circle_at_50%_45%,rgba(56,189,248,0.08),rgba(24,26,31,0.98)_50%,#121316_100%)] transition-opacity duration-300 ${
                    showInitialLoader
                      ? 'opacity-100 pointer-events-auto'
                      : 'opacity-0 pointer-events-none'
                  }`}
                >
                  {/* Circular Spinner + Subtle Pulse Halo */}
                  <div className="relative flex items-center justify-center w-14 h-14 sm:w-16 sm:h-16">
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 rounded-full bg-[#34D399]/18 border border-[#34D399]/35 animate-whale-pulse"
                    />
                    <span
                      aria-hidden="true"
                      className="absolute inset-0.5 rounded-full bg-[#181A1F] border border-white/10 shadow-[0_8px_28px_rgba(0,0,0,0.55)]"
                    />
                    <svg
                      viewBox="0 0 56 56"
                      className="relative w-14 h-14 sm:w-16 sm:h-16 animate-whale-spin"
                      aria-hidden="true"
                    >
                      <defs>
                        <linearGradient id="whaleSpinnerGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                          <stop offset="0%" stopColor="#34D399" />
                          <stop offset="100%" stopColor="#38BDF8" />
                        </linearGradient>
                      </defs>
                      <circle
                        cx="28"
                        cy="28"
                        r="23"
                        fill="none"
                        stroke="rgba(255,255,255,0.08)"
                        strokeWidth="3.25"
                      />
                      <circle
                        cx="28"
                        cy="28"
                        r="23"
                        fill="none"
                        stroke="url(#whaleSpinnerGrad)"
                        strokeWidth="3.25"
                        strokeLinecap="round"
                        strokeDasharray="104 44"
                      />
                    </svg>
                    <Play
                      aria-hidden="true"
                      className="absolute w-4 h-4 sm:w-[18px] sm:h-[18px] text-[#F1F5F9]/90 fill-[#F1F5F9]/90 translate-x-0.5"
                    />
                  </div>

                  {/* Arabic Loading Copy + Slow-Connection Action */}
                  <div className="space-y-1 max-w-xs sm:max-w-sm">
                    <p className="text-sm sm:text-base font-bold text-[#F1F5F9] tracking-normal">
                      جاري تحميل الحصة…
                    </p>
                    {isSlowConnection ? (
                      <p className="text-[11px] sm:text-xs font-medium text-[#FBBF24]">
                        الاتصال بالإنترنت بطيء… نواصل تجهيز الحصة
                      </p>
                    ) : (
                      <p className="text-[11px] sm:text-xs text-[#9AA0A6] truncate">
                        {title || 'يتم تجهيز الفيديو للمشاهدة'}
                      </p>
                    )}
                  </div>

                  {isSlowConnection && (
                    <button
                      type="button"
                      onClick={handleRetryLoad}
                      className="min-h-[44px] px-4 rounded-xl bg-[#22252C] hover:bg-[#2B2F37] border border-white/15 text-[#F1F5F9] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                      <span>إعادة المحاولة</span>
                    </button>
                  )}
                </div>
              )}

              {/* Subtle Non-Intrusive Mid-Playback Buffering Indicator (HTML5 + YouTube) */}
              {showMidBuffering && (
                <div
                  aria-live="polite"
                  className={`pointer-events-none absolute left-1/2 -translate-x-1/2 z-[24] transition-all duration-200 ${
                    isFullscreen ? 'top-14' : 'top-3 sm:top-3.5'
                  }`}
                >
                  <div className="px-3 py-1.5 rounded-full bg-[#181A1F]/90 backdrop-blur-md border border-white/12 shadow-lg inline-flex items-center gap-2">
                    <svg
                      viewBox="0 0 24 24"
                      className="w-3.5 h-3.5 animate-whale-spin shrink-0"
                      aria-hidden="true"
                    >
                      <circle
                        cx="12"
                        cy="12"
                        r="9"
                        fill="none"
                        stroke="rgba(255,255,255,0.14)"
                        strokeWidth="2.5"
                      />
                      <circle
                        cx="12"
                        cy="12"
                        r="9"
                        fill="none"
                        stroke="#34D399"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeDasharray="38 20"
                      />
                    </svg>
                    <span className="text-[11px] font-semibold text-[#F1F5F9] whitespace-nowrap">
                      جاري التخزين المؤقت…
                    </span>
                  </div>
                </div>
              )}

              {/* Custom Glassmorphic Player Controls Overlay */}
              {hasCustomPlayer && isPlayerReady && !blackoutActive && (
                <>
                  {/* Top & Bottom Contrast Gradient Scrims */}
                  <div
                    aria-hidden="true"
                    className={`absolute inset-0 pointer-events-none z-[15] transition-opacity duration-200 ${
                      controlsVisible || !isPlaying || openMenu !== null ? 'opacity-100' : 'opacity-0'
                    }`}
                  >
                    <div className="absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/70 via-black/25 to-transparent" />
                    <div className="absolute inset-x-0 bottom-0 h-32 sm:h-36 bg-gradient-to-t from-black/90 via-black/45 to-transparent" />
                  </div>

                  {/* Fullscreen Top Floating Info Strip */}
                  {isFullscreen && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className={`absolute top-0 inset-x-0 z-[25] p-3 sm:p-4 flex items-center justify-between gap-3 transition-opacity duration-200 ${
                        controlsVisible || !isPlaying ? 'opacity-100' : 'opacity-0 pointer-events-none'
                      }`}
                    >
                      <p className="text-xs sm:text-sm font-bold text-white truncate drop-shadow">
                        {title}
                      </p>
                      <button
                        type="button"
                        onClick={toggleFullscreen}
                        aria-label="إنهاء ملء الشاشة"
                        className="min-h-[40px] min-w-[40px] rounded-full bg-black/50 backdrop-blur-md border border-white/15 text-white flex items-center justify-center cursor-pointer"
                      >
                        <Minimize2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {/* Center Playback Row: Left (-10s), Center (Play/Pause), Right (+10s) */}
                  <div
                    className={`absolute inset-0 z-20 flex items-center justify-center pointer-events-none transition-opacity duration-200 ${
                      controlsVisible || !isPlaying || openMenu !== null
                        ? 'opacity-100'
                        : 'opacity-0'
                    }`}
                  >
                    <div
                      dir="ltr"
                      onClick={(e) => e.stopPropagation()}
                      className="pointer-events-auto flex items-center justify-center gap-3.5 sm:gap-8"
                    >
                      {/* Rewind 10s (Left of Play) */}
                      <button
                        type="button"
                        onClick={() => seekRelative(-10)}
                        aria-label="رجوع 10 ثوانٍ"
                        className="relative w-11 h-11 sm:w-14 sm:h-14 rounded-full bg-black/45 hover:bg-black/65 backdrop-blur-md border border-white/20 text-white flex flex-col items-center justify-center shadow-lg active:scale-90 transition-all duration-150 cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4 sm:w-[22px] sm:h-[22px]" strokeWidth={2} />
                        <span className="text-[9px] font-mono-tech font-bold leading-none mt-0.5 tabular-nums">
                          10
                        </span>
                      </button>

                      {/* Primary Center Play / Pause Button */}
                      <button
                        type="button"
                        onClick={togglePlayPause}
                        aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
                        className="w-14 h-14 sm:w-[74px] sm:h-[74px] rounded-full bg-black/50 hover:bg-[#34D399]/25 backdrop-blur-md border border-white/30 hover:border-[#34D399]/80 text-white flex items-center justify-center shadow-[0_10px_30px_rgba(0,0,0,0.5)] active:scale-90 transition-all duration-150 cursor-pointer"
                      >
                        {isPlaying ? (
                          <Pause className="w-6 h-6 sm:w-8 sm:h-8 fill-white" strokeWidth={1.75} />
                        ) : (
                          <Play
                            className="w-6 h-6 sm:w-8 sm:h-8 fill-white translate-x-0.5"
                            strokeWidth={1.75}
                          />
                        )}
                      </button>

                      {/* Forward 10s (Right of Play) */}
                      <button
                        type="button"
                        onClick={() => seekRelative(10)}
                        aria-label="تقديم 10 ثوانٍ"
                        className="relative w-11 h-11 sm:w-14 sm:h-14 rounded-full bg-black/45 hover:bg-black/65 backdrop-blur-md border border-white/20 text-white flex flex-col items-center justify-center shadow-lg active:scale-90 transition-all duration-150 cursor-pointer"
                      >
                        <RotateCw className="w-4 h-4 sm:w-[22px] sm:h-[22px]" strokeWidth={2} />
                        <span className="text-[9px] font-mono-tech font-bold leading-none mt-0.5 tabular-nums">
                          10
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Transient Seek Accumulation Indicator */}
                  {seekFeedback && (
                    <div
                      key={seekFeedback.key}
                      dir="ltr"
                      className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-[25] px-3 py-1.5 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-white text-xs font-mono-tech font-bold tabular-nums ${
                        seekFeedback.delta < 0 ? 'left-4 sm:left-8' : 'right-4 sm:right-8'
                      }`}
                    >
                      {seekFeedback.delta > 0 ? `+${seekFeedback.delta}s` : `${seekFeedback.delta}s`}
                    </div>
                  )}

                  {/* Bottom Control Bar */}
                  <div
                    dir="ltr"
                    onClick={(e) => e.stopPropagation()}
                    className={`absolute inset-x-0 bottom-0 z-[25] px-3 sm:px-4 pb-2.5 sm:pb-3.5 pt-2 flex flex-col gap-1 transition-all duration-200 ${
                      controlsVisible || !isPlaying || openMenu !== null
                        ? 'opacity-100 translate-y-0'
                        : 'opacity-0 translate-y-2 pointer-events-none'
                    }`}
                  >
                    {/* Touch Scrubber */}
                    <div
                      ref={scrubberRef}
                      role="slider"
                      tabIndex={0}
                      aria-label="شريط تقدم الفيديو"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(effectivePct)}
                      onPointerDown={handleScrubberPointerDown}
                      onPointerMove={handleScrubberPointerMove}
                      onPointerUp={handleScrubberPointerUp}
                      onPointerCancel={handleScrubberPointerUp}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowRight') seekRelative(10);
                        else if (e.key === 'ArrowLeft') seekRelative(-10);
                      }}
                      className="w-full h-7 flex items-center cursor-pointer touch-none group"
                    >
                      <div className="relative w-full h-1.5 group-hover:h-2 rounded-full bg-white/25 transition-all">
                        <div
                          className="absolute inset-y-0 left-0 rounded-full bg-[#34D399]"
                          style={{ width: `${effectivePct}%` }}
                        />
                        <span
                          aria-hidden="true"
                          className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full bg-[#34D399] shadow-[0_0_0_4px_rgba(52,211,153,0.28)] transition-transform ${
                            isDraggingScrubber ? 'w-4 h-4 scale-125' : 'w-3.5 h-3.5'
                          }`}
                          style={{ left: `${effectivePct}%` }}
                        />
                      </div>
                    </div>

                    {/* Time + Action Controls Row */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[11px] sm:text-xs font-mono-tech tabular-nums text-white/95 whitespace-nowrap">
                          {formatMediaTime(effectiveTime)}
                          <span className="text-white/45 mx-1">/</span>
                          <span className="text-white/75">{formatMediaTime(duration)}</span>
                        </span>
                      </div>

                      <div className="flex items-center gap-1 sm:gap-1.5 relative">
                        {/* Volume Popover Trigger */}
                        <div className="relative">
                          <button
                            type="button"
                            onClick={() =>
                              setOpenMenu((prev) => (prev === 'volume' ? null : 'volume'))
                            }
                            aria-label="التحكم في مستوى الصوت"
                            className="min-w-[44px] min-h-[44px] sm:min-w-[40px] sm:min-h-[36px] px-2 rounded-xl hover:bg-white/15 text-white flex items-center justify-center cursor-pointer transition-colors"
                          >
                            <VolumeIcon className="w-4 h-4" />
                          </button>

                          {openMenu === 'volume' && (
                            <div
                              dir="rtl"
                              className="absolute bottom-12 sm:bottom-11 right-0 z-30 w-48 max-w-[calc(100vw-2rem)] p-3 rounded-2xl bg-[#16181D]/95 backdrop-blur-lg border border-white/15 shadow-2xl flex items-center gap-2.5"
                            >
                              <button
                                type="button"
                                onClick={toggleMute}
                                aria-label={isMuted ? 'إلغاء الكتم' : 'كتم الصوت'}
                                className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0 cursor-pointer"
                              >
                                <VolumeIcon className="w-4 h-4" />
                              </button>
                              <input
                                type="range"
                                min={0}
                                max={100}
                                value={isMuted ? 0 : volume}
                                onChange={(e) => handleChangeVolume(Number(e.target.value))}
                                aria-label="مستوى الصوت"
                                dir="ltr"
                                className="w-full accent-[#34D399] cursor-pointer"
                              />
                            </div>
                          )}
                        </div>

                        {/* Playback Speed Selector */}
                        <div className="relative">
                          <button
                            type="button"
                            onClick={() =>
                              setOpenMenu((prev) => (prev === 'speed' ? null : 'speed'))
                            }
                            aria-label="سرعة التشغيل"
                            className={`min-h-[44px] sm:min-h-[36px] min-w-[44px] sm:min-w-0 px-2.5 rounded-xl text-[11px] sm:text-xs font-mono-tech font-bold cursor-pointer transition-colors tabular-nums ${
                              playbackRate !== 1
                                ? 'bg-[#34D399]/20 text-[#34D399] border border-[#34D399]/40'
                                : 'bg-white/10 hover:bg-white/20 text-white'
                            }`}
                          >
                            {playbackRate}x
                          </button>

                          {openMenu === 'speed' && (
                            <div
                              dir="rtl"
                              className="absolute bottom-12 sm:bottom-11 right-0 z-30 w-32 p-1.5 rounded-2xl bg-[#16181D]/95 backdrop-blur-lg border border-white/15 shadow-2xl space-y-0.5"
                            >
                              <p className="px-2.5 py-1 text-[10px] font-bold text-[#9AA0A6]">
                                سرعة التشغيل
                              </p>
                              {PLAYBACK_RATES.map((rate) => {
                                const active = playbackRate === rate;
                                return (
                                  <button
                                    key={rate}
                                    type="button"
                                    onClick={() => handleSelectSpeed(rate)}
                                    className={`w-full min-h-[40px] sm:min-h-[36px] px-2.5 rounded-xl text-xs font-mono-tech flex items-center justify-between cursor-pointer transition-colors ${
                                      active
                                        ? 'bg-[#34D399]/18 text-[#34D399] font-bold'
                                        : 'text-white/90 hover:bg-white/10'
                                    }`}
                                  >
                                    <span dir="ltr">{rate}x</span>
                                    {active && <Check className="w-3.5 h-3.5" />}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* Quality Selector (Only shown when source supports multiple qualities) */}
                        {availableQualities.length > 1 && (
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() =>
                                setOpenMenu((prev) => (prev === 'quality' ? null : 'quality'))
                              }
                              aria-label="جودة الفيديو"
                              className="min-h-[44px] sm:min-h-[36px] min-w-[44px] sm:min-w-0 px-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-[11px] font-mono-tech font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
                            >
                              <Settings2 className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">
                                {QUALITY_LABELS[selectedQuality] || selectedQuality}
                              </span>
                            </button>

                            {openMenu === 'quality' && (
                              <div
                                dir="rtl"
                                className="absolute bottom-12 sm:bottom-11 right-0 z-30 w-36 p-1.5 rounded-2xl bg-[#16181D]/95 backdrop-blur-lg border border-white/15 shadow-2xl space-y-0.5 max-h-56 overflow-y-auto"
                              >
                                <p className="px-2.5 py-1 text-[10px] font-bold text-[#9AA0A6]">
                                  الجودة
                                </p>
                                {availableQualities.map((q) => {
                                  const active = selectedQuality === q;
                                  return (
                                    <button
                                      key={q}
                                      type="button"
                                      onClick={() => handleSelectQuality(q)}
                                      className={`w-full min-h-[40px] sm:min-h-[36px] px-2.5 rounded-xl text-xs flex items-center justify-between cursor-pointer transition-colors ${
                                        active
                                          ? 'bg-[#34D399]/18 text-[#34D399] font-bold'
                                          : 'text-white/90 hover:bg-white/10'
                                      }`}
                                    >
                                      <span>{QUALITY_LABELS[q] || q}</span>
                                      {active && <Check className="w-3.5 h-3.5" />}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Fullscreen Button */}
                        <button
                          type="button"
                          onClick={toggleFullscreen}
                          aria-label={isFullscreen ? 'تصغير الشاشة' : 'ملء الشاشة'}
                          className="min-w-[44px] min-h-[44px] sm:min-w-[40px] sm:min-h-[36px] px-2 rounded-xl hover:bg-white/15 text-white flex items-center justify-center cursor-pointer transition-colors"
                        >
                          {isFullscreen ? (
                            <Minimize2 className="w-4 h-4" />
                          ) : (
                            <Maximize2 className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* Focus Protection Blackout Screen */}
              {blackoutActive && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute inset-0 z-40 bg-[#0D0F12]/96 flex flex-col items-center justify-center text-center p-5 gap-3"
                >
                  <div className="w-12 h-12 rounded-2xl bg-white/[0.06] border border-[#38BDF8]/35 flex items-center justify-center text-[#38BDF8]">
                    <ShieldAlert className="w-6 h-6" />
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-[#F1F5F9]">
                    تم إيقاف التشغيل مؤقتاً عند مغادرة نافذة الحصة
                  </h3>
                  <p className="max-w-md text-xs text-[#9AA0A6]">
                    اضغط أدناه لاستئناف المشاهدة من نفس اللحظة.
                  </p>
                  <button
                    type="button"
                    onClick={resumeFromBlackout}
                    className="mt-1 min-h-[44px] px-5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs sm:text-sm font-bold cursor-pointer"
                  >
                    متابعة مشاهدة الحصة
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Lesson Information Card (Clean Typography, Subtle Surface, Zero Clutter) */}
          <section className="rounded-2xl bg-[#15171B] border border-white/8 p-4 sm:p-5 space-y-3.5">
            {(subjectName || gradeName || chapterName) && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-[#9AA0A6]">
                {subjectName && <span className="text-[#38BDF8]">{subjectName}</span>}
                {subjectName && gradeName && <span aria-hidden="true">·</span>}
                {gradeName && <span>{gradeName}</span>}
                {chapterName && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{chapterName}</span>
                  </>
                )}
              </div>
            )}

            <h2
              id="video-player-title"
              className="text-base sm:text-xl font-extrabold text-[#F1F5F9] leading-snug"
            >
              {title}
            </h2>

            {isTrackableLesson && (
              <div className="pt-1 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span
                    className={`inline-flex items-center gap-1.5 font-bold ${
                      markedCompleted ? 'text-[#34D399]' : 'text-[#CBD5E1]'
                    }`}
                  >
                    <CheckCircle2
                      className={`w-4 h-4 ${markedCompleted ? 'text-[#34D399]' : 'text-[#94A3B8]'}`}
                    />
                    <span>
                      {markedCompleted
                        ? 'تم إتمام الدرس بنجاح'
                        : `تقدم المشاهدة: ${displayWatchedPct}%`}
                    </span>
                  </span>

                  {duration > 0 && (
                    <span className="font-mono-tech tabular-nums text-[#9AA0A6]">
                      المدة: {formatMediaTime(duration)}
                    </span>
                  )}
                </div>

                <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#34D399] transition-all duration-300"
                    style={{ width: `${displayWatchedPct}%` }}
                  />
                </div>
              </div>
            )}
          </section>

          {/* End-of-lesson Interactive Quiz Banner */}
          {onOpenLessonQuiz && (
            <section className="rounded-2xl bg-[#15171B] border border-white/8 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-sm font-bold text-[#F1F5F9]">اختبر فهمك للدرس</p>
                <p className="text-xs text-[#9AA0A6] tabular-nums">
                  {lessonQuestionCount > 0
                    ? `${lessonQuestionCount} سؤال تدريبي تفاعلي — تظهر درجتك فور الانتهاء`
                    : 'ستتوفر الأسئلة التفاعلية لهذا الدرس هنا فور نشرها من المعلمة.'}
                </p>
              </div>
              {lessonQuestionCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    handleClose();
                    onOpenLessonQuiz();
                  }}
                  className="min-h-[44px] px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                >
                  <HelpCircle className="w-4 h-4 shrink-0" />
                  <span>ابدأ التدريب الآن</span>
                </button>
              )}
            </section>
          )}
        </div>

        {/* Lessons Playlist Panel (Below player on Mobile, Side column on Desktop) */}
        {playlistItems.length > 0 && (
          <aside className="min-w-0 lg:col-span-4 lg:sticky lg:top-20 rounded-2xl bg-[#15171B] border border-white/8 overflow-hidden">
            <div className="px-4 py-3.5 border-b border-white/8 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold text-[#F1F5F9]">قائمة الحصص</h3>
                <p className="text-[11px] text-[#9AA0A6] tabular-nums mt-0.5">
                  {activePlaylistIndex >= 0
                    ? `الدرس ${activePlaylistIndex + 1} من ${playlistItems.length}`
                    : `${playlistItems.length} دروس`}
                </p>
              </div>
              <span className="text-xs font-bold text-[#34D399] tabular-nums shrink-0">
                {completedInPlaylist}/{playlistItems.length} مكتمل
              </span>
            </div>

            <div className="p-2.5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 gap-1.5 lg:max-h-[calc(100dvh-11rem)] lg:overflow-y-auto">
              {playlistItems.map((item, idx) => {
                const isActive = item.key === lessonKey;
                const itemCompleted = isActive ? markedCompleted : Boolean(item.completed);
                const knownDuration =
                  isActive && duration > 0 ? duration : cachedDurations[item.key] || 0;

                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      if (!item.unlocked) {
                        onRequestCode?.(item.title);
                        return;
                      }
                      if (isActive || !onSelectLesson) return;
                      if (
                        isTrackableLesson &&
                        shouldReportWatchProgress(
                          lastReportedPctRef.current,
                          latestPctRef.current,
                          true
                        )
                      ) {
                        lastReportedPctRef.current = latestPctRef.current;
                        onReportProgress(lessonKey, latestPctRef.current);
                      }
                      onSelectLesson(item);
                    }}
                    className={`w-full min-h-[60px] p-3 rounded-xl border text-right flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-[#34D399]/10 border-[#34D399]/50'
                        : item.unlocked
                        ? 'bg-[#1B1E24]/70 hover:bg-[#22262E] border-white/6'
                        : 'bg-[#121418] border-white/5 opacity-80 hover:opacity-100'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-xs font-mono-tech font-bold ${
                          isActive
                            ? 'bg-[#34D399] text-[#0B0C0E]'
                            : itemCompleted
                            ? 'bg-[#34D399]/15 text-[#34D399]'
                            : item.unlocked
                            ? 'bg-white/[0.06] text-[#F1F5F9]'
                            : 'bg-[#FBBF24]/12 text-[#FBBF24]'
                        }`}
                      >
                        {!item.unlocked ? (
                          <Lock className="w-4 h-4" />
                        ) : isActive ? (
                          <Play className="w-4 h-4 fill-current" />
                        ) : itemCompleted ? (
                          <CheckCircle2 className="w-4 h-4" />
                        ) : (
                          String(item.lessonNum || idx + 1)
                        )}
                      </span>

                      <div className="min-w-0 space-y-0.5">
                        <p
                          className={`text-xs sm:text-sm font-bold truncate ${
                            isActive ? 'text-[#34D399]' : 'text-[#F1F5F9]'
                          }`}
                        >
                          {item.title}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#9AA0A6]">
                          {item.chapterName && <span className="truncate">{item.chapterName}</span>}
                          {item.chapterName && (knownDuration > 0 || itemCompleted || !item.unlocked) && (
                            <span aria-hidden="true">·</span>
                          )}
                          {!item.unlocked ? (
                            <span className="text-[#FBBF24] font-semibold inline-flex items-center gap-1">
                              <KeyRound className="w-3 h-3" />
                              مقفول
                            </span>
                          ) : itemCompleted ? (
                            <span className="text-[#34D399] font-semibold">مكتمل</span>
                          ) : (item.watchedPct || 0) > 0 ? (
                            <span className="text-[#38BDF8] font-semibold tabular-nums">
                              مشاهدة {item.watchedPct}%
                            </span>
                          ) : null}
                          {knownDuration > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-tech tabular-nums">
                                {formatMediaTime(knownDuration)}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
