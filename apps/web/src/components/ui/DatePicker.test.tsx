import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { DatePicker } from './DatePicker';
function Harness({ onChange }: { onChange: (iso: string) => void }) {
  const [value, setValue] = useState('2026-09-24');
  return (
    <DatePicker
      label="Plandatum"
      value={value}
      onChange={(iso) => {
        setValue(iso);
        onChange(iso);
      }}
    />
  );
}
it('opent de kalender vanuit het hele datumveld, zonder vrije tekstinvoer', async () => {
  const user = userEvent.setup();
  const change = vi.fn();
  render(<Harness onChange={change} />);
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  await user.click(screen.getByText('24-09-2026'));
  expect(await screen.findByRole('grid')).toBeVisible();
  await user.click(screen.getByRole('button', { name: /30 september 2026/i }));
  expect(change).toHaveBeenCalledWith('2026-09-30');
  expect(screen.getByRole('button', { name: 'Plandatum: 30-09-2026' })).toBeVisible();
  expect(screen.queryByRole('grid')).not.toBeInTheDocument();
});
it('laat de kalender met toetsenbord openen en annuleren zonder wijziging', async () => {
  const user = userEvent.setup();
  const change = vi.fn();
  render(<Harness onChange={change} />);
  await user.tab();
  await user.keyboard('{Enter}');
  expect(await screen.findByRole('grid')).toBeVisible();
  await user.keyboard('{Escape}');
  expect(change).not.toHaveBeenCalled();
  expect(screen.queryByRole('grid')).not.toBeInTheDocument();
});
