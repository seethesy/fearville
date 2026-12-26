'use client';
/* Signs are button-based radios. */
/* eslint-disable jsx-a11y/prefer-tag-over-role */
import { SCRIPTS, type RoleScript } from '@/lib/game/types/setup';

export type ShopSign = { id: string; name: string; art: 'mask' | 'moon' };

const SIGNS: { id: RoleScript; art: ShopSign['art'] }[] = [
  { id: 'horrors', art: 'mask' },
  { id: 'holyMoonStars', art: 'moon' },
];

/** The signs of the scripts the app offers. */
export function scriptSigns(enabled: (script: string) => boolean): ShopSign[] {
  return SIGNS.filter(({ id }) => enabled(id)).map((sign) => ({
    ...sign,
    name: SCRIPTS[sign.id],
  }));
}

/** One script to choose, as a group of radio buttons. */
export function ShopSigns({
  signs,
  value,
  onChange,
  label,
  disabled,
}: {
  signs: ShopSign[];
  value: string;
  onChange: (id: string) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label}>
      {signs.map((sign) => (
        <button
          key={sign.id}
          type="button"
          role="radio"
          className="secondary full"
          aria-checked={sign.id === value}
          disabled={disabled}
          onClick={() => onChange(sign.id)}
        >
          {sign.name}
        </button>
      ))}
    </div>
  );
}
