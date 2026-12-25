import { Button as ButtonPrimitive } from '@base-ui/react/button';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

// The shared buttons of app/styles/parts.css, at the small size unless `lg`.
const buttonVariants = cva(
  "shrink-0 select-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: 'primary',
        outline: 'secondary',
        secondary: 'secondary',
        ghost: '',
        destructive: 'danger',
        link: 'text-action',
      },
      size: {
        default: 'button-small',
        lg: '',
        icon: 'icon-button',
        'icon-sm': 'icon-button',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

function Button({
  className,
  variant = 'default',
  size = 'default',
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
