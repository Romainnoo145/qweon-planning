// Bron: TailAdmin/free-nextjs-admin-dashboard, src/components/form/input/InputField.tsx en
// form/Select.tsx (MIT): h-11, rounded-lg, px-4, text-sm, shadow-theme-xs, focus met brand-rand en
// een zachte ring-3. Afwijking: rand qw-line (3,1:1, WCAG 1.4.11) in plaats van gray-300 (1,5:1), en
// 16 px tekst onder `md` zodat iOS Safari niet inzoomt. Eén bron voor tekstveld, select, tekstvak
// en datumveld, zodat ze naast elkaar precies gelijk zijn.

/** Vorm en rust-, hover-, focus- en uitgeschakelde staat van ieder invoerveld. */
export const FIELD_BASE =
  'w-full min-w-0 rounded-lg border border-qw-line bg-white text-base text-gray-800 shadow-theme-xs transition-[border-color,box-shadow] duration-150 ease-qw placeholder:text-gray-500 hover:border-gray-600 focus:border-brand-700 focus:ring-3 focus:ring-brand-500/25 focus:outline-hidden focus-visible:outline-none md:text-theme-sm disabled:cursor-not-allowed disabled:border-gray-200 disabled:bg-gray-100 disabled:text-gray-500 disabled:shadow-none';

/** Foutstaat (aria-invalid of een foutmelding). */
export const FIELD_INVALID =
  'border-qw-danger hover:border-qw-danger focus:border-qw-danger focus:ring-qw-danger/15';

/** Enkelregelig veld: 44 px hoog. */
export const FIELD_SINGLE = 'h-11 px-4';
