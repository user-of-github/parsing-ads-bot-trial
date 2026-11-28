import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import { emptyState } from '../core/state.js';
import type { SeenState, SeenStorage } from '../core/types.js';

/** State in a local JSON file. Writes are atomic: temp file, then rename. */
export class FileSeenStorage implements SeenStorage {
  public constructor(private readonly path: string) {}

  public async load(): Promise<SeenState> {
    try {
      const raw = await readFile(this.path, 'utf8');
      const parsed = JSON.parse(raw) as Partial<SeenState>;

      return {
        version: parsed.version ?? emptyState().version,
        seen: parsed.seen ?? {}
      };
    } catch (error) {
      if (isMissingFile(error)) return emptyState();
      throw error;
    }
  }

  public async save(state: SeenState): Promise<void> {
    await mkdir(dirname(this.path), { recursive: true });
    const tmp = `${this.path}.tmp`;

    await writeFile(tmp, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
    await rename(tmp, this.path);
  }
}

function isMissingFile(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}
