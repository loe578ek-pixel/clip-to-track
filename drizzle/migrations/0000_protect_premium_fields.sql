CREATE OR REPLACE FUNCTION public.protect_premium_fields()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user NOT IN ('service_role', 'postgres', 'supabase_admin')
     AND (NEW.is_premium IS DISTINCT FROM OLD.is_premium
       OR NEW.premium_type IS DISTINCT FROM OLD.premium_type
       OR NEW.premium_expires_at IS DISTINCT FROM OLD.premium_expires_at) THEN
    RAISE EXCEPTION 'Premium status can only be changed after subscription verification';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS protect_profile_premium_fields ON public.profiles;
CREATE TRIGGER protect_profile_premium_fields BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.protect_premium_fields();