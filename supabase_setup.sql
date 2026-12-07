-- ============================================================
-- ☁️ Supabase Free Cloud Database & Media Storage Setup (Privacy Locked)
-- ይህን SQL ሙሉውን Copy አድርገህ Supabase -> SQL Editor ውስጥ Run በለው!
-- ============================================================

-- 1. የድረ-ገጹን ይዘት (ስሞች፣ ደብዳቤ፣ ጥቅሶች፣ ፎቶ ሊንክ፣ ሙዚቃ ሊንክ) የሚያስቀምጥ Table
CREATE TABLE IF NOT EXISTS public.love_site_data (
  id TEXT PRIMARY KEY,
  config JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. የአስተዳዳሪ Password Hash እና ለእሷ የሚላከው ሚስጥራዊ ሊንክ Token Table
CREATE TABLE IF NOT EXISTS public.love_admin_vault (
  id TEXT PRIMARY KEY,
  share_token TEXT NOT NULL UNIQUE,
  admin_hash TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- የመጀመሪያ ነባሪ Admin Password Hash እና Random ሚስጥራዊ Token አስገባ (ቀድሞ ካለ አይቀየርም)
INSERT INTO public.love_admin_vault (id, share_token, admin_hash)
VALUES (
  'owner',
  substr(md5(random()::text || clock_timestamp()::text) || md5(clock_timestamp()::text || random()::text), 1, 28),
  '6a6fe42e15ef92e397d0d1cc8abc39dffe3e1beca9071db6b96bfce8d85b1df4'
)
ON CONFLICT (id) DO NOTHING;

-- 3. የእሷን መልሶች (አዎ ስትል፣ መልዕክት ስትጽፍ፣ Quiz ስትጨርስ) የሚያስቀምጥ Table
CREATE TABLE IF NOT EXISTS public.love_responses (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_type TEXT NOT NULL,
  mood TEXT DEFAULT '',
  message TEXT DEFAULT '',
  meta JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Row Level Security (RLS) አንቃ እና የህዝብ SELECT/UPDATE ዝጋ!
ALTER TABLE public.love_site_data ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.love_admin_vault ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.love_responses ENABLE ROW LEVEL SECURITY;

-- ማንም ሰው Table ን በቀጥታ እንዳያነብ ወይም እንዳይቀይር የድሮ Public Policy ዎችን አጥፋ
DROP POLICY IF EXISTS "Public read site data" ON public.love_site_data;
DROP POLICY IF EXISTS "Public upsert site data" ON public.love_site_data;
DROP POLICY IF EXISTS "Public update site data" ON public.love_site_data;
DROP POLICY IF EXISTS "Public read responses" ON public.love_responses;

-- የእሷን መልሶች ብቻ INSERT ማድረግ እንድትችል ፍቀድ (ማንበብ ግን በAdmin Password ብቻ ነው)
DROP POLICY IF EXISTS "Public insert responses" ON public.love_responses;
CREATE POLICY "Public insert responses"
  ON public.love_responses FOR INSERT
  WITH CHECK (true);

-- 5. ደህንነቱ የተጠበቀ SECURITY DEFINER RPC Functions
-- 5a. እሷ ልዩ ሊንኩን (?love=TOKEN) ስትከፍት ትክክለኛ Token ከሆነ ብቻ ይዘቱን ይመልሳል
CREATE OR REPLACE FUNCTION public.get_love_site_by_token(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_valid BOOLEAN := false;
  v_cfg JSONB := NULL;
BEGIN
  IF p_token IS NULL OR length(trim(p_token)) < 8 THEN
    RETURN NULL;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.love_admin_vault
    WHERE id = 'owner' AND share_token = trim(p_token)
  ) INTO v_valid;

  IF NOT v_valid THEN
    RETURN NULL;
  END IF;

  SELECT config INTO v_cfg FROM public.love_site_data WHERE id = trim(p_token) LIMIT 1;
  IF v_cfg IS NULL THEN
    SELECT config INTO v_cfg FROM public.love_site_data WHERE id = 'main' LIMIT 1;
  END IF;

  RETURN COALESCE(v_cfg, '{}'::jsonb);
END;
$$;

-- 5b. አስተዳዳሪው በ Password ሲገባ አረጋግጦ ሚስጥራዊ Token እና የድረ-ገጹን ይዘት ይመልሳል
CREATE OR REPLACE FUNCTION public.admin_login_love_site(p_pass_hash TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_vault public.love_admin_vault%ROWTYPE;
  v_cfg JSONB := NULL;
BEGIN
  SELECT * INTO v_vault FROM public.love_admin_vault WHERE id = 'owner' LIMIT 1;

  IF v_vault.id IS NULL OR p_pass_hash IS NULL OR v_vault.admin_hash <> trim(p_pass_hash) THEN
    RAISE EXCEPTION 'Invalid admin password' USING ERRCODE = '28000';
  END IF;

  SELECT config INTO v_cfg FROM public.love_site_data WHERE id = v_vault.share_token LIMIT 1;
  IF v_cfg IS NULL THEN
    SELECT config INTO v_cfg FROM public.love_site_data WHERE id = 'main' LIMIT 1;
  END IF;

  RETURN jsonb_build_object(
    'share_token', v_vault.share_token,
    'config', v_cfg
  );
END;
$$;

-- 5c. አስተዳዳሪው በ Password አረጋግጦ የድረ-ገጹን ይዘት፣ ሊንክ ወይም አዲስ Password ያስቀምጣል
CREATE OR REPLACE FUNCTION public.admin_save_love_site(
  p_pass_hash TEXT,
  p_share_token TEXT,
  p_config JSONB,
  p_new_pass_hash TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_vault public.love_admin_vault%ROWTYPE;
  v_token TEXT;
  v_next_hash TEXT;
BEGIN
  SELECT * INTO v_vault FROM public.love_admin_vault WHERE id = 'owner' LIMIT 1;

  IF v_vault.id IS NULL OR p_pass_hash IS NULL OR v_vault.admin_hash <> trim(p_pass_hash) THEN
    RAISE EXCEPTION 'Unauthorized save attempt' USING ERRCODE = '28000';
  END IF;

  v_token := COALESCE(NULLIF(trim(p_share_token), ''), v_vault.share_token);
  v_next_hash := COALESCE(NULLIF(trim(p_new_pass_hash), ''), v_vault.admin_hash);

  UPDATE public.love_admin_vault
  SET share_token = v_token,
      admin_hash = v_next_hash,
      updated_at = NOW()
  WHERE id = 'owner';

  INSERT INTO public.love_site_data (id, config, updated_at)
  VALUES (v_token, p_config, NOW())
  ON CONFLICT (id) DO UPDATE
    SET config = EXCLUDED.config,
        updated_at = NOW();

  DELETE FROM public.love_site_data WHERE id <> v_token;

  RETURN jsonb_build_object('ok', true, 'share_token', v_token);
END;
$$;

-- 5d. የእሷን መልሶች በAdmin Password ብቻ ማምጣት
CREATE OR REPLACE FUNCTION public.admin_fetch_responses(p_pass_hash TEXT)
RETURNS SETOF public.love_responses
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hash TEXT;
BEGIN
  SELECT admin_hash INTO v_hash FROM public.love_admin_vault WHERE id = 'owner' LIMIT 1;
  IF v_hash IS NULL OR p_pass_hash IS NULL OR v_hash <> trim(p_pass_hash) THEN
    RAISE EXCEPTION 'Unauthorized read attempt' USING ERRCODE = '28000';
  END IF;

  RETURN QUERY
  SELECT * FROM public.love_responses
  ORDER BY created_at DESC
  LIMIT 30;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_love_site_by_token(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_login_love_site(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_save_love_site(TEXT, TEXT, JSONB, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_fetch_responses(TEXT) TO anon, authenticated;

-- 6. ፎቶዎችን እና MP3 ሙዚቃዎችን የሚያስቀምጥ Storage Bucket ("love-media")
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
