import { sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  check,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  varchar,
} from 'drizzle-orm/pg-core';
import { skidStateEnum } from './enums';

const reportFieldValueSchema = z.union([z.string(), z.number().finite()]);
const compressorValueSchema = z
  .string()
  .trim()
  .regex(/^(ON|OFF)(?:\s+\(.+\))?$/i);
const customReportFieldSchema = z
  .object({
    header: z.string().trim().min(1).optional(),
    name: z.string().trim().min(1),
    value: reportFieldValueSchema,
  })
  .strict();

export const plantStatusMetricsSchema = z
  .object({
    inletPressureBar: z.number().finite().optional(),
    loadingPressureBar: z.number().finite().optional(),
    compressors: z.record(z.string(), compressorValueSchema).optional(),
    extraFields: z
      .union([
        z.record(z.string(), reportFieldValueSchema),
        z.array(customReportFieldSchema),
      ])
      .optional(),
  })
  .strict();

export type PlantStatusMetrics = z.infer<typeof plantStatusMetricsSchema>;
export type SkidState = (typeof skidStateEnum.enumValues)[number];

export interface PlantFleetSnapshot {
  skidsLoading: { customer: string[]; gastech: string[] };
  skidsOnHold: string[];
  skidsLoaded: { customer: string[]; gastech: string[] };
  skidsEmpty: { customer: string[]; gastech: string[] };
  newLoadedSkids: string[];
  skidsForWashing: {
    skidNum: string;
    state: SkidState;
    isInMaintenance: boolean;
    maintenanceNote: string | null;
  }[];
  trucksOnGround: string[];
  standbyTrucks: string[];
  trucksInTransit: {
    movementId: string;
    truckNum: string;
    slugNum: string;
    customer: string;
  }[];
  returningTrucks: {
    movementId: string;
    truckNum: string;
    slugNum: string;
    returningFrom: string | null;
  }[];
  maintenance: {
    skids: {
      skidNum: string;
      state: SkidState;
      isForWashing: boolean;
      isNew: boolean;
      maintenanceNote: string | null;
    }[];
    trucks: {
      truckNum: string;
      slugNum: string;
      maintenanceNote: string | null;
    }[];
  };
}

export const plantStatus = pgTable(
  'plant_status',
  {
    id: integer('id').primaryKey().default(1),
    officersOnDuty: varchar('officers_on_duty', { length: 255 })
      .notNull()
      .default(''),
    metrics: jsonb('metrics').$type<PlantStatusMetrics>().notNull().default({}),
    notes: text('notes'),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [check('plant_status_singleton_id_check', sql`${table.id} = 1`)],
);

export type PlantStatus = typeof plantStatus.$inferSelect;
