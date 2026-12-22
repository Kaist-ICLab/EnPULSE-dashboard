"use client";
import { useCampaignStore } from "@/providers/CampaignStoreProvider";
import dayjs from "dayjs";
import Link from "next/link";

const TimeHeadline: React.FC = () => {
  const { campaign } = useCampaignStore((state) => state);

  if (campaign && dayjs(campaign.start_time).toDate() >= new Date()) {
    return (
      <div className="w-full bg-blue-700 py-1 text-center text-white">
        <span className="mr-3 font-bold">Campaign has not started yet</span>
        <Link href={`/campaigns/${campaign.id}/settings/general`} className="underline">
          Start study
        </Link>
      </div>
    );
  }
  if (campaign && dayjs(campaign.end_time).toDate() <= new Date()) {
    return (
      <div className="w-full bg-blue-700 py-1 text-center text-white">
        <span className="mr-3 font-bold">Campaign has ended</span>
        <Link href={`/campaigns/${campaign.id}/settings/general`} className="underline">
          Extend or remove campaign
        </Link>
      </div>
    );
  }
};

export default TimeHeadline;
