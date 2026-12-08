import { asc } from 'drizzle-orm';
import { db } from '@fleet/database';
import { skids } from '@fleet/database/schema';
import {
  createSkidSpreadsheetBuffer,
  parseSkidExportFields,
} from '@/lib/skids/skid-spreadsheets';
import { logApplicationFailure } from '@/lib/logging/action-error-logging';
import { skidExportFields } from '@/lib/skids/skid-spreadsheet-fields';
import { authenticatedApiError } from '@/lib/supabase/auth';

function isSpreadsheetFormat(value: string | null): value is 'csv' | 'xlsx' {
  return value === 'csv' || value === 'xlsx';
}

function protectCsvFormula(value: unknown): string | number | boolean | null {
  if (typeof value === 'string' && /^[\t\r\n ]*[=+\-@]/.test(value)) {
    return `'${value}`;
  }
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  return String(value);
}

export async function GET(request: Request) {
  const authError = await authenticatedApiError();
  if (authError) return authError;
  const searchParams = new URL(request.url).searchParams;
  const formatValue = searchParams.get('format') ?? 'xlsx';
  if (!isSpreadsheetFormat(formatValue)) {
    return Response.json(
      { error: 'Choose xlsx or csv as the export format.' },
      { status: 400 },
    );
  }

  let selectedFields;
  try {
    selectedFields = parseSkidExportFields(searchParams.get('fields'));
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'The selected export fields are invalid.',
      },
      { status: 400 },
    );
  }

  try {
    const rows = await db
      .select({
        skidNum: skids.skidNum,
        customerId: skids.customerId,
        currentLoc: skids.currentLoc,
        status: skids.status,
        state: skids.state,
        isForWashing: skids.isForWashing,
        maintenanceNote: skids.maintenanceNote,
        plantStatusPriority: skids.plantStatusPriority,
        isNew: skids.isNew,
      })
      .from(skids)
      .orderBy(asc(skids.skidNum));

    const headers = selectedFields.map(
      (field) =>
        skidExportFields.find((definition) => definition.key === field)!.label,
    );
    const values = rows.map((row) =>
      selectedFields.map((field) => {
        const value = row[field];
        return formatValue === 'csv' ? protectCsvFormula(value) : value;
      }),
    );
    const buffer = await createSkidSpreadsheetBuffer(
      formatValue,
      headers,
      values,
    );
    const contentType =
      formatValue === 'xlsx'
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : 'text/csv; charset=utf-8';

    return new Response(buffer, {
      headers: {
        'Cache-Control': 'no-store',
        'Content-Disposition': `attachment; filename="skid-inventory.${formatValue}"`,
        'Content-Type': contentType,
      },
    });
  } catch (error) {
    logApplicationFailure('Skid inventory export', error);
    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Failed to export skid inventory.',
      },
      { status: 500 },
    );
  }
}
