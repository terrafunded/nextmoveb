import { redirect } from "next/navigation";
import { requestLinkAction } from "@/app/actions";
import { LogoStacked } from "@/components/shell";
import { getMember } from "@/lib/auth";
import { emailEnabled } from "@/lib/config";

export const metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string; link?: string }>;
}) {
  if (await getMember()) redirect("/opportunities");
  const { sent, link } = await searchParams;
  const canEmail = emailEnabled();

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="card flex w-full max-w-[420px] flex-col gap-6 px-6 pt-10 pb-6">
        <LogoStacked />
        <div>
          <h1 className="m-0 text-[22px] leading-7 font-bold">Sign in</h1>
          <p className="sm mt-1.5">
            This is a private workspace. You enter with a personal access link.
          </p>
        </div>

        {link === "expired" ? (
          <p className="sm rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-warn">
            That link is no longer valid. Ask for a new one.
          </p>
        ) : null}

        {sent === "1" ? (
          <p className="sm rounded-lg border border-line2 bg-s2 px-3 py-2">
            {canEmail
              ? "If that address has access, a new link is on its way. Check your inbox."
              : "Ask the person who invited you for a new access link."}
          </p>
        ) : null}

        {canEmail ? (
          <form action={requestLinkAction} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="lbl">Email</span>
              <input
                className="field"
                type="email"
                name="email"
                autoComplete="email"
                placeholder="you@example.com"
                required
              />
            </label>
            <button type="submit" className="btn bp">
              Email me a link
            </button>
          </form>
        ) : (
          <p className="sm">
            Open the access link you were sent. If it stopped working, ask the person who invited
            you for a new one.
          </p>
        )}
      </div>
    </main>
  );
}
