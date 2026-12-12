// Stop scheduling frames when the canvas leaves the viewport or the tab is hidden.
export function visibleFrames(element: Element, draw: FrameRequestCallback) {
  let frame = 0;
  let visible = false;
  const tick = (time: number) => {
    draw(time);
    frame = requestAnimationFrame(tick);
  };
  const refresh = () => {
    cancelAnimationFrame(frame);
    if (visible && !document.hidden) frame = requestAnimationFrame(tick);
  };
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    refresh();
  });
  observer.observe(element);
  document.addEventListener("visibilitychange", refresh);
  return () => {
    observer.disconnect();
    document.removeEventListener("visibilitychange", refresh);
    cancelAnimationFrame(frame);
  };
}
