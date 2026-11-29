-- Outbreak alerts of the disease map. An alert is kept in its own table (not only as notifications):
-- notifications are the recipient's feed, which they read and clear, while the cooldown and the alert card
-- need the alert itself.

CREATE TABLE disease_alerts (
    id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    region_id       bigint      NOT NULL REFERENCES regions (id),
    disease_code    varchar(80) NOT NULL REFERENCES diseases (code) ON DELETE CASCADE,
    crop_code       varchar(40) NOT NULL REFERENCES crops (code),
    cases           integer     NOT NULL CHECK (cases > 0),
    confirmed_cases integer     NOT NULL,
    previous_cases  integer     NOT NULL CHECK (previous_cases >= 0),
    window_start    timestamptz NOT NULL,
    window_end      timestamptz NOT NULL,
    created_at      timestamptz NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT disease_alerts_confirmed_check CHECK (confirmed_cases >= 0 AND confirmed_cases <= cases),
    CONSTRAINT disease_alerts_window_check CHECK (window_end > window_start)
);

-- The cooldown check (the latest window of a disease in a region) and the alerts of a region
CREATE INDEX disease_alerts_region_disease_idx ON disease_alerts (region_id, disease_code, window_end DESC);

-- The alert list of a farmer: the alerts of some regions, newest first
CREATE INDEX disease_alerts_created_idx ON disease_alerts (region_id, created_at DESC);

-- The farmers to warn: the fields of a crop in a region
CREATE INDEX fields_region_crop_idx ON fields (region_id, crop_code, owner_id);

-- The cascade of a deleted disease
CREATE INDEX disease_alerts_disease_idx ON disease_alerts (disease_code);

ALTER TABLE notifications ADD COLUMN alert_id uuid REFERENCES disease_alerts (id) ON DELETE CASCADE;

CREATE INDEX notifications_alert_idx ON notifications (alert_id) WHERE alert_id IS NOT NULL;

ALTER TABLE notifications DROP CONSTRAINT notifications_type_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_type_check CHECK (type IN (
    'consultation_requested', 'consultation_accepted', 'consultation_declined', 'consultation_closed',
    'consultation_message', 'verification_approved', 'verification_rejected',
    'verification_documents_requested', 'diagnosis_reviewed',
    'community_answer', 'community_answer_accepted', 'community_question', 'community_invitation',
    'disease_outbreak'));

ALTER TABLE notifications DROP CONSTRAINT notifications_refs_match_type;
ALTER TABLE notifications ADD CONSTRAINT notifications_refs_match_type CHECK (
    CASE
        WHEN type IN ('consultation_requested', 'consultation_accepted', 'consultation_declined',
                      'consultation_closed')
            THEN consultation_id IS NOT NULL AND message_id IS NULL AND diagnosis_id IS NULL
                 AND question_id IS NULL AND answer_id IS NULL AND alert_id IS NULL
        WHEN type = 'consultation_message'
            THEN consultation_id IS NOT NULL AND message_id IS NOT NULL AND diagnosis_id IS NULL
                 AND question_id IS NULL AND answer_id IS NULL AND alert_id IS NULL
        WHEN type = 'diagnosis_reviewed'
            THEN diagnosis_id IS NOT NULL AND consultation_id IS NULL AND message_id IS NULL
                 AND question_id IS NULL AND answer_id IS NULL AND alert_id IS NULL
        WHEN type IN ('community_answer', 'community_answer_accepted')
            THEN question_id IS NOT NULL AND answer_id IS NOT NULL AND consultation_id IS NULL
                 AND message_id IS NULL AND diagnosis_id IS NULL AND alert_id IS NULL
        WHEN type IN ('community_question', 'community_invitation')
            THEN question_id IS NOT NULL AND answer_id IS NULL AND consultation_id IS NULL
                 AND message_id IS NULL AND diagnosis_id IS NULL AND alert_id IS NULL
        WHEN type = 'disease_outbreak'
            THEN alert_id IS NOT NULL AND consultation_id IS NULL AND message_id IS NULL
                 AND diagnosis_id IS NULL AND question_id IS NULL AND answer_id IS NULL
        ELSE consultation_id IS NULL AND message_id IS NULL AND diagnosis_id IS NULL
             AND question_id IS NULL AND answer_id IS NULL AND alert_id IS NULL
    END);
