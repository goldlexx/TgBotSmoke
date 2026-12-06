-- Explicit user choice overrides Telegram language_code; existing profiles remain automatic.
ALTER TABLE users ADD COLUMN language_manual INTEGER NOT NULL DEFAULT 0 CHECK (language_manual IN (0,1));
