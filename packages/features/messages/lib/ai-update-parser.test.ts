import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parseUpdateWithAiPrimary,
  verifyAiUpdateResponse,
} from './ai-update-parser';
import { isUpdate, parseUpdate } from './update-parser';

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
  assert.deepEqual(verification.result.data.PRMS[0].skidinuse, ['2528']);
  assert.deepEqual(verification.result.data.standbyskid, ['2505']);
  assert.deepEqual(verification.result.data.emptyskid, []);
  assert.deepEqual(verification.result.data.availabletrucks, {
    count: null,
    plates: [],
  });
});

test('normalizes zero-based or numeric-string PRMS IDs to source IDs', () => {
  const output = {
    ...validOutput,
    data: {
      ...validOutput.data,
      PRMS: [{ ...validOutput.data.PRMS[0], id: '0' }],
    },
  };
  const verification = verifyAiUpdateResponse(output, rawText);

  assert.equal(verification.success, true);
  if (!verification.success) return;
  assert.equal(verification.result.data.PRMS[0].id, 1);
});

test('normalizes skid count wrappers to exact IDs from the message', () => {
  const output = {
    ...validOutput,
    data: {
      ...validOutput.data,
      standbyskid: '1(5210)',
      emptyskid: 'Nil',
    },
  };
  const message = rawText.replace(
    'Standby Skid: 2505',
    'Standby Skid: 1(5210)',
  );
  const verification = verifyAiUpdateResponse(output, message);

  assert.equal(verification.success, true);
  if (!verification.success) return;
  assert.deepEqual(verification.result.data.standbyskid, ['5210']);
  assert.deepEqual(verification.result.data.emptyskid, []);
});

test('regex parser keeps skid lists and available truck fields consistent', () => {
  const parsed = parseUpdate(
    `${rawText}, Empty Skid: Nil, Available Trucks: 2`,
  );

  assert.deepEqual(parsed.data.PRMS[0].skidinuse, ['2528']);
  assert.deepEqual(parsed.data.standbyskid, ['2505']);
  assert.deepEqual(parsed.data.emptyskid, []);
  assert.deepEqual(parsed.data.availabletrucks, { count: 2, plates: [] });

  const withPlates = parseUpdate(`${rawText}, Available Trucks: T123, T456`);
  assert.deepEqual(withPlates.data.availabletrucks, {
    count: null,
    plates: ['T123', 'T456'],
  });
});

test('recognizes and parses base flow and base volume update labels', () => {
  const message =
    'Running Pressure:::::196.2bar\nBase Volume :::::23478010.00\nBASE  FLOW::::::1517.55\nONLINE SKID::::2507(GASTECH)\nSTANDBY SKID:::::Nil\nEMPTY SKID::::nil';

  assert.equal(isUpdate(message), true);

  const parsed = parseUpdate(message);
  assert.equal(parsed.status, 'ok');
  assert.deepEqual(parsed.data.PRMS[0], {
    id: 1,
    pressure: 196.2,
    flowrate: 1517.55,
    totalflow: 23478010,
    skidinuse: ['2507'],
  });
  assert.deepEqual(parsed.data.standbyskid, []);
  assert.deepEqual(parsed.data.emptyskid, []);
});

test('normalizes Gemini values and recognizes base-flow update labels', () => {
  const message =
    'Running Pressure:::::79.8bar\nBase Volume :::::23364033.00\nBASE  FLOW::::::1217.55\nONLINE SKID::::226(GASTECH)\nSTANDBY SKID::::1(2750)\nEMPTY SKID::::nil';
  const exactAiOutput = JSON.parse(`{
    "data": {
      "PRMS": [
        {
          "id": 1,
          "pressure": 79.8,
          "flowrate": 1217.55,
          "totalflow": 23364033.00,
          "skidinuse": ["226"]
        }
      ],
      "outletpressure": null,
      "standbyskid": ["2750"],
      "emptyskid": [],
      "availabletrucks": {"count": null, "plates": []},
      "reportedAt": null
    },
    "warnings": []
  }`);

  const verified = verifyAiUpdateResponse(exactAiOutput, message);
  const regex = parseUpdate(message);

  assert.equal(verified.success, true);
  if (!verified.success) return;
  assert.deepEqual(verified.result.data.PRMS[0], {
    id: 1,
    pressure: 79.8,
    flowrate: 1217.55,
    totalflow: 23364033,
    skidinuse: ['226'],
  });
  assert.deepEqual(verified.result.data.standbyskid, ['2750']);
  assert.equal(verified.result.status, 'ok');
  assert.deepEqual(regex.data.PRMS[0], {
    id: 1,
    pressure: 79.8,
    flowrate: 1217.55,
    totalflow: 23364033,
    skidinuse: ['226'],
  });
  assert.deepEqual(regex.warnings, []);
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

test('reports schema field paths without exposing rejected AI content', () => {
  const verification = verifyAiUpdateResponse({}, rawText);

  assert.deepEqual(verification, {
    success: false,
    reason: 'AI response did not match the update schema (data, warnings)',
  });
});

test('rejects conflicting pressure values across shared PRMS readings', () => {
  const output = structuredClone(validOutput);
  output.data.PRMS.push({
    ...output.data.PRMS[0],
    id: 2,
    pressure: 41,
  });

  const dualPrmsText = `${rawText
    .replace('Flow Rate:', 'Flow Rate 1:')
    .replace(
      'Total Flow:',
      'Total Flow 1:',
    )}, Flow Rate 2: 300, Total Flow 2: 13000`;

  assert.deepEqual(verifyAiUpdateResponse(output, dualPrmsText), {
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

test('reports a safe verifier reason when every AI response is rejected', async () => {
  const rejectedOutput = structuredClone(validOutput);
  rejectedOutput.data.PRMS[0].skidinuse = '9999';

  const result = await parseUpdateWithAiPrimary(rawText, {
    providers: [provider('First')],
    validateEndpoint: async (url) => new URL(url),
    fetcher: async () => chatResponse(rejectedOutput),
  });

  assert.equal(result.provenance.stage, 'regex_fallback');
  assert.equal(
    result.provenance.fallbackReason,
    'AI responses failed verification: AI response included a skid ID absent from the message',
  );
  assert.equal(JSON.stringify(result).includes('9999'), false);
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
  assert.equal(
    result.provenance.fallbackReason,
    'AI provider request failed (Error: request failed with [REDACTED])',
  );
  assert.equal(result.result.status, 'ok');
  assert.equal(JSON.stringify(result).includes('secret-test-key'), false);
});

test('reports provider HTTP status without exposing the response body', async () => {
  const result = await parseUpdateWithAiPrimary(rawText, {
    providers: [provider('First')],
    validateEndpoint: async (url) => new URL(url),
    fetcher: async () =>
      new Response('sensitive provider response', { status: 400 }),
  });

  assert.equal(result.provenance.stage, 'regex_fallback');
  assert.equal(
    result.provenance.fallbackReason,
    'AI provider returned HTTP 400',
  );
  assert.equal(
    JSON.stringify(result).includes('sensitive provider response'),
    false,
  );
});
