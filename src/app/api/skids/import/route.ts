import { asc, inArray, or } from 'drizzle-orm';
import type { Row } from 'exceljs';
import { db } from '@fleet/database';
import { geofenceZones, skidStateEnum, skids } from '@fleet/database/schema';
import { revalidatePath } from 'next/cache';
import {
  getCellText,
  getCellValue,
  MAX_SKID_IMPORT_FILE_BYTES,
  MAX_SKID_IMPORT_ROWS,
  normalizeSpreadsheetHeader,
  parseSkidImportFields,
  readSkidImportWorksheet,
  suggestSkidSlugNumber,
} from '@/lib/skids/skid-spreadsheets';
import { logApplicationFailure } from '@/lib/logging/action-error-logging';
import {
  skidImportFields,
  type SkidImportField,
} from '@/lib/skids/skid-spreadsheet-fields';
import { authenticatedApiError } from '@/lib/supabase/auth';

type ImportIssue = {
  row: number;
  column: string;
  message: string;
};

type ImportCandidate = {
  row: number;
  skidNum: string;
  slugNum: string | null;
  currentLoc: string;
  locationVerificationStatus: 'pending' | 'in_plant';
  state: (typeof skidStateEnum.enumValues)[number];
  isNew: boolean;
};

const importHeaderAliases: Record<SkidImportField, string[]> = {
  skidNum: ['skidnumber', 'skidnum'],
  currentLoc: ['currentlocation', 'currentloc', 'location'],
  state: ['state', 'initialstate'],
  isNew: ['isnew', 'markasnew'],
};

const stateAliases = new Map<string, (typeof skidStateEnum.enumValues)[number]>(
  skidStateEnum.enumValues.map((state) => [state.replace(/_/g, ''), state]),
);

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Unknown spreadsheet error.';
}

function parseIsNew(value: unknown, text: string): boolean | null {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (value === 1) return true;
    if (value === 0) return false;
  }

  const normalized = text.trim().toLocaleLowerCase();
  if (!normalized) return false;
  if (['true', 'yes', '1'].includes(normalized)) return true;
  if (['false', 'no', '0'].includes(normalized)) return false;
  return null;
}

function getFieldIndexes(
  worksheet: Awaited<ReturnType<typeof readSkidImportWorksheet>>,
  selectedFields: SkidImportField[],
) {
  const aliases = new Map<string, SkidImportField>();
  for (const { key } of skidImportFields) {
    for (const value of importHeaderAliases[key]) aliases.set(value, key);
  }

  const indexes = new Map<SkidImportField, number>();
  const duplicateHeaders = new Set<SkidImportField>();
  const headerRow = worksheet.getRow(1);

  for (
    let columnIndex = 1;
    columnIndex <= headerRow.cellCount;
    columnIndex += 1
  ) {
    const header = normalizeSpreadsheetHeader(
      getCellText(headerRow.getCell(columnIndex)),
    );
    const field = aliases.get(header);
    if (!field || !selectedFields.includes(field)) continue;
    if (indexes.has(field)) {
      duplicateHeaders.add(field);
    } else {
      indexes.set(field, columnIndex);
    }
  }

  const errors: ImportIssue[] = [];
  for (const field of selectedFields) {
    const label =
      skidImportFields.find((definition) => definition.key === field)?.label ??
      field;
    if (duplicateHeaders.has(field)) {
      errors.push({
        row: 1,
        column: label,
        message: 'This column appears more than once.',
      });
    } else if (!indexes.has(field)) {
      errors.push({
        row: 1,
        column: label,
        message: 'The selected column is missing from the spreadsheet.',
      });
    }
  }

  return { indexes, errors };
}

function getCellForField(
  row: Row,
  field: SkidImportField,
  indexes: Map<SkidImportField, number>,
) {
  const index = indexes.get(field);
  return index === undefined ? undefined : row.getCell(index);
}

export async function POST(request: Request) {
  const authError = await authenticatedApiError();
  if (authError) return authError;
  const requestLength = Number(request.headers.get('content-length'));
  if (
    Number.isFinite(requestLength) &&
    requestLength > MAX_SKID_IMPORT_FILE_BYTES + 1024 * 1024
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

  const file = formData.get('file');
  if (!(file instanceof File)) {
    return Response.json(
      { error: 'Choose a spreadsheet file to import.' },
      {
        status: 400,
      },
    );
  }
  if (file.size > MAX_SKID_IMPORT_FILE_BYTES) {
    return Response.json(
      { error: 'The upload exceeds the 10 MB file size limit.' },
      { status: 413 },
    );
  }

  let selectedFields: SkidImportField[];
  try {
    selectedFields = parseSkidImportFields(
      formData.get('fields')?.toString() ?? null,
    );
  } catch (error) {
    return Response.json({ error: errorMessage(error) }, { status: 400 });
  }

  let worksheet;
  try {
    worksheet = await readSkidImportWorksheet(file);
  } catch (error) {
    return Response.json(
      { error: `Could not read the spreadsheet: ${errorMessage(error)}` },
      { status: 400 },
    );
  }

  if (worksheet.rowCount <= 1) {
    return Response.json(
      {
        error:
          'The spreadsheet must contain a header and at least one data row.',
      },
      { status: 400 },
    );
  }
  if (worksheet.rowCount - 1 > MAX_SKID_IMPORT_ROWS) {
    return Response.json(
      { error: `Import up to ${MAX_SKID_IMPORT_ROWS} rows per file.` },
      { status: 400 },
    );
  }

  const { indexes, errors: headerErrors } = getFieldIndexes(
    worksheet,
    selectedFields,
  );
  if (headerErrors.length > 0) {
    return Response.json(
      {
        error:
          'The spreadsheet headers do not match the selected import fields.',
        errors: headerErrors,
      },
      { status: 400 },
    );
  }

  let geofenceRows: {
    geofenceName: string | null;
    type: (typeof geofenceZones.$inferSelect)['type'];
  }[];
  try {
    geofenceRows = await db
      .select({
        geofenceName: geofenceZones.geofenceName,
        type: geofenceZones.type,
      })
      .from(geofenceZones)
      .orderBy(asc(geofenceZones.geofenceName));
  } catch (error) {
    logApplicationFailure('Skid import: load geofence locations', error);
    return Response.json(
      { error: `Could not load geofence locations: ${errorMessage(error)}` },
      { status: 500 },
    );
  }
  const locationsByKey = new Map<
    string,
    { geofenceName: string; type: (typeof geofenceZones.$inferSelect)['type'] }
  >();
  for (const row of geofenceRows) {
    const name = row.geofenceName?.trim();
    if (name) {
      locationsByKey.set(name.toLocaleUpperCase(), {
        geofenceName: name,
        type: row.type,
      });
    }
  }
  const configuredPlant = locationsByKey.get('GASTECH PLANT');
  const plantLocation =
    configuredPlant?.type === 'plant' ? configuredPlant.geofenceName : null;

  const errors: ImportIssue[] = [];
  const candidates: ImportCandidate[] = [];
  const selectedIndexes = selectedFields
    .map((field) => indexes.get(field))
    .filter((index): index is number => index !== undefined);

  for (let rowNumber = 2; rowNumber <= worksheet.rowCount; rowNumber += 1) {
    const row = worksheet.getRow(rowNumber);
    if (
      selectedIndexes.every(
        (columnIndex) => getCellText(row.getCell(columnIndex)) === '',
      )
    ) {
      continue;
    }

    const rowErrors: ImportIssue[] = [];
    const readText = (field: SkidImportField) => {
      const cell = getCellForField(row, field, indexes);
      return cell ? getCellText(cell) : '';
    };
    const skidNum = readText('skidNum');
    if (!skidNum) {
      rowErrors.push({
        row: rowNumber,
        column: 'Skid number',
        message: 'Skid number is required.',
      });
    } else if (skidNum.length > 100) {
      rowErrors.push({
        row: rowNumber,
        column: 'Skid number',
        message: 'Skid number must be 100 characters or fewer.',
      });
    }

    const rawLocation = readText('currentLoc');
    const locationKey = (
      rawLocation ||
      plantLocation ||
      ''
    ).toLocaleUpperCase();
    const location = locationsByKey.get(locationKey);
    const currentLoc = location?.geofenceName;
    if (!currentLoc) {
      rowErrors.push({
        row: rowNumber,
        column: 'Current location',
        message: rawLocation
          ? 'Choose a location that exists in the configured geofences.'
          : 'GASTECH PLANT is not configured; provide a valid location.',
      });
    }

    const rawState = readText('state')
      .toLocaleLowerCase()
      .replace(/[\s_-]/g, '');
    const state = rawState ? stateAliases.get(rawState) : ('empty' as const);
    if (!state) {
      rowErrors.push({
        row: rowNumber,
        column: 'State',
        message: 'Use Empty, Loading, Loaded, or On hold.',
      });
    }

    const isNewCell = getCellForField(row, 'isNew', indexes);
    const isNewText = isNewCell ? getCellText(isNewCell) : '';
    const isNewValue = isNewCell
      ? parseIsNew(getCellValue(isNewCell), isNewText)
      : false;
    if (isNewValue === null) {
      rowErrors.push({
        row: rowNumber,
        column: 'Is new',
        message: 'Use true/false, yes/no, or 1/0.',
      });
    }

    if (
      rowErrors.length > 0 ||
      !skidNum ||
      !currentLoc ||
      !state ||
      isNewValue === null
    ) {
      errors.push(...rowErrors);
      continue;
    }

    candidates.push({
      row: rowNumber,
      skidNum,
      slugNum: suggestSkidSlugNumber(skidNum),
      currentLoc,
      locationVerificationStatus:
        location?.type === 'plant' && locationKey === 'GASTECH PLANT'
          ? 'in_plant'
          : 'pending',
      state,
      isNew: isNewValue,
    });
  }

  const rowsWithData = new Set([
    ...candidates.map((candidate) => candidate.row),
    ...errors.map((error) => error.row),
  ]);
  if (rowsWithData.size === 0) {
    return Response.json(
      { error: 'The spreadsheet does not contain any non-empty data rows.' },
      { status: 400 },
    );
  }

  if (candidates.length === 0) {
    return Response.json({
      createdCount: 0,
      skippedCount: new Set(errors.map((error) => error.row)).size,
      errors,
    });
  }

  const skidNumbers = candidates.map((candidate) => candidate.skidNum);
  const slugNumbers = candidates
    .map((candidate) => candidate.slugNum)
    .filter((slugNum): slugNum is string => slugNum !== null);
  let existingRows: { skidNum: string; slugNum: string | null }[];
  try {
    existingRows = await db
      .select({ skidNum: skids.skidNum, slugNum: skids.slugNum })
      .from(skids)
      .where(
        slugNumbers.length > 0
          ? or(
              inArray(skids.skidNum, skidNumbers),
              inArray(skids.slugNum, slugNumbers),
            )
          : inArray(skids.skidNum, skidNumbers),
      );
  } catch (error) {
    logApplicationFailure('Skid import: check existing skid numbers', error);
    return Response.json(
      {
        error: `Could not check existing skid numbers: ${errorMessage(error)}`,
      },
      { status: 500 },
    );
  }
  const seenSkidNumbers = new Set(existingRows.map((row) => row.skidNum));
  const seenSlugNumbers = new Set(
    existingRows.flatMap((row) => (row.slugNum ? [row.slugNum] : [])),
  );
  let createdCount = 0;
  const validCandidates: ImportCandidate[] = [];

  const duplicateErrors: ImportIssue[] = [];
  for (const candidate of candidates) {
    if (seenSkidNumbers.has(candidate.skidNum)) {
      duplicateErrors.push({
        row: candidate.row,
        column: 'Skid number',
        message:
          'This skid number is already registered or repeated in the file.',
      });
      continue;
    }
    if (candidate.slugNum && seenSlugNumbers.has(candidate.slugNum)) {
      duplicateErrors.push({
        row: candidate.row,
        column: 'Skid number',
        message: `The suggested slug ${candidate.slugNum} is already in use.`,
      });
      continue;
    }
    seenSkidNumbers.add(candidate.skidNum);
    if (candidate.slugNum) seenSlugNumbers.add(candidate.slugNum);
    validCandidates.push(candidate);
  }

  if (validCandidates.length > 0) {
    let inserted: { skidNum: string }[];
    try {
      inserted = await db.transaction((tx) =>
        tx
          .insert(skids)
          .values(
            validCandidates.map((candidate) => ({
              skidNum: candidate.skidNum,
              slugNum: candidate.slugNum,
              customerId: null,
              currentLoc: candidate.currentLoc,
              locationVerificationStatus: candidate.locationVerificationStatus,
              status: 'available' as const,
              state: candidate.state,
              isForWashing: false,
              maintenanceNote: null,
              plantStatusPriority: null,
              isNew: candidate.isNew,
            })),
          )
          .onConflictDoNothing()
          .returning({ skidNum: skids.skidNum }),
      );
    } catch (error) {
      logApplicationFailure('Skid import: save imported skids', error);
      return Response.json(
        { error: `Could not save imported skids: ${errorMessage(error)}` },
        { status: 500 },
      );
    }
    createdCount = inserted.length;

    const insertedSkidNumbers = new Set(inserted.map((row) => row.skidNum));
    for (const candidate of validCandidates) {
      if (!insertedSkidNumbers.has(candidate.skidNum)) {
        duplicateErrors.push({
          row: candidate.row,
          column: 'Skid number',
          message:
            'This skid number or its suggested slug is already registered.',
        });
      }
    }
  }

  const allErrors = [...errors, ...duplicateErrors];
  if (createdCount > 0) {
    revalidatePath('/register');
    revalidatePath('/tracking');
    revalidatePath('/plant-status');
  }

  return Response.json({
    createdCount,
    skippedCount: new Set(allErrors.map((error) => error.row)).size,
    errors: allErrors,
  });
}
