import { redirect } from "next/navigation";
import { getMember } from "@/lib/auth";

export default async function Home() {
  const member = await getMember();
  redirect(member ? "/opportunities" : "/login");
}
