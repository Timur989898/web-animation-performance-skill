import { useState } from "react";
import "./accordion.css";

type Item = { question: string; answer: string };

export function Accordion({ items }: { items: Item[] }) {
  const [open, setOpen] = useState<number | null>(null);

  return (
    <div className="accordion">
      {items.map((item, i) => (
        <div key={item.question} className={`accordion-item ${open === i ? "is-open" : ""}`}>
          <div className="accordion-header" onClick={() => setOpen(open === i ? null : i)}>
            {item.question}
            <span className="chevron">⌄</span>
          </div>
          <div className="accordion-panel">
            <p>{item.answer}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
