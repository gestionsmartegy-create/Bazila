import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Readable } from 'node:stream';
import type { Env } from '../env.js';

export interface StoredObject {
  body: Readable;
  contentType: string;
  etag?: string;
}

export interface ObjectStorage {
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<StoredObject | null>;
  delete(key: string): Promise<void>;
}

/** Garage via le SDK S3 : path-style obligatoire, région arbitraire. */
export class S3Storage implements ObjectStorage {
  private readonly client: S3Client;
  constructor(
    private readonly bucket: string,
    endpoint: string,
    region: string,
    accessKeyId: string,
    secretAccessKey: string,
  ) {
    this.client = new S3Client({
      endpoint,
      region,
      forcePathStyle: true,
      credentials: { accessKeyId, secretAccessKey },
    });
  }
  async put(key: string, body: Buffer, contentType: string) {
    await this.client.send(
      new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType }),
    );
  }
  async get(key: string): Promise<StoredObject | null> {
    try {
      const r = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      return {
        body: r.Body as Readable,
        contentType: r.ContentType ?? 'application/octet-stream',
        ...(r.ETag ? { etag: r.ETag } : {}),
      };
    } catch (err) {
      if ((err as { name?: string }).name === 'NoSuchKey') return null;
      throw err;
    }
  }
  async delete(key: string) {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}

/** Mémoire : tests et dev sans Garage. */
export class MemoryStorage implements ObjectStorage {
  private readonly m = new Map<string, { body: Buffer; contentType: string }>();
  async put(key: string, body: Buffer, contentType: string) {
    this.m.set(key, { body, contentType });
  }
  async get(key: string): Promise<StoredObject | null> {
    const v = this.m.get(key);
    return v ? { body: Readable.from(v.body), contentType: v.contentType } : null;
  }
  async delete(key: string) {
    this.m.delete(key);
  }
}

export function storageFromEnv(env: Env): ObjectStorage | null {
  if (!env.S3_ENDPOINT || !env.S3_ACCESS_KEY || !env.S3_SECRET_KEY) return null;
  return new S3Storage(
    env.S3_BUCKET,
    env.S3_ENDPOINT,
    env.S3_REGION,
    env.S3_ACCESS_KEY,
    env.S3_SECRET_KEY,
  );
}
