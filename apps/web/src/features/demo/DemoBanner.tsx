import { Link, useLocation, useSearchParams } from 'react-router';
import { useDemo, scenarioDate } from './context';

export function DemoBanner() {
  const demo = useDemo();
  const [params] = useSearchParams();
  const location = useLocation();
  if (!demo) return null;
  const day = scenarioDate(params.get('datum') ?? '', demo, '');
  const path = location.pathname === '/opdrachten' ? '/opdrachten' : '/dagplanning';
  const labels = {
    example: 'Voorbeeld onderweg',
    practice: 'Zelf plannen',
    exceptions: 'Uitzonderingen',
    empty: 'Lege dag',
  };
  return (
    <aside
      aria-label="Demoomgeving"
      className="z-20 shrink-0 border-b border-amber-200 bg-amber-50 px-5 py-2 text-xs text-amber-950"
    >
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <strong>Demo — fictieve gegevens</strong>
        <nav aria-label="Demoscenario's" className="flex flex-wrap gap-1">
          {Object.entries(labels).map(([key, label]) => {
            const date = demo.days[key as keyof typeof demo.days];
            return (
              <Link
                key={key}
                to={`${path}?datum=${date}`}
                aria-current={day === date ? 'page' : undefined}
                className={`rounded-md px-3 py-2 font-medium ${day === date ? 'bg-amber-200' : 'hover:bg-amber-100'}`}
              >
                {label}{' '}
                <span className="font-normal">
                  {date.slice(8)}-{date.slice(5, 7)}
                </span>
              </Link>
            );
          })}
        </nav>
        <details className="ml-auto">
          <summary className="cursor-pointer">Over deze demo</summary>
          <p className="max-w-lg py-2">
            Zes busjes, leveren en ophalen. Klanten en chauffeurs zijn verzonnen. De echte adressen
            zijn uitsluitend gekozen om routes te berekenen; de genoemde klanten zijn daar niet
            gevestigd. Je wijzigingen blijven bewaard. Voortgang kun je op desktop simuleren.
            Team-e-mails worden opgevangen; wachtwoordherstel verloopt via de beheerder.
          </p>
        </details>
      </div>
    </aside>
  );
}
