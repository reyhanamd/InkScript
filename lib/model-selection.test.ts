import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFallbackModelChain,
  createThinkTagStreamFilter,
  isChatCapableModelId,
  isModelRetiredOrMissingError,
  stripThinkingTags,
} from './model-selection';

test('isChatCapableModelId filters out embeddings, guards, and clip models', () => {
  assert.equal(isChatCapableModelId('nvidia/nemotron-3.5-lightning-30b-a3b'), true);
  assert.equal(isChatCapableModelId('mistralai/mistral-large-4-1t-a52b'), true);
  assert.equal(isChatCapableModelId('nvidia/embed-qa-4'), false);
  assert.equal(isChatCapableModelId('nvidia/nemotron-3.5-content-safety'), false);
  assert.equal(isChatCapableModelId('nvidia/nvclip'), false);
});

test('buildFallbackModelChain skips retired or unhealthy models and picks active ranked models', () => {
  const liveCatalog = [
    'nvidia/embed-qa-4',
    'nvidia/nemotron-3.5-bolt-e4b',
    'nvidia/nemotron-3-ultra-550b-a55b',
    'mistralai/mistral-large-4-1t-a52b',
  ];

  // Old retired model requested -> automatically replaced by top active chat model
  const chain = buildFallbackModelChain(liveCatalog, 'meta/llama-3.3-70b-instruct');
  assert.equal(chain[0], 'nvidia/nemotron-3.5-bolt-e4b');
  assert.ok(!chain.includes('meta/llama-3.3-70b-instruct'));
  assert.ok(!chain.includes('nvidia/embed-qa-4'));

  // Active preferred model stays first, followed by remaining live fallbacks
  const customChain = buildFallbackModelChain(liveCatalog, 'nvidia/nemotron-3-ultra-550b-a55b');
  assert.equal(customChain[0], 'nvidia/nemotron-3-ultra-550b-a55b');
  assert.equal(customChain[1], 'nvidia/nemotron-3.5-bolt-e4b');

  // Cooled-down unhealthy models are skipped automatically
  const unhealthy = new Set(['nvidia/nemotron-3.5-bolt-e4b']);
  const healthyChain = buildFallbackModelChain(liveCatalog, 'nvidia/nemotron-3.5-bolt-e4b', unhealthy);
  assert.equal(healthyChain[0], 'nvidia/nemotron-3-ultra-550b-a55b');
  assert.ok(!healthyChain.includes('nvidia/nemotron-3.5-bolt-e4b'));
});

test('isModelRetiredOrMissingError detects 410 Gone, 404, and EOL messages', () => {
  assert.equal(isModelRetiredOrMissingError(410, 'reached its end of life'), true);
  assert.equal(isModelRetiredOrMissingError(404, 'Not Found'), true);
  assert.equal(
    isModelRetiredOrMissingError(400, 'This model is deprecated and no longer available'),
    true
  );
  assert.equal(isModelRetiredOrMissingError(401, 'Invalid API key'), false);
});

test('stripThinkingTags removes reasoning blocks cleanly', () => {
  const raw = '<think>internal reasoning</think>\nFinal clean answer.';
  assert.equal(stripThinkingTags(raw), 'Final clean answer.');
});

test('createThinkTagStreamFilter suppresses split think tags across chunks', () => {
  const filter = createThinkTagStreamFilter();
  const pieces = [
    '<thi',
    'nk>draft thought',
    ' still thinking</thi',
    'nk>\n\nHello ',
    'world!',
  ];
  let result = '';
  for (const p of pieces) {
    result += filter.push(p);
  }
  result += filter.flush();
  assert.equal(result, 'Hello world!');
});
