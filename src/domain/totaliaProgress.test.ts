import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildModelFallbackChain,
  classifyClientFetchError,
  computeMonotonicProgress,
  computeOverallUploadPercent,
  parseNdjsonChunk,
} from './totaliaProgress.ts';

test('computeMonotonicProgress never moves backward and clamps to 0..100', () => {
  assert.equal(computeMonotonicProgress(0, 15), 15);
  assert.equal(computeMonotonicProgress(45, 30), 45);
  assert.equal(computeMonotonicProgress(80, 120), 100);
  assert.equal(computeMonotonicProgress(-5, 12.4), 12);
});

test('computeOverallUploadPercent weights progress by file size', () => {
  const pct = computeOverallUploadPercent([
    { sizeBytes: 1000, loadedBytes: 1000, status: 'ready' },
    { sizeBytes: 1000, loadedBytes: 500, status: 'uploading' },
  ]);
  assert.equal(pct, 75);
  assert.equal(computeOverallUploadPercent([]), 0);
});

test('parseNdjsonChunk handles fragmented multi-packet JSON lines', () => {
  const chunk1 =
    '{"type":"progress","phase":"extracting","percent":25,"label":"Extrayendo"}\n{"type":"heart';
  const step1 = parseNdjsonChunk('', chunk1);
  assert.equal(step1.events.length, 1);
  assert.equal(step1.events[0].type, 'progress');
  assert.equal(step1.remainder, '{"type":"heart');

  const chunk2 = 'beat","elapsedMs":2500,"percent":55}\n';
  const step2 = parseNdjsonChunk(step1.remainder, chunk2);
  assert.equal(step2.events.length, 1);
  assert.equal(step2.events[0].type, 'heartbeat');
  assert.equal(step2.remainder, '');
});

test('buildModelFallbackChain switches to high-availability fallback on attempt 2', () => {
  const plan = buildModelFallbackChain({ maxRetries: 3 });
  assert.equal(plan.length, 4);
  assert.equal(plan[0].model, 'gemini-4-hydrogen');
  assert.equal(plan[0].thinkingLevel, 'medium');
  assert.equal(plan[1].model, 'gemini-3.5-flash-lite');
  assert.equal(plan[2].model, 'gemini-4-hydrogen');
  assert.equal(plan[2].thinkingLevel, 'low');
  assert.equal(plan[3].model, 'gemini-3.5-flash-lite');
});

test('classifyClientFetchError converts raw Failed to fetch into transient Spanish guidance', () => {
  const classified = classifyClientFetchError(new TypeError('Failed to fetch'));
  assert.equal(classified.isAborted, false);
  assert.equal(classified.isTransientNetwork, true);
  assert.ok(!classified.friendlyMessage.includes('Failed to fetch'));
  assert.match(classified.friendlyMessage, /conexión/i);

  const aborted = classifyClientFetchError(new DOMException('Aborted', 'AbortError'));
  assert.equal(aborted.isAborted, true);
  assert.equal(aborted.isTransientNetwork, false);
});
