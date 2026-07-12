import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CONVERT_TIMEOUT_MS = 120_000;

export class CalibreNotInstalledError extends Error {
  constructor() {
    super('未找到 ebook-convert，需安装 Calibre: brew install calibre');
    this.name = 'CalibreNotInstalledError';
  }
}

/**
 * Convert an AZW3/MOBI buffer to EPUB using Calibre's `ebook-convert`.
 * Browsers can't parse Kindle formats, so this runs server-side; the
 * resulting EPUB then flows through the normal epub parsing pipeline.
 */
export async function convertKindleToEpub(
  input: Uint8Array,
  extension: 'azw3' | 'mobi'
): Promise<Uint8Array> {
  const dir = await mkdtemp(join(tmpdir(), 'margin-kindle-'));
  const inPath = join(dir, `input.${extension}`);
  const outPath = join(dir, 'output.epub');

  try {
    await writeFile(inPath, input);

    await new Promise<void>((resolve, reject) => {
      execFile(
        'ebook-convert',
        [inPath, outPath],
        { timeout: CONVERT_TIMEOUT_MS },
        (error) => {
          if (!error) return resolve();
          if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
            return reject(new CalibreNotInstalledError());
          }
          if (error.killed) {
            return reject(new Error('电子书转换超时，请尝试较小的文件'));
          }
          reject(new Error(`电子书转换失败: ${error.message}`));
        }
      );
    });

    return await readFile(outPath);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
