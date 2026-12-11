import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPlayerSourceKey,
  canMarkHtmlVideoReady,
  evaluateYouTubeStateTransition,
  getYouTubeErrorMessage,
  resolvePlayerOverlayFlags,
} from './videoPlayerReadiness';

test('buildPlayerSourceKey builds stable key only when open with non-empty source', () => {
  assert.equal(buildPlayerSourceKey(false, 'L1', 'https://youtu.be/abc', 0), '');
  assert.equal(buildPlayerSourceKey(true, 'L1', '', 0), '');
  assert.equal(
    buildPlayerSourceKey(true, 'L1', 'https://youtu.be/abc', 2),
    'L1::https://youtu.be/abc::2'
  );
});

test('resolvePlayerOverlayFlags tracks loading, slow connection, ready, mid-buffering, and error states', () => {
  const key = 'L1::https://youtu.be/abc::0';

  assert.deepEqual(
    resolvePlayerOverlayFlags({
      isOpen: true,
      isPlayableSource: true,
      currentSourceKey: key,
      readySourceKey: '',
      errorSourceKey: null,
      slowSourceKey: key,
      bufferingSourceKey: '',
      blackoutActive: false,
    }),
    {
      hasLoadError: false,
      isPlayerReady: false,
      showInitialLoader: true,
      isSlowConnection: true,
      showMidBuffering: false,
    }
  );

  assert.deepEqual(
    resolvePlayerOverlayFlags({
      isOpen: true,
      isPlayableSource: true,
      currentSourceKey: key,
      readySourceKey: key,
      errorSourceKey: null,
      slowSourceKey: '',
      bufferingSourceKey: key,
      blackoutActive: false,
    }),
    {
      hasLoadError: false,
      isPlayerReady: true,
      showInitialLoader: false,
      isSlowConnection: false,
      showMidBuffering: true,
    }
  );

  assert.deepEqual(
    resolvePlayerOverlayFlags({
      isOpen: true,
      isPlayableSource: true,
      currentSourceKey: key,
      readySourceKey: key,
      errorSourceKey: key,
      slowSourceKey: key,
      bufferingSourceKey: key,
      blackoutActive: false,
    }),
    {
      hasLoadError: true,
      isPlayerReady: false,
      showInitialLoader: false,
      isSlowConnection: false,
      showMidBuffering: false,
    }
  );
});

test('canMarkHtmlVideoReady enforces loadeddata/canplay readiness gates', () => {
  assert.equal(canMarkHtmlVideoReady({ loadedData: true, canPlay: true, readyState: 1 }), true);
  assert.equal(canMarkHtmlVideoReady({ loadedData: false, canPlay: true, readyState: 2 }), true);
  assert.equal(canMarkHtmlVideoReady({ loadedData: true, canPlay: false, readyState: 3 }), true);
  assert.equal(canMarkHtmlVideoReady({ loadedData: true, canPlay: false, readyState: 2 }), false);
  assert.equal(canMarkHtmlVideoReady({ loadedData: false, canPlay: false, readyState: 4 }), false);
});

test('evaluateYouTubeStateTransition handles playing, paused, cued, buffering, and ended states', () => {
  assert.deepEqual(
    evaluateYouTubeStateTransition({ apiReady: true, playerState: 1, alreadyReady: false }),
    {
      markReady: true,
      scheduleCuedSettleCheck: false,
      isPlaying: true,
      isBuffering: false,
      markEnded: false,
    }
  );

  assert.deepEqual(
    evaluateYouTubeStateTransition({ apiReady: true, playerState: 5, alreadyReady: false }),
    {
      markReady: false,
      scheduleCuedSettleCheck: true,
      isPlaying: false,
      isBuffering: false,
      markEnded: false,
    }
  );

  assert.deepEqual(
    evaluateYouTubeStateTransition({ apiReady: true, playerState: 3, alreadyReady: true }),
    {
      markReady: false,
      scheduleCuedSettleCheck: false,
      isPlaying: true,
      isBuffering: true,
      markEnded: false,
    }
  );
});

test('getYouTubeErrorMessage maps standard error codes to clear Arabic messages', () => {
  assert.match(getYouTubeErrorMessage(100), /غير متاح/);
  assert.match(getYouTubeErrorMessage(150), /تقييد/);
  assert.match(getYouTubeErrorMessage(undefined), /تعذر تحميل الفيديو/);
});
