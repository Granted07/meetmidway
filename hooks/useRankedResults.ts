"use client";

import { useEffect, useMemo, useState } from "react";
import { RESULTS_PAGE_SIZE } from "../lib/constants";
import { sortVenues } from "../lib/geo/scoring";
import type { Goal, ScoredVenue } from "../lib/types";

// Ranking and "Show more" paging, shared by the solo finder and live sessions.
export function useRankedResults(scored: ScoredVenue[] | null, goal: Goal) {
  const [active, setActive] = useState(0);
  const [visibleCount, setVisibleCount] = useState(RESULTS_PAGE_SIZE);

  // Every candidate, best first. Only the first `visibleCount` are shown.
  const ranked = useMemo(() => (scored ? sortVenues(scored, goal) : []), [scored, goal]);
  const visible = useMemo(() => ranked.slice(0, visibleCount), [ranked, visibleCount]);
  const hasMore = ranked.length > visibleCount;

  const showMore = (): void => setVisibleCount((count) => count + RESULTS_PAGE_SIZE);

  // New results or a new goal start again from the top.
  useEffect(() => {
    setActive(0);
    setVisibleCount(RESULTS_PAGE_SIZE);
  }, [scored, goal]);

  return { ranked, visible, hasMore, showMore, active, setActive };
}