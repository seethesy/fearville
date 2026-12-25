/**
 * Whether this CI run lets `sha` deploy: `check` and `integration` passed,
 * and so did `browser`, or it was skipped because nothing the browser suite
 * covers changed.
 */
export function successfulMainCI(run, jobs, repository, sha) {
  return (
    run.event === 'push' &&
    run.head_branch === 'main' &&
    run.head_sha === sha &&
    run.head_repository?.full_name === repository &&
    run.conclusion === 'success' &&
    ['check', 'integration'].every((name) =>
      jobs.some((job) => job.name === name && job.conclusion === 'success'),
    ) &&
    jobs.some(
      (job) =>
        job.name === 'browser' &&
        ['success', 'skipped'].includes(job.conclusion),
    )
  );
}
export function productionCandidate(health, sha, ready) {
  return (
    ready === 'true' &&
    health.ok === true &&
    health.environment === 'staging' &&
    health.build === sha &&
    health.d1 === 'ok' &&
    health.durableObject === 'ok'
  );
}
// Automatic runs promote to production unless cutover is not ready or Art
// paused it with the PRODUCTION_AUTO_DEPLOY=false repository variable.
export function autoPromote(ready, autoDeploy) {
  return ready === 'true' && autoDeploy !== 'false';
}
/**
 * What a Deploy run was asked for. A green CI run on main, or a dispatch with
 * `promote` (how the retry workflow announces a run that passed the second
 * time), deploys staging and then production, and only while its commit is
 * still the newest on main. Any other dispatch deploys the one environment it
 * names.
 * @param {{ name?: string; event: any; main: string; repository: string }} request
 * @returns {{ environment: string; sha: string; follow: boolean } | null}
 *   null when the commit is not the one to deploy
 */
export function deployRequest({ name, event, main, repository }) {
  const automatic = name === 'workflow_run';
  const run = event.workflow_run;
  const inputs = event.inputs ?? {};
  const follow = automatic || String(inputs.promote) === 'true';
  const environment = automatic ? 'staging' : (inputs.environment ?? 'staging');
  const sha = automatic ? run?.head_sha : inputs.sha?.trim() || main;
  if (
    !['staging', 'production'].includes(environment) ||
    !/^[a-f0-9]{40}$/.test(sha ?? '') ||
    (follow && environment !== 'staging')
  )
    throw Error('Invalid deployment inputs.');
  if (
    automatic &&
    (run.head_branch !== 'main' ||
      run.event !== 'push' ||
      run.head_repository?.full_name !== repository ||
      run.conclusion !== 'success')
  )
    return null;
  return follow && sha !== main ? null : { environment, sha, follow };
}
