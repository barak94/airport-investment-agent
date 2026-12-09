// Small console helpers so every step prints the same way: "[source] month  message".

export function logStep(source: string, message: string): void {
  const paddedSource = `[${source}]`.padEnd(14);
  console.log(`${paddedSource} ${message}`);
}

// Rewrites the current console line, used for download percentages.
// Outside a terminal (for example a log file) each message goes on its own line instead.
export function logProgress(source: string, message: string): void {
  const paddedSource = `[${source}]`.padEnd(14);
  if (process.stdout.isTTY) {
    process.stdout.write(`\r${paddedSource} ${message}        `);
  } else {
    console.log(`${paddedSource} ${message}`);
  }
}

export function endProgressLine(): void {
  if (process.stdout.isTTY) {
    process.stdout.write('\n');
  }
}
