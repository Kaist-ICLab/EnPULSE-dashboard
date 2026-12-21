"use client";

import { DeviceType } from "@/types/survey";
import { Checkbox, Label } from "flowbite-react";
import { useId } from "react";

const DEVICE_LABELS: Partial<Record<number, string>> = {
  [DeviceType.Phone]: "Phone",
  [DeviceType.Watch]: "Watch",
};

/**
 * Checkbox list for choosing which devices collect a sensor (campaign_table.device_type),
 * offering the devices in campaign_table.allowed_device_type. At least one must stay checked.
 */
const DeviceTypeSelector: React.FC<{
  allowedDeviceTypes: Readonly<DeviceType[]>;
  deviceTypes: DeviceType[];
  onChange: (deviceTypes: DeviceType[]) => void;
}> = ({ allowedDeviceTypes, deviceTypes, onChange }) => {
  const id = useId();

  return (
    <div className="flex flex-row items-center gap-4">
      <span className="text-sm font-medium whitespace-nowrap text-gray-900">Collect From</span>
      {allowedDeviceTypes.map((device) => {
        const checked = deviceTypes.includes(device);
        const isLastChecked = checked && deviceTypes.length === 1;
        return (
          <div key={device} className="flex items-center gap-2">
            <Checkbox
              id={`${id}-${device}`}
              checked={checked}
              disabled={isLastChecked}
              onChange={() => onChange(checked ? deviceTypes.filter((d) => d !== device) : [...deviceTypes, device])}
            />
            <Label
              htmlFor={`${id}-${device}`}
              className={isLastChecked ? "cursor-not-allowed" : "cursor-pointer"}
              title={isLastChecked ? "At least one device must be selected" : undefined}
            >
              {DEVICE_LABELS[device] ?? `Device ${device}`}
            </Label>
          </div>
        );
      })}
    </div>
  );
};

export default DeviceTypeSelector;
