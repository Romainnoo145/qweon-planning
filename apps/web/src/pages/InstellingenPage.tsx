import { KeyRound, LogOut, UserRound, UsersRound } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/Button';
import { useLogout, useMe } from '@/features/auth/session';
import { ChangePasswordPanel } from '@/features/auth/ChangePasswordPanel';
import { ProfilePanel } from '@/features/auth/ProfilePanel';
import { TeamPanel } from '@/features/team/TeamPanel';

const SECTIONS = [
  {
    id: 'profiel',
    label: 'Mijn profiel',
    icon: UserRound,
    description: 'Je foto en persoonlijke gegevens.',
  },
  {
    id: 'beveiliging',
    label: 'Wachtwoord',
    icon: KeyRound,
    description: 'Wijzig het wachtwoord waarmee je inlogt.',
  },
  {
    id: 'team',
    label: 'Team',
    icon: UsersRound,
    description: 'Beheer wie er toegang heeft tot je organisatie.',
  },
] as const;

export function InstellingenPage() {
  const { data: me } = useMe();
  const [params] = useSearchParams();
  const logout = useLogout();
  const navigate = useNavigate();
  if (!me) return null;
  const sections = SECTIONS.filter((section) => section.id !== 'team' || me.role === 'org_admin');
  const selected = sections.find((section) => section.id === params.get('tab')) ?? sections[0]!;
  return (
    <div className="min-h-full min-w-0 md:grid md:h-full md:grid-cols-[232px_minmax(0,1fr)]">
      <aside
        className="flex flex-col border-b border-gray-200 bg-white px-4 py-6 md:min-h-0 md:border-r md:border-b-0 md:py-8"
        aria-label="Instellingenmenu"
      >
        <h1 className="px-3 text-xl font-semibold text-gray-900">Instellingen</h1>
        <nav aria-label="Instellingen" className="mt-7">
          <ul className="flex flex-col gap-1">
            {sections.map(({ id, label, icon: Icon }) => (
              <li key={id}>
                <Link
                  to={`?tab=${id}`}
                  aria-current={selected.id === id ? 'page' : undefined}
                  className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-qw-forest ${selected.id === id ? 'bg-gray-100 font-semibold text-qw-forest' : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'}`}
                >
                  <Icon aria-hidden="true" className="size-4.5 shrink-0" />
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="mt-8 border-t border-gray-100 pt-4 md:mt-auto">
          <Button
            variant="ghost"
            className="w-full justify-start px-3"
            pending={logout.isPending}
            onClick={() =>
              logout.mutate(undefined, {
                onSettled: () => navigate('/inloggen', { replace: true }),
              })
            }
          >
            <LogOut aria-hidden="true" className="size-4.5" />
            Uitloggen
          </Button>
        </div>
      </aside>
      <section
        aria-labelledby="instellingen-onderdeel"
        className="min-w-0 bg-white px-6 py-8 md:overflow-y-auto md:px-10 lg:px-12"
      >
        <header className="mb-8 border-b border-gray-100 pb-6">
          <h2 id="instellingen-onderdeel" className="text-2xl font-semibold text-gray-900">
            {selected.label}
          </h2>
          <p className="mt-2 text-sm text-gray-500">{selected.description}</p>
        </header>
        {selected.id === 'profiel' && (
          <div className="max-w-xl">
            <ProfilePanel me={me} />
          </div>
        )}
        {selected.id === 'beveiliging' && (
          <div className="max-w-xl">
            <ChangePasswordPanel />
          </div>
        )}
        {selected.id === 'team' && <TeamPanel />}
      </section>
    </div>
  );
}
