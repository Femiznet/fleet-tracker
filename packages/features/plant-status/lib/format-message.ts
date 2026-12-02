import type {
  PlantFleetSnapshot,
  PlantStatusMetrics,
} from '@fleet/database/schema';

const REPORT_LINE_WIDTH = 60;

function wrapText(
  text: string,
  width = REPORT_LINE_WIDTH,
  firstLineIndent = '',
  continuationIndent = '  ',
): string[] {
  return text.split('\n').flatMap((sourceLine) => {
    if (!sourceLine.trim()) return [''];

    const words = sourceLine.trim().split(/\s+/);
    const lines: string[] = [];
    let line = firstLineIndent;

    for (const word of words) {
      const candidate = line.trim() ? `${line} ${word}` : `${line}${word}`;

      if (line.trim() && candidate.length > width) {
        lines.push(line);
        line = `${continuationIndent}${word}`;
      } else {
        line = candidate;
      }
    }

    if (line.trim()) lines.push(line);
    return lines;
  });
}

function wrapLabeledText(label: string, value: string) {
  const firstLinePrefix = `${label} `;
  return wrapText(value, REPORT_LINE_WIDTH - firstLinePrefix.length).map(
    (line, index) => (index === 0 ? `${firstLinePrefix}${line}` : `  ${line}`),
  );
}

function formatSkidStatus(skidNum: string, state: string, details: string[]) {
  const stateLabel =
    state === 'on_hold'
      ? 'On hold'
      : state.charAt(0).toUpperCase() + state.slice(1);
  const statuses = [stateLabel, ...details].filter(Boolean);
  return `${skidNum} (${statuses.join('; ')})`;
}

function formatWrappedList(values: readonly string[]) {
  const sorted = [...values].sort((first, second) =>
    first.localeCompare(second, undefined, { numeric: true }),
  );
  const lines: string[] = [];
  for (let index = 0; index < sorted.length; index += 3) {
    const group = sorted.slice(index, index + 3).join(', ');
    lines.push(...wrapText(group, REPORT_LINE_WIDTH, '  ', '  '));
  }
  return lines.join('\n');
}

function formatWrappedEntries(values: readonly string[]) {
  const sorted = [...values].sort((first, second) =>
    first.localeCompare(second, undefined, { numeric: true }),
  );
  return sorted
    .flatMap((value) => wrapText(value, REPORT_LINE_WIDTH, '  ', '    '))
    .join('\n');
}

type ReportField = {
  header?: string;
  name: string;
  value: string | number;
};

function reportFields(metrics: PlantStatusMetrics): ReportField[] {
  const storedFields = metrics.extraFields;
  return Array.isArray(storedFields)
    ? [...storedFields]
    : Object.entries(storedFields ?? {})
        .sort(([first], [second]) => first.localeCompare(second))
        .map(([name, value]) => ({ name, value }));
}

function formatReportFields(fields: ReportField[]) {
  const lines: string[] = [];
  let previousHeader: string | undefined;

  for (const field of fields) {
    const header = field.header?.trim().toUpperCase() || undefined;
    if (header !== previousHeader) {
      if (lines.length) lines.push('');
      if (header) lines.push(`\`${header}\``);
      previousHeader = header;
    }

    lines.push(...wrapText(`*${field.name.toUpperCase()}*: ${field.value}`));
  }

  return lines;
}

export function formatPlantStatusMessage(
  officersOnDuty: string,
  metrics: PlantStatusMetrics,
  snapshot: PlantFleetSnapshot,
  notes?: string | null,
): string {
  const compressorLines = Array.from({ length: 10 }, (_, index) => {
    const name = `COMPRESSOR ${index + 1}`;
    const storedState =
      metrics.compressors?.[name] ??
      metrics.compressors?.[`COMP ${index + 1}`] ??
      'OFF';
    const match = /^(ON|OFF)(?:\s*(?:\((.*)\)|(.+)))?$/i.exec(
      storedState.trim(),
    );
    const state = match?.[1]?.toUpperCase() ?? storedState.trim().toUpperCase();
    const note = (match?.[2] ?? match?.[3] ?? '')
      .trim()
      .replace(/^\(|\)$/g, '');
    const number = String(index + 1).padStart(2, ' ');
    return wrapLabeledText(
      `*COMPRESSOR ${number}:*`,
      `${state}${note ? ` (${note})` : ''}`,
    );
  })
    .flat()
    .join('\n');

  const extraLines = formatReportFields(reportFields(metrics));

  return [
    '`PLANT STATUS`',
    '',
    `*INLET PRESSURE*: ${metrics.inletPressureBar ?? '-'} bar`,
    '',
    '',
    `\`SKIDS LOADING AT\` ${metrics.loadingPressureBar ?? 190} BAR`,
    '',
    '*[Customer Skid]*:',
    formatWrappedList(snapshot.skidsLoading.customer),
    '',
    '*[Gastech Skid]*:',
    formatWrappedList(snapshot.skidsLoading.gastech),
    '',
    '*[On Hold]*:',
    formatWrappedList(snapshot.skidsOnHold),
    '',
    '',
    '`SKIDS LOADED`',
    '',
    '*[Customer Skid]*:',
    formatWrappedList(snapshot.skidsLoaded.customer),
    '',
    '*[Gastech Skid]*:',
    formatWrappedList(snapshot.skidsLoaded.gastech),
    '',
    '',
    '`SKIDS EMPTY`',
    '',
    '*[Customer Skid]*:',
    formatWrappedList(snapshot.skidsEmpty.customer),
    '',
    '*[Gastech skid]*:',
    formatWrappedList(snapshot.skidsEmpty.gastech),
    '',
    '',
    '`NEW LOADED SKIDS`',
    formatWrappedList(snapshot.newLoadedSkids),
    '',
    '',
    '`TRUCKS ON GROUND`',
    formatWrappedList(snapshot.trucksOnGround),
    '',
    '',
    '`STANDBY TRUCKS (NO DRIVERS)`',
    formatWrappedList(snapshot.standbyTrucks),
    '',
    '',
    '`TRUCKS IN TRANSIT`',
    formatWrappedEntries(
      snapshot.trucksInTransit.map(
        (truck) => `${truck.truckNum} (${truck.customer})`,
      ),
    ),
    '',
    '`RETURNING TRUCKS`',
    formatWrappedEntries(
      snapshot.returningTrucks.map((truck) =>
        truck.returningFrom
          ? `${truck.truckNum} (${truck.returningFrom})`
          : truck.truckNum,
      ),
    ),
    '',
    '',
    '`MAINTENANCE`',
    '',
    '*[SKIDS]*:',
    formatWrappedEntries(
      snapshot.maintenance.skids.map((skid) =>
        formatSkidStatus(skid.skidNum, skid.state, [
          ...(skid.isForWashing ? ['Washing'] : []),
          ...(skid.isNew ? ['New'] : []),
          ...(skid.maintenanceNote ? [`(${skid.maintenanceNote})`] : []),
        ]),
      ),
    ),
    '',
    '*[TRUCKS]*:',
    formatWrappedEntries(
      snapshot.maintenance.trucks.map(
        (truck) =>
          `${truck.truckNum}${truck.maintenanceNote ? ` (${truck.maintenanceNote})` : ''}`,
      ),
    ),
    '',
    '',
    '`SKIDS FOR WASHING`',
    formatWrappedList(
      snapshot.skidsForWashing.map((skid) =>
        formatSkidStatus(skid.skidNum, skid.state, [
          ...(skid.isInMaintenance
            ? [
                `Maintenance${skid.maintenanceNote ? `: ${skid.maintenanceNote}` : ''}`,
              ]
            : []),
        ]),
      ),
    ),
    '',

    ...(notes?.trim() ? ['', '`NOTES`', ...wrapText(notes.trim())] : []),
    '',

    '*WORKING COMPRESSORS*',
    '',
    compressorLines,
    '',
    '',
    '*LOGISTICS OFFICER ON DUTY*:',
    `\`${officersOnDuty.toUpperCase()}\``,
    ...(extraLines.length ? ['', ...extraLines] : []),
  ]
    .join('\n')
    .trim();
}
