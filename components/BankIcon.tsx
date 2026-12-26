const BADGES: Record<string, [letter: string, colour: string]> = {
  hsbc_hk: ["H", "#8c3b3b"], hsbc_visa: ["V", "#2f4a7c"], octopus: ["O", "#a5641e"],
  bca: ["B", "#23618e"], bca_valas: ["B", "#23618e"], jago: ["J", "#7a5a9e"],
};

/** A plain letter badge for an account. */
export function BankIcon({ account }: { account: string }) {
  const [letter, colour] = BADGES[account] ?? ["?", "#666"];
  return <span className="bank" style={{ background: colour }} aria-hidden="true">{letter}</span>;
}
