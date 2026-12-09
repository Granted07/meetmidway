"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { generateCode, sessionPath } from "../lib/session";

export default function SiteHeader() {
  const router = useRouter();

  return (
    <header className="site-header">
      <Link href="/" className="brand" aria-label="MeetMidway home">
        <svg className="brand-mark" viewBox="0 0 24 24" aria-hidden="true">
          <rect x="2" y="2" width="20" height="20" />
          <path d="M2 2l10 10L22 2M2 22l10-10 10 10" />
        </svg>
        <span>MeetMidway</span>
      </Link>

      <nav>
        <Link href="/join" className="nav-link">
          Join
        </Link>
        <button
          type="button"
          className="nav-cta"
          onClick={() => router.push(sessionPath(generateCode(), true))}
        >
          Go live
        </button>
      </nav>
    </header>
  );
}