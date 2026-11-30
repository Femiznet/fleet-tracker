import ExcelJS, { type Cell, type Worksheet } from 'exceljs';
import { Readable } from 'node:stream';
import {
  skidExportFields,
  skidImportFields,
  type SkidExportField,
  type SkidImportField,
} from './skid-spreadsheet-fields';

export const MAX_SKID_IMPORT_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_SKID_IMPORT_ROWS = 5000;

export function parseSkidImportFields(raw: string | null): SkidImportField[] {
  return parseSelectedFields(raw, skidImportFields);
}

export function parseSkidExportFields(raw: string | null): SkidExportField[] {
  return parseSelectedFields(raw, skidExportFields);
}

function parseSelectedFields<T extends string>(
  raw: string | null,
  definitions: readonly { key: T; required: boolean }[],
): T[] {
  const parsed: unknown = raw
    ? JSON.parse(raw)
    : definitions.map(({ key }) => key);
  if (!Array.isArray(parsed)) {
    throw new Error('Selected spreadsheet fields must be a list.');
  }

  const allowedFields = new Set<string>(definitions.map(({ key }) => key));
  const selectedFields = parsed.filter(
    (field): field is T =>
      typeof field === 'string' && allowedFields.has(field),
  );
  if (selectedFields.length !== parsed.length) {
    throw new Error('One or more selected spreadsheet fields are invalid.');
  }

  for (const { key, required } of definitions) {
    if (required && !selectedFields.includes(key)) {
      throw new Error(`${key} is required.`);
    }
  }

  return [...new Set(selectedFields)];
}

export async function readSkidImportWorksheet(file: File): Promise<Worksheet> {
  const fileName = file.name.toLocaleLowerCase();
  const buffer = Buffer.from(await file.arrayBuffer());
  const workbook = new ExcelJS.Workbook();

  if (fileName.endsWith('.csv')) {
    return workbook.csv.read(Readable.from([buffer]));
  }

  if (fileName.endsWith('.xlsx')) {
    await workbook.xlsx.read(Readable.from([buffer]));
    const worksheet = workbook.worksheets[0];
    if (worksheet) return worksheet;
  }

  throw new Error('Choose an .xlsx or .csv spreadsheet file.');
}

export function getCellValue(cell: Cell): unknown {
  const { value } = cell;
  if (typeof value === 'object' && value !== null && 'result' in value) {
    return value.result;
  }
  return value;
}

export function getCellText(cell: Cell): string {
  const value = getCellValue(cell);
  if (value === null || value === undefined) return '';
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return String(value).trim();
  }
  if (value instanceof Date) return value.toISOString();
  return cell.text.trim();
}

export function normalizeSpreadsheetHeader(value: string): string {
  return value
    .trim()
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function suggestSkidSlugNumber(skidNum: string): string | null {
  const digits = skidNum.replace(/[^0-9]/g, '');
  return digits.length >= 4 ? digits.slice(-4) : null;
}

export async function createSkidSpreadsheetBuffer(
  format: 'csv' | 'xlsx',
  headers: string[],
  rows: (string | number | boolean | null)[][] = [],
): Promise<ArrayBuffer> {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Skids');
  worksheet.addRow(headers);
  worksheet.getRow(1).font = { bold: true };
  worksheet.views = [{ state: 'frozen', ySplit: 1 }];
  headers.forEach((header, index) => {
    worksheet.getColumn(index + 1).width = Math.min(
      Math.max(header.length + 4, 18),
      40,
    );
  });
  if (rows.length > 0) worksheet.addRows(rows);

  if (format === 'csv') {
    return workbook.csv.writeBuffer({
      formatterOptions: { writeBOM: true },
    });
  }
  return workbook.xlsx.writeBuffer();
}
