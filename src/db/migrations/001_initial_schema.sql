-- Event Photo AI — Initial Database Schema
-- Requires PostgreSQL 16+ with pgvector extension

-- Enable pgvector for 512-dimensional face embedding storage and similarity search
CREATE EXTENSION IF NOT EXISTS vector;

-- ============================================================================
-- USERS (event organizers)
-- ============================================================================
CREATE TABLE users (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email         VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    name          VARCHAR(255) NOT NULL,
    created_at    TIMESTAMPTZ DEFAULT NOW(),
    updated_at    TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- EVENTS
-- ============================================================================
CREATE TABLE events (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name          VARCHAR(255) NOT NULL,
    description   TEXT,
    share_token   VARCHAR(64) UNIQUE NOT NULL,
    is_active     BOOLEAN DEFAULT true,
    photo_count   INTEGER DEFAULT 0,
    face_count    INTEGER DEFAULT 0,
    expires_at    TIMESTAMPTZ,
    created_at    TIMESTAMPTZ DEFAULT NOW(),
    updated_at    TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- PHOTOS
-- ============================================================================
CREATE TABLE photos (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id          UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    storage_path      VARCHAR(512) NOT NULL,
    original_name     VARCHAR(255) NOT NULL,
    mime_type         VARCHAR(50) NOT NULL,
    file_size         INTEGER NOT NULL,
    width             INTEGER,
    height            INTEGER,
    processing_status VARCHAR(20) DEFAULT 'pending'
        CHECK (processing_status IN ('pending', 'processing', 'completed', 'failed')),
    face_count        INTEGER DEFAULT 0,
    error_message     TEXT,
    created_at        TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- FACE EMBEDDINGS (pgvector)
--
-- Each row represents ONE detected face in a photo.
-- A group photo with 10 people produces 10 rows, all sharing the same photo_id.
-- The embedding column stores the 512-dimensional ArcFace vector.
-- ============================================================================
CREATE TABLE face_embeddings (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id      UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    photo_id      UUID NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
    embedding     vector(512) NOT NULL,
    bbox_x        INTEGER NOT NULL,
    bbox_y        INTEGER NOT NULL,
    bbox_width    INTEGER NOT NULL,
    bbox_height   INTEGER NOT NULL,
    confidence    REAL NOT NULL,
    model_name    VARCHAR(50) DEFAULT 'buffalo_l',
    created_at    TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- GUEST SEARCHES (analytics and audit trail)
-- ============================================================================
CREATE TABLE guest_searches (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id      UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    faces_found   INTEGER DEFAULT 0,
    matches_found INTEGER DEFAULT 0,
    ip_address    VARCHAR(45),
    created_at    TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- INDEXES
-- ============================================================================
CREATE INDEX idx_events_owner ON events(owner_id);
CREATE INDEX idx_events_share_token ON events(share_token);
CREATE INDEX idx_photos_event ON photos(event_id);
CREATE INDEX idx_photos_status ON photos(processing_status);
CREATE INDEX idx_face_embeddings_event ON face_embeddings(event_id);
CREATE INDEX idx_face_embeddings_photo ON face_embeddings(photo_id);
CREATE INDEX idx_guest_searches_event ON guest_searches(event_id);

-- Vector similarity index for cosine distance.
-- IVFFlat requires the table to have some data before it can be used effectively.
-- With lists=10 this is suitable for up to ~10K embeddings per event.
-- For production scale, rebuild with lists=sqrt(total_rows).
-- The event_id filter in queries ensures search is always scoped to one event.
CREATE INDEX idx_face_embeddings_vector
    ON face_embeddings USING ivfflat (embedding vector_cosine_ops)
    WITH (lists = 10);
