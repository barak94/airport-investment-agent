import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setTimeout as setTimeoutPromise } from 'node:timers/promises';
import { endProgressLine, logProgress } from './log';
import { maxAttempts } from './constants';
import { DownloadRequest } from './types';

// Node's promise version of setTimeout: "await sleep(1000)" waits one second.
export async function sleep(milliseconds: number): Promise<void> {
  await setTimeoutPromise(milliseconds);
}

// Downloads a file to disk while printing the percentage, with a few retries.
export async function downloadFile(request: DownloadRequest): Promise<void> {
  fs.mkdirSync(path.dirname(request.destination), { recursive: true });

  const attempts = request.attempts ?? maxAttempts;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      // A retry continues the partial file. So does a new run, when the request allows it.
      const isRetry = attempt > 1;
      const canResume = isRetry || request.resumePartialFile === true;
      await downloadOnce(request, canResume);
      return;
    } catch (error) {
      endProgressLine();
      const isLastAttempt = attempt === attempts;
      if (isLastAttempt) {
        throw error;
      }
      const waitSeconds = attempt * 10;
      console.warn(`  download failed (${String(error)}), retrying in ${waitSeconds}s`);
      await sleep(waitSeconds * 1000);
    }
  }
}

// Size of a file on the server (from a HEAD request), or 0 when the server does not say.
async function remoteFileSize(url: string): Promise<number> {
  const response = await fetch(url, { method: 'HEAD' });
  const lengthHeader = response.headers.get('content-length') ?? '0';
  const size = Number(lengthHeader);
  return size;
}

// Size of a partial file already on disk, or 0.
function existingFileSize(file: string): number {
  const fileExists = fs.existsSync(file);
  if (!fileExists) {
    return 0;
  }
  const fileSize = fs.statSync(file).size;
  return fileSize;
}

async function downloadOnce(request: DownloadRequest, canResume: boolean): Promise<void> {
  // Resuming: ask the server only for the bytes after the ones we have ("Range" header).
  // Only for GET requests: a form POST cannot be continued.
  const isGet = (request.method ?? 'GET') === 'GET';
  const partialSize = canResume && isGet ? existingFileSize(request.destination) : 0;
  const headers: Record<string, string> = { ...request.headers };
  if (partialSize > 0) {
    // A closed range ("bytes=500-999") works on more servers than an open one ("bytes=500-"):
    // the DB1C storage server ignores the open form. So first ask for the full size.
    const totalSize = await remoteFileSize(request.url);
    const isAlreadyComplete = totalSize > 0 && partialSize >= totalSize;
    if (isAlreadyComplete) {
      return;
    }
    const lastByte = totalSize > 0 ? String(totalSize - 1) : '';
    headers.range = `bytes=${partialSize}-${lastByte}`;
  }

  const response = await fetch(request.url, {
    method: request.method ?? 'GET',
    body: request.body,
    headers,
  });

  // 416 = the range starts at the end of the file: the partial file is already complete.
  const isAlreadyComplete = partialSize > 0 && response.status === 416;
  if (isAlreadyComplete) {
    return;
  }
  if (!response.ok || response.body === null) {
    throw new Error(`HTTP ${response.status} for ${request.url}`);
  }
  const contentType = response.headers.get('content-type') ?? '';
  const expectedType = request.expectedContentType;
  const hasWrongType = expectedType !== undefined && !contentType.includes(expectedType);
  if (hasWrongType) {
    throw new Error(`expected ${expectedType} but got "${contentType}" from ${request.url}`);
  }

  // 206 = the server sends only the missing part, which is added to the end of the file.
  // 200 = the server sends the whole file, which replaces the partial one.
  const isResumed = response.status === 206;
  const startByte = isResumed ? partialSize : 0;
  if (isResumed) {
    const resumedMegabytes = Math.round(partialSize / 1_000_000);
    logProgress(request.label, `resuming after ${resumedMegabytes} MB`);
  }

  const remainingBytes = Number(response.headers.get('content-length') ?? 0);
  const totalBytes = remainingBytes > 0 ? startByte + remainingBytes : 0;
  let receivedBytes = startByte;
  let lastShownPercent = -1;
  // In a terminal the line is rewritten every 1%; in a log file only every 10%, to keep it short.
  const percentStep = process.stdout.isTTY ? 1 : 10;

  // Counts bytes as they pass, and prints the percentage (or MB when the size is unknown).
  const progressCounter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      receivedBytes += chunk.length;
      const receivedMegabytes = Math.round(receivedBytes / 1_000_000);
      if (totalBytes > 0) {
        const exactPercent = (receivedBytes / totalBytes) * 100;
        const percent = Math.floor(exactPercent / percentStep) * percentStep;
        if (percent !== lastShownPercent) {
          lastShownPercent = percent;
          logProgress(request.label, `downloading ${percent}% (${receivedMegabytes} MB)`);
        }
      } else {
        logProgress(request.label, `downloading ${receivedMegabytes} MB`);
      }
      callback(null, chunk);
    },
  });

  const bodyStream = Readable.fromWeb(response.body as import('node:stream/web').ReadableStream);
  const writeMode = isResumed ? 'a' : 'w';
  const fileStream = fs.createWriteStream(request.destination, { flags: writeMode });
  await pipeline(bodyStream, progressCounter, fileStream);
  endProgressLine();
}

// Unzips into a folder (with the macOS / Linux "unzip" command) and returns the extracted files.
export function unzipAll(zipFile: string, targetFolder: string): string[] {
  fs.mkdirSync(targetFolder, { recursive: true });
  execFileSync('unzip', ['-o', '-qq', zipFile, '-d', targetFolder]);
  const extractedFiles = listFilesRecursively(targetFolder);
  return extractedFiles;
}

export function listFilesRecursively(folder: string): string[] {
  const entries = fs.readdirSync(folder, { withFileTypes: true, recursive: true });
  const files = entries.filter((entry) => entry.isFile());
  const filePaths = files.map((entry) => path.join(entry.parentPath, entry.name));
  return filePaths;
}

export function removePath(target: string): void {
  fs.rmSync(target, { recursive: true, force: true });
}

// DuckDB SQL text needs single quotes doubled inside a string literal.
export function sqlString(text: string): string {
  const escaped = text.replaceAll("'", "''");
  return `'${escaped}'`;
}
