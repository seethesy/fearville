'use client';
import { useCrashReport } from '@/components/crash-reports';
import { PAGE_ERROR_TITLE, PageErrorPanel } from '@/components/page-error';

// Rendered by vinext in place of the whole document when the root layout or
// app/error.tsx throws. It uses nothing that can fail with them: no account,
// no navigation, no site text. The layout's stylesheet is already on the page;
// importing it here would load it twice on every page. When the layout failed
// on the server there is none, and `color-scheme` alone keeps the page dark.
export default function GlobalError({ error }: { error: unknown }) {
  useCrashReport(error);
  return (
    <html lang="en" className="dark" style={{ colorScheme: 'dark' }}>
      <body>
        <div className="hub">
          <main id="main-content" className="shell-main">
            <div className="hub-title">
              <h1>{PAGE_ERROR_TITLE}</h1>
            </div>
            <PageErrorPanel />
          </main>
        </div>
      </body>
    </html>
  );
}
