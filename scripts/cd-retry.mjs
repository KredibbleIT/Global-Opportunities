/**
 * Reruns a CD Backend release that failed only because GitHub's machine could not reach the server.
 *
 * On 22 Dec 2026 two releases timed out on port 22 while the server was up and had banned nobody: both came from GitHub machines on one
 * network. A job cannot change machine, but a rerun gets a new one. Run by cd-backend-retry.yml after every CD Backend run.
 */
import { fileURLToPath } from 'node:url';

/** The step in cd-backend.yml that fails, before anything is deployed, when the server does not answer. Keep the names the same. */
export const REACHABILITY_STEP = 'Check that the server answers';
export const MAX_ATTEMPTS = 3;

/**
 * Whether to rerun, and why (not).
 * @param {{ run: { id: number, status: string, conclusion: string|null, run_attempt: number }, failedAttempt: number,
 *   jobs: { conclusion: string|null, steps?: { name: string, conclusion: string|null }[] }[], latestRunId: number }} state
 * @returns {{ retry: boolean, reason: string }}
 */
export const decideRetry = ({ run, failedAttempt, jobs, latestRunId }) => {
  if (run.run_attempt !== failedAttempt || run.status !== 'completed') return { retry: false, reason: 'somebody already reran it' };
  if (run.conclusion !== 'failure') return { retry: false, reason: `it ended as "${run.conclusion}"` };

  const broken = jobs.filter((job) => !['success', 'skipped'].includes(job.conclusion));
  const onlyUnreachable = broken.length > 0 && broken.every((job) => {
    const failedSteps = (job.steps ?? []).filter((step) => step.conclusion === 'failure');
    return job.conclusion === 'failure' && failedSteps.length === 1 && failedSteps[0].name === REACHABILITY_STEP;
  });
  if (!onlyUnreachable) return { retry: false, reason: 'it failed for another reason than an unreachable server' };

  // Rerunning an older release after a newer one would put the older code back on the server.
  if (latestRunId !== run.id) return { retry: false, reason: 'a newer release has started' };
  if (failedAttempt >= MAX_ATTEMPTS) return { retry: false, reason: `the server could not be reached in ${MAX_ATTEMPTS} attempts` };
  return { retry: true, reason: `the server could not be reached; starting attempt ${failedAttempt + 1} of ${MAX_ATTEMPTS}` };
};

const main = async () => {
  const { GITHUB_TOKEN, GITHUB_REPOSITORY, RUN_ID, RUN_ATTEMPT } = process.env;
  const api = async (path, method = 'GET') => {
    const response = await fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY}/actions/${path}`, {
      method,
      headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    });
    if (!response.ok) throw new Error(`GitHub answered ${response.status} to ${method} ${path}`);
    return method === 'GET' ? response.json() : undefined;
  };

  const [run, { jobs }, latest] = await Promise.all([
    api(`runs/${RUN_ID}`),
    api(`runs/${RUN_ID}/attempts/${RUN_ATTEMPT}/jobs?per_page=100`),
    api('workflows/cd-backend.yml/runs?per_page=1'),
  ]);
  const { retry, reason } = decideRetry({ run, failedAttempt: Number(RUN_ATTEMPT), jobs, latestRunId: latest.workflow_runs[0]?.id });
  if (retry) await api(`runs/${RUN_ID}/rerun-failed-jobs`, 'POST');
  process.stdout.write(`::notice title=${retry ? 'Release retried' : 'Release not retried'}::Run ${RUN_ID}: ${reason}.\n`);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
