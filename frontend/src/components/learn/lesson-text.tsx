type Props = {
  text: string;
};

function Prose({ value }: { value: string }) {
  const blocks = value
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);

  return (
    <>
      {blocks.map((block, index) => {
        if (block.startsWith("### ")) {
          return (
            <h4 key={index} className="pt-1 text-sm font-semibold text-foreground">
              {block.slice(4)}
            </h4>
          );
        }
        if (block.startsWith("## ")) {
          return (
            <h3 key={index} className="pt-1 text-base font-semibold text-foreground">
              {block.slice(3)}
            </h3>
          );
        }
        if (block.startsWith("# ")) {
          return (
            <h3 key={index} className="pt-1 text-lg font-semibold text-foreground">
              {block.slice(2)}
            </h3>
          );
        }
        return (
          <p key={index} className="whitespace-pre-line">
            {block}
          </p>
        );
      })}
    </>
  );
}

/**
 * Small, dependency-free renderer for the stored concept description. It keeps
 * paragraphs readable and supports fenced code without pretending to render a
 * richer lesson format that the backend does not produce yet.
 */
export function LessonText({ text }: Props) {
  if (!text.trim()) {
    return <p className="text-sm text-muted-foreground">No description was recorded.</p>;
  }

  const parts = text.split("```");
  return (
    <div className="space-y-3 text-[15px] leading-7 text-foreground/85">
      {parts.map((part, index) => {
        if (index % 2 === 1) {
          const code = part.replace(/^[a-zA-Z0-9_-]+\n/, "").replace(/\n$/, "");
          return (
            <pre
              key={index}
              className="overflow-x-auto rounded-xl border border-border bg-[#f4f7f4] p-4 font-mono text-xs leading-6 text-foreground"
            >
              <code>{code}</code>
            </pre>
          );
        }
        return <Prose key={index} value={part} />;
      })}
    </div>
  );
}
