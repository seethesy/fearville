import '../../app/styles/shell.css';
import { useState } from 'react';
import { expect, test } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { MoreTabs } from '@/app/table/page/header';
import type { TableTab } from '@/app/table/page/tabs';

const items: TableTab[] = [
  { value: 'control', label: 'Controls', icon: 'controls' },
  { value: 'messages', label: 'Messages', icon: 'messages', unread: true },
];
const badge = (
  <span className="message-badge" aria-label="2 unread messages">
    2
  </span>
);

/** The bar's More item with Messages among the tabs it holds. */
function Bar() {
  const [tab, setTab] = useState('flow');
  return (
    <div className="shell-nav">
      <MoreTabs items={items} tab={tab} setActiveTab={setTab} badge={badge} />
    </div>
  );
}

test('More shows the red count of a page inside it, and is lit once that page is open', async () => {
  await render(<Bar />);
  const more = page.getByRole('button', { name: /^More/ });
  await expect.element(more).toHaveAccessibleName('More 2 unread messages');
  await expect.element(more.getByText('2', { exact: true })).toBeVisible();
  await expect.element(more).not.toHaveAttribute('data-current');

  await more.click();
  const messages = page.getByRole('menuitemradio', { name: /^Messages/ });
  await expect
    .element(messages)
    .toHaveAccessibleName('Messages 2 unread messages');
  await messages.click();
  await expect.element(messages).not.toBeInTheDocument();
  await expect.element(more).toHaveAttribute('data-current', 'true');
  await expect.element(more).toHaveFocus();
});
