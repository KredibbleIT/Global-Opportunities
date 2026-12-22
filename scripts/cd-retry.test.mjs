import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { decideRetry, MAX_ATTEMPTS, REACHABILITY_STEP } from './cd-retry.mjs';

const job = (conclusion, failedStep) => ({
  conclusion,
  steps: [{ name: 'Set up job', conclusion: 'success' }, ...(failedStep ? [{ name: failedStep, conclusion: 'failure' }] : [])],
});
const state = (changes = {}) => ({
  run: { id: 7, status: 'completed', conclusion: 'failure', run_attempt: 1 },
  failedAttempt: 1,
  jobs: [job('success'), job('failure', REACHABILITY_STEP), job('skipped')],
  latestRunId: 7,
  ...changes,
});

test('reruns a release that only failed to reach the server', () => {
  assert.equal(decideRetry(state()).retry, true);
});

test('does not rerun when anything else failed', () => {
  for (const jobs of [
    [job('failure', 'Deploy to VPS production via SSH')],
    [job('failure', REACHABILITY_STEP), job('failure', 'Run smoke test against Staging API')],
    [job('failure', REACHABILITY_STEP), job('cancelled')],
    [job('timed_out')],
    [job('failure')],
    [],
  ]) assert.equal(decideRetry(state({ jobs })).retry, false);
});

test('never puts an older release back over a newer one', () => {
  const { retry, reason } = decideRetry(state({ latestRunId: 8 }));
  assert.equal(retry, false);
  assert.match(reason, /newer release/);
});

test('stops after the last attempt', () => {
  const at = (attempt) => decideRetry(state({ failedAttempt: attempt, run: { ...state().run, run_attempt: attempt } })).retry;
  assert.deepEqual([at(1), at(MAX_ATTEMPTS - 1), at(MAX_ATTEMPTS)], [true, true, false]);
});

test('leaves a run alone that somebody already reran, or that did not fail', () => {
  assert.equal(decideRetry(state({ run: { ...state().run, run_attempt: 2, status: 'in_progress', conclusion: null } })).retry, false);
  assert.equal(decideRetry(state({ run: { ...state().run, conclusion: 'cancelled' } })).retry, false);
});

test('both deployments check the server first, under the name the retry looks for', () => {
  const workflow = fs.readFileSync(new URL('../.github/workflows/cd-backend.yml', import.meta.url), 'utf8');
  for (const environment of ['staging', 'production']) {
    const check = workflow.indexOf(`- name: ${REACHABILITY_STEP}`, workflow.indexOf(`  deploy-${environment}:`));
    const deploy = workflow.indexOf(`- name: Deploy to VPS ${environment} via SSH`);
    assert.ok(check > 0 && check < deploy, `${environment} does not check the server before it deploys`);
  }
});
