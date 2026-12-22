import {z} from "zod";

export const cleanVehicleSchema = z.object({
  plateNumber: z.string(),
  group: z.string().nullable(),
  lat: z.number().finite().min(-90).max(90).nullable(),
  lon: z.number().finite().min(-180).max(180).nullable(),
});

const coordinate = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .transform(Number)
    .pipe(z.number().finite().min(min).max(max));

export const addressCoordinatesSchema = z
  .object({
    lat: coordinate(-90, 90),
    lon: coordinate(-180, 180),
  })
  .strict();

export type CleanVehicle = z.infer<typeof cleanVehicleSchema>;
