import type { Metadata } from "next";
import { notFound } from "next/navigation";
import SessionRoom from "../../../components/SessionRoom";
import { isValidCode } from "../../../lib/session";

export const metadata: Metadata = {
  title: "Live session",
  robots: { index: false, follow: false },
};

type SessionPageProps = {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ host?: string }>;
};

export default async function SessionPage({ params, searchParams }: SessionPageProps) {
  const { code } = await params;
  const { host } = await searchParams;
  const normalized = code.toUpperCase();
  if (!isValidCode(normalized)) notFound();
  return <SessionRoom code={normalized} host={host === "1"} />;
}