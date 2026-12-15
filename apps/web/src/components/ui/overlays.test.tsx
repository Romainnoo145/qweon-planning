import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { Button } from '@/components/ui/Button';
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
  DropdownMenuTrigger,
} from '@/components/ui/DropdownMenu';

function ReleaseDialog() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button>Vrijgeven</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rit vrijgeven?</DialogTitle>
          <DialogDescription>De chauffeur ziet de rit daarna in de app.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="secondary">Annuleren</Button>
          </DialogClose>
          <Button>Bevestigen</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

describe('Dialog', () => {
  it('houdt de focus binnen de dialoog, sluit met Escape en geeft de focus terug', async () => {
    // Arrange
    const user = userEvent.setup();
    render(<ReleaseDialog />);
    const trigger = screen.getByRole('button', { name: 'Vrijgeven' });

    // Act
    await user.click(trigger);
    const dialog = await screen.findByRole('dialog', { name: 'Rit vrijgeven?' });
    const description = dialog.getAttribute('aria-describedby');
    const describedBy = description ? document.getElementById(description)?.textContent : null;
    const visited: string[] = [];
    for (let step = 0; step < 6; step += 1) {
      await user.tab();
      visited.push(document.activeElement?.textContent?.trim() ?? '');
    }
    const focusStayedInside = dialog.contains(document.activeElement);
    await user.keyboard('{Escape}');

    // Assert
    expect(describedBy).toBe('De chauffeur ziet de rit daarna in de app.');
    expect(focusStayedInside).toBe(true);
    expect(new Set(visited)).toEqual(new Set(['Annuleren', 'Bevestigen', 'Sluiten']));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });
});

describe('DropdownMenu', () => {
  it('opent met het toetsenbord, loopt met pijltjes en kiest met Enter', async () => {
    // Arrange
    const user = userEvent.setup();
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    render(
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button aria-label="Meer acties">…</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={onEdit}>Bewerken</DropdownMenuItem>
          <DropdownMenuItem onSelect={onDelete}>Verwijderen</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );

    // Act
    screen.getByRole('button', { name: 'Meer acties' }).focus();
    await user.keyboard('{Enter}');
    const items = (await screen.findAllByRole('menuitem')).map((item) => item.textContent);
    await user.keyboard('{ArrowDown}');
    await user.keyboard('{Enter}');

    // Assert
    expect(items).toEqual(['Bewerken', 'Verwijderen']);
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onEdit).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
  });
});
