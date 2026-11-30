ALTER POLICY "Authenticated can read field options" ON public.field_options TO authenticated USING (public.has_any_role(auth.uid(), ARRAY['admin'::public.app_role, 'owner'::public.app_role, 'manager'::public.app_role, 'staff'::public.app_role, 'verification_partner'::public.app_role, 'viewer'::public.app_role]));

ALTER POLICY "master_roles_read" ON public.master_roles TO authenticated USING (public.has_any_role(auth.uid(), ARRAY['admin'::public.app_role, 'owner'::public.app_role, 'manager'::public.app_role, 'staff'::public.app_role, 'verification_partner'::public.app_role, 'viewer'::public.app_role]));

ALTER POLICY "auth read verification statuses" ON public.master_verification_statuses TO authenticated USING (public.has_any_role(auth.uid(), ARRAY['admin'::public.app_role, 'owner'::public.app_role, 'manager'::public.app_role, 'staff'::public.app_role, 'verification_partner'::public.app_role, 'viewer'::public.app_role]));

ALTER POLICY "auth read field configs" ON public.field_configs TO authenticated USING (public.has_any_role(auth.uid(), ARRAY['admin'::public.app_role, 'owner'::public.app_role, 'manager'::public.app_role, 'staff'::public.app_role, 'verification_partner'::public.app_role, 'viewer'::public.app_role]));

ALTER POLICY "master_status_read" ON public.master_workflow_statuses TO authenticated USING (public.has_any_role(auth.uid(), ARRAY['admin'::public.app_role, 'owner'::public.app_role, 'manager'::public.app_role, 'staff'::public.app_role, 'verification_partner'::public.app_role, 'viewer'::public.app_role]));

ALTER POLICY "master_pending_read" ON public.master_pending_reasons TO authenticated USING (public.has_any_role(auth.uid(), ARRAY['admin'::public.app_role, 'owner'::public.app_role, 'manager'::public.app_role, 'staff'::public.app_role, 'verification_partner'::public.app_role, 'viewer'::public.app_role]));