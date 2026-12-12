"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import NameGate from "../../../components/NameGate";
import { createSession, getStoredName } from "../../../lib/live/api";
import { sessionPath } from "../../../lib/session";

export default function NewSessionPage() {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  const started = useRef(false);
  const creating = useRef(false);

  const create = async (name: string): Promise<void> => {
    if (creating.current) return;
    creating.current = true;
    setError("");
    try {
      router.replace(sessionPath(await createSession(name)));
    } catch (caught) {
      creating.current = false;
      setError(caught instanceof Error ? caught.message : "Couldn't create a session.");
      setAsking(true);
    }
  };

  useEffect(() => {
    // Strict mode runs effects twice in dev: never create two sessions.
    if (started.current) return;
    started.current = true;
    const stored = getStoredName();
    if (stored) void create(stored);
    else setAsking(true);
  }, []);

  if (asking) return <NameGate host onSubmit={create} error={error} />;

  return (
    <main className="join" aria-busy="true">
      <h1 className="sr-only">Creating a session</h1>
      <span className="dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    </main>
  );
}
