import { gzipSync } from "node:zlib";
import { beforeEach, describe, expect, it, vi } from "vitest";

const load = () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://localhost:8000");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY", "test-key");
  return import("./downloadService");
};

const gzipBlob = (text: string) => new Blob([gzipSync(Buffer.from(text, "utf-8"))]);

describe("readGzipCsvHead", () => {
  beforeEach(() => vi.resetModules());

  it("returns the header and the requested number of rows", async () => {
    const { readGzipCsvHead } = await load();
    const lines = ["received,timestamp,hr", ...Array.from({ length: 1000 }, (_, i) => `${i},${i},${60 + (i % 30)}`)];

    const records = await readGzipCsvHead(gzipBlob(lines.join("\n") + "\n"), 3);

    expect(records).toEqual([
      ["received", "timestamp", "hr"],
      ["0", "0", "60"],
      ["1", "1", "61"],
    ]);
  });

  it("keeps quoted cells with commas and line breaks whole", async () => {
    const { readGzipCsvHead } = await load();
    const text = 'timestamp,name,ibi\n1,"Buds, left\nside","[810,790]"\n2,b,"[1]"\n';

    const records = await readGzipCsvHead(gzipBlob(text), 2);

    expect(records).toEqual([
      ["timestamp", "name", "ibi"],
      ["1", "Buds, left\nside", "[810,790]"],
    ]);
  });

  it("returns everything when the file is shorter than requested", async () => {
    const { readGzipCsvHead } = await load();

    const records = await readGzipCsvHead(gzipBlob("a,b\n1,2"), 10);

    expect(records).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });
});

describe("listColdStorageFiles", () => {
  const file = (path: string) => ({
    path,
    uuid: "u1",
    sensor: "accelerometer_sensor",
    row_count: 250000,
    byte_size: 6_000_000,
    min_timestamp: "2026-12-10T00:00:00+00:00",
    max_timestamp: "2026-12-10T00:40:00+00:00",
  });

  beforeEach(() => vi.resetModules());

  it("filters by participant, sensor and overlap with the selected days, and pages through results", async () => {
    const urls: URL[] = [];
    const pages = [Array.from({ length: 1000 }, (_, i) => file(`p${i}`)), [file("last")]];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        urls.push(new URL(String(input)));
        return Response.json(pages[urls.length - 1] ?? []);
      }),
    );
    const { listColdStorageFiles } = await load();

    const files = await listColdStorageFiles(
      ["u1", "u2"],
      new Date("2026-12-10T12:00:00"),
      new Date("2026-12-11T12:00:00"),
      ["accelerometer_sensor"],
    );

    expect(files).toHaveLength(1001);
    expect(urls).toHaveLength(2);
    const params = urls[0].searchParams;
    expect(urls[0].pathname).toBe("/rest/v1/cold_storage_file");
    expect(params.get("uuid")).toBe("in.(u1,u2)");
    expect(params.get("sensor")).toBe("in.(accelerometer_sensor)");
    // Database time zone defaults to UTC: files starting before the day after the end date and
    // ending on or after the start date.
    expect(params.get("min_timestamp")).toBe("lt.2026-12-12T00:00:00.000Z");
    expect(params.get("max_timestamp")).toBe("gte.2026-12-10T00:00:00.000Z");
  });

  it("makes no request when nothing is selected", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { listColdStorageFiles } = await load();

    expect(await listColdStorageFiles([], new Date(), new Date(), ["accelerometer_sensor"])).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
