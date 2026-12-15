import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { EditPanel } from '@/components/ui/EditPanel';

function mockViewport(desktop: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: desktop,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

function renderPanel() {
  return render(
    <EditPanel
      open
      onOpenChange={() => {}}
      title="Busje bewerken"
      footer={<button type="button">Opslaan</button>}
    >
      <label>
        Naam
        <input defaultValue="Bus 1" />
      </label>
    </EditPanel>,
  );
}

describe('EditPanel', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is op desktop een dialoog in het midden', () => {
    // Arrange
    mockViewport(true);

    // Act
    renderPanel();

    // Assert
    const dialog = screen.getByRole('dialog', { name: 'Busje bewerken' });
    expect(dialog).toHaveAttribute('data-slot', 'dialog-content');
    expect(dialog).not.toHaveAttribute('aria-describedby');
    expect(screen.getByRole('textbox', { name: 'Naam' })).toHaveValue('Bus 1');
  });

  it('is op mobiel een blad van onderen', () => {
    // Arrange
    mockViewport(false);

    // Act
    renderPanel();

    // Assert
    const sheet = screen.getByRole('dialog', { name: 'Busje bewerken' });
    expect(sheet).toHaveAttribute('data-slot', 'sheet-content');
    expect(sheet).toHaveAttribute('data-side', 'bottom');
    expect(screen.getByRole('button', { name: 'Opslaan' })).toBeInTheDocument();
  });
});
