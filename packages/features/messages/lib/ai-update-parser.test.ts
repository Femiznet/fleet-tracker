import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parseUpdateWithAiPrimary,
  verifyAiUpdateResponse,
} from './ai-update-parser';

const rawText =
  'Pressure: 40 bar, Flow Rate: 500 scm/h, Total Flow: 12000, Skid in use: 2528, Standby Skid: 2505';
const noWarnings: string[] = [];

const validOutput = {
  data: {
    PRMS: [
      {
        id: 1,
        pressure: 40,
        flowrate: 500,
        totalflow: 12000,
        skidinuse: '2528',
      },
    ],
    outletpressure: null,
    standbyskid: '2505',
    emptyskid: null,
    availabletrucks: null,
    reportedAt: null,
  },
  warnings: noWarnings,
};

function provider(providerName: string) {
  return {
    provider: providerName,
    model: 'test-model',
    endpointUrl: `https://${providerName.toLowerCase()}.example.com/v1/chat/completions`,
    apiKey: 'secret-test-key',
  };
}

function chatResponse(output: unknown) {
  return new Response(
    JSON.stringify({
      choices: [{ message: { content: JSON.stringify(output) } }],
    }),
    { status: 200 },
  );
}

test('verifies exact update shape and leaves clean parses without warnings', () => {
  const verification = verifyAiUpdateResponse(validOutput, rawText);

  assert.equal(verification.success, true);
  if (!verification.success) return;
  assert.equal(verification.result.status, 'ok');
  assert.deepEqual(verification.result.warnings, []);
});

test('rejects skid IDs that are only a numeric substring', () => {
  const output = structuredClone(validOutput);
  output.data.PRMS[0].skidinuse = '2528';

  const verification = verifyAiUpdateResponse(
    output,
    rawText.replace('2528,', '25280,'),
  );

  assert.deepEqual(verification, {
    success: false,
    reason: 'AI response included a skid ID absent from the message',
  });
});

test('rejects values outside the existing parser bounds', () => {
  const output = structuredClone(validOutput);
  output.data.PRMS[0].flowrate = 5001;

  const verification = verifyAiUpdateResponse(output, rawText);

  assert.deepEqual(verification, {
    success: false,
    reason: 'AI response contained an out-of-range value',
  });
});

test('rejects conflicting pressure values across shared PRMS readings', () => {
  const output = structuredClone(validOutput);
  output.data.PRMS.push({
    ...output.data.PRMS[0],
    id: 2,
    pressure: 41,
  });

  assert.deepEqual(verifyAiUpdateResponse(output, rawText), {
    success: false,
    reason: 'AI response contained inconsistent shared pressure',
  });
});

test('preserves AI warnings as review warnings', () => {
  const output = structuredClone(validOutput);
  output.warnings.push('ambiguous_flowrate');

  const verification = verifyAiUpdateResponse(output, rawText);

  assert.equal(verification.success, true);
  if (!verification.success) return;
  assert.equal(verification.result.status, 'needs_review');
  assert.deepEqual(verification.result.warnings, ['ambiguous_flowrate']);
});

test('preserves deterministic warnings for ambiguous source values', () => {
  const ambiguousText =
    'Pressure: 40 bar, Flow Rate 1: 0 100Scm/h, Total Flow 1: 12000, Skid in use: 2528, Standby Skid: 2505';
  const verification = verifyAiUpdateResponse(validOutput, ambiguousText);

  assert.equal(verification.success, true);
  if (!verification.success) return;
  assert.equal(verification.result.status, 'needs_review');
  assert.deepEqual(verification.result.warnings, ['ambiguous_flowrate_prms1']);
});

test('fails over after a verifier rejection and keeps provenance out of warnings', async () => {
  const rejectedOutput = structuredClone(validOutput);
  rejectedOutput.data.PRMS[0].skidinuse = '9999';
  const calls: string[] = [];

  const result = await parseUpdateWithAiPrimary(rawText, {
    providers: [provider('First'), provider('Second')],
    validateEndpoint: async (url) => new URL(url),
    fetcher: async (input) => {
      const url = new URL(input.toString());
      calls.push(url.hostname);
      return calls.length === 1
        ? chatResponse(rejectedOutput)
        : chatResponse(validOutput);
    },
  });

  assert.equal(calls.length, 2);
  assert.equal(result.provenance.stage, 'ai_verified');
  assert.equal(result.provenance.provider, 'Second');
  assert.equal(result.result.status, 'ok');
  assert.deepEqual(result.result.warnings, []);
});

test('uses the regex parser unchanged when there are no active providers', async () => {
  const result = await parseUpdateWithAiPrimary(rawText, {
    providers: [],
    validateEndpoint: async (url) => new URL(url),
  });

  assert.deepEqual(result, {
    result: (await import('./update-parser')).parseUpdate(rawText),
    provenance: {
      stage: 'regex_fallback',
      fallbackReason: 'No active AI configurations',
    },
  });
});

test('falls back after provider failures without exposing provider errors', async () => {
  const result = await parseUpdateWithAiPrimary(rawText, {
    providers: [provider('First')],
    validateEndpoint: async (url) => new URL(url),
    fetcher: async () => {
      throw new Error('request failed with secret-test-key');
    },
  });

  assert.equal(result.provenance.stage, 'regex_fallback');
  assert.equal(result.provenance.fallbackReason, 'All AI providers failed');
  assert.equal(result.result.status, 'ok');
  assert.equal(JSON.stringify(result).includes('secret-test-key'), false);
});
