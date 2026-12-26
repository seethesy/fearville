'use client';

import { Checkbox as CheckboxPrimitive } from '@base-ui/react/checkbox';

import { cn } from '@/lib/utils';
import { CheckIcon } from 'lucide-react';

function Checkbox({ className, ...props }: CheckboxPrimitive.Root.Props) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        'peer relative flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-(--shape-chip) bg-(--well) inset-ring-2 inset-ring-(--teal-line) after:absolute after:-inset-2.5 disabled:cursor-not-allowed disabled:brightness-[0.62] disabled:grayscale-[0.85] data-checked:bg-(--gold-mid) data-checked:text-(--gold-ink) data-checked:shadow-(--glow) data-checked:inset-ring-(--gold-top)',
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="grid place-content-center text-current [&>svg]:size-4 [&>svg]:stroke-[3.5]"
      >
        <CheckIcon />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export { Checkbox };
