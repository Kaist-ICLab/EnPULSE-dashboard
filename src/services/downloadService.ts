import { supabase } from "@/lib/supabase";
import { parseCsv } from "@/utils/csv";
import { databaseDayStart } from "@/utils/databaseTimezone";
import dayjs from "dayjs";

/** Bucket the mobile app uploads sensor data to (see the app's ColdStorageUploader). */
export const COLD_STORAGE_BUCKET = "sensor-data";

/** PostgREST returns at most this many rows per request by default. */
const PAGE_SIZE = 1000;
/** Participant UUIDs per request, to keep the query string well under URL length limits. */
const UUIDS_PER_REQUEST = 50;

export type ColdStorageFile = {
  path: string;
  uuid: string;
  sensor: string;
  row_count: number;
  byte_size: number;
  min_timestamp: string;
  max_timestamp: string;
};

/**
 * Cold-storage files of [participants] and [tables] that hold any sample within the database-time-zone
 * days [startDate]..[endDate]. Files are cut by upload, not by day, so a listed file can extend past
 * either end of the range.
 */
export async function listColdStorageFiles(
  participants: string[],
  startDate: Date,
  endDate: Date,
  tables: string[],
): Promise<ColdStorageFile[]> {
  if (participants.length === 0 || tables.length === 0) return [];
  const from = databaseDayStart(dayjs(startDate).format("YYYY-MM-DD"));
  const to = databaseDayStart(dayjs(endDate).format("YYYY-MM-DD")).add(1, "day");

  const files: ColdStorageFile[] = [];
  for (let i = 0; i < participants.length; i += UUIDS_PER_REQUEST) {
    const uuids = participants.slice(i, i + UUIDS_PER_REQUEST);
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const { data, error } = await supabase
        .from("cold_storage_file")
        .select("path, uuid, sensor, row_count, byte_size, min_timestamp, max_timestamp")
        .in("uuid", uuids)
        .in("sensor", tables)
        .lt("min_timestamp", to.toISOString())
        .gte("max_timestamp", from.toISOString())
        .order("path", { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1);
      if (error) throw new Error(error.message);
      files.push(...data);
      if (data.length < PAGE_SIZE) break;
    }
  }
  return files;
}

/** The gzipped CSV file at [path], exactly as the phone uploaded it. */
export async function downloadColdStorageFile(path: string): Promise<Blob> {
  const { data, error } = await supabase.storage.from(COLD_STORAGE_BUCKET).download(path);
  if (error) throw new Error(error.message);
  return data;
}

/** Header and first [maxRows] rows of the cold-storage file at [path], keyed by column name. */
export async function previewColdStorageFile(path: string, maxRows = 10): Promise<Record<string, string>[]> {
  const rows = await readGzipCsvHead(await downloadColdStorageFile(path), maxRows + 1);
  const [header, ...body] = rows;
  if (!header) return [];
  return body.map((cells) => Object.fromEntries(header.map((column, i) => [column, cells[i] ?? ""])));
}

/**
 * The first [records] CSV records of a gzipped CSV [blob], decompressing only as much as needed
 * (a cold-storage file is ~6 MB gzipped, far more than a preview needs).
 */
export async function readGzipCsvHead(blob: Blob, records: number): Promise<string[][]> {
  const reader = blob
    .stream()
    .pipeThrough(new DecompressionStream("gzip"))
    .pipeThrough(new TextDecoderStream())
    .getReader();
  let text = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return parseCsv(text).slice(0, records);
      text += value;
      // Parse complete lines only; one more record than needed means the last kept one is whole
      // even if a quoted cell spans a line break.
      const complete = text.slice(0, text.lastIndexOf("\n") + 1);
      const parsed = parseCsv(complete);
      if (parsed.length > records) return parsed.slice(0, records);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}
