import Link from "next/link";

export default function NotFound() {
  return (
    <main className="page">
      <h1>This page does not exist</h1>
      <Link className="quiet" href="/">Go to balances</Link>
    </main>
  );
}
