import { expect, test, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { LoadingList } from '@/components/loading';

test('a slow read paints in place, with one announcement and still shapes under Reduce motion', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  document.documentElement.classList.add('reduce-motion');
  try {
    await render(<LoadingList />);
    const shapes = document.querySelector('.loading-shapes')!;
    const status = document.querySelectorAll('output');
    expect(status).toHaveLength(1);
    expect(shapes.getAttribute('aria-hidden')).toBe('true');
    const height = shapes.getBoundingClientRect().height;
    expect(height).toBeGreaterThan(0);
    vi.advanceTimersByTime(199);
    expect(status[0].textContent).toBe('');
    expect(getComputedStyle(shapes).visibility).toBe('hidden');
    vi.advanceTimersByTime(1);
    await vi.waitFor(() => expect(status[0].textContent).toBe('Loading'));
    expect(getComputedStyle(shapes).visibility).toBe('visible');
    expect(shapes.getBoundingClientRect().height).toBe(height);
    expect(
      getComputedStyle(shapes.querySelector('.loading-fill')!, '::after')
        .animationName,
    ).toBe('none');
  } finally {
    vi.useRealTimers();
    document.documentElement.classList.remove('reduce-motion');
  }
});
