import type { PlanningOptions as Options, Dimension } from './api';

export function PlanningOptions({
  value,
  onChange,
  disabled = false,
}: {
  value: Options;
  onChange: (value: Options) => void;
  disabled?: boolean;
}) {
  function toggle(dimension: Dimension, checked: boolean) {
    const chosen = new Set(value.dimensions);
    if (checked) chosen.add(dimension);
    else chosen.delete(dimension);
    onChange({
      ...value,
      dimensions: (['weightKg', 'volumeLiters', 'loadMeterHundredths'] as const).filter((d) =>
        chosen.has(d),
      ),
    });
  }
  return (
    <fieldset
      disabled={disabled}
      className="rounded-xl border border-gray-200 bg-white p-3 text-sm"
    >
      <legend className="px-1 font-medium">Capaciteit controleren</legend>
      <p className="mb-3 text-xs leading-5 text-gray-600">
        {value.roundMode === 'single_depot_round'
          ? 'De ronde start en eindigt bij het depot. '
          : ''}
        Kies welke laadlimieten de planner naast gewicht moet controleren.
      </p>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked disabled />
          Gewicht
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={value.dimensions.includes('volumeLiters')}
            onChange={(e) => toggle('volumeLiters', e.target.checked)}
          />
          Volume
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={value.dimensions.includes('loadMeterHundredths')}
            onChange={(e) => toggle('loadMeterHundredths', e.target.checked)}
          />
          Laadmeters
        </label>
      </div>
      <p className="mt-2 text-xs text-gray-500">
        Geschatte rijtijd, exclusief laden, lossen en pauzes.
      </p>
    </fieldset>
  );
}
