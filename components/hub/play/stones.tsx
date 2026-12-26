/** A table code on six stones; the first empty one waits for the next sign. */
export function Stones({ code }: { code: string }) {
  return (
    <span className="stones figure" aria-hidden="true">
      {Array.from({ length: 6 }, (_, i) => (
        <span
          key={i}
          className="stone"
          data-next={i === code.length || undefined}
        >
          {code[i] && <b key={code[i]}>{code[i]}</b>}
        </span>
      ))}
    </span>
  );
}
