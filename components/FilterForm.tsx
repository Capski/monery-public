"use client";

import { useRouter } from "next/navigation";
import { useRef } from "react";
import { NO_CATEGORY_VALUE, SPENDING_CATEGORIES, INCOME_CATEGORIES } from "@/lib/categories";

export function FilterForm({ accounts, months, current, way }: {
  accounts: { id: string; name: string }[];
  months: { value: string; label: string }[];
  current: Record<"account" | "month" | "category" | "q", string>;
  way?: "in" | "out";
}) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const apply = () => {
    const entries = [...new FormData(form.current!)].filter(([, value]) => value) as [string, string][];
    router.replace(`/history?${new URLSearchParams(entries)}`, { scroll: false });
  };
  return (
    <form ref={form} className="filters" role="search" onSubmit={(event) => { event.preventDefault(); apply(); }}>
      <input type="search" name="q" placeholder="Search" aria-label="Search" enterKeyHint="search" defaultValue={current.q} />
      {way && <input type="hidden" name="way" value={way} />}
      <details open={Boolean(current.account || current.month || current.category)}>
        <summary className="quiet">Filters</summary>
        <div>
          <select name="account" aria-label="Account" defaultValue={current.account} onChange={apply}>
            <option value="">All accounts</option>
            {accounts.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <select name="month" aria-label="Month" defaultValue={current.month} onChange={apply}>
            <option value="">Any month</option>
            {months.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
          <select name="category" aria-label="Category" defaultValue={current.category} onChange={apply}>
            <option value="">All categories</option>
            <option value={NO_CATEGORY_VALUE}>No category yet</option>
            {[...SPENDING_CATEGORIES, ...INCOME_CATEGORIES].map((item) => <option key={item}>{item}</option>)}
          </select>
        </div>
      </details>
    </form>
  );
}
