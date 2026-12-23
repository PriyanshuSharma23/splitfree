ALTER TABLE expenses ADD COLUMN changed_at TEXT;
ALTER TABLE expenses ADD COLUMN changed_by TEXT;
ALTER TABLE expenses ADD COLUMN deleted_at TEXT;

CREATE TABLE expense_versions (
  expense_id TEXT NOT NULL REFERENCES expenses(id),
  revision INTEGER NOT NULL,
  snapshot TEXT NOT NULL,
  PRIMARY KEY (expense_id, revision)
);

-- Archive only successful writes, atomically with the revision change.
CREATE TRIGGER archive_expense BEFORE UPDATE OF revision ON expenses
WHEN NEW.revision > OLD.revision
BEGIN
  INSERT INTO expense_versions (expense_id, revision, snapshot)
  VALUES (OLD.id, OLD.revision, json_object(
    'id', OLD.id, 'revision', OLD.revision, 'createdAt', OLD.created_at,
    'changedAt', OLD.changed_at, 'changedBy', OLD.changed_by,
    'title', OLD.title, 'total', OLD.total, 'category', OLD.category,
    'method', OLD.method, 'wholeGroup', json(CASE OLD.whole_group WHEN 1 THEN 'true' ELSE 'false' END),
    'payers', json(OLD.payers), 'splits', json(OLD.splits), 'weights', json(OLD.weights)
  ));
END;
