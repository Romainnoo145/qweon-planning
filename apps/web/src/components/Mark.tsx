interface MarkProps {
  className?: string;
}

/** Tandwielen uit het Qweon-logo, als merkteken waar het volledige logo niet past. */
export function Mark({ className = '' }: MarkProps) {
  return (
    <img
      src="/qweon-mark.png"
      alt="Qweon"
      width={135}
      height={135}
      className={`size-9 ${className}`}
    />
  );
}
