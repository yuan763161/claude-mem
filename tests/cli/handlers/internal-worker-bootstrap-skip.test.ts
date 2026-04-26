/**
 * Tests for internal/excluded project short-circuit before worker bootstrap.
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
    throw new Error('workerHttpRequest MUST NOT be called for internal/excluded projects');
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
    spyOn(logger, 'dataIn').mockImplementation(() => {}),
  ];
});

afterEach(() => {
  loggerSpies.forEach(spy => spy.mockRestore());
});

describe('internal/excluded hook short-circuit', () => {
  it('session-init skips before starting the worker', async () => {
    shouldSkipForClaudeMemValue = true;
    const { sessionInitHandler } = await import('../../../src/cli/handlers/session-init.js');

    const result = await sessionInitHandler.execute({
      sessionId: 'observer-session',
      cwd: '/tmp/test-observer-dir-fixture',
      prompt: 'Hello memory agent',
      platform: 'claude-code',
    });

    expect(result.continue).toBe(true);
    expect(result.suppressOutput).toBe(true);
    expect(result.exitCode).toBe(0);
    expect(ensureWorkerRunningCalls).toBe(0);
    expect(workerHttpRequestCalls).toBe(0);
  });

  it('observation skips before starting the worker', async () => {
    shouldSkipForClaudeMemValue = true;
    const { observationHandler } = await import('../../../src/cli/handlers/observation.js');

    const result = await observationHandler.execute({
      sessionId: 'observer-session',
      cwd: '/tmp/test-observer-dir-fixture',
      toolName: 'Bash',
      toolInput: { cmd: 'true' },
      toolResponse: { output: 'ok' },
      platform: 'claude-code',
    });

    expect(result.continue).toBe(true);
    expect(result.suppressOutput).toBe(true);
    expect(result.exitCode).toBe(0);
    expect(ensureWorkerRunningCalls).toBe(0);
    expect(workerHttpRequestCalls).toBe(0);
  });
});
