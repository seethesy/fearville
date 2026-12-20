'use client';

/**
 * A puzzle's section tabs on narrow screens (the Sphinx's Street and Clues,
 * the Ritual's Omens, Grimoire and altar): one pressed button per section,
 * grouped and named for screen readers. Shared by the Night Rite and the
 * Puzzle Room.
 */
export function SectionTabs<View extends string>({
  label,
  className,
  views,
  view,
  onChange,
}: {
  label: string;
  className: string;
  views: { view: View; label: string }[];
  view: View;
  onChange: (view: View) => void;
}) {
  return (
    <fieldset className={`ritual-tabs ${className}`}>
      <legend className="sr-only">{label}</legend>
      {views.map((entry) => (
        <button
          type="button"
          key={entry.view}
          aria-pressed={view === entry.view}
          onClick={() => onChange(entry.view)}
        >
          {entry.label}
        </button>
      ))}
    </fieldset>
  );
}
