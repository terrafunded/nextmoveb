import Link from "next/link";
import { enterAction } from "@/app/actions";
import { LogoStacked } from "@/components/shell";
import { peekAccessLink } from "@/lib/auth";

export const metadata = { title: "Enter" };

export default async function EnterPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const member = await peekAccessLink(token);
  const firstName = member?.name.trim().split(/\s+/)[0];

  return (
    <main className="night flex min-h-screen items-center justify-center px-4 py-10">
      <div className="card flex w-full max-w-[420px] flex-col gap-6 px-6 pt-10 pb-6">
        <LogoStacked />
        {member ? (
          <>
            <div>
              <h1 className="m-0 text-[22px] leading-7 font-bold">
                {firstName ? `Welcome, ${firstName}` : "Welcome"}
              </h1>
              <p className="sm mt-1.5">
                This link is yours. It keeps this device signed in for 60 days.
              </p>
            </div>
            <form action={enterAction}>
              <input type="hidden" name="token" value={token} />
              <button type="submit" className="btn bp w-full">
                Enter
              </button>
            </form>
          </>
        ) : (
          <>
            <div>
              <h1 className="m-0 text-[22px] leading-7 font-bold">This link is no longer valid</h1>
              <p className="sm mt-1.5">Sign in with your user name and password.</p>
            </div>
            <Link href="/login" className="btn bs">
              Go to sign in
            </Link>
          </>
        )}
      </div>
    </main>
  );
}
