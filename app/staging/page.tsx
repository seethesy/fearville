import { stagingToolsEnabled } from '@/lib/runtime/environment';
import { FIXTURES } from '@/lib/staging/fixtures';
import { ReviewPanel } from '@/components/staging/review-panel';

// FEAR-161: UI review entry point. Only on staging or explicit local (FEAR-12).
export default function StagingReview() {
  if (!stagingToolsEnabled())
    return (
      <main className="panel">
        <p>Not found.</p>
      </main>
    );
  return <ReviewPanel fixtures={FIXTURES} />;
}
