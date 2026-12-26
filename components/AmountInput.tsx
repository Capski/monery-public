"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { Currency } from "@/lib/money";
import { pasteAmount, typeAmount } from "@/lib/typing";

/** An amount box that puts commas between the thousands while you type. */
export function AmountInput({ name, currency, defaultValue = "", placeholder }: {
  name: string;
  currency: Currency;
  defaultValue?: string;
  placeholder?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState({ text: defaultValue, caret: defaultValue.length, fromComma: false });

  // Changing the text moves the caret to the end, so put it back where the person was typing.
  useLayoutEffect(() => {
    if (document.activeElement === input.current) input.current?.setSelectionRange(typed.caret, typed.caret);
  }, [typed]);

  return (
    <input
      ref={input}
      name={name}
      inputMode="decimal"
      autoComplete="off"
      required
      placeholder={placeholder}
      value={typed.text}
      onChange={(event) => {
        const { value, selectionStart } = event.target;
        const how = (event.nativeEvent as InputEvent).inputType ?? "";
        const byKey = /^(insertText|insertCompositionText|delete|history)/.test(how);
        setTyped(byKey ? typeAmount(typed, value, selectionStart ?? value.length, currency) : pasteAmount(value, currency));
      }}
    />
  );
}
