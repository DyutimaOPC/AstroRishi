-- Rename amount_paise → amount. The codebase now stores plain rupees;
-- paise conversion happens only at the Razorpay API boundary.
-- Idempotent: skips if already renamed.

DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'orders' AND column_name = 'amount_paise'
  ) THEN
    ALTER TABLE orders RENAME COLUMN amount_paise TO amount;
  END IF;
END $$;

DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'consultations' AND column_name = 'amount_paise'
  ) THEN
    ALTER TABLE consultations RENAME COLUMN amount_paise TO amount;
  END IF;
END $$;
