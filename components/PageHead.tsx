import Link from "next/link";
import { Icon } from "@/components/Icon";

/** A page's large title, with the button that adds a transaction. */
export function PageHead({ title }: { title: string }) {
  return (
    <div className="head">
      <h1>{title}</h1>
      <Link className="add" href="/add" aria-label="Add a transaction"><Icon name="plus" /></Link>
    </div>
  );
}
