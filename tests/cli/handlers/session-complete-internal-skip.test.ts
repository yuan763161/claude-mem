/**
 * Tests for internal/excluded project short-circuit in sessionCompleteHandler.
 */
import { describe, it, expect, beforeEach, afterEach, spyOn, mock } from 'bun:test';

let ensureWorkerRunningCalls = 0;
let workerHttpRequestCalls = 0;

mock.module('../../../src/shared/worker-utils.js', () => ({
  ensureWorkerRunning: () => {
    ensureWorkerRunningCalls++;
    return Promise.resolve(true);
  },
  workerHttpRequest: () => {
    workerHttpRequestCalls++;
    throw new Error('workerHttpRequest MUST NOT be called for internal session-complete');
  },
}));

let shouldSkipForClaudeMemValue = false;
mock.module('../../../src/utils/project-filter.js', () => ({
  shouldSkipForClaudeMem: () => shouldSkipForClaudeMemValue,
}));

import { logger } from '../../../src/utils/logger.js';

let loggerSpies: ReturnType<typeof spyOn>[] = [];

beforeEach(() => {
  ensureWorkerRunningCalls = 0;
  workerHttpRequestCalls = 0;
  shouldSkipForClaudeMemValue = false;
  loggerSpies = [
    spyOn(logger, 'info').mockImplementation(() => {}),
    spyOn(logger, 'debug').mockImplementation(() => {}),
    spyOn(logger, 'warn').mockImplementation(() => {}),
    spyOn(logger, 'error').mockImplementation(() => {}),
  ];
});

afterEach(() => {
  loggerSpies.forEach(spy => spy.mockRestore());
});

describe('sessionCompleteHandler — internal/excluded project short-circuit', () => {
  it('skips internal or excluded projects before starting the worker', async () => {
    shouldSkipForClaudeMemValue = true;
    const { sessionCompleteHandler } = await import('../../../src/cli/handlers/session-complete.js');

    const result = await sessionCompleteHandler.execute({
      sessionId: 'observer-session',
      cwd: '/tmp/test-observer-dir-fixture',
      platform: 'claude-code',
    });

    expect(result.continue).toBe(true);
    expect(result.suppressOutput).toBe(true);
    expect(result.exitCode).toBe(0);
    expect(ensureWorkerRunningCalls).toBe(0);
    expect(workerHttpRequestCalls).toBe(0);
  });
});
