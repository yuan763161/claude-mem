/**
 * Observation Handler - PostToolUse
 *
 * Extracted from save-hook.ts - sends tool usage to worker for storage.
 */

import type { EventHandler, NormalizedHookInput, HookResult } from '../types.js';
import { ensureWorkerRunning, workerHttpRequest } from '../../shared/worker-utils.js';
import { logger } from '../../utils/logger.js';
import { HOOK_EXIT_CODES } from '../../shared/hook-constants.js';
import { shouldSkipForClaudeMem } from '../../utils/project-filter.js';
import { normalizePlatformSource } from '../../shared/platform-source.js';

async function sendObservationToWorker(requestBody: string, toolName: string): Promise<void> {
  const response = await workerHttpRequest('/api/sessions/observations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: requestBody
  });

  if (!response.ok) {
    logger.warn('HOOK', 'Observation storage failed, skipping', { status: response.status, toolName });
    return;
  }

  logger.debug('HOOK', 'Observation sent successfully', { toolName });
}

export const observationHandler: EventHandler = {
  async execute(input: NormalizedHookInput): Promise<HookResult> {
    const { sessionId, cwd, toolName, toolInput, toolResponse } = input;
    const platformSource = normalizePlatformSource(input.platform);

    // Validate cwd before any worker bootstrap so internal observer hooks can
    // return without starting recovery or LLM processing.
    if (!cwd) {
      throw new Error(`Missing cwd in PostToolUse hook input for session ${sessionId}, tool ${toolName}`);
    }

    // Skip if cwd is internal (observer subprocess) or project is user-excluded.
    if (shouldSkipForClaudeMem({ cwd })) {
      logger.debug('HOOK', 'observation: project skipped (internal or excluded)', { cwd, toolName });
      return { continue: true, suppressOutput: true, exitCode: HOOK_EXIT_CODES.SUCCESS };
    }

    // Ensure worker is running before any other logic
    const workerReady = await ensureWorkerRunning();
    if (!workerReady) {
      // Worker not available - skip observation gracefully
      return { continue: true, suppressOutput: true, exitCode: HOOK_EXIT_CODES.SUCCESS };
    }

    if (!toolName) {
      // No tool name provided - skip observation gracefully
      return { continue: true, suppressOutput: true, exitCode: HOOK_EXIT_CODES.SUCCESS };
    }

    const toolStr = logger.formatTool(toolName, toolInput);

    logger.dataIn('HOOK', `PostToolUse: ${toolStr}`, {});

    // Send to worker - worker handles privacy check and database operations
    const requestBody = JSON.stringify({
      contentSessionId: sessionId,
      platformSource,
      tool_name: toolName,
      tool_input: toolInput,
      tool_response: toolResponse,
      cwd,
      agentId: input.agentId,
      agentType: input.agentType
    });

    try {
      await sendObservationToWorker(requestBody, toolName);
    } catch (error) {
      // Worker unreachable — skip observation gracefully
      logger.warn('HOOK', 'Observation fetch error, skipping', { error: error instanceof Error ? error.message : String(error) });
      return { continue: true, suppressOutput: true, exitCode: HOOK_EXIT_CODES.SUCCESS };
    }

    return { continue: true, suppressOutput: true };
  }
};
