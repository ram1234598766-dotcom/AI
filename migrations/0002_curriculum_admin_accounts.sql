-- Explicitly provisioned mapping from verified Access subjects to application roles.
-- A valid Access login does not automatically create or grant an admin role.

CREATE TABLE IF NOT EXISTS curriculum_admin_accounts (
  access_subject TEXT PRIMARY KEY NOT NULL CHECK (length(trim(access_subject)) BETWEEN 1 AND 200),
  email TEXT NOT NULL CHECK (
    length(trim(email)) BETWEEN 3 AND 320
    AND instr(email, '@') > 1
  ),
  role TEXT NOT NULL CHECK (role IN ('reviewer', 'administrator')),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  provisioned_by TEXT NOT NULL CHECK (length(trim(provisioned_by)) BETWEEN 1 AND 200),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_curriculum_admin_accounts_email
  ON curriculum_admin_accounts (lower(email));
CREATE INDEX IF NOT EXISTS idx_curriculum_admin_accounts_role_active
  ON curriculum_admin_accounts (role, is_active);
