"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Tells the server the device's time zone, so that "Today" is right in Hong Kong and in Indonesia. */
export function TimeZone({ cookie, known }: { cookie: string; known?: string }) {
  const router = useRouter();
  useEffect(() => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!zone || zone === known) return;
    document.cookie = `${cookie}=${encodeURIComponent(zone)}; path=/; max-age=31536000; samesite=lax`;
    // Without the cookie another refresh would only find the same answer.
    if (document.cookie.includes(encodeURIComponent(zone))) router.refresh();
  }, [cookie, known, router]);
  return null;
}
