import rawManifest from '../../static/data/assets/asset-manifest.json';
import { placeholderFor, type EntityCategory } from './entity-display';

export type AssetUploadStatus = 'pending' | 'verified' | 'failed';

export type AssetRecord = {
  asset_id: string;
  object_key: string;
  public_url: string;
  original_filename: string;
  sha256: string;
  mime_type: string;
  width: number | null;
  height: number | null;
  file_size: number;
  entity_id: string | number | null;
  entity_kind: string | null;
  category: string;
  category_group: string;
  confidence: 'high' | 'medium' | 'low';
  source_record_id: string;
  source_origin: string;
  duplicate_source_count: number;
  upload_status: AssetUploadStatus;
  version: number;
};

type AssetManifest = {
  schema_version: number;
  generated_at: string;
  storage_provider: string;
  bucket: string;
  base_url: string;
  total_assets: number;
  verified_assets: number;
  categories: Record<string, number>;
  assets: AssetRecord[];
};

export const ASSET_MANIFEST_VERSION = 1;

function validateManifest(value: unknown): string[] {
  const errors: string[] = [];
  if (!value || typeof value !== 'object') return ['manifest must be an object'];
  const manifest = value as Partial<AssetManifest>;
  if (manifest.schema_version !== ASSET_MANIFEST_VERSION) errors.push('unsupported schema_version');
  if (typeof manifest.base_url !== 'string' || !/^https:\/\//.test(manifest.base_url)) {
    errors.push('base_url must be HTTPS');
  }
  if (!Array.isArray(manifest.assets)) errors.push('assets must be an array');
  return errors;
}

const validationErrors = validateManifest(rawManifest);
const manifest: AssetManifest =
  validationErrors.length === 0
    ? (rawManifest as AssetManifest)
    : {
        schema_version: ASSET_MANIFEST_VERSION,
        generated_at: '',
        storage_provider: 'cloudflare-r2',
        bucket: 'zeroera-assets',
        base_url: '',
        total_assets: 0,
        verified_assets: 0,
        categories: {},
        assets: []
      };

export const assetManifestStatus = {
  valid: validationErrors.length === 0,
  errors: validationErrors,
  schemaVersion: manifest.schema_version,
  generatedAt: manifest.generated_at,
  baseUrl: manifest.base_url,
  totalAssets: manifest.total_assets,
  verifiedAssets: manifest.verified_assets
};

const byEntity = new Map<string, AssetRecord[]>();
const byFilename = new Map<string, AssetRecord[]>();
const byKey = new Map<string, AssetRecord>();
for (const asset of manifest.assets) {
  byKey.set(asset.object_key, asset);
  const entityKey = `${asset.category_group}:${asset.entity_id ?? 'none'}`;
  const entityList = byEntity.get(entityKey) ?? [];
  entityList.push(asset);
  byEntity.set(entityKey, entityList);
  const filenameList = byFilename.get(asset.original_filename) ?? [];
  filenameList.push(asset);
  byFilename.set(asset.original_filename, filenameList);
}

function verified(asset: AssetRecord | undefined, allowPending: boolean): AssetRecord | null {
  if (!asset) return null;
  if (asset.upload_status === 'verified') return asset;
  return allowPending && asset.upload_status === 'pending' ? asset : null;
}

export function assetByObjectKey(objectKey: string): AssetRecord | null {
  return byKey.get(objectKey) ?? null;
}

export function assetForEntity(
  categoryGroup: string,
  entityId: string | number,
  options: { allowPending?: boolean } = {}
): AssetRecord | null {
  const candidates = byEntity.get(`${categoryGroup}:${entityId}`) ?? [];
  return verified(candidates[0], options.allowPending ?? false);
}

export function assetForFilename(
  filename: string,
  options: { allowPending?: boolean } = {}
): AssetRecord | null {
  return verified(byFilename.get(filename)?.[0], options.allowPending ?? false);
}

export function assetUrl(
  categoryGroup: string,
  entityId: string | number,
  options: { allowPending?: boolean } = {}
): string | null {
  return assetForEntity(categoryGroup, entityId, options)?.public_url ?? null;
}

const categoryGroups: Record<string, EntityCategory> = {
  characters: 'character',
  tidemark: 'tidemark',
  skills: 'skill',
  resonance: 'resonance',
  weapons: 'weapon',
  artifacts: 'artifact',
  equipment: 'equipment',
  enemies: 'enemy',
  items: 'item',
  backgrounds: 'item',
  textures: 'item',
  misc: 'item'
};

export function categoryForAsset(category: string): EntityCategory {
  return categoryGroups[category.split('/')[0]] ?? 'item';
}

export function placeholderUrl(category: string): string {
  return placeholderFor(categoryForAsset(category)).placeholderPath;
}

export function resolveAssetUrl(options: {
  category: string;
  entityId?: string | number | null;
  filename?: string | null;
  localUrl?: string | null;
  allowPending?: boolean;
  preferLocal?: boolean;
}): { url: string; source: 'r2' | 'local' | 'placeholder'; asset: AssetRecord | null } {
  // Locally deployed originals are authoritative when requested; the R2
  // manifest remains the upload pipeline and a fallback for other categories.
  if (options.preferLocal && options.localUrl) {
    return { url: options.localUrl, source: 'local', asset: null };
  }
  let asset: AssetRecord | null = null;
  if (options.entityId !== undefined && options.entityId !== null) {
    asset = assetForEntity(options.category.split('/')[0], options.entityId, {
      allowPending: options.allowPending
    });
  }
  if (!asset && options.filename) {
    asset = assetForFilename(options.filename, { allowPending: options.allowPending });
  }
  if (asset) return { url: asset.public_url, source: 'r2', asset };
  if (options.localUrl) return { url: options.localUrl, source: 'local', asset: null };
  return { url: placeholderUrl(options.category), source: 'placeholder', asset: null };
}

export function imageAttributes(asset: AssetRecord | null): {
  width?: number;
  height?: number;
  loading: 'lazy';
  decoding: 'async';
} {
  return {
    ...(asset?.width ? { width: asset.width } : {}),
    ...(asset?.height ? { height: asset.height } : {}),
    loading: 'lazy',
    decoding: 'async'
  };
}
