// Opslag van de afmeldwachtrij op het toestel: één JSON-bestand in de privémap van de app, zodat
// afmeldingen een herstart of lege accu overleven. Geen persoonsgegevens: alleen stop-id's, een
// sleutel en een tijdstip.
import { File, Paths } from 'expo-file-system';
import { z } from 'zod';

import type { PendingCompletion, QueueStorage } from './completion-queue';

const itemsSchema = z.array(
  z.object({
    stopId: z.string().min(1),
    idempotencyKey: z.string().min(1),
    completedAt: z.string().min(1),
  }),
);

/** Leest de wachtrij; een onleesbaar bestand is een lege wachtrij (nooit een crash bij opstarten). */
export function parseQueue(text: string): PendingCompletion[] {
  try {
    const parsed = itemsSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

export function createFileQueueStorage(name = 'qweon-afmeldingen.json'): QueueStorage {
  const file = new File(Paths.document, name);
  return {
    async load() {
      if (!file.exists) return [];
      return parseQueue(await file.text());
    },
    async save(items) {
      if (items.length === 0) {
        if (file.exists) file.delete();
        return;
      }
      if (!file.exists) file.create();
      file.write(JSON.stringify(items));
    },
  };
}
