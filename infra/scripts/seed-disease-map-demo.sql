-- Demo data for the disease map: synthetic farmers and their diagnoses.
--
-- ONLY for a local stand and a demo. It is not a migration and must never run in production.
-- The farmers `demo-map-*@agroadvisor.local` have no usable password hash, so nobody can sign in as them.
-- Running it again deletes and recreates only these farmers (their diagnoses go with them) and touches nothing else.
--
-- The map counts distinct farmers per region over the 7 days before the start of the current hour, against the
-- 7 days before that, and hides fewer than 3. The result (period 7d):
--   akmola    potato  late blight    3 farmers, before 3   -> low
--   aktobe    potato  late blight    6 farmers, before 5   -> medium (also 3 with early blight)
--   almaty    potato  late blight   12 farmers, before 11  -> high
--   kostanay  potato  late blight    6 farmers, before 2   -> high, outbreak (before is hidden: fewer than 3)
--   karaganda tomato  early blight   3 farmers, before 0   -> low
-- The backend keeps the map for up to 15 minutes and for the whole hour of the window: restart it to see the data.

BEGIN;

-- The marks of the demo farmers (name and hash) keep a real account with a similar e-mail safe
DELETE FROM users
WHERE email LIKE 'demo-map-%@agroadvisor.local' AND full_name = 'Demo farmer' AND password_hash = '!';

CREATE TEMP TABLE demo_spec (
    region_code  text NOT NULL,
    crop_code    text NOT NULL,
    disease_code text NOT NULL,
    before_now   boolean NOT NULL, -- false: the current 7 days, true: the 7 days before
    farmers      int NOT NULL
) ON COMMIT DROP;

INSERT INTO demo_spec (region_code, crop_code, disease_code, before_now, farmers) VALUES
    ('akmola',    'potato', 'potato__late_blight',  false, 3),
    ('akmola',    'potato', 'potato__late_blight',  true,  3),
    ('aktobe',    'potato', 'potato__late_blight',  false, 6),
    ('aktobe',    'potato', 'potato__late_blight',  true,  5),
    ('aktobe',    'potato', 'potato__early_blight', false, 3),
    ('almaty',    'potato', 'potato__late_blight',  false, 12),
    ('almaty',    'potato', 'potato__late_blight',  true,  11),
    ('kostanay',  'potato', 'potato__late_blight',  false, 6),
    ('kostanay',  'potato', 'potato__late_blight',  true,  2),
    ('karaganda', 'tomato', 'tomato__early_blight', false, 3);

CREATE TEMP TABLE demo_farmers ON COMMIT DROP AS
SELECT 'demo-map-' || s.region_code || '-' || s.disease_code || '-' || CASE WHEN s.before_now THEN 'before' ELSE 'now' END
           || '-' || g || '@agroadvisor.local' AS email,
       s.region_code, s.crop_code, s.disease_code, s.before_now, g
FROM demo_spec s
CROSS JOIN LATERAL generate_series(1, s.farmers) AS g;

INSERT INTO users (email, password_hash, full_name, region_id)
SELECT f.email, '!', 'Demo farmer', r.id
FROM demo_farmers f
JOIN regions r ON r.code = f.region_code;

INSERT INTO user_roles (user_id, role_code)
SELECT u.id, 'farmer'
FROM users u
WHERE u.email LIKE 'demo-map-%@agroadvisor.local' AND u.full_name = 'Demo farmer' AND u.password_hash = '!';

-- Every diagnosis is a day or more before the start of the current hour, so it is inside a closed window
INSERT INTO diagnoses (user_id, crop_code, photo_key, status, top1_code, top1_confidence, model_version,
                       classes_version, region_id, created_at)
SELECT u.id, f.crop_code, 'demo-map/' || gen_random_uuid(), 'ok', f.disease_code, 0.93, 'demo', 1, r.id,
       date_trunc('hour', now()) - make_interval(days => CASE WHEN f.before_now THEN 7 ELSE 0 END)
           - make_interval(hours => 12 + (f.g % 6) * 24)
FROM demo_farmers f
JOIN users u ON u.email = f.email
JOIN regions r ON r.code = f.region_code;

COMMIT;
