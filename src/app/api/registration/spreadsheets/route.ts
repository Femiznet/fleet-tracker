import ExcelJS, { type Cell, type Row, type Worksheet } from 'exceljs';
import { Readable } from 'node:stream';
import { asc, eq, isNull } from 'drizzle-orm';
import { db } from '@fleet/database';
import {
  driverRosterAssignments,
  drivers,
  motormates,
  trucks,
} from '@fleet/database/schema';
import { authenticatedApiError } from '@/lib/supabase/auth';
import { logApplicationFailure } from '@/lib/logging/action-error-logging';
import {
  changeDriverRosterAssignment,
  AssignmentError,
} from '@/lib/cng-operations';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_IMPORT_ROWS = 5000;

type Kind = 'drivers' | 'motormates' | 'assignments';
type Operation = 'export' | 'template';
type Format = 'xlsx' | 'csv';

function isKind(value: string | null): value is Kind {
  return (
    value === 'drivers' || value === 'motormates' || value === 'assignments'
  );
}

function isFormat(value: string | null): value is Format {
  return value === 'xlsx' || value === 'csv';
}

function isOperation(value: string | null): value is Operation {
  return value === 'export' || value === 'template';
}

function headersFor(kind: Kind): string[] {
  if (kind === 'drivers') return ['Name', 'Phone'];
  if (kind === 'motormates') return ['Name', 'Phone'];
  return ['Truck', 'Driver', 'Motormate'];
}

function protectCsvFormula(value: unknown): string | number | boolean | null {
  if (typeof value === 'string' && /^[\t\r\n ]*[=+\-@]/.test(value))
    return `'${value}`;
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  )
    return value;
  return String(value);
}

function getCellText(cell: Cell): string {
  const value = cell.value;
  if (value === null || value === undefined) return '';
  if (typeof value === 'object' && 'result' in value)
    return String(value.result ?? '').trim();
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  )
    return String(value).trim();
  if (value instanceof Date) return value.toISOString();
  return cell.text.trim();
}

async function readWorksheet(file: File): Promise<Worksheet> {
  const buffer = Buffer.from(await file.arrayBuffer());
  const workbook = new ExcelJS.Workbook();
  const name = file.name.toLowerCase();

  if (name.endsWith('.csv')) return workbook.csv.read(Readable.from([buffer]));
  if (name.endsWith('.xlsx')) {
    await workbook.xlsx.read(Readable.from([buffer]));
    const worksheet = workbook.worksheets[0];
    if (worksheet) return worksheet;
  }
  throw new Error('Choose an .xlsx or .csv spreadsheet file.');
}

async function createBuffer(
  format: Format,
  kind: Kind,
  rows: (string | number | boolean | null)[][],
): Promise<ArrayBuffer> {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet(kind);
  worksheet.addRow(headersFor(kind));
  worksheet.getRow(1).font = { bold: true };
  worksheet.views = [{ state: 'frozen', ySplit: 1 }];
  for (let index = 0; index < headersFor(kind).length; index += 1) {
    worksheet.getColumn(index + 1).width = 24;
  }
  if (rows.length > 0) worksheet.addRows(rows);
  if (format === 'csv')
    return workbook.csv.writeBuffer({ formatterOptions: { writeBOM: true } });
  return workbook.xlsx.writeBuffer();
}

async function exportRows(kind: Kind) {
  if (kind === 'drivers') {
    const rows = await db
      .select({ name: drivers.name, phone: drivers.phone })
      .from(drivers)
      .orderBy(asc(drivers.name));
    return rows.map((row) => [row.name, row.phone]);
  }
  if (kind === 'motormates') {
    const rows = await db
      .select({ name: motormates.name, phone: motormates.phone })
      .from(motormates)
      .orderBy(asc(motormates.name));
    return rows.map((row) => [row.name, row.phone]);
  }

  const rows = await db
    .select({
      driverName: drivers.name,
      truckNum: trucks.truckNum,
      motormateName: motormates.name,
    })
    .from(driverRosterAssignments)
    .innerJoin(drivers, eq(driverRosterAssignments.driverId, drivers.id))
    .leftJoin(trucks, eq(driverRosterAssignments.truckId, trucks.id))
    .leftJoin(
      motormates,
      eq(driverRosterAssignments.motormateId, motormates.id),
    )
    .where(isNull(driverRosterAssignments.endedAt))
    .orderBy(asc(drivers.name));

  return rows.map((row) => [row.truckNum, row.driverName, row.motormateName]);
}

function normalizeHeader(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function getHeaderIndexes(worksheet: Worksheet, kind: Kind) {
  const expected = headersFor(kind).map(normalizeHeader);
  const headerRow = worksheet.getRow(1);
  const indexes = new Map<string, number>();

  for (let column = 1; column <= headerRow.cellCount; column += 1) {
    const header = normalizeHeader(getCellText(headerRow.getCell(column)));
    const position = expected.indexOf(header);
    if (position >= 0) indexes.set(expected[position], column);
  }

  const missing = expected.filter((header) => !indexes.has(header));
  return { indexes, missing };
}

export async function GET(request: Request) {
  const authError = await authenticatedApiError();
  if (authError) return authError;

  const searchParams = new URL(request.url).searchParams;
  const kindValue = searchParams.get('kind');
  const operationValue = searchParams.get('operation') ?? 'template';
  const formatValue = searchParams.get('format') ?? 'xlsx';
  if (!isKind(kindValue))
    return Response.json(
      { error: 'Choose drivers, motormates, or assignments.' },
      { status: 400 },
    );
  if (!isOperation(operationValue))
    return Response.json(
      { error: 'Choose export or template.' },
      { status: 400 },
    );
  if (!isFormat(formatValue))
    return Response.json({ error: 'Choose xlsx or csv.' }, { status: 400 });

  try {
    const rows = operationValue === 'export' ? await exportRows(kindValue) : [];
    const protectedRows =
      formatValue === 'csv'
        ? rows.map((row) => row.map((value) => protectCsvFormula(value)))
        : rows;
    const buffer = await createBuffer(formatValue, kindValue, protectedRows);
    const contentType =
      formatValue === 'xlsx'
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : 'text/csv; charset=utf-8';

    return new Response(buffer, {
      headers: {
        'Cache-Control': 'no-store',
        'Content-Disposition': `attachment; filename="${kindValue}-${operationValue}.${formatValue}"`,
        'Content-Type': contentType,
      },
    });
  } catch (error) {
    logApplicationFailure(`Registration ${operationValue}`, error);
    return Response.json(
      { error: `Failed to ${operationValue} registration spreadsheet.` },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const authError = await authenticatedApiError();
  if (authError) return authError;

  const contentLength = Number(request.headers.get('content-length'));
  if (
    Number.isFinite(contentLength) &&
    contentLength > MAX_FILE_BYTES + 1024 * 1024
  ) {
    return Response.json(
      { error: 'The upload exceeds the 10 MB file size limit.' },
      { status: 413 },
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return Response.json(
      { error: 'Upload a spreadsheet file using the import form.' },
      { status: 400 },
    );
  }

  const kindValue = formData.get('kind')?.toString() ?? '';
  if (!isKind(kindValue))
    return Response.json(
      { error: 'Choose drivers, motormates, or assignments.' },
      { status: 400 },
    );

  const file = formData.get('file');
  if (!(file instanceof File))
    return Response.json(
      { error: 'Choose a spreadsheet file.' },
      { status: 400 },
    );
  if (file.size > MAX_FILE_BYTES)
    return Response.json(
      { error: 'The upload exceeds the 10 MB file size limit.' },
      { status: 413 },
    );

  let worksheet: Worksheet;
  try {
    worksheet = await readWorksheet(file);
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Could not read the spreadsheet.',
      },
      { status: 400 },
    );
  }

  if (worksheet.rowCount <= 1)
    return Response.json(
      {
        error:
          'The spreadsheet must contain a header and at least one data row.',
      },
      { status: 400 },
    );
  if (worksheet.rowCount - 1 > MAX_IMPORT_ROWS)
    return Response.json(
      { error: `Import up to ${MAX_IMPORT_ROWS} rows per file.` },
      { status: 400 },
    );

  const { indexes, missing } = getHeaderIndexes(worksheet, kindValue);
  if (missing.length > 0) {
    return Response.json(
      {
        error: 'The spreadsheet headers do not match the required fields.',
        errors: missing.map((column) => ({
          row: 1,
          column,
          message: 'This required column is missing.',
        })),
      },
      { status: 400 },
    );
  }

  const errors: { row: number; column: string; message: string }[] = [];
  let createdCount = 0;
  let skippedCount = 0;

  for (let rowNumber = 2; rowNumber <= worksheet.rowCount; rowNumber += 1) {
    const row: Row = worksheet.getRow(rowNumber);

    if (kindValue === 'drivers' || kindValue === 'motormates') {
      const nameColumn = indexes.get('name') ?? 1;
      const phoneColumn = indexes.get('phone') ?? 2;
      const name = getCellText(row.getCell(nameColumn));
      const phone = getCellText(row.getCell(phoneColumn)) || null;
      if (!name) {
        errors.push({
          row: rowNumber,
          column: 'Name',
          message: 'Name is required.',
        });
        skippedCount += 1;
        continue;
      }

      try {
        if (kindValue === 'drivers') {
          const [record] = await db
            .insert(drivers)
            .values({ name, phone })
            .onConflictDoNothing()
            .returning({ id: drivers.id });
          if (record) createdCount += 1;
          else skippedCount += 1;
        } else {
          const [record] = await db
            .insert(motormates)
            .values({ name, phone })
            .onConflictDoNothing()
            .returning({ id: motormates.id });
          if (record) createdCount += 1;
          else skippedCount += 1;
        }
      } catch (error) {
        errors.push({
          row: rowNumber,
          column: 'Name',
          message: error instanceof Error ? error.message : 'Import failed.',
        });
        skippedCount += 1;
      }
      continue;
    }

    const truckColumn = indexes.get('truck') ?? 1;
    const driverColumn = indexes.get('driver') ?? 2;
    const motormateColumn = indexes.get('motormate') ?? 3;
    const driverName = getCellText(row.getCell(driverColumn));
    const truckNum = getCellText(row.getCell(truckColumn));
    const motormateName = getCellText(row.getCell(motormateColumn));

    if (!driverName || !truckNum || !motormateName) {
      errors.push({
        row: rowNumber,
        column: 'Assignment',
        message: 'Driver, truck, and motormate are required.',
      });
      skippedCount += 1;
      continue;
    }

    try {
      const [driver] = await db
        .select({ id: drivers.id })
        .from(drivers)
        .where(eq(drivers.name, driverName))
        .limit(1);
      const [truck] = await db
        .select({ id: trucks.id })
        .from(trucks)
        .where(eq(trucks.truckNum, truckNum))
        .limit(1);
      const [motormate] = await db
        .select({ id: motormates.id })
        .from(motormates)
        .where(eq(motormates.name, motormateName))
        .limit(1);
      if (!driver || !truck || !motormate) {
        errors.push({
          row: rowNumber,
          column: 'Assignment',
          message: 'Driver, truck, or motormate was not found.',
        });
        skippedCount += 1;
        continue;
      }
      await changeDriverRosterAssignment({
        driver_id: driver.id,
        truck_id: truck.id,
        motormate_id: motormate.id,
      });
      createdCount += 1;
    } catch (error) {
      const message =
        error instanceof AssignmentError
          ? error.message
          : error instanceof Error
            ? error.message
            : 'Import failed.';
      errors.push({ row: rowNumber, column: 'Assignment', message });
      skippedCount += 1;
    }
  }

  return Response.json(
    { createdCount, skippedCount, errors },
    { status: errors.length > 0 ? 207 : 200 },
  );
}
