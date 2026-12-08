import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parseDispatchDetailsWithAiPrimary,
  verifyAiDispatchResponse,
} from './ai-dispatch-parser';

const rawText = `Dispatch Details
Truck Number: T123
Skid Number: SKD123
Driver Name: Test Driver
Customer: Sumal
Date Out: 02/12/2026
Time Out: 9:56Pm`;

const validOutput: {
  data: {
    truckNumber: string | null;
    skidNumber: string | null;
    driverName: string | null;
    customerName: string | null;
    dateOut: string | null;
    timeOut: string | null;
    driverContact: string | null;
  };
} = {
  data: {
    truckNumber: 'T123',
    skidNumber: 'SKD123',
    driverName: 'Test Driver',
    customerName: 'Sumal',
    dateOut: '2026-12-02',
    timeOut: '21:56',
    driverContact: null,
  },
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

test('preserves the dispatch data shape and accepts verified core fields', () => {
  const verification = verifyAiDispatchResponse(validOutput, rawText, {
    receivedAt: new Date('2026-12-02T10:00:00.000Z'),
  });

  assert.equal(verification.success, true);
  if (!verification.success) return;
  assert.deepEqual(verification.result.data, {
    truckNumber: 'T123',
    skidNumber: 'SKD123',
    driverName: 'Test Driver',
    customerName: 'Sumal',
    dateOut: '2026-12-02',
    timeOut: '21:56',
    driverContact: null,
  });
  assert.equal(verification.result.status, 'ok');
});

test('rejects a truck, skid, or customer value absent from the message', () => {
  const hallucinated = structuredClone(validOutput);
  hallucinated.data.customerName = 'Other Customer';

  assert.deepEqual(verifyAiDispatchResponse(hallucinated, rawText), {
    success: false,
  });
});

test('accepts the full AI customer geofence when regex truncates at its label word', () => {
  const message = rawText.replace(
    'Customer: Sumal',
    'Customer: Sumal Customer Zone',
  );
  const output = structuredClone(validOutput);
  output.data.customerName = 'Sumal Customer Zone';

  const verification = verifyAiDispatchResponse(output, message);

  assert.equal(verification.success, true);
  if (!verification.success) return;
  assert.equal(verification.result.data.customerName, 'Sumal Customer Zone');
});

test('rejects core values that conflict with fields recognized by the regex parser', () => {
  const output = structuredClone(validOutput);
  output.data.truckNumber = 'T999';
  output.data.skidNumber = 'SKD456';
  output.data.customerName = 'Other Customer';

  assert.deepEqual(
    verifyAiDispatchResponse(
      output,
      `${rawText}\nReference: T999, SKD456, Other Customer`,
    ),
    { success: false },
  );
});

test('does not make optional-field warnings block the critical dispatch fields', () => {
  const output = structuredClone(validOutput);
  output.data.driverName = null;
  output.data.dateOut = 'not a date';
  output.data.timeOut = 'not a time';

  const verification = verifyAiDispatchResponse(output, rawText);

  assert.equal(verification.success, true);
  if (!verification.success) return;
  assert.equal(verification.result.status, 'ok');
  assert.deepEqual(verification.result.warnings, []);
  assert.equal(verification.result.data.driverName, 'Test Driver');
  assert.equal(verification.result.data.dateOut, null);
  assert.equal(verification.result.data.timeOut, null);
});

test('fails over after rejecting an AI response and preserves provider provenance', async () => {
  const rejected = structuredClone(validOutput);
  rejected.data.skidNumber = 'SKD999';
  const calls: string[] = [];

  const result = await parseDispatchDetailsWithAiPrimary(
    rawText,
    {
      providers: [provider('First'), provider('Second')],
      validateEndpoint: async (url) => new URL(url),
      fetcher: async (input, init) => {
        const request = JSON.parse(String(init?.body)) as {
          max_tokens: number;
          temperature: number;
          response_format: { type: string };
        };
        assert.equal(request.max_tokens, 400);
        assert.equal(request.temperature, 0);
        assert.deepEqual(request.response_format, { type: 'json_object' });
        assert.equal(init?.redirect, 'manual');
        calls.push(new URL(input.toString()).hostname);
        return chatResponse(calls.length === 1 ? rejected : validOutput);
      },
    },
    { receivedAt: new Date('2026-12-02T10:00:00.000Z') },
  );

  assert.equal(calls.length, 2);
  assert.equal(result.provenance.stage, 'ai_verified');
  assert.equal(result.provenance.provider, 'Second');
  assert.equal(result.result.status, 'ok');
});

test('falls back to the existing parser when more than one skid is listed', async () => {
  const multipleSkids = rawText.replace('SKD123', '(SKD123, SKD456)');
  const result = await parseDispatchDetailsWithAiPrimary(
    multipleSkids,
    {
      providers: [provider('First')],
      validateEndpoint: async (url) => new URL(url),
      fetcher: async () => chatResponse(validOutput),
    },
    { receivedAt: new Date('2026-12-02T10:00:00.000Z') },
  );

  assert.equal(result.provenance.stage, 'regex_fallback');
  assert.equal(
    result.provenance.fallbackReason,
    'AI responses failed verification',
  );
  assert.equal(result.result.data.skidNumber, 'SKD123');
  assert.ok(result.result.warnings.includes('multiple_skidNumbers'));
});

test('falls back cleanly with no active AI providers', async () => {
  const result = await parseDispatchDetailsWithAiPrimary(rawText, {
    providers: [],
    validateEndpoint: async (url) => new URL(url),
  });

  assert.equal(result.provenance.stage, 'regex_fallback');
  assert.equal(result.provenance.fallbackReason, 'No active AI configurations');
  assert.equal(result.result.data.truckNumber, 'T123');
});
