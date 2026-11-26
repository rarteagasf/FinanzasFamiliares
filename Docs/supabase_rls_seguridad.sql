-- ============================================================================
-- Endurecimiento de seguridad RLS e índices para Finanzas Familiares
-- Ejecutar en el SQL Editor de Supabase Dashboard.
-- ============================================================================
-- IMPORTANTE: Antes de aplicar las políticas, sustituye 'REEMPLAZAR_POR_TU_VITE_FAMILY_TOKEN'
-- por el valor exacto de tu variable VITE_FAMILY_TOKEN (de .env.local y Vercel).
-- De lo contrario, las peticiones de la app recibirán 0 filas o error de permisos.
-- ============================================================================

-- 1. Esquema privado (no expuesto por PostgREST / Data API)
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
REVOKE ALL ON SCHEMA private FROM anon, authenticated;

-- 2. Tabla interna para almacenar el secreto familiar fuera de public
CREATE TABLE IF NOT EXISTS private.app_secrets (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

REVOKE ALL ON TABLE private.app_secrets FROM PUBLIC;
REVOKE ALL ON TABLE private.app_secrets FROM anon, authenticated;

INSERT INTO private.app_secrets (key, value)
VALUES ('family_token', 'REEMPLAZAR_POR_TU_VITE_FAMILY_TOKEN')
ON CONFLICT (key) DO NOTHING;

-- Si necesitas actualizar el token en el futuro, ejecuta:
-- UPDATE private.app_secrets SET value = 'TU_TOKEN_REAL' WHERE key = 'family_token';

-- 3. Función de validación en esquema privado (SECURITY DEFINER con search_path fijo)
CREATE OR REPLACE FUNCTION private.is_valid_family_request()
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  expected_token TEXT;
  provided_token TEXT;
BEGIN
  SELECT s.value
    INTO expected_token
    FROM private.app_secrets AS s
   WHERE s.key = 'family_token'
   LIMIT 1;

  IF expected_token IS NULL OR expected_token = '' OR expected_token = 'REEMPLAZAR_POR_TU_VITE_FAMILY_TOKEN' THEN
    RETURN FALSE;
  END IF;

  provided_token := COALESCE(
    current_setting('request.headers', true)::jsonb ->> 'x-family-token',
    ''
  );

  RETURN provided_token <> '' AND provided_token = expected_token;
END;
$$;

REVOKE ALL ON FUNCTION private.is_valid_family_request() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.is_valid_family_request() TO anon, authenticated;

-- 4. Habilitar RLS y recrear políticas explícitas (SELECT, INSERT, UPDATE, DELETE)
DO $$
DECLARE
  tbl TEXT;
  pol RECORD;
  target_tables TEXT[] := ARRAY['months', 'entities', 'expenses', 'balances', 'loans', 'cards', 'reminders'];
BEGIN
  FOREACH tbl IN ARRAY target_tables LOOP
    IF to_regclass(format('public.%I', tbl)) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);

      -- Eliminar políticas permisivas previas sobre la tabla
      FOR pol IN
        SELECT policyname
          FROM pg_policies
         WHERE schemaname = 'public' AND tablename = tbl
      LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, tbl);
      END LOOP;

      EXECUTE format(
        'CREATE POLICY "family_select_%1$s" ON public.%1$I FOR SELECT TO anon, authenticated USING ((SELECT private.is_valid_family_request()))',
        tbl
      );
      EXECUTE format(
        'CREATE POLICY "family_insert_%1$s" ON public.%1$I FOR INSERT TO anon, authenticated WITH CHECK ((SELECT private.is_valid_family_request()))',
        tbl
      );
      EXECUTE format(
        'CREATE POLICY "family_update_%1$s" ON public.%1$I FOR UPDATE TO anon, authenticated USING ((SELECT private.is_valid_family_request())) WITH CHECK ((SELECT private.is_valid_family_request()))',
        tbl
      );
      EXECUTE format(
        'CREATE POLICY "family_delete_%1$s" ON public.%1$I FOR DELETE TO anon, authenticated USING ((SELECT private.is_valid_family_request()))',
        tbl
      );
    END IF;
  END LOOP;
END
$$;

-- 5. Índices recomendados para consultas frecuentes por mes y estado
CREATE INDEX IF NOT EXISTS idx_expenses_month_id ON public.expenses (month_id);
CREATE INDEX IF NOT EXISTS idx_expenses_estado ON public.expenses (estado);
CREATE INDEX IF NOT EXISTS idx_balances_month_id ON public.balances (month_id);
