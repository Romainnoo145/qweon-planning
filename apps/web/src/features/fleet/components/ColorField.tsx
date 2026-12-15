import { Check } from 'lucide-react';

import { VAN_COLOR_KEYS, VAN_COLOR_LABELS, vanHex, type VanColor } from '@/lib/vanColors';
import { cn } from '@/lib/utils';

interface ColorFieldProps {
  /** Leeg: nog geen keuze (bij een nieuw busje kiest de API de minst gebruikte kleur). */
  value: VanColor | '';
  onChange: (value: VanColor) => void;
  name: string;
}

/**
 * Kleur van een busje: tien vakjes in de vaste busjeskleuren. Een gewone radiogroep, dus pijltjes
 * wisselen en een schermlezer noemt de kleur. Het gekozen vakje krijgt een vinkje en een ring in de
 * inkt; het vinkje is licht op de kleur (elke kleur haalt ≥ 5:1).
 */
export function ColorField({ value, onChange, name }: ColorFieldProps) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-1.5 text-theme-sm font-medium text-gray-700">Kleur op de kaart</legend>
      <div className="grid w-fit grid-cols-5 sm:grid-cols-10">
        {VAN_COLOR_KEYS.map((color) => {
          const checked = value === color;
          return (
            <label
              key={color}
              title={VAN_COLOR_LABELS[color]}
              className="relative flex size-11 cursor-pointer items-center justify-center rounded-lg"
            >
              <input
                type="radio"
                name={name}
                value={color}
                checked={checked}
                onChange={() => onChange(color)}
                aria-label={VAN_COLOR_LABELS[color]}
                className="peer sr-only"
              />
              <span
                aria-hidden="true"
                className={cn(
                  'flex size-9 items-center justify-center rounded-lg text-white ring-offset-2 ring-offset-white transition-shadow duration-150 ease-qw peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-qw-forest',
                  checked ? 'ring-2 ring-gray-800' : 'hover:ring-2 hover:ring-gray-300',
                )}
                style={{ backgroundColor: vanHex(color) }}
              >
                {checked ? <Check className="size-5" strokeWidth={2.5} /> : null}
              </span>
            </label>
          );
        })}
      </div>
      {value === '' ? (
        <p className="text-theme-xs text-gray-500">
          Zonder keuze krijgt het busje de kleur die het minst voorkomt.
        </p>
      ) : null}
    </fieldset>
  );
}
