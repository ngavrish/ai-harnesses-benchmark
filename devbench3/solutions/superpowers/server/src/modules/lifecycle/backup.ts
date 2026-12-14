/**
 * Backup/restore section registry (ACCOUNT.md §4). Each section owns one top-level key of the backup JSON.
 * Modules push sections in init(). Restore runs sections in ascending `order` inside one write transaction
 * (writeGuards and createTransforms are disabled during restore; plan limits / periods do not apply).
 * idMap maps old id → new id for every entity restored so far (sections must add their own entries).
 * Sections validate input and throw ApiError('VALIDATION') on bad data (other ApiErrors are converted to VALIDATION).
 */
import type { ReadCtx, WriteCtx } from '../../core/registry.js';

export interface BackupSection {
  name: string;
  dump(c: ReadCtx): unknown[];
  restore(c: WriteCtx, items: unknown[], idMap: Map<string, string>): void;
  order: number;
}

export const backupSections: BackupSection[] = [];
