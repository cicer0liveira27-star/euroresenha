import type { DetailedHTMLProps, HTMLAttributes } from 'react';
type Props = DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & Record<string, unknown>;
declare module 'react' {
  namespace JSX { interface IntrinsicElements { 'entrada-3d': Props } }
}
export {};
