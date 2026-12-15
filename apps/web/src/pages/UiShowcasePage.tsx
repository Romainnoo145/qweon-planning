/**
 * Overzicht van alle UI-bouwstenen en hun staten (alleen in ontwikkeling, route /_ui).
 * Voorbeeldgegevens zijn verzonnen en als zodanig herkenbaar (Bus 1, Voorbeeldstraat).
 */
import { MoreHorizontal, Pencil, Trash2, Truck } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';

import { EmptyFleet } from '@/components/empty/EmptyFleet';
import { EmptyOrders } from '@/components/empty/EmptyOrders';
import { EmptyOrganisations } from '@/components/empty/EmptyOrganisations';
import { EmptyRoutes } from '@/components/empty/EmptyRoutes';
import { Mark } from '@/components/Mark';
import { Badge, StatusText, StopKindBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { DatePicker } from '@/components/ui/DatePicker';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/Dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/DropdownMenu';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/Sheet';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { Switch } from '@/components/ui/Switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/Table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/Tabs';
import { Textarea } from '@/components/ui/Textarea';
import { TextField } from '@/components/ui/TextField';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/Tooltip';
import { formatDutchDate } from '@/lib/dates';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 border-t border-qw-divider pt-6">
      <h2 className="text-qw-heading">{title}</h2>
      {children}
    </section>
  );
}

const STOPS = [
  {
    nr: 1,
    kind: 'pickup',
    street: 'Voorbeeldstraat 1',
    place: '3511 AA Utrecht',
    status: 'done',
    load: '120 kg',
  },
  {
    nr: 2,
    kind: 'delivery',
    street: 'Proefweg 14',
    place: '3991 AB Houten',
    status: 'planned',
    load: '80 kg',
  },
  {
    nr: 3,
    kind: 'delivery',
    street: 'Testlaan 3',
    place: 'Nieuwegein',
    status: 'attention',
    load: '40 kg',
  },
] as const;

export default function UiShowcasePage() {
  const [date, setDate] = useState('2026-09-24');

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 py-8 md:px-8">
      <header className="flex items-center gap-3">
        <Mark className="size-8" />
        <div>
          <h1 className="text-qw-title md:text-qw-display">UI-bouwstenen</h1>
          <p className="text-qw-body text-qw-secondary">
            Alleen zichtbaar in ontwikkeling. Voorbeeldgegevens zijn verzonnen.
          </p>
        </div>
      </header>

      <Section title="Knoppen">
        <div className="flex flex-wrap items-center gap-3">
          <Button>Voorstel berekenen</Button>
          <Button variant="secondary">Annuleren</Button>
          <Button variant="ghost">Terug</Button>
          <Button variant="destructive">
            <Trash2 aria-hidden="true" />
            Verwijderen
          </Button>
          <Button pending>Opslaan</Button>
          <Button disabled>Niet beschikbaar</Button>
          <Button size="icon" variant="secondary" aria-label="Bewerken">
            <Pencil aria-hidden="true" />
          </Button>
        </div>
      </Section>

      <Section title="Invoer">
        <div className="grid gap-5 md:grid-cols-2">
          <TextField label="Naam busje" defaultValue="Bus 1" />
          <TextField
            label="Kenteken"
            defaultValue="XX-123-X"
            hint="Optioneel. Staat op de ritlijst van de chauffeur."
          />
          <TextField label="Maximaal gewicht (kg)" defaultValue="0" error="Vul minimaal 1 kg in." />
          <div className="flex flex-col gap-2">
            <Label htmlFor="ui-disabled">Vertrekadres</Label>
            <Input id="ui-disabled" disabled defaultValue="Standaard vertrekadres" />
          </div>
          <DatePicker
            label="Plandatum"
            value={date}
            onChange={setDate}
            hint={date ? `Gekozen: ${formatDutchDate(date)} (naar de API: ${date})` : undefined}
          />
          <DatePicker label="Datum met fout" value="" onChange={() => {}} error="Kies een datum." />
          <div className="flex flex-col gap-2">
            <Label htmlFor="ui-select">Vaste chauffeur</Label>
            <Select defaultValue="geen">
              <SelectTrigger id="ui-select">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="geen">Geen vaste chauffeur</SelectItem>
                <SelectItem value="a">Chauffeur A</SelectItem>
                <SelectItem value="b">Chauffeur B met een heel lange voorbeeldnaam</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-3">
            <label className="flex min-h-11 items-center justify-between gap-4 text-qw-body">
              Terug naar vertrekadres
              <Switch defaultChecked />
            </label>
            <label className="flex min-h-11 items-center justify-between gap-4 text-qw-body">
              App-toegang
              <Switch />
            </label>
          </div>
          <div className="flex flex-col gap-2 md:col-span-2">
            <Label htmlFor="ui-textarea">Opdrachten (JSON)</Label>
            <Textarea
              id="ui-textarea"
              className="font-mono"
              placeholder='{"date": "2026-09-25", "orders": []}'
            />
          </div>
        </div>
      </Section>

      <Section title="Labels">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <StopKindBadge kind="pickup" />
          <StopKindBadge kind="delivery" />
          <Badge variant="attention">Adres controleren</Badge>
          <Badge variant="danger">Adres onbekend</Badge>
          <Badge variant="attention">Onderweg</Badge>
          <Badge variant="done">Afgerond</Badge>
          <StatusText>Gepland</StatusText>
          <StatusText className="text-qw-secondary">Geannuleerd</StatusText>
        </div>
      </Section>

      <Section title="Tabel">
        <Table label="Stops van Bus 1">
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">#</TableHead>
              <TableHead>Soort</TableHead>
              <TableHead>Adres</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Lading</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {STOPS.map((stop) => (
              <TableRow key={stop.nr}>
                <TableCell className="tabular-nums">{stop.nr}</TableCell>
                <TableCell>
                  <StopKindBadge kind={stop.kind} />
                </TableCell>
                <TableCell>
                  <div className="font-medium">{stop.street}</div>
                  <div className="text-qw-meta text-qw-secondary">{stop.place}</div>
                </TableCell>
                <TableCell>
                  {stop.status === 'attention' ? (
                    <Badge variant="attention">Adres controleren</Badge>
                  ) : stop.status === 'done' ? (
                    <Badge variant="done">Afgerond</Badge>
                  ) : (
                    <StatusText>Gepland</StatusText>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">{stop.load}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>

      <Section title="Tabbladen">
        <Tabs defaultValue="busjes">
          <TabsList>
            <TabsTrigger value="busjes">Busjes</TabsTrigger>
            <TabsTrigger value="chauffeurs">Chauffeurs</TabsTrigger>
            <TabsTrigger value="adressen">Adresboek</TabsTrigger>
          </TabsList>
          <TabsContent value="busjes" className="pt-3 text-qw-body text-qw-secondary">
            Drie busjes, waarvan twee actief.
          </TabsContent>
          <TabsContent value="chauffeurs" className="pt-3 text-qw-body text-qw-secondary">
            Vier chauffeurs, waarvan drie met app-toegang.
          </TabsContent>
          <TabsContent value="adressen" className="pt-3 text-qw-body text-qw-secondary">
            Twee adressen; het standaard vertrekadres staat bovenaan.
          </TabsContent>
        </Tabs>
      </Section>

      <Section title="Lagen: dialoog, blad, menu, tooltip, melding">
        <div className="flex flex-wrap items-center gap-3">
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="secondary">Dialoog openen</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Rit vrijgeven?</DialogTitle>
                <DialogDescription>
                  De chauffeur ziet de rit daarna in de app. Stops zijn dan niet meer te verslepen.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose asChild>
                  <Button variant="secondary">Annuleren</Button>
                </DialogClose>
                <DialogClose asChild>
                  <Button>Vrijgeven</Button>
                </DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <Sheet>
            <SheetTrigger asChild>
              <Button variant="secondary">Blad openen</Button>
            </SheetTrigger>
            <SheetContent>
              <SheetHeader>
                <SheetTitle>Bus 1 bewerken</SheetTitle>
                <SheetDescription>Op mobiel openen formulieren als blad.</SheetDescription>
              </SheetHeader>
              <div className="flex flex-col gap-4 px-4">
                <TextField label="Naam busje" defaultValue="Bus 1" />
                <TextField label="Maximaal gewicht (kg)" defaultValue="1200" />
              </div>
            </SheetContent>
          </Sheet>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="secondary" size="icon" aria-label="Meer acties">
                <MoreHorizontal aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem>
                <Pencil aria-hidden="true" />
                Bewerken
              </DropdownMenuItem>
              <DropdownMenuItem>
                <Truck aria-hidden="true" />
                Ander busje
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive">
                <Trash2 aria-hidden="true" />
                Verwijderen
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost">Met tooltip</Button>
            </TooltipTrigger>
            <TooltipContent>Extra uitleg bij aanwijzen of focus</TooltipContent>
          </Tooltip>

          <Button
            variant="secondary"
            onClick={() => toast.success('Bus 1 opgeslagen', { description: 'Revisie 2' })}
          >
            Melding: gelukt
          </Button>
          <Button
            variant="secondary"
            onClick={() =>
              toast.error('Niet opgeslagen', {
                description: 'Deze gegevens zijn intussen gewijzigd. Open het formulier opnieuw.',
              })
            }
          >
            Melding: fout
          </Button>
        </div>
      </Section>

      <Section title="Laden">
        <div className="flex flex-col gap-2" aria-hidden="true">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-10 w-full" />
        </div>
      </Section>

      <Section title="Lege staten">
        <div className="grid gap-4 md:grid-cols-2">
          {(
            [
              [EmptyRoutes, 'Nog geen ritten', 'Importeer opdrachten om een voorstel te maken.'],
              [EmptyOrders, 'Geen opdrachten', 'Er zijn geen opdrachten voor deze dag.'],
              [EmptyFleet, 'Nog geen busjes', 'Voeg een busje toe om te kunnen plannen.'],
              [EmptyOrganisations, 'Geen organisaties', 'Maak de eerste klantorganisatie aan.'],
            ] as const
          ).map(([illustration, title, description]) => (
            <div key={title} className="rounded-2xl border border-gray-200 bg-white">
              <EmptyState
                illustration={illustration}
                title={title}
                titleAs="h3"
                description={description}
              />
            </div>
          ))}
        </div>
      </Section>
    </main>
  );
}
