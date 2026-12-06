-- Additive only: every existing profile defaults to Russian; no backfill of other data.
ALTER TABLE users ADD COLUMN language TEXT NOT NULL DEFAULT 'ru' CHECK (language IN ('ru','en'));
