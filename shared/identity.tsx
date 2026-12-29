import { BusFront, LoaderCircle } from "lucide-react";

export function Wordmark() {
  return (
    <span className="wordmark">
      <svg
        viewBox="0 0 52 40"
        width="48"
        height="37"
        fill="none"
        aria-hidden="true"
      >
        <g transform="translate(6 0) skewX(-9)">
          <path
            d="M10 13Q11 3 19 3H36Q44 3 45 13V30Q45 34 41 34H12Q8 34 8 30Z"
            fill="currentColor"
          />
          <path d="M14 11Q14 9 16 9H37Q40 9 40 12V20H13Z" fill="white" />
          <path
            d="M21 6H32M16 26H20M33 26H37"
            stroke="white"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M13 34V36M39 34V36"
            stroke="currentColor"
            strokeWidth="6"
            strokeLinecap="round"
          />
          <path
            d="M2 15H11M-2 21H9M1 27H11"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </g>
      </svg>
      <span>
        Bus<b>Ease</b>
      </span>
    </span>
  );
}

export function Spinner() {
  return <LoaderCircle className="spinner" size={18} aria-hidden="true" />;
}

export function Pending({
  label = "Loading",
  layout = "list",
}: {
  label?: string;
  layout?: "list" | "cards" | "session" | "page";
}) {
  if (layout === "session")
    return (
      <div className="session-check" role="status">
        <BusFront size={26} />
        <span>{label}</span>
      </div>
    );
  return (
    <div className={"skeleton " + layout} role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      {[0, 1, 2].map((i) => (
        <div key={i} aria-hidden="true">
          <i />
          <span />
          <span />
        </div>
      ))}
    </div>
  );
}
