import type { ComponentProps } from 'react';
// A plain anchor: new tabs, downloads, copying a link and links to a section
// are the browser's. A plain press on a link to one of the app's own pages
// opens it in place (lib/page-change.ts follows every link in the document),
// and loads it in full while that is not ready. The framework's own Link is
// not used: it waits without limit for the server's answer, and asks for
// every page whose link is on screen.
export default function AppLink(props: ComponentProps<'a'>) {
  // oxlint-disable-next-line next/no-html-link-for-pages, jsx-a11y/anchor-has-content
  return <a {...props} />;
}
