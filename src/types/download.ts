import { ResponseStatus } from "./response";

/** One cold-storage file (a row of the `cold_storage_file` manifest) in the download list. */
export type DownloadFileRow = {
  isChecked: boolean;
  /** Object path in the cold-storage bucket. */
  path: string;
  /** The sensor's Postgres table name, e.g. accelerometer_sensor. */
  table: string;
  uuid: string;
  pid: number;
  /** Earliest and latest sample timestamp in the file. */
  startTime: Date;
  endTime: Date;
  count: number;
  /** Size of the gzipped file in bytes. */
  byteSize: number;
  downloadStatus: ResponseStatus;
};
