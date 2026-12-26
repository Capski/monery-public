"use client";

import { useActionState } from "react";
import type { FormState } from "@/app/actions";

/** A form with one button that shows the error its action returns. */
export function SimpleForm({ action, button, busy, children }: {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  button: string;
  busy: string;
  children: React.ReactNode;
}) {
  const [state, submit, pending] = useActionState(action, {});
  return (
    <form className="stack" action={submit}>
      {children}
      {state.error && <p className="error" role="alert">{state.error}</p>}
      <button className="button" disabled={pending}>{pending ? busy : button}</button>
    </form>
  );
}
