/** The filter value that stands for spending that has no category yet. */
export const NO_CATEGORY_VALUE = "none";

export const SPENDING_CATEGORIES = [
  "Food & drink", "Groceries", "Transport", "Shopping", "Bills", "Subscriptions", "Home", "Health", "Fun", "Travel", "Other",
];
export const INCOME_CATEGORIES = ["Salary", "Gift", "Refund", "Other income"];

export function categoriesFor(kind: string): string[] {
  return kind === "spending" ? SPENDING_CATEGORIES : kind === "income" ? INCOME_CATEGORIES : [];
}

// Guesses from common Hong Kong and Indonesian names. A choice made in the app wins over these.
const RULES: [RegExp, string][] = [
  [/^(bank )?(admin|transfer) fee$/i, "Other"],
  // First, so that "Amazon Prime" is not taken for shopping.
  [/\b(claude|anthropic|openai|chatgpt|perplexity|midjourney|elevenlabs|grok|gemini|cursor|copilot|google (one|ai|workspace)|netflix|spotify|youtube ?premium|disney ?plus|amazon prime|prime video|icloud|apple\.com\/bill|notion|canva|capcut|adobe|dropbox|microsoft 365|github|subscr|subscription)\b|\bdisney\+/i, "Subscriptions"],
  [/\b(mtr|kmb|citybus|train|bus|minibus|tram|ferry|taxi|uber|gojek|goride|gocar|grab|transjakarta|krl|mrt|bluebird|pertamina|parking|parkir)\b|港鐵|鐵路|巴士|小巴|電車|渡輪|的士/i, "Transport"],
  [/\b(parknshop|park n shop|wellcome|market place|aeon|city'?super|donki|indomaret|alfamart|superindo|hypermart|ranch market|supermarket)\b|百佳|惠康|超市/i, "Groceries"],
  [/\b(starbucks|mcdonald'?s|kfc|cafe|coffee|kopi|restaurant|resto|warung|bakery|fairwood|cafe de coral|maxim'?s|foodpanda|keeta|gofood|7-?eleven|circle k|vending|pacific coffee)\b|美心|大家樂|大快活|餐廳|茶餐廳/i, "Food & drink"],
  [/\b(tokopedia|shopee|lazada|hktvmall|taobao|uniqlo|h&m|muji|ikea|amazon|decathlon)\b|淘寶/i, "Shopping"],
  [/\b(clp|hk electric|towngas|pln|pdam|telkomsel|indosat|xl|smartone|csl|hkbn|netvigator|indihome|biznet|bpjs)\b|中電|港燈|煤氣/i, "Bills"],
  [/\b(watsons|mannings|guardian|kimia farma|apotek|clinic|klinik|hospital|pharmacy|dental)\b|屈臣氏|萬寧/i, "Health"],
  [/\b(steam|cinema|cgv|xxi|playstation|nintendo|disney)\b/i, "Fun"],
  [/\b(cathay|garuda|airasia|traveloka|tiket\.com|agoda|booking\.com|airbnb|hotel|klook)\b/i, "Travel"],
];

export function guessCategory(merchant: string): string | null {
  return RULES.find(([pattern]) => pattern.test(merchant))?.[1] ?? null;
}
