import type { Metadata } from "next";
import JoinForm from "../../components/JoinForm";
import { cleanCode } from "../../lib/session";

export const metadata: Metadata = { title: "Join" };

export default async function JoinPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  const { code } = await searchParams;
  return <JoinForm initialCode={cleanCode(code ?? "")} />;
}