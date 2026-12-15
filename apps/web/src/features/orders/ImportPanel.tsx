import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type ChangeEvent } from 'react';
import { toast } from 'sonner';

import { Badge, StatusText } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { EditPanel } from '@/components/ui/EditPanel';
import { Label } from '@/components/ui/Label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/Table';
import { Textarea } from '@/components/ui/Textarea';
import {
  commitImport,
  previewImport,
  type ImportBody,
  type ImportPreview,
  type PreviewRow,
} from '@/features/orders/api';
import {
  importSummary,
  MAX_IMPORT_BYTES,
  parseImport,
  plural,
  tooLargeMessage,
} from '@/features/orders/importFile';
import { EXISTING_LABELS, existingKey, formatWeight } from '@/features/orders/labels';
import { ordersKey } from '@/features/orders/queries';
import { ApiError } from '@/lib/api';
import { formatDutchDate } from '@/lib/dates';
import { useMediaQuery } from '@/lib/useMediaQuery';

function ExistingStatus({ row }: { row: PreviewRow }) {
  const key = existingKey(row);
  if (key === 'changed') return <Badge variant="danger">{EXISTING_LABELS.changed}</Badge>;
  return <StatusText>{EXISTING_LABELS[key]}</StatusText>;
}

function Issues({ row }: { row: PreviewRow }) {
  if (row.issues.length === 0) return <span className="text-qw-meta text-qw-secondary">Geen</span>;
  return (
    <ul className="list-disc ps-4 text-qw-meta">
      {row.issues.map((issue) => (
        <li key={issue}>{issue}</li>
      ))}
    </ul>
  );
}

function PreviewRows({ preview }: { preview: ImportPreview }) {
  const desktop = useMediaQuery('(min-width: 768px)');
  const label = `Voorvertoning, ${plural(preview.orders.length, 'opdracht', 'opdrachten')}`;
  if (!desktop) {
    return (
      <ul aria-label={label} className="flex flex-col">
        {preview.orders.map((row) => (
          <li key={row.id} className="flex flex-col gap-1 border-t border-qw-divider py-3">
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 text-qw-body font-semibold break-words">
                {row.reference || row.id}
                <span className="block text-qw-meta font-normal text-qw-secondary">{row.id}</span>
              </p>
              <ExistingStatus row={row} />
            </div>
            <p className="text-qw-meta break-words">Ophalen: {row.pickup.address}</p>
            <p className="text-qw-meta break-words">Afleveren: {row.delivery.address}</p>
            {row.weightKg != null ? (
              <p className="text-qw-meta">{formatWeight(row.weightKg)}</p>
            ) : null}
            <Issues row={row} />
          </li>
        ))}
      </ul>
    );
  }
  return (
    <Table label={label}>
      <TableHeader>
        <TableRow>
          <TableHead>Referentie</TableHead>
          <TableHead>Ophalen</TableHead>
          <TableHead>Afleveren</TableHead>
          <TableHead className="text-right">Gewicht</TableHead>
          <TableHead>Problemen</TableHead>
          <TableHead>Bestaand</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {preview.orders.map((row) => (
          <TableRow key={row.id}>
            <TableCell className="align-top whitespace-normal">
              <span className="font-semibold">{row.reference || row.id}</span>
              <span className="block text-qw-meta text-qw-secondary">{row.id}</span>
            </TableCell>
            <TableCell className="min-w-36 align-top text-qw-meta whitespace-normal">
              {row.pickup.address}
            </TableCell>
            <TableCell className="min-w-36 align-top text-qw-meta whitespace-normal">
              {row.delivery.address}
            </TableCell>
            <TableCell className="text-right align-top">{formatWeight(row.weightKg)}</TableCell>
            <TableCell className="min-w-36 align-top whitespace-normal">
              <Issues row={row} />
            </TableCell>
            <TableCell className="align-top">
              <ExistingStatus row={row} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

interface ImportPanelProps {
  /** Plandatum van de pagina; geldt als het bestand geen datum heeft. */
  pageDate: string;
  onClose: () => void;
  /** Na een geslaagde import: naar de datum van het bestand. */
  onImported: (date: string) => void;
}

/** Importeren in drie stappen: bestand of plakken, voorvertonen, importeren. */
export function ImportPanel({ pageDate, onClose, onImported }: ImportPanelProps) {
  const queryClient = useQueryClient();
  const fileId = useId();
  const pasteId = useId();
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState<string>();
  const [error, setError] = useState<string>();
  const [body, setBody] = useState<ImportBody>();
  const [dateFromFile, setDateFromFile] = useState(true);
  const [preview, setPreview] = useState<ImportPreview>();
  const [busy, setBusy] = useState(false);

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setError(undefined);
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      setError(tooLargeMessage());
      event.target.value = '';
      return;
    }
    try {
      setText(await file.text());
      setFileName(file.name);
    } catch {
      setError('Het bestand kon niet worden gelezen. Probeer het opnieuw.');
    }
  }

  async function showPreview() {
    const parsed = parseImport(text, pageDate);
    if (!parsed.ok) {
      setError(parsed.message);
      return;
    }
    setError(undefined);
    setBusy(true);
    try {
      const result = await previewImport(parsed.body);
      setBody({ ...parsed.body, date: result.date });
      setDateFromFile(parsed.dateFromFile);
      setPreview(result);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Er ging iets mis.');
    } finally {
      setBusy(false);
    }
  }

  async function commit() {
    if (!body) return;
    setBusy(true);
    setError(undefined);
    try {
      const result = await commitImport(body);
      await queryClient.invalidateQueries({ queryKey: ordersKey(body.date) });
      toast.success(importSummary(result.created.length, result.unchanged.length));
      onImported(body.date);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Er ging iets mis.');
    } finally {
      setBusy(false);
    }
  }

  const summary = preview?.summary;
  const blocked = (summary?.changed ?? 0) > 0;

  return (
    <EditPanel
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={preview ? 'Import controleren' : 'Opdrachten importeren'}
      description={
        preview
          ? undefined
          : 'Kies een JSON-bestand of plak de inhoud. Er wordt nog niets opgeslagen.'
      }
      wide
      footer={
        preview ? (
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setPreview(undefined);
                setError(undefined);
              }}
            >
              Terug
            </Button>
            <Button onClick={() => void commit()} pending={busy}>
              Importeren
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              Annuleren
            </Button>
            <Button onClick={() => void showPreview()} pending={busy}>
              Voorvertonen
            </Button>
          </>
        )
      }
    >
      {preview && summary ? (
        <div className="flex flex-col gap-4">
          <p className="text-qw-body">
            {dateFromFile
              ? `Plandatum uit het bestand: ${formatDutchDate(preview.date)}.`
              : `Het bestand heeft geen datum. De opdrachten komen op de plandatum van de pagina: ${formatDutchDate(preview.date)}.`}
          </p>
          <p className="text-qw-body">
            {`${plural(summary.total, 'opdracht', 'opdrachten')}: ${summary.ready} klaar, ${summary.draft} concept. ${summary.new} nieuw, ${summary.same} ongewijzigd, ${summary.changed} gewijzigd.`}
          </p>
          {blocked ? (
            <p className="rounded-qw bg-qw-danger-soft p-3 text-qw-meta font-medium text-qw-danger">
              {`${plural(summary.changed, 'opdracht bestaat', 'opdrachten bestaan')} al met andere gegevens. Zo wordt de import geweigerd. Pas ze aan via Opdrachten of haal ze uit het bestand.`}
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="text-qw-meta font-medium text-qw-danger">
              {error}
            </p>
          ) : null}
          <PreviewRows preview={preview} />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor={fileId}>JSON-bestand</Label>
            <input
              id={fileId}
              type="file"
              accept=".json,application/json"
              onChange={(event) => void onFile(event)}
              aria-describedby={`${fileId}-hint`}
              className="min-h-11 w-full min-w-0 rounded-qw text-qw-body text-qw-secondary file:me-3 file:min-h-11 file:cursor-pointer file:rounded-qw file:border-0 file:bg-qw-fill file:px-4 file:font-medium file:text-qw-forest hover:file:bg-qw-timeline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-qw-forest"
            />
            <p id={`${fileId}-hint`} className="text-qw-meta text-qw-secondary">
              {fileName ? `Gekozen: ${fileName}. ` : ''}Hooguit 1 MB en 100 opdrachten.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={pasteId}>Of plak de JSON</Label>
            <Textarea
              id={pasteId}
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                setFileName(undefined);
                setError(undefined);
              }}
              spellCheck={false}
              className="min-h-40 font-mono"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${pasteId}-error` : undefined}
            />
          </div>
          {error ? (
            <p
              id={`${pasteId}-error`}
              role="alert"
              className="text-qw-meta font-medium text-qw-danger"
            >
              {error}
            </p>
          ) : null}
        </div>
      )}
    </EditPanel>
  );
}
