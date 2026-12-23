ALTER TABLE expenses ADD COLUMN whole_group INTEGER NOT NULL DEFAULT 0;
ALTER TABLE expenses ADD COLUMN weights TEXT;
ALTER TABLE expenses ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
UPDATE expenses SET whole_group = 1
WHERE method = 'equal' AND json_array_length(splits) =
  (SELECT count(*) FROM members WHERE members.group_id = expenses.group_id);
