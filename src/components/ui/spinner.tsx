import type { SVGAttributes } from 'react';
import { LoaderCircle } from 'lucide-react';

type SpinnerProps = SVGAttributes<SVGSVGElement> & {
  label?: string;
};

export function Spinner({
  label = 'Loading',
  className = '',
  ...props
}: SpinnerProps) {
  return (
    <span className="inline-flex shrink-0 items-center" role="status">
      <LoaderCircle
        aria-hidden="true"
        size={16}
        className={`motion-safe:animate-spin ${className}`}
        {...props}
      />
      <span className="sr-only">{label}</span>
    </span>
  );
}
