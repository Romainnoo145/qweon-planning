import { useRef, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Avatar } from '@/app/AccountSummary';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { TextField } from '@/components/ui/TextField';
import { apiRequest } from '@/lib/api';
import type { Me } from './api';
import { meQueryKey } from './session';
export function ProfilePanel({ me }: { me: Me }) {
  const [name, setName] = useState(me.name);
  const [fileError, setFileError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const client = useQueryClient();
  const saved = async () => {
    await client.invalidateQueries({ queryKey: meQueryKey });
    toast.success('Profiel bijgewerkt.');
  };
  const profile = useMutation({
    mutationFn: () =>
      apiRequest('/api/auth/profile', { method: 'PATCH', body: { name: name.trim() } }),
    onSuccess: saved,
  });
  const photo = useMutation({
    mutationFn: (file: File | null) =>
      apiRequest('/api/auth/avatar', { method: file ? 'PUT' : 'DELETE', body: file ?? undefined }),
    onSuccess: saved,
  });
  const busy = profile.isPending || photo.isPending;
  function submit(event: FormEvent) {
    event.preventDefault();
    if (name.trim()) profile.mutate();
  }
  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-4" aria-label="Profielfoto">
        <h2 className="text-lg font-semibold">Profielfoto</h2>
        <div className="flex items-center gap-5">
          <Avatar name={me.name} src={me.avatarUrl} className="size-20 text-2xl" />
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              pending={photo.isPending}
              disabled={busy}
              onClick={() => input.current?.click()}
            >
              Foto uploaden
            </Button>
            {me.avatarUrl && (
              <Button variant="ghost" disabled={busy} onClick={() => photo.mutate(null)}>
                Foto verwijderen
              </Button>
            )}
          </div>
        </div>
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aria-label="Profielfoto kiezen"
          className="sr-only"
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            if (file.size > 2 * 1024 * 1024) {
              setFileError('Kies een foto van maximaal 2 MB.');
              return;
            }
            setFileError('');
            photo.mutate(file);
          }}
        />
        <p className="text-sm text-gray-500">
          JPG, PNG of WebP, maximaal 2 MB. Je foto wordt vierkant bijgesneden.
        </p>
        {(fileError || photo.error) && (
          <Alert tone="error">{fileError || photo.error?.message}</Alert>
        )}
      </section>
      <form onSubmit={submit} className="flex flex-col gap-4 border-t border-gray-200 pt-6">
        <h2 className="text-lg font-semibold">Persoonlijke gegevens</h2>
        <TextField
          label="Naam"
          value={name}
          maxLength={200}
          required
          onChange={(event) => setName(event.target.value)}
        />
        <TextField
          label="E-mailadres"
          value={me.email}
          readOnly
          hint="Dit is het e-mailadres waarmee je inlogt."
        />
        {profile.error && <Alert tone="error">{profile.error.message}</Alert>}
        <Button
          type="submit"
          className="self-start"
          pending={profile.isPending}
          disabled={busy || !name.trim()}
        >
          Wijzigingen opslaan
        </Button>
      </form>
    </div>
  );
}
