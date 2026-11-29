export function ConceptMap() {
  return (
    <div className="relative overflow-hidden rounded-xl border border-border bg-black/25 p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
          graph shape
        </span>
        <span className="rounded-full border border-border px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
          illustrative
        </span>
      </div>
      <svg
        viewBox="0 0 420 238"
        role="img"
        aria-label="Illustrative prerequisite graph with units, topics, and concepts"
        className="h-auto w-full"
      >
        <defs>
          <linearGradient id="edge" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" stopColor="#7cf5c4" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#f0c674" stopOpacity="0.45" />
          </linearGradient>
        </defs>

        <g stroke="url(#edge)" strokeWidth="1.2" fill="none">
          <path d="M74 48 C 132 48, 132 98, 190 98" />
          <path d="M74 48 C 132 48, 132 174, 190 174" />
          <path d="M190 98 C 248 98, 248 62, 312 62" />
          <path d="M190 98 C 248 98, 248 134, 312 134" />
          <path d="M190 174 C 248 174, 248 202, 312 202" />
          <path d="M190 174 C 248 174, 248 150, 312 150" strokeDasharray="4 4" />
        </g>

        <g>
          <rect x="28" y="32" width="92" height="32" rx="8" fill="#0f211b" stroke="#2a4a3e" />
          <text x="74" y="52" textAnchor="middle" fill="#d9eee5" fontSize="11">
            unit
          </text>
        </g>

        <g>
          <rect x="150" y="82" width="96" height="32" rx="8" fill="#10231d" stroke="#2f5547" />
          <text x="198" y="102" textAnchor="middle" fill="#d9eee5" fontSize="11">
            topic
          </text>
        </g>

        <g>
          <rect x="150" y="158" width="96" height="32" rx="8" fill="#10231d" stroke="#2f5547" />
          <text x="198" y="178" textAnchor="middle" fill="#d9eee5" fontSize="11">
            topic
          </text>
        </g>

        <g>
          <rect x="300" y="46" width="94" height="32" rx="8" fill="#13261e" stroke="#3d6b56" />
          <text x="347" y="66" textAnchor="middle" fill="#d9eee5" fontSize="11">
            concept
          </text>
        </g>
        <g>
          <rect x="300" y="118" width="94" height="32" rx="8" fill="#13261e" stroke="#3d6b56" />
          <text x="347" y="138" textAnchor="middle" fill="#d9eee5" fontSize="11">
            concept
          </text>
        </g>
        <g>
          <rect x="300" y="186" width="94" height="32" rx="8" fill="#1a251d" stroke="#6b5a34" />
          <text x="347" y="206" textAnchor="middle" fill="#f0dfb8" fontSize="11">
            concept
          </text>
        </g>

        <g fill="#7cf5c4">
          <circle cx="74" cy="48" r="2.4" />
          <circle cx="198" cy="98" r="2.4" />
          <circle cx="198" cy="174" r="2.4" />
        </g>
        <g fill="#f0c674">
          <circle cx="347" cy="62" r="2.4" />
          <circle cx="347" cy="134" r="2.4" />
          <circle cx="347" cy="202" r="2.4" />
        </g>
      </svg>
      <p className="mt-2 text-[11px] leading-4 text-muted-foreground">
        The studio now renders real generated graphs. This remains an illustrative sketch; learner
        states are planned for later phases.
      </p>
    </div>
  );
}
