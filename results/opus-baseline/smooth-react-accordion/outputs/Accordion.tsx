import { useId, useLayoutEffect, useRef, useState } from "react";
import "./accordion.css";

type Item = { question: string; answer: string };

// Ease-out: moves from the very first frame, then settles softly.
// A curve that starts slowly would bring back the "pause" on close.
const EASING = "cubic-bezier(0.33, 1, 0.68, 1)";

// Short answers open quickly, long ones get a little more time, but it never drags.
const durationFor = (distance: number) => Math.min(400, 160 + distance * 0.4);

export function Accordion({ items }: { items: Item[] }) {
  const [open, setOpen] = useState<number | null>(null);

  return (
    <div className="accordion">
      {items.map((item, i) => (
        <AccordionItem
          key={item.question}
          item={item}
          isOpen={open === i}
          onToggle={() => setOpen((current) => (current === i ? null : i))}
        />
      ))}
    </div>
  );
}

type AccordionItemProps = { item: Item; isOpen: boolean; onToggle: () => void };

function AccordionItem({ item, isOpen, onToggle }: AccordionItemProps) {
  const id = useId();
  const buttonId = `${id}-button`;
  const panelId = `${id}-panel`;

  const panelRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const animationRef = useRef<Animation | null>(null);
  const wasOpen = useRef(isOpen);

  // Runs after React has toggled the class and before the browser paints,
  // so the instant CSS change is never shown: the animation owns the first frame.
  useLayoutEffect(() => {
    if (wasOpen.current === isOpen) return; // first render: nothing to animate
    wasOpen.current = isOpen;

    const panel = panelRef.current;
    const content = contentRef.current;
    if (!panel || !content) return;

    // Start from where the panel is right now. If the previous animation is
    // still running (a quick second click), continue from its current height.
    const running = animationRef.current?.playState === "running";
    const from = running ? panel.offsetHeight : isOpen ? 0 : content.offsetHeight;
    const to = isOpen ? content.offsetHeight : 0;

    animationRef.current?.cancel();
    animationRef.current = null;

    if (from === to || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // One property, exact pixel values: no dead time and no max-height guessing.
    // Keep the answer visible while it closes. When the animation ends, the CSS
    // resting state (height: auto when open, 0 + hidden when closed) takes over.
    animationRef.current = panel.animate(
      [
        { height: `${from}px`, visibility: "visible" },
        { height: `${to}px`, visibility: "visible" },
      ],
      { duration: durationFor(Math.abs(to - from)), easing: EASING },
    );
  }, [isOpen]);

  return (
    <div className={`accordion-item${isOpen ? " is-open" : ""}`}>
      <button
        type="button"
        id={buttonId}
        className="accordion-header"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={onToggle}
      >
        {item.question}
        <span className="chevron" aria-hidden="true">⌄</span>
      </button>
      <div
        id={panelId}
        ref={panelRef}
        className="accordion-panel"
        role="region"
        aria-labelledby={buttonId}
      >
        <div ref={contentRef} className="accordion-content">
          <p>{item.answer}</p>
        </div>
      </div>
    </div>
  );
}
