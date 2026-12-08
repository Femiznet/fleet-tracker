import {
  createSkidSpreadsheetBuffer,
  parseSkidImportFields,
} from '@/lib/skids/skid-spreadsheets';
import { logApplicationFailure } from '@/lib/logging/action-error-logging';
import { skidImportFields } from '@/lib/skids/skid-spreadsheet-fields';
import { authenticatedApiError } from '@/lib/supabase/auth';

function isSpreadsheetFormat(value: string | null): value is 'csv' | 'xlsx' {
  return value === 'csv' || value === 'xlsx';
}

export async function GET(request: Request) {
  const authError = await authenticatedApiError();
  if (authError) return authError;
  const searchParams = new URL(request.url).searchParams;
  const formatValue = searchParams.get('format') ?? 'xlsx';
  if (!isSpreadsheetFormat(formatValue)) {
    return Response.json(
      { error: 'Choose xlsx or csv as the template format.' },
      { status: 400 },
    );
  }

  let selectedFields;
  try {
    selectedFields = parseSkidImportFields(searchParams.get('fields'));
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'The selected template fields are invalid.',
      },
      { status: 400 },
    );
  }

  try {
    const headers = selectedFields.map(
      (field) =>
        skidImportFields.find((definition) => definition.key === field)!.label,
    );
    const buffer = await createSkidSpreadsheetBuffer(formatValue, headers);
    const contentType =
      formatValue === 'xlsx'
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : 'text/csv; charset=utf-8';

    return new Response(buffer, {
      headers: {
        'Cache-Control': 'no-store',
        'Content-Disposition': `attachment; filename="skid-import-template.${formatValue}"`,
        'Content-Type': contentType,
      },
    });
  } catch (error) {
    logApplicationFailure('Skid import template generation', error);
    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Failed to create the import template.',
      },
      { status: 500 },
    );
  }
}
