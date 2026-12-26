"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

/** How far a finger has to pull the top of the page down to ask for a refresh. */
const PULL = 80;

/**
 * An app opened from the iPhone Home Screen has no reload button. This fetches the page again
 * when the app is brought back, and when the page is pulled down from its top. It does neither
 * while a form holds something that is not saved yet.
 */
export function Refresh() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [held, setHeld] = useState(false);
  const edited = useRef(new Set<Element>());

  useEffect(() => {
    // A refresh that cannot reach the server, or that meets a new version, reloads the whole page.
    const unsaved = () => [...edited.current].some((element) => element.isConnected);
    const refresh = () => {
      if (navigator.onLine && !unsaved()) startTransition(() => router.refresh());
    };

    // The filters on History are kept in the address, so they are never lost.
    const onEdit = ({ target }: Event) => {
      if (target instanceof Element && target.closest("form:not(.filters)")) edited.current.add(target);
    };
    const onReset = ({ target }: Event) => {
      for (const element of edited.current) if ((target as Element).contains(element)) edited.current.delete(element);
    };
    const onReturn = () => {
      if (document.visibilityState === "visible") refresh();
    };

    // Safari pulls to refresh by itself. Only the Home Screen app needs this.
    const installed = (navigator as { standalone?: boolean }).standalone === true || matchMedia("(display-mode: standalone)").matches;
    let start: { x: number; y: number } | null = null;
    let message: ReturnType<typeof setTimeout>;
    const onStart = ({ touches, target }: TouchEvent) => {
      const typing = target instanceof Element && target.closest("textarea");
      start = installed && !typing && touches.length === 1 && window.scrollY <= 0 ? { x: touches[0].clientX, y: touches[0].clientY } : null;
    };
    const onEnd = ({ changedTouches }: TouchEvent) => {
      if (!start) return;
      const down = changedTouches[0].clientY - start.y;
      const across = Math.abs(changedTouches[0].clientX - start.x);
      start = null;
      if (down < PULL || across > down / 2 || window.scrollY > 0) return;
      if (!unsaved()) return refresh();
      setHeld(true);
      clearTimeout(message);
      message = setTimeout(() => setHeld(false), 3000);
    };

    document.addEventListener("input", onEdit);
    document.addEventListener("change", onEdit);
    document.addEventListener("reset", onReset);
    document.addEventListener("visibilitychange", onReturn);
    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchend", onEnd);
    return () => {
      clearTimeout(message);
      document.removeEventListener("input", onEdit);
      document.removeEventListener("change", onEdit);
      document.removeEventListener("reset", onReset);
      document.removeEventListener("visibilitychange", onReturn);
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchend", onEnd);
    };
  }, [router]);

  return (
    <p className="refreshing" role="status">
      {pending ? <span>Refreshing…</span> : held ? <span>Not refreshed, so what you typed stays</span> : null}
    </p>
  );
}
