-- Disabled system actor for automated workflow actions (e.g., IssueTimers)
INSERT OR IGNORE INTO users (id, login_id, name, password_hash, must_change_password, status, created_at)
VALUES ('system', 'SYSTEM', 'System Workflow', '!disabled', 0, 'disabled', '2026-01-01T00:00:00.000Z');
