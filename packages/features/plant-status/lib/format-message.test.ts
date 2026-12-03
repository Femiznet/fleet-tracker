import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  PlantFleetSnapshot,
  PlantStatusMetrics,
} from '@fleet/database/schema';
import { plantStatusMetricsSchema } from '@fleet/database/schema';
import { formatPlantStatusMessage } from './format-message';

const emptySnapshot: PlantFleetSnapshot = {
  skidsLoading: { customer: [], gastech: [] },
  skidsOnHold: [],
  skidsLoaded: { customer: [], gastech: [] },
  skidsEmpty: { customer: [], gastech: [] },
  newLoadedSkids: [],
  skidsForWashing: [],
  trucksOnGround: [],
  standbyTrucks: [],
  trucksInTransit: [],
  returningTrucks: [],
  maintenance: { skids: [], trucks: [] },
};

function format(
  metrics: PlantStatusMetrics,
  snapshot = emptySnapshot,
  notes?: string | null,
) {
  return formatPlantStatusMessage('Emmanuel', metrics, snapshot, notes);
}

test('sorts and wraps lists and formats aligned compressor labels with notes', () => {
  const snapshot = {
    ...emptySnapshot,
    skidsLoaded: {
      customer: [],
      gastech: ['0004', '0002', '0003', '0001'],
    },
    trucksOnGround: [
      'SLUG-00000001',
      'SLUG-00000002',
      'SLUG-00000003',
      'SLUG-00000004',
    ],
  };
  const message = format(
    { compressors: { 'COMPRESSOR 1': 'ON (NGV)' } },
    snapshot,
  );

  assert.ok(message.includes('  0001, 0002, 0003\n  0004'));
  assert.ok(
    message.includes(
      '  SLUG-00000001, SLUG-00000002, SLUG-00000003\n  SLUG-00000004',
    ),
  );
  assert.ok(message.includes('*COMPRESSOR  1:* ON (NGV)'));
  assert.ok(message.includes('*COMPRESSOR 10:* OFF'));
  assert.ok(!message.includes('"COMPRESSOR 1"'));
});

test('wraps long list items, report fields, compressor notes, and free-text notes', () => {
  const snapshot: PlantFleetSnapshot = {
    ...emptySnapshot,
    trucksInTransit: [
      {
        movementId: '00000000-0000-0000-0000-000000000001',
        truckNum: 'T-12345',
        slugNum: 'S-12345',
        customer:
          'A very long customer name that should wrap across multiple lines cleanly',
      },
      {
        movementId: '00000000-0000-0000-0000-000000000002',
        truckNum: 'T-99999',
        slugNum: 'S-99999',
        customer: 'CUSTOMER TWO',
      },
    ],
    returningTrucks: [
      {
        movementId: '00000000-0000-0000-0000-000000000003',
        truckNum: 'T-88888',
        slugNum: 'S-88888',
        returningFrom: 'RETURN CUSTOMER',
      },
      {
        movementId: '00000000-0000-0000-0000-000000000005',
        truckNum: 'T-99999',
        slugNum: 'S-99999',
        returningFrom: 'SECOND RETURN CUSTOMER',
      },
    ],
  };
  const message = format(
    {
      compressors: {
        'COMPRESSOR 1':
          'ON (A detailed compressor note that should wrap cleanly across multiple lines)',
      },
      extraFields: [
        {
          name: 'Long field name',
          value:
            'A long custom report value that should wrap cleanly at word boundaries without breaking words',
        },
      ],
    },
    snapshot,
    'This is a longer free-text note that should wrap at spaces and remain easy to read on a phone.',
  );

  const transitLines = message
    .split('`TRUCKS IN TRANSIT`\n')[1]
    .split('\n\n')[0]
    .split('\n');
  assert.ok(transitLines.length > 1);
  assert.ok(transitLines.every((line) => line.length <= 60));
  assert.ok(transitLines.join(' ').includes('multiple lines cleanly)'));
  assert.equal(
    transitLines.filter((line) => line.startsWith('  S-')).length,
    2,
  );
  assert.ok(transitLines.some((line) => line.startsWith('  S-99999')));

  const returningLines = message
    .split('`RETURNING TRUCKS`\n')[1]
    .split('\n\n')[0]
    .split('\n');
  assert.deepEqual(returningLines, [
    '  S-88888 (RETURN CUSTOMER)',
    '  S-99999 (SECOND RETURN CUSTOMER)',
  ]);

  const fieldLine = message.split('*LONG FIELD NAME*: ')[1].split('\n\n')[0];
  assert.ok(fieldLine.includes('\n  '));
  assert.ok(fieldLine.replace(/\s+/g, ' ').includes('without breaking words'));

  const compressorBlock = message
    .split('*WORKING COMPRESSORS*\n')[1]
    .split('\n\n*LOGISTICS OFFICER')[0];
  assert.ok(compressorBlock.includes('*COMPRESSOR  1:* ON ('));
  assert.ok(compressorBlock.includes('\n  '));

  const notesBlock = message.split('`NOTES`\n')[1].split('\n\n')[0];
  assert.ok(notesBlock.includes('\n  '));
  assert.ok(
    notesBlock.replace(/\s+/g, ' ').includes('easy to read on a phone.'),
  );
});

test('omits an unset origin from returning truck lines', () => {
  const snapshot: PlantFleetSnapshot = {
    ...emptySnapshot,
    returningTrucks: [
      {
        movementId: '00000000-0000-0000-0000-000000000004',
        truckNum: 'T-77777',
        slugNum: 'S-77777',
        returningFrom: null,
      },
    ],
  };
  const message = format({}, snapshot);
  const returningLines = message
    .split('`RETURNING TRUCKS`\n')[1]
    .split('\n\n')[0]
    .split('\n');

  assert.deepEqual(returningLines, ['  S-77777']);
  assert.ok(!returningLines.some((line) => /unknown/i.test(line)));
});

test('separates transit, returning, and maintenance entries by line', () => {
  const snapshot: PlantFleetSnapshot = {
    ...emptySnapshot,
    trucksInTransit: [
      {
        movementId: '00000000-0000-0000-0000-000000000006',
        truckNum: 'T-100',
        slugNum: 'S-100',
        customer:
          'A long customer description that wraps but stays with this truck',
      },
      {
        movementId: '00000000-0000-0000-0000-000000000007',
        truckNum: 'T-200',
        slugNum: 'S-200',
        customer: 'ANOTHER CUSTOMER',
      },
    ],
    returningTrucks: [
      {
        movementId: '00000000-0000-0000-0000-000000000008',
        truckNum: 'T-300',
        slugNum: 'S-300',
        returningFrom: 'CUSTOMER ONE',
      },
      {
        movementId: '00000000-0000-0000-0000-000000000009',
        truckNum: 'T-400',
        slugNum: 'S-400',
        returningFrom: 'CUSTOMER TWO',
      },
    ],
    maintenance: {
      skids: [
        {
          skidNum: 'S-100',
          state: 'loaded',
          isForWashing: false,
          isNew: false,
          maintenanceNote:
            'A long skid maintenance description that should wrap without joining another skid',
        },
        {
          skidNum: 'S-200',
          state: 'empty',
          isForWashing: false,
          isNew: false,
          maintenanceNote: null,
        },
      ],
      trucks: [
        {
          truckNum: 'T-500',
          slugNum: 'S-500',
          maintenanceNote: 'long repair note',
        },
        { truckNum: 'T-600', slugNum: 'S-600', maintenanceNote: null },
      ],
    },
  };
  const message = format({}, snapshot);
  const sectionLines = (section: string) =>
    message.split(section)[1].split('\n\n')[0].split('\n');

  const transitLines = sectionLines('`TRUCKS IN TRANSIT`\n');
  assert.equal(transitLines.filter((line) => /^  S-/.test(line)).length, 2);
  assert.ok(transitLines.some((line) => line.startsWith('    ')));
  assert.deepEqual(sectionLines('`RETURNING TRUCKS`\n'), [
    '  S-300 (CUSTOMER ONE)',
    '  S-400 (CUSTOMER TWO)',
  ]);
  const maintenanceSkidLines = sectionLines('*[SKIDS]*:\n');
  assert.equal(
    maintenanceSkidLines.filter((line) => /^  S-/.test(line)).length,
    2,
  );
  assert.ok(
    maintenanceSkidLines.some((line) =>
      line.startsWith('  S-100 (Loaded; (A long skid maintenance'),
    ),
  );
  assert.ok(
    maintenanceSkidLines.some((line) => line.startsWith('  S-200 (Empty)')),
  );
  assert.deepEqual(sectionLines('*[TRUCKS]*:\n'), [
    '  S-500 (long repair note)',
    '  S-600',
  ]);
});

test('does not repeat statuses already named by their report section', () => {
  const snapshot: PlantFleetSnapshot = {
    ...emptySnapshot,
    skidsOnHold: ['0000', '0001'],
    skidsEmpty: {
      customer: ['Yhh(21)', 'Olak(2104)'],
      gastech: [],
    },
    newLoadedSkids: ['0003'],
    maintenance: {
      skids: [
        {
          skidNum: '0005',
          state: 'loaded',
          isForWashing: false,
          isNew: false,
          maintenanceNote: 'inspection',
        },
        {
          skidNum: '0008',
          state: 'empty',
          isForWashing: false,
          isNew: false,
          maintenanceNote: null,
        },
      ],
      trucks: [
        { truckNum: 'T-100', slugNum: 'S-100', maintenanceNote: 'brakes' },
        { truckNum: 'T-200', slugNum: 'S-200', maintenanceNote: 'engine' },
      ],
    },
    skidsForWashing: [
      {
        skidNum: '0006',
        state: 'empty',
        isInMaintenance: false,
        maintenanceNote: null,
      },
      {
        skidNum: '0007',
        state: 'loaded',
        isInMaintenance: true,
        maintenanceNote: 'inspection',
      },
    ],
  };
  const message = format({}, snapshot);

  assert.ok(message.includes('*[On Hold]*:\n  0000, 0001'));
  assert.ok(message.includes('*[Customer Skid]*:\n  Olak(2104), Yhh(21)'));
  assert.ok(message.includes('`NEW LOADED SKIDS`\n  0003'));
  assert.ok(
    message.includes(
      '*[SKIDS]*:\n  0005 (Loaded; (inspection))\n  0008 (Empty)',
    ),
  );
  assert.ok(!message.includes('0005 (Loaded; Maintenance)'));
  assert.ok(
    message.includes('*[TRUCKS]*:\n  S-100 (brakes)\n  S-200 (engine)'),
  );
  assert.ok(!message.includes('T-100 (Maintenance'));
  assert.ok(
    message.includes(
      '`SKIDS FOR WASHING`\n  0006 (Empty), 0007 (Loaded; Maintenance: inspection)',
    ),
  );
  assert.ok(!message.includes('0006 (Empty; Washing)'));
});

test('groups custom report rows under optional headers without calculating totals', () => {
  const message = format({
    extraFields: [
      { header: 'LANDING GEAR BOX', name: 'Loading Bay', value: 3 },
      { header: 'LANDING GEAR BOX', name: 'Washing Bay', value: 5 },
      {
        header: 'LANDING GEAR BOX',
        name: 'Total landing gearbox',
        value: '8 + (1 C)',
      },
      { name: 'Total new chassis in plant', value: 12 },
    ],
  });

  assert.ok(
    message.includes(
      '`LANDING GEAR BOX`\n*LOADING BAY*: 3\n*WASHING BAY*: 5\n*TOTAL LANDING GEARBOX*: 8 + (1 C)',
    ),
  );
  assert.ok(message.includes('*TOTAL NEW CHASSIS IN PLANT*: 12'));
  assert.ok(
    message.indexOf('*LOGISTICS OFFICER ON DUTY*:') <
      message.indexOf('`LANDING GEAR BOX`'),
  );
  assert.ok(
    message.indexOf('`LANDING GEAR BOX`') <
      message.indexOf('*TOTAL NEW CHASSIS IN PLANT*:'),
  );
  assert.ok(!message.includes('Grand total ='));
});

test('rejects removed fixed gearbox and chassis metrics from the Zod schema', () => {
  const result = plantStatusMetricsSchema.safeParse({
    landingGearBox: {
      loadingAndWashingBay: 21,
      workshop: 51,
      wooden: 2,
    },
    newChassisInPlant: 12,
  });

  assert.equal(result.success, false);
  assert.equal(
    plantStatusMetricsSchema.safeParse({
      extraFields: [
        { header: 'Plant additions', name: 'New chassis', value: 12 },
      ],
    }).success,
    true,
  );
});

test('keeps the fixed report headings in the requested order', () => {
  const message = format({});
  const headings = [
    '`PLANT STATUS`',
    '*INLET PRESSURE*:',
    '`SKIDS LOADING AT`',
    '*[Customer Skid]*:',
    '*[Gastech Skid]*:',
    '*[On Hold]*:',
    '`SKIDS LOADED`',
    '`SKIDS EMPTY`',
    '`NEW LOADED SKIDS`',
    '`TRUCKS ON GROUND`',
    '`STANDBY TRUCKS (NO DRIVERS)`',
    '`TRUCKS IN TRANSIT`',
    '`RETURNING TRUCKS`',
    '`MAINTENANCE`',
    '*[SKIDS]*:',
    '*[TRUCKS]*:',
    '`SKIDS FOR WASHING`',
    '*WORKING COMPRESSORS*',
    '*LOGISTICS OFFICER ON DUTY*:',
  ];

  let previousIndex = -1;
  for (const heading of headings) {
    const index = message.indexOf(heading);
    assert.ok(index > previousIndex, `${heading} should be in report order`);
    previousIndex = index;
  }
});
