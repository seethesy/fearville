/* A scene composed of several painted images takes one text alternative. */
/* eslint-disable jsx-a11y/prefer-tag-over-role */
import { DIAGRAM_ALT, type RiteDiagram } from '@/lib/tutorials/diagrams';
import { tutorial } from '@/lib/tutorials/content';
import { RiteScene } from './rite-scenes';

// A Night Rite guide picture: a static scene drawn with the live puzzle art
// (rite-scenes.tsx), announced as one image with its text alternative.
export function RiteDiagramArt({ name }: { name: RiteDiagram }) {
  return (
    <div
      className="rite-diagram"
      role="img"
      aria-label={DIAGRAM_ALT[name]}
      data-diagram={name}
    >
      <div aria-hidden="true">
        <RiteScene name={name} />
      </div>
    </div>
  );
}

// Night Rite guides for the Rules section: the player's own pattern, every
// pattern for the Storyteller, or every pattern in the standalone reference.
// `anchor` gives each guide an id; `shows` hides guides a search filters out.
export function RiteGuides({
  patterns,
  anchor,
  shows,
}: {
  patterns: string[];
  anchor?: (pattern: string) => string;
  shows?: (id: string) => boolean;
}) {
  const guides = patterns.flatMap((pattern) => {
    const guide = tutorial(`guide.${pattern}`);
    return guide ? [{ pattern, guide }] : [];
  });
  if (!guides.length) return null;
  return (
    <div className="rite-guides">
      {guides.map(({ pattern, guide: g }) => {
        const id = anchor?.(pattern);
        return (
          <article
            key={g.id}
            id={id}
            className="rite-guide"
            hidden={!!id && !!shows && !shows(id)}
          >
            <h3>{g.title}</h3>
            <p className="rite-guide-summary">{g.summary}</p>
            <ol>
              {g.steps
                .filter((s) => !s.platforms || s.platforms.includes('web'))
                .map((s) => (
                  <li key={s.title}>
                    {s.diagram && <RiteDiagramArt name={s.diagram} />}
                    <h4>{s.title}</h4>
                    <p>{s.body}</p>
                  </li>
                ))}
            </ol>
          </article>
        );
      })}
    </div>
  );
}
