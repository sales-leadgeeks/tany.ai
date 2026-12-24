# ADR-006: Supabase/S3 Dual Storage Driver

- **Status:** Accepted
- **Introduced in:** v1.0.0

## Context

The application needs object storage for avatar images, project screenshots, and media uploads. Different deployment environments may prefer different storage backends.

## Decision

Define an `ObjectStorage` interface with two implementations: Supabase Storage and AWS S3 (compatible with any S3 API). Selection is via the `STORAGE_DRIVER` environment variable.

## Consequences

- **Positive:** Deployment flexibility — Supabase for hobby/staging, S3/R2/MinIO for production. Clean interface abstraction.
- **Negative:** Two implementations to maintain and test. Upload handler must be storage-agnostic.

## Alternatives Considered

- **Supabase only:** Less code, but ties production to one vendor.
- **Local filesystem:** Does not survive container restarts or multiple instances.
