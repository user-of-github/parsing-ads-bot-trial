import { createRequire } from 'node:module';

import { emptyState } from '../core/state.js';
import type { SeenState, SeenStorage } from '../core/types.js';

/**
 * State in Google Cloud Storage. Needed because Cloud Run and Cloud
 * Functions do not keep local files between runs.
 *
 * `@google-cloud/storage` is an optional dependency, imported lazily so
 * local runs without GCS do not require the cloud SDK.
 */
export class GcsSeenStorage implements SeenStorage {
  public constructor(
    private readonly bucket: string,
    private readonly objectPath: string
  ) {}

  public async load(): Promise<SeenState> {
    const file = this.file();

    try {
      const [contents] = await file.download();
      const parsed = JSON.parse(contents.toString('utf8')) as Partial<SeenState>;

      return {
        version: parsed.version ?? emptyState().version,
        seen: parsed.seen ?? {}
      };
    } catch (error) {
      // No object in the bucket means this is the first run.
      if (isNotFound(error)) return emptyState();
      throw error;
    }
  }

  public async save(state: SeenState): Promise<void> {
    const file = this.file();

    await file.save(`${JSON.stringify(state, null, 2)}\n`, {
      contentType: 'application/json',
      resumable: false
    });
  }

  private file(): GcsFile {
    const require = createRequire(import.meta.url);
    const { Storage } = require('@google-cloud/storage') as GcsSdk;

    return new Storage().bucket(this.bucket).file(this.objectPath);
  }
}

interface GcsFile {
  download(): Promise<[Buffer]>;
  save(data: string, options?: Record<string, unknown>): Promise<unknown>
}

interface GcsSdk {
  Storage: new () => {
    bucket(name: string): { file(path: string): GcsFile }
  }
}

function isNotFound(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 404;
}
