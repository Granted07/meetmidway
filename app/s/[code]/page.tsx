import type { Metadata } from "next";
import { notFound } from "next/navigation";
import SessionRoom from "../../../components/SessionRoom";
import { isValidCode } from "../../../lib/session";

export const metadata: Metadata = {
  title: "Live session",
  robots: { index: false, follow: false },
};

export default async function SessionPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const normalized = code.toUpperCase();
  if (!isValidCode(normalized)) notFound();
  return <SessionRoom key={normalized} code={normalized} customAvailable={!!process.env.GOOGLE_MAPS_API_KEY?.trim()} />;
}
