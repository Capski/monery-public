import { cookies } from "next/headers";
import { hongKongNow, localParts } from "./dates";

/** Set by components/TimeZone.tsx to the time zone of the device. */
export const ZONE_COOKIE = "zone";

export async function viewerZone(): Promise<string | undefined> {
  return (await cookies()).get(ZONE_COOKIE)?.value;
}

/** The date and time now where the person is, or in Hong Kong until the device has said where that is. */
export async function viewerNow(): Promise<{ day: string; time: string }> {
  const zone = await viewerZone();
  if (!zone) return hongKongNow();
  try {
    return localParts(new Date(), zone);
  } catch {
    return hongKongNow();
  }
}

export async function viewerToday(): Promise<string> {
  return (await viewerNow()).day;
}
