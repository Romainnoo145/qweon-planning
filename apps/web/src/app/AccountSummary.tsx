import { ROLE_LABELS, type Me } from '@/features/auth/api';
import { cn } from '@/lib/utils';
import { initialsOf } from '@/lib/initials';
import { personPhoto } from '@/lib/personPhotos';

export function Avatar({
  name,
  src,
  className = '',
}: {
  name: string;
  src?: string | null;
  className?: string;
}) {
  const photo = src ?? personPhoto(name);
  if (photo) {
    return (
      <img
        src={photo}
        alt=""
        aria-hidden="true"
        width={36}
        height={36}
        className={cn('size-9 shrink-0 rounded-full bg-gray-100 object-cover', className)}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-gray-800 text-theme-xs font-semibold text-white',
        className,
      )}
    >
      {initialsOf(name)}
    </span>
  );
}

/** Naam, organisatie en rol van de ingelogde gebruiker. */
export function AccountSummary({ me }: { me: Me }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar name={me.name} src={me.avatarUrl} />
      <div className="flex min-w-0 flex-col leading-tight">
        <span className="truncate text-theme-sm font-medium text-gray-700">{me.name}</span>
        <span className="mt-0.5 truncate text-theme-xs text-gray-500">{me.email}</span>
        <span className="truncate text-theme-xs text-gray-500">
          {me.organisation ? `${me.organisation.name}, ` : ''}
          {ROLE_LABELS[me.role]}
        </span>
      </div>
    </div>
  );
}
