import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { signInAction } from "@/app/actions";
import { SimpleForm } from "@/components/SimpleForm";
import { isSignedIn } from "@/lib/auth";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage() {
  if (await isSignedIn()) redirect("/");
  return (
    <main className="login">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon-192.png" alt="" />
      <h1>Sign in to monery</h1>
      <SimpleForm action={signInAction} button="Sign in" busy="Signing in…">
        <label className="field">
          <span>Password</span>
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
      </SimpleForm>
    </main>
  );
}
