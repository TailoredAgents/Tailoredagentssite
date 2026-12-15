"use client";

import { useLayoutEffect, useRef, useState } from "react";

export function useConversationViewport() {
  const [shortViewport, setShortViewport] = useState(false);
  const workspace = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const element = workspace.current;
    if (!element) return;
    // Use the actual space below dashboard navigation / viewer notices. The
    // visual viewport also follows a phone's keyboard without a fixed offset.
    const viewport = window.visualViewport;
    const resize = () => {
      if (viewport && viewport.scale !== 1) return;
      // Anchor to the document, so focus-induced page scrolling cannot grow
      // the Inbox and create a second page scrollbar after a resize.
      const top = element.getBoundingClientRect().top + window.scrollY;
      const height = Math.max(0, (viewport?.height ?? window.innerHeight) + (viewport?.offsetTop ?? 0) - top);
      element.style.setProperty("--conversation-available-height", `${height}px`);
      element.dataset.short = String(height < 650);
      setShortViewport(height < 650);
    };
    resize();
    const observer = new ResizeObserver(resize);
    document.querySelectorAll(".dashboard-sidebar, .dashboard-readonly").forEach((node) => observer.observe(node));
    window.addEventListener("resize", resize);
    viewport?.addEventListener("resize", resize);
    viewport?.addEventListener("scroll", resize);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", resize);
      viewport?.removeEventListener("resize", resize);
      viewport?.removeEventListener("scroll", resize);
    };
  }, []);
  return { workspace, shortViewport };
}
