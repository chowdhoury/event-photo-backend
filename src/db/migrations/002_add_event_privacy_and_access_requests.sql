-- Add privacy access control and guest email permission tracking to events

-- 1. Add access_type column to events ('public' or 'private')
ALTER TABLE events
  ADD COLUMN IF NOT EXISTS access_type VARCHAR(20) DEFAULT 'public'
  CHECK (access_type IN ('public', 'private'));

-- 2. Create event_access table for guest email authorizations and access requests
CREATE TABLE IF NOT EXISTS event_access (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id      UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    guest_email   VARCHAR(255) NOT NULL,
    status        VARCHAR(20) DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'rejected')),
    requested_at  TIMESTAMPTZ DEFAULT NOW(),
    updated_at    TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT uq_event_guest UNIQUE (event_id, guest_email)
);

CREATE INDEX IF NOT EXISTS idx_event_access_event ON event_access(event_id);
CREATE INDEX IF NOT EXISTS idx_event_access_email ON event_access(guest_email);
