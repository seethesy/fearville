/** Six dots: this can be dragged. */
export function Grip() {
  return (
    <svg
      className="grip"
      viewBox="0 0 10 18"
      width="10"
      height="18"
      fill="currentColor"
      aria-hidden="true"
    >
      {[3, 9, 15].flatMap((y) =>
        [2, 8].map((x) => <circle key={`${x}:${y}`} cx={x} cy={y} r="1.7" />),
      )}
    </svg>
  );
}
