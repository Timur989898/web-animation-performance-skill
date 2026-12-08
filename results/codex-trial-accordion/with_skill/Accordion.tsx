import { useId, useLayoutEffect, useRef, useState } from "react";
import "./accordion.css";

type Item = { question: string; answer: string };

const ENTER_MS = 220;
const EXIT_MS = 160;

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
  const [present, setPresent] = useState(isOpen);

  useLayoutEffect(() => {
    return () => {
      const animation = animationRef.current;
      animationRef.current = null;
      if (animation) {
        animation.onfinish = null;
        animation.cancel();
      }
    };
  }, []);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    const content = contentRef.current;
    if (!panel || !content) return;

    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const settle = () => {
      // Retain the exit's last frame until React has committed `hidden`.
      if (isOpen) {
        const animation = animationRef.current;
        animationRef.current = null;
        if (animation) {
          animation.onfinish = null;
          animation.cancel();
        }
      }
      setPresent(isOpen);
    };
    const onMotionChange = () => {
      if (media.matches) settle();
    };

    media.addEventListener("change", onMotionChange);

    if (media.matches || typeof content.animate !== "function") {
      settle();
    } else if (isOpen || !panel.hidden) {
      if (isOpen) setPresent(true);

      // Move only the clipped content: 220ms in, 160ms out, no layout per frame.
      // Space is added once on open and removed once the exit has finished.
      let animation = animationRef.current;
      if (!animation) {
        animation = content.animate(
          [
            { transform: "translateY(-100%)" },
            { transform: "translateY(0)" },
          ],
          {
            duration: ENTER_MS,
            // A new exit plays backward: mirror the curve for an immediate start.
            easing: isOpen
              ? "cubic-bezier(0.2, 0, 0, 1)"
              : "cubic-bezier(1, 0, 0.8, 1)",
            fill: "both",
          },
        );
        animation.pause();
        animation.currentTime = isOpen ? 0 : ENTER_MS;
        animationRef.current = animation;
      }

      // Reverse the running animation so rapid toggles retain their position.
      animation.playbackRate = isOpen ? 1 : -ENTER_MS / EXIT_MS;
      const currentAnimation = animation;
      animation.onfinish = () => {
        if (animationRef.current === currentAnimation) settle();
      };
      animation.play();
    }

    return () => media.removeEventListener("change", onMotionChange);
  }, [isOpen]);

  useLayoutEffect(() => {
    if (!isOpen && !present) {
      const animation = animationRef.current;
      animationRef.current = null;
      if (animation) {
        animation.onfinish = null;
        animation.cancel();
      }
    }
  }, [isOpen, present]);

  return (
    <div className={`accordion-item${isOpen ? " is-open" : ""}`}>
      <h3 className="accordion-heading">
        <button
          id={`${id}-trigger`}
          type="button"
          className="accordion-header"
          aria-expanded={isOpen}
          aria-controls={`${id}-panel`}
          onClick={onToggle}
        >
          {item.question}
          <span className="chevron" aria-hidden="true">⌄</span>
        </button>
      </h3>
      <div
        ref={panelRef}
        id={`${id}-panel`}
        className="accordion-panel"
        role="region"
        aria-labelledby={`${id}-trigger`}
        aria-hidden={!isOpen}
        hidden={!isOpen && !present}
      >
        <div ref={contentRef} className="accordion-panel-inner">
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
