CREATE TABLE IF NOT EXISTS archive_orders (
  receipt serial PRIMARY KEY,
  app text NOT NULL,
  test boolean NOT NULL,
  order_id text NOT NULL,
  player uuid NOT NULL REFERENCES archive_players(id),
  sku text NOT NULL,
  votes integer NOT NULL,
  clips integer NOT NULL,
  state text NOT NULL CHECK (state IN ('chargeable','canceled','refunded')),
  credited integer NOT NULL DEFAULT 0,
  reversed integer NOT NULL DEFAULT 0,
  review_needed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  changed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(app,test,order_id)
);
ALTER TABLE archive_quiz_rounds ADD COLUMN IF NOT EXISTS ad_reward_at timestamptz,
 ADD COLUMN IF NOT EXISTS ad_inter_at timestamptz;
