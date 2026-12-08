import { useId, useLayoutEffect, useRef, useState } from "react";
import "./accordion.css";

type Item = { question: string; answer: string };

const DURATION = 240;

function AccordionItem({
  item,
  isOpen,
  onToggle,
}: {
  item: Item;
  isOpen: boolean;
  onToggle: () => void;
}) {
  const id = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const animationRef = useRef<Animation | null>(null);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    const content = contentRef.current;
    if (!panel || !content) return;

    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let disposed = false;
    let contentHeight = content.getBoundingClientRect().height;

    const settle = () => {
      animationRef.current?.cancel();
      animationRef.current = null;
      panel.style.height = isOpen ? "auto" : "0px";
      panel.style.visibility = isOpen ? "visible" : "hidden";
    };

    const animateHeight = () => {
      // Read the displayed height before cancelling an interrupted animation.
      const from = panel.getBoundingClientRect().height;
      const to = isOpen ? contentHeight : 0;
      animationRef.current?.cancel();
      animationRef.current = null;

      // The underlying height stays natural when open, including after a resize.
      panel.style.height = isOpen ? "auto" : "0px";

      if (
        motionPreference.matches ||
        typeof panel.animate !== "function" ||
        Math.abs(to - from) < 1
      ) {
        settle();
        return;
      }

      panel.style.visibility = "visible";
      const distance = Math.min(1, Math.abs(to - from) / Math.max(contentHeight, 1));
      const animation = panel.animate(
        [{ height: `${from}px` }, { height: `${to}px` }],
        {
          duration: DURATION * distance,
          easing: "cubic-bezier(0.2, 0, 0, 1)",
        },
      );
      animationRef.current = animation;
      animation.onfinish = () => {
        if (!disposed && animationRef.current === animation) settle();
      };
    };

    animateHeight();

    // Observe natural content, not the panel whose height changes every frame.
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => {
            const nextHeight = content.getBoundingClientRect().height;
            if (Math.abs(nextHeight - contentHeight) < 1) return;
            contentHeight = nextHeight;
            if (animationRef.current) animateHeight();
          });
    observer?.observe(content);

    const onMotionChange = () => {
      if (motionPreference.matches) settle();
    };
    motionPreference.addEventListener("change", onMotionChange);

    return () => {
      disposed = true;
      observer?.disconnect();
      motionPreference.removeEventListener("change", onMotionChange);
      if (animationRef.current) {
        // Preserve the visible height for a reversal, then release the animation.
        panel.style.height = `${panel.getBoundingClientRect().height}px`;
        animationRef.current.cancel();
        animationRef.current = null;
      }
    };
  }, [isOpen, item.answer]);

  return (
    <div className={`accordion-item${isOpen ? " is-open" : ""}`}>
      <button
        type="button"
        id={`${id}-trigger`}
        className="accordion-header"
        aria-expanded={isOpen}
        aria-controls={`${id}-panel`}
        onClick={onToggle}
      >
        <span>{item.question}</span>
        <span className="chevron" aria-hidden="true">⌄</span>
      </button>
      <div
        ref={panelRef}
        id={`${id}-panel`}
        className="accordion-panel"
        role="region"
        aria-labelledby={`${id}-trigger`}
        aria-hidden={!isOpen}
      >
        <div ref={contentRef} className="accordion-content">
          <p>{item.answer}</p>
        </div>
      </div>
    </div>
  );
}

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
