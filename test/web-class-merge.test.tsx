import { cleanup, render } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Button, Card, Input, cn, configureClassMerge } from '@rexezuge/web';
import { twMerge } from 'tailwind-merge';

/**
 * `main.tsx` registers Tailwind's merger once at startup. The kit's `cn` no longer drops `border` / `ring` beside an
 * arbitrary colour, so the kit components keep their border and focus ring with the merger registered.
 */
beforeAll(() => configureClassMerge(twMerge));
afterAll(() => configureClassMerge(null));
afterEach(cleanup);

const classes = (element: Element | null): string[] => (element?.className ?? '').split(/\s+/);

describe('kit class merging in the SPA', () => {
  it('keeps the border beside its arbitrary colour on Card and Input', () => {
    const { container } = render(
      <Card className="p-6">
        <Input />
      </Card>,
    );
    expect(classes(container.firstElementChild)).toEqual(expect.arrayContaining(['border', 'border-[var(--color-border)]', 'p-6']));
    expect(classes(container.querySelector('input'))).toEqual(expect.arrayContaining(['border', 'border-[var(--color-border)]']));
  });

  it('keeps the focus ring and its colour on Button, and lets a caller class win a real conflict', () => {
    const { container } = render(
      <Button variant="primary" size="sm" className="px-8">
        Go
      </Button>,
    );
    const button = classes(container.querySelector('button'));
    expect(button).toEqual(expect.arrayContaining(['focus-visible:ring-2', 'focus-visible:ring-[var(--color-accent)]', 'px-8']));
    expect(button).not.toContain('px-3');
  });

  it('merges the header tab classes the way the old local cn did', () => {
    expect(cn('px-3.5 py-1.5', 'text-sm', 'text-[var(--color-text-muted)]')).toBe('px-3.5 py-1.5 text-sm text-[var(--color-text-muted)]');
    expect(cn('p-2', 'p-4')).toBe('p-4');
  });
});
