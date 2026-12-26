/* A scene composed of several painted images takes one text alternative. */
/* eslint-disable jsx-a11y/prefer-tag-over-role */
import { DIAGRAM_ALT, type RiteDiagram } from '@/lib/tutorials/diagrams';
import type { Tutorial } from '@/lib/tutorials/types';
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

/** What one Night Rite guide says, under its title: each step with its
 * picture. */
export function RiteGuide({
  guide,
}: {
  guide: Pick<Tutorial, 'summary' | 'steps'>;
}) {
  return (
    <div className="rite-guide">
      <p className="rite-guide-summary">{guide.summary}</p>
      <ol>
        {guide.steps.map((s) => (
          <li key={s.title}>
            {s.diagram && <RiteDiagramArt name={s.diagram} />}
            <h4>{s.title}</h4>
            <p>{s.body}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
