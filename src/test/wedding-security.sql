-- Read-only acceptance checks; every returned passed value must be true.
SELECT 'Public wedding records are inaccessible' AS rule,
  bool_and(relrowsecurity AND NOT has_table_privilege('anon', c.oid, 'SELECT')) AS passed
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relname IN
 ('user_roles','invitation_groups','invitation_recipients','wedding_guests','wedding_events','event_eligibility','wedding_settings','wedding_responses','wedding_songs','wedding_contacts','wedding_plus_ones','wedding_sections','wedding_tables','wedding_seats','wedding_photos','wedding_sends','wedding_deliveries')
UNION ALL
SELECT 'Administrator slots are exactly 1 and 2',
  EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.user_roles'::regclass
    AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%admin_slot%ARRAY[1, 2]%')
UNION ALL
SELECT 'Administrative access requires a second sign-in step',
  position('aal2' in pg_get_functiondef('public.wedding_is_admin()'::regprocedure)) > 0
UNION ALL
SELECT 'Response writes require version checks and invitation access',
 position('p_version' in pg_get_functiondef('public.wedding_save_response(uuid,uuid,boolean,text,text,text,integer)'::regprocedure)) > 0
 AND position('wedding_can_access_group' in pg_get_functiondef('public.wedding_save_response(uuid,uuid,boolean,text,text,text,integer)'::regprocedure)) > 0
UNION ALL
SELECT 'Seats enforce table capacity',
 position('t.capacity' in pg_get_functiondef('public.wedding_assign_seat(uuid,uuid)'::regprocedure)) > 0;