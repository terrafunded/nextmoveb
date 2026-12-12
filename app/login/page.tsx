import { redirect } from "next/navigation";
import { signInAction } from "@/app/actions";
import { LogoStacked } from "@/components/shell";
import { getMember } from "@/lib/auth";

export const metadata = { title: "Sign in" };

function waitText(minutes: number): string {
  if (minutes >= 120) return `about ${Math.round(minutes / 60)} hours`;
  if (minutes >= 60) return "about an hour";
  return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; minutes?: string; link?: string }>;
}) {
  if (await getMember()) redirect("/opportunities");
  const { error, minutes, link } = await searchParams;
  const wait = Math.min(Math.max(Number(minutes) || 15, 1), 24 * 60);

  return (
    <main className="night flex min-h-screen items-center justify-center px-4 py-10">
      <div className="card flex w-full max-w-[420px] flex-col gap-6 px-6 pt-10 pb-6">
        <LogoStacked />
        <h1 className="m-0 text-[22px] leading-7 font-bold">Sign in</h1>

        {error === "invalid" ? (
          <p role="alert" className="sm rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-warn">
            That user name or password is not right.
          </p>
        ) : null}
        {error === "locked" ? (
          <p role="alert" className="sm rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-warn">
            Too many wrong tries. Try again in {waitText(wait)}.
          </p>
        ) : null}
        {link === "expired" ? (
          <p role="alert" className="sm rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-warn">
            That link is no longer valid. Sign in with your user name and password.
          </p>
        ) : null}

        <form action={signInAction} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="lbl">User name</span>
            <input
              className="field"
              type="text"
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="lbl">Password</span>
            <input
              className="field"
              type="password"
              name="password"
              autoComplete="current-password"
              required
            />
          </label>
          <button type="submit" className="btn bp">
            Sign in
          </button>
        </form>
      </div>
    </main>
  );
}
