export function ConceptMap() {
  return (
    <div className="relative overflow-hidden rounded-xl border border-border bg-muted/50 p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
          graph shape
        </span>
        <span className="rounded-full border border-border px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
          illustrative
        </span>
      </div>
      <svg
        viewBox="0 0 420 220"
        role="img"
        aria-label="Illustrative top-down prerequisite graph with units, topics, and concepts"
        className="h-auto w-full"
      >
        <defs>
          <linearGradient id="edge" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#2f8f6c" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#a8641c" stopOpacity="0.4" />
          </linearGradient>
        </defs>

        <g stroke="url(#edge)" strokeWidth="1.2" fill="none">
          <path d="M210 44 C 210 62, 100 62, 100 82" />
          <path d="M210 44 C 210 62, 320 62, 320 82" />
          <path d="M100 114 C 100 136, 60 136, 60 158" />
          <path d="M100 114 C 100 136, 140 136, 140 158" />
          <path d="M320 114 C 320 136, 280 136, 280 158" />
          <path d="M320 114 C 320 136, 360 136, 360 158" strokeDasharray="4 4" />
        </g>

        <g>
          <rect x="164" y="12" width="92" height="32" rx="8" fill="#ffffff" stroke="#b8ccbf" />
          <text x="210" y="32" textAnchor="middle" fill="#18221e" fontSize="11">
            unit
          </text>
        </g>
        <g>
          <rect x="52" y="82" width="96" height="32" rx="8" fill="#ffffff" stroke="#b8ccbf" />
          <text x="100" y="102" textAnchor="middle" fill="#18221e" fontSize="11">
            topic
          </text>
        </g>
        <g>
          <rect x="272" y="82" width="96" height="32" rx="8" fill="#ffffff" stroke="#b8ccbf" />
          <text x="320" y="102" textAnchor="middle" fill="#18221e" fontSize="11">
            topic
          </text>
        </g>
        <g>
          <rect x="12" y="158" width="96" height="32" rx="8" fill="#fff7eb" stroke="#d9b37c" />
          <text x="60" y="178" textAnchor="middle" fill="#7a4a12" fontSize="11">
            concept
          </text>
          <rect x="92" y="158" width="96" height="32" rx="8" fill="#fff7eb" stroke="#d9b37c" />
          <text x="140" y="178" textAnchor="middle" fill="#7a4a12" fontSize="11">
            concept
          </text>
          <rect x="232" y="158" width="96" height="32" rx="8" fill="#fff7eb" stroke="#d9b37c" />
          <text x="280" y="178" textAnchor="middle" fill="#7a4a12" fontSize="11">
            concept
          </text>
          <rect x="312" y="158" width="96" height="32" rx="8" fill="#fff7eb" stroke="#d9b37c" />
          <text x="360" y="178" textAnchor="middle" fill="#7a4a12" fontSize="11">
            concept
          </text>
        </g>

        <g fill="#1f7a5c">
          <circle cx="210" cy="44" r="2.4" />
          <circle cx="100" cy="114" r="2.4" />
          <circle cx="320" cy="114" r="2.4" />
        </g>
        <g fill="#a8641c">
          <circle cx="60" cy="158" r="2.4" />
          <circle cx="140" cy="158" r="2.4" />
          <circle cx="280" cy="158" r="2.4" />
          <circle cx="360" cy="158" r="2.4" />
        </g>
      </svg>
      <p className="mt-2 text-[11px] leading-4 text-muted-foreground">
        The studio renders real generated graphs top-down. Solid lines show hierarchy; dashed lines
        show prerequisites.
      </p>
    </div>
  );
}
