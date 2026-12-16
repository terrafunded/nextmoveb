import { redirect } from "next/navigation";
import { LogoStacked } from "@/components/shell";
import { getMember } from "@/lib/auth";
import { PinForm } from "./pin-form";

export const metadata = { title: "Enter PIN" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; link?: string }>;
}) {
  if (await getMember()) redirect("/opportunities");
  const { error, link } = await searchParams;
  const message =
    error === "invalid" ? "Incorrect PIN. Try again." :
    error === "locked" ? "Too many attempts. Try again in a few minutes." :
    error === "unavailable" ? "Could not open the workspace. Please try again shortly." :
    link === "expired" ? "This link has expired. Enter the PIN to continue." : null;

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-8 bg-night px-4 py-10">
      <LogoStacked width={148} />
      <section className="card w-full max-w-[376px] rounded-[22px] px-6 py-8 shadow-xl sm:px-9">
        <h1 className="m-0 mb-6 text-center text-[22px] leading-7 font-bold tracking-tight">
          <label htmlFor="pin">Enter your 4-digit PIN</label>
        </h1>
        <PinForm message={message} />
      </section>
    </main>
  );
}
