ALTER TABLE archive_players ADD COLUMN IF NOT EXISTS training_completed jsonb NOT NULL DEFAULT '{}'::jsonb;

UPDATE archive_players
   SET training_completed = training_completed || '{"prologue":true}'::jsonb
 WHERE finds ? '01' AND NOT (training_completed ? 'prologue');
