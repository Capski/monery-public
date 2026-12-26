const PATHS = {
  wallet: "M4 7.5h14a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h10M16.5 13.7h.01",
  list: "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01",
  chart: "M5 20v-8M12 20V4M19 20v-11",
  plus: "M12 5v14M5 12h14",
  move: "M4 8h15l-4-4M20 16H5l4 4",
  person: "M8.5 8a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0M5 20a7 7 0 0 1 14 0",
  food: "M6 3v7a2 2 0 0 0 4 0V3M8 12v9M17 3c-2 1-3 4-3 8h3v10",
  cart: "M3 4h2l2.4 11h10.2L20 8H6.2M9 20h.01M17 20h.01",
  train: "M8 3h8a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3M5 11h14M9 21l1.5-4M15 21l-1.5-4",
  bag: "M5 8h14l-1 13H6ZM9 8V6a3 3 0 0 1 6 0v2",
  bill: "M6 3h12v18l-3-2-3 2-3-2-3 2ZM9 8h6M9 12h6",
  repeat: "M4 12V9a3 3 0 0 1 3-3h12l-3-3M20 12v3a3 3 0 0 1-3 3H5l3 3",
  home: "M4 11l8-7 8 7M6 10v10h12V10",
  health: "M12 20S4 15 4 9.5A4 4 0 0 1 12 7a4 4 0 0 1 8 2.5C20 15 12 20 12 20",
  fun: "M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4Z",
  travel: "M3 13l18-9-7 17-3-7Z",
  dots: "M6 12h.01M12 12h.01M18 12h.01",
  question: "M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2M12 18h.01",
};

export type IconName = keyof typeof PATHS;

const CATEGORY_ICONS: Record<string, IconName> = {
  "Food & drink": "food", Groceries: "cart", Transport: "train", Shopping: "bag", Bills: "bill",
  Subscriptions: "repeat", Home: "home", Health: "health", Fun: "fun", Travel: "travel", Other: "dots",
};

export const categoryIcon = (category: string | null): IconName => (category && CATEGORY_ICONS[category]) || "question";

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
