// Runs async work one task at a time, in the order it was asked for.
// Example: two chat messages of the same session arrive together; the second waits until the first is done,
// so both don't start from the same history.
export class SerialQueue {
  // The last task added. It never fails (errors go to whoever called run), so the next task can always wait on it.
  private lastTask: Promise<void> = Promise.resolve();

  async run<T>(work: () => Promise<T>): Promise<T> {
    const previousTask = this.lastTask;
    const currentTask = runAfter(previousTask, work);
    this.lastTask = waitIgnoringErrors(currentTask);
    const result = await currentTask;
    return result;
  }
}

async function runAfter<T>(previousTask: Promise<void>, work: () => Promise<T>): Promise<T> {
  await previousTask;
  const result = await work();
  return result;
}

async function waitIgnoringErrors(task: Promise<unknown>): Promise<void> {
  try {
    await task;
  } catch {
    // The caller of run() receives this error; the queue only needs to know the task ended.
  }
}
