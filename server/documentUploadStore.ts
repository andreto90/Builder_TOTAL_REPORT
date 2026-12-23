import { createHash, randomUUID } from 'crypto';
import type { AnnexPackageDocumentRole } from '../src/domain/annexInterpreterTypes.ts';

export interface StoredUploadedDocument {
  id: string;
  fileName: string;
  mimeType: string;
  role?: AnnexPackageDocumentRole;
  buffer: Buffer;
  sizeBytes: number;
  sha256: string;
  createdAt: number;
}

const DEFAULT_TTL_MS = 25 * 60 * 1000; // 25 minutes
const MAX_POOL_BYTES = 300 * 1024 * 1024; // 300 MB cap across staged documents (supports up to 20 files/package)
const MAX_SINGLE_FILE_BYTES = 15 * 1024 * 1024; // 15 MB per file

class DocumentUploadStore {
  private entries = new Map<string, StoredUploadedDocument>();
  private totalBytes = 0;

  private pruneExpired(now = Date.now()): void {
    for (const [id, entry] of this.entries.entries()) {
      if (now - entry.createdAt > DEFAULT_TTL_MS) {
        this.entries.delete(id);
        this.totalBytes = Math.max(0, this.totalBytes - entry.sizeBytes);
      }
    }
  }

  private evictToFit(incomingBytes: number): void {
    while (this.totalBytes + incomingBytes > MAX_POOL_BYTES && this.entries.size > 0) {
      const oldestKey = this.entries.keys().next().value;
      if (!oldestKey) break;
      const oldest = this.entries.get(oldestKey);
      this.entries.delete(oldestKey);
      if (oldest) {
        this.totalBytes = Math.max(0, this.totalBytes - oldest.sizeBytes);
      }
    }
  }

  put(params: {
    fileName: string;
    mimeType: string;
    role?: AnnexPackageDocumentRole;
    buffer: Buffer;
  }): StoredUploadedDocument {
    this.pruneExpired();

    if (!params.buffer || params.buffer.length <= 0) {
      throw new Error('El archivo subido está vacío.');
    }
    if (params.buffer.length > MAX_SINGLE_FILE_BYTES) {
      throw new Error('El archivo excede el tamaño máximo permitido de 15 MB.');
    }

    this.evictToFit(params.buffer.length);

    const id = `up_${randomUUID().replace(/-/g, '')}`;
    const sha256 = `sha256:${createHash('sha256').update(params.buffer).digest('hex')}`;
    const entry: StoredUploadedDocument = {
      id,
      fileName: params.fileName.trim() || 'documento_adjunto',
      mimeType: params.mimeType || 'application/octet-stream',
      role: params.role,
      buffer: params.buffer,
      sizeBytes: params.buffer.length,
      sha256,
      createdAt: Date.now(),
    };

    this.entries.set(id, entry);
    this.totalBytes += entry.sizeBytes;
    return entry;
  }

  get(id: string): StoredUploadedDocument | undefined {
    this.pruneExpired();
    const entry = this.entries.get(id);
    if (!entry) return undefined;
    // Touch creation timestamp on read so active sessions don't expire mid-analysis
    entry.createdAt = Date.now();
    return entry;
  }

  delete(id: string): boolean {
    const entry = this.entries.get(id);
    if (!entry) return false;
    this.entries.delete(id);
    this.totalBytes = Math.max(0, this.totalBytes - entry.sizeBytes);
    return true;
  }
}

export const documentUploadStore = new DocumentUploadStore();
