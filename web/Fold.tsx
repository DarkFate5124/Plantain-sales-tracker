import {ReactNode, useState} from 'react';
// A section that stays as the user left it, including after a save.
export default function Fold({
  className,
  start,
  waiting,
  children,
}: {
  className: string;
  start?: boolean;
  waiting?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(!!start);
  return (
    <details
      className={className}
      open={open || waiting}
      onToggle={e => {
        if (e.target === e.currentTarget) setOpen(e.currentTarget.open);
      }}
    >
      {children}
    </details>
  );
}
