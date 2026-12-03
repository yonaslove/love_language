-- ============================================================
-- ☁️ Supabase Free Cloud Database & Media Storage Setup
-- ይህን SQL ሙሉውን Copy አድርገህ Supabase -> SQL Editor ውስጥ Run በለው!
-- ============================================================

-- 1. የድረ-ገጹን ይዘት (ስሞች፣ ደብዳቤ፣ ጥቅሶች፣ ፎቶ ሊንክ፣ ሙዚቃ ሊንክ) የሚያስቀምጥ Table
CREATE TABLE IF NOT EXISTS public.love_site_data (
  id TEXT PRIMARY KEY,
  config JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. የእሷን መልሶች (አዎ ስትል፣ መልዕክት ስትጽፍ፣ Quiz ስትጨርስ) የሚያስቀምጥ Table
CREATE TABLE IF NOT EXISTS public.love_responses (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_type TEXT NOT NULL,
  mood TEXT DEFAULT '',
  message TEXT DEFAULT '',
  meta JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Row Level Security (RLS) አንቃና ለAnon Key ፍቃድ ስጥ
ALTER TABLE public.love_site_data ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.love_responses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read site data" ON public.love_site_data;
CREATE POLICY "Public read site data"
  ON public.love_site_data FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Public upsert site data" ON public.love_site_data;
CREATE POLICY "Public upsert site data"
  ON public.love_site_data FOR INSERT
  WITH CHECK (true);

DROP POLICY IF EXISTS "Public update site data" ON public.love_site_data;
CREATE POLICY "Public update site data"
  ON public.love_site_data FOR UPDATE
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public insert responses" ON public.love_responses;
CREATE POLICY "Public insert responses"
  ON public.love_responses FOR INSERT
  WITH CHECK (true);

DROP POLICY IF EXISTS "Public read responses" ON public.love_responses;
CREATE POLICY "Public read responses"
  ON public.love_responses FOR SELECT
  USING (true);

-- 4. ፎቶዎችን እና MP3 ሙዚቃዎችን የሚያስቀምጥ Public Storage Bucket ("love-media")
INSERT INTO storage.buckets (id, name, public)
VALUES ('love-media', 'love-media', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DROP POLICY IF EXISTS "Public read love-media" ON storage.objects;
CREATE POLICY "Public read love-media"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'love-media');

DROP POLICY IF EXISTS "Public upload love-media" ON storage.objects;
CREATE POLICY "Public upload love-media"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'love-media');

DROP POLICY IF EXISTS "Public update love-media" ON storage.objects;
CREATE POLICY "Public update love-media"
  ON storage.objects FOR UPDATE
  USING (bucket_id = 'love-media') WITH CHECK (bucket_id = 'love-media');
