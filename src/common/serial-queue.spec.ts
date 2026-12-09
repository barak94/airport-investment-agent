import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { SerialQueue } from './serial-queue';

describe('SerialQueue', () => {
  it('runs tasks one after another, in order', async () => {
    const queue = new SerialQueue();
    const events: string[] = [];
    const slowTask = async (): Promise<string> => {
      events.push('slow start');
      await sleep(20);
      events.push('slow end');
      return 'slow';
    };
    const fastTask = async (): Promise<string> => {
      events.push('fast start');
      return 'fast';
    };
    const results = await Promise.all([queue.run(slowTask), queue.run(fastTask)]);
    assert.deepEqual(results, ['slow', 'fast']);
    assert.deepEqual(events, ['slow start', 'slow end', 'fast start']);
  });

  it('keeps going after a task fails', async () => {
    const queue = new SerialQueue();
    const failingTask = async (): Promise<string> => {
      throw new Error('boom');
    };
    const nextTask = async (): Promise<string> => 'next';
    await assert.rejects(queue.run(failingTask), /boom/);
    const result = await queue.run(nextTask);
    assert.equal(result, 'next');
  });
});
