/**
 * Tests for cleanup targeting helpers.
 */
import { describe, it, expect, afterEach } from 'bun:test';
import { SessionStore } from '../../../src/services/sqlite/SessionStore.js';
import { getInternalPromptTextIds } from '../../../src/services/infrastructure/CleanupCommand.js';

describe('CleanupCommand', () => {
  let store: SessionStore | null = null;

  afterEach(() => {
    store?.close();
    store = null;
  });

  function createPrompt(project: string, promptText: string): number {
    if (!store) store = new SessionStore(':memory:');
    const contentSessionId = `session-${project}-${Math.random()}`;
    const now = Date.now();
    store.db.prepare(`
      INSERT INTO sdk_sessions (content_session_id, project, user_prompt, started_at, started_at_epoch)
      VALUES (?, ?, ?, ?, ?)
    `).run(contentSessionId, project, promptText, new Date(now).toISOString(), now);
    return Number(store.db.prepare(`
      INSERT INTO user_prompts (content_session_id, prompt_number, prompt_text, created_at, created_at_epoch)
      VALUES (?, 1, ?, ?, ?)
    `).run(contentSessionId, promptText, new Date(now).toISOString(), now).lastInsertRowid);
  }

  it('targets internal observer prompt-text rows outside already-cleaned projects', () => {
    const normalInternal = createPrompt(
      'normal-project',
      'Hello memory agent, you are continuing to observe the primary Claude session.'
    );
    const xmlInternal = createPrompt(
      'normal-project',
      '<observed_from_primary_session><user_request>test</user_request></observed_from_primary_session>'
    );
    createPrompt(
      'observer-sessions',
      'Hello memory agent, you are continuing to observe the primary Claude session.'
    );
    createPrompt(
      'normal-project',
      'Please investigate why the Hello memory agent prompt leaked last night.'
    );

    expect(getInternalPromptTextIds(store!.db, ['observer-sessions'])).toEqual([
      normalInternal,
      xmlInternal,
    ]);
  });
});
