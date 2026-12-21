import { downloadColdStorageFile, previewColdStorageFile } from "@/services/downloadService";
import { DownloadFileRow } from "@/types/download";
import { ResponseStatus } from "@/types/response";
import { useCallback, useMemo, useState } from "react";
import { useCampaignStore } from "@/providers/CampaignStoreProvider";
import useDownloadState from "../../stores/downloadStore";
import { notify } from "@/utils/notify";
import dayjs from "dayjs";
import { triggerFileDownload } from "@/utils/download";
import { DATABASE_TIMEZONE } from "@/utils/databaseTimezone";

const MAX_GROUP_BYTES = 200 * 1024 * 1024; // 200MB of gzipped files per zip
const GROUP_DOWNLOAD_DELAY_MS = 200;

const sleep = async (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Name a cold-storage file is saved under: when its data starts, then the object's own name
 * (`{segment}-{firstId}-{lastId}.csv.gz`), which keeps names unique even when two files start at
 * the same second.
 */
function fileNameFor(row: DownloadFileRow): string {
  const start = dayjs(row.startTime).tz(DATABASE_TIMEZONE).format("YYYYMMDD-HHmmss");
  return `${start}_${row.path.split("/").pop()}`;
}

export default function useDownloadListState() {
  const { campaign } = useCampaignStore((state) => state);
  const { downloadList, setDownloadListItemStatus, setAllDownloadListItemsStatus } = useDownloadState();

  const [previewStatus, setPreviewStatus] = useState<ResponseStatus>(null);
  const [previewData, setPreviewData] = useState<Record<string, unknown>[]>([]);
  const [selectedPreviewRow, setSelectedPreviewRow] = useState<DownloadFileRow | null>(null);

  const downloadData = useCallback(
    async (idx: number, row: DownloadFileRow) => {
      setDownloadListItemStatus(idx, "loading");
      try {
        const blob = await downloadColdStorageFile(row.path);
        triggerFileDownload(blob, `P${row.pid}_${row.table}_${fileNameFor(row)}`);
      } catch (error) {
        notify.error("Failed to download data", error instanceof Error ? error.message : "Unknown error");
      } finally {
        setDownloadListItemStatus(idx, null);
      }
    },
    [setDownloadListItemStatus],
  );

  /**
   * Zips the checked files as they are, in `P{pid}/{table}/` folders, starting a new zip whenever
   * one would pass [MAX_GROUP_BYTES]. Files are already gzipped, so they're stored, not recompressed.
   */
  const downloadAllData = useCallback(async () => {
    downloadList.forEach((row, idx) => row.isChecked && setDownloadListItemStatus(idx, "loading"));
    try {
      const JSZip = (await import("jszip")).default;

      let zip = new JSZip();
      let zipBytes = 0;
      let zipFiles = 0;
      let zipPart = 1;

      const flushZip = async () => {
        if (zipFiles === 0) return;
        const zipBlob = await zip.generateAsync({ type: "blob", compression: "STORE" });
        triggerFileDownload(zipBlob, `campaign-${campaign?.id ?? "data"}-cold-storage-part-${zipPart}.zip`);

        // Release references so the browser can reclaim memory.
        zip = new JSZip();
        zipBytes = 0;
        zipFiles = 0;
        zipPart += 1;
        await sleep(GROUP_DOWNLOAD_DELAY_MS);
      };

      for (let idx = 0; idx < downloadList.length; idx++) {
        const row = downloadList[idx];
        if (!row.isChecked || row.count === 0) continue;

        if (zipFiles > 0 && zipBytes + row.byteSize > MAX_GROUP_BYTES) await flushZip();

        // One file at a time, so a large selection doesn't open many connections to Storage.
        const blob = await downloadColdStorageFile(row.path);
        zip.file(`P${row.pid}/${row.table}/${fileNameFor(row)}`, blob);
        zipBytes += blob.size;
        zipFiles += 1;
        setDownloadListItemStatus(idx, "ok");
      }

      await flushZip();
      notify.success("Download ready");
    } catch (error) {
      notify.error("Failed to download data", error instanceof Error ? error.message : "Unknown error");
    } finally {
      setAllDownloadListItemsStatus(null);
    }
  }, [campaign?.id, downloadList, setDownloadListItemStatus, setAllDownloadListItemsStatus]);

  const isSomethingDownloading = useMemo(() => {
    return downloadList.some((row) => row.downloadStatus === "loading");
  }, [downloadList]);

  const generatePreviewData = useCallback(async (row: DownloadFileRow) => {
    setPreviewStatus("loading");
    try {
      const data = await previewColdStorageFile(row.path);
      setPreviewData(data);
      setSelectedPreviewRow(row);
      setPreviewStatus("ok");
    } catch (error) {
      notify.error("Failed to load preview", error instanceof Error ? error.message : "Unknown error");
      setPreviewStatus("error");
    }
  }, []);

  const selectedDataCount = useMemo(() => {
    return downloadList.filter((row) => row.isChecked).length;
  }, [downloadList]);

  return {
    selectedPreviewRow,
    previewStatus,
    previewData,
    selectedDataCount,
    isSomethingDownloading,
    generatePreviewData,
    downloadData,
    downloadAllData,
  };
}
