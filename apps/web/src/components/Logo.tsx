interface LogoProps {
  className?: string;
}

/** Origineel Qweon-logo (628×150), transparant op wit. Breedte 168 px, 134 px op mobiel. */
export function Logo({ className = '' }: LogoProps) {
  return (
    <img
      src="/qweon-logo.png"
      alt="Qweon"
      width={168}
      height={40}
      className={`h-auto w-[134px] md:w-[168px] ${className}`}
    />
  );
}
