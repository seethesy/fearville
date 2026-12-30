'use client';
import { CircleHelp } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { KEY, TOPICS, type Topic } from '@/lib/ai-games/key';
import { PageTitle } from './controls';

function Entry({ topic }: { topic: Topic }) {
  const { says, lists } = KEY[topic];
  return (
    <div className="ai-entry">
      {says.map((text) => (
        <p key={text}>{text}</p>
      ))}
      {lists.map(({ title, items }) => (
        <div key={title ?? topic}>
          {title && <strong>{title}</strong>}
          <dl>
            {items.map(([name, means]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{means}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}

/** A small button beside a setting. It opens what the setting means. */
export function What({ topic }: { topic: Topic }) {
  const { name } = KEY[topic];
  const label = `What this means: ${name}`;
  return (
    <Dialog>
      <DialogTrigger className="ai-what" aria-label={label} title={label}>
        <CircleHelp aria-hidden="true" />
      </DialogTrigger>
      <DialogContent className="action-dialog ai-dialog ai-key">
        <DialogHeader>
          <DialogTitle>{name}</DialogTitle>
        </DialogHeader>
        <Entry topic={topic} />
      </DialogContent>
    </Dialog>
  );
}

/** Everything there is to know about the settings, on one page. */
export function KeyPage({ onRecord }: { onRecord: () => void }) {
  return (
    <>
      <div className="ai-top">
        <PageTitle>What the settings mean</PageTitle>
        <button type="button" className="secondary" onClick={onRecord}>
          All games
        </button>
      </div>
      {TOPICS.map((topic) => (
        <section key={topic} className="panel">
          <h3>{KEY[topic].name}</h3>
          <Entry topic={topic} />
        </section>
      ))}
    </>
  );
}
