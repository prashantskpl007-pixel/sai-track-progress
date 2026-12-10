ALTER TABLE public.customers
  ADD COLUMN source_enquiry_id uuid;

ALTER TABLE public.enquiries
  ADD COLUMN converted_customer_id uuid;

ALTER TABLE public.customers
  ADD CONSTRAINT customers_source_enquiry_id_key UNIQUE (source_enquiry_id),
  ADD CONSTRAINT customers_source_enquiry_id_fkey FOREIGN KEY (source_enquiry_id) REFERENCES public.enquiries(id);

ALTER TABLE public.enquiries
  ADD CONSTRAINT enquiries_converted_customer_id_key UNIQUE (converted_customer_id),
  ADD CONSTRAINT enquiries_converted_customer_id_fkey FOREIGN KEY (converted_customer_id) REFERENCES public.customers(id);

CREATE OR REPLACE FUNCTION public.protect_customer_enquiry_link()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO pg_catalog, public, pg_temp
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.source_enquiry_id IS NOT NULL AND current_user NOT IN ('postgres', 'service_role') THEN
      RAISE EXCEPTION 'Workflow source links can only be created by the conversion service.';
    END IF;
  ELSIF NEW.source_enquiry_id IS DISTINCT FROM OLD.source_enquiry_id THEN
    RAISE EXCEPTION 'Workflow source links cannot be changed after creation.';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER protect_customer_enquiry_link
BEFORE INSERT OR UPDATE ON public.customers
FOR EACH ROW EXECUTE FUNCTION public.protect_customer_enquiry_link();

CREATE OR REPLACE FUNCTION public.protect_enquiry_conversion_link()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO pg_catalog, public, pg_temp
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.converted_customer_id IS NOT NULL AND current_user NOT IN ('postgres', 'service_role') THEN
      RAISE EXCEPTION 'Enquiry conversion links can only be created by the conversion service.';
    END IF;
  ELSIF NEW.converted_customer_id IS DISTINCT FROM OLD.converted_customer_id THEN
    IF OLD.converted_customer_id IS NOT NULL OR current_user NOT IN ('postgres', 'service_role') THEN
      RAISE EXCEPTION 'Enquiry conversion links cannot be changed after creation.';
    END IF;
  END IF;
  IF OLD.converted_customer_id IS NOT NULL AND NEW.enquiry_status IS DISTINCT FROM 'Converted' THEN
    NEW.enquiry_status := 'Converted';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER protect_enquiry_conversion_link
BEFORE INSERT OR UPDATE ON public.enquiries
FOR EACH ROW EXECUTE FUNCTION public.protect_enquiry_conversion_link();

CREATE OR REPLACE FUNCTION public.convert_enquiry_to_workflow(
  _actor_user_id uuid,
  _enquiry_id uuid,
  _customer_user_id uuid,
  _application_number text,
  _registration jsonb
)
RETURNS public.customers
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO pg_catalog, public, auth, pg_temp
AS $function$
DECLARE
  v_enquiry public.enquiries%ROWTYPE;
  v_customer public.customers%ROWTYPE;
  v_customer_name text;
  v_mobile_number text;
  v_agreement_type text;
  v_token_number text;
  v_assigned_staff_id uuid;
  v_total numeric;
  v_received numeric;
  v_commission numeric;
  v_commission_paid numeric;
  v_payment_status public.payment_status;
BEGIN
  IF _actor_user_id IS NULL
     OR NOT public.has_permission(_actor_user_id, 'enquiry', 'view')
     OR NOT public.has_permission(_actor_user_id, 'enquiry', 'edit')
     OR NOT public.has_permission(_actor_user_id, 'workflow', 'add') THEN
    RAISE EXCEPTION 'You do not have permission to convert this enquiry.' USING ERRCODE = '42501';
  END IF;

  IF _customer_user_id IS NULL OR _application_number IS NULL OR _registration IS NULL
     OR jsonb_typeof(_registration) <> 'object' THEN
    RAISE EXCEPTION 'Conversion details are incomplete.' USING ERRCODE = '22023';
  END IF;

  SELECT e.* INTO v_enquiry
  FROM public.enquiries AS e
  WHERE e.id = _enquiry_id AND e.deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Enquiry not found or no longer available.' USING ERRCODE = 'P0002';
  END IF;

  IF v_enquiry.converted_customer_id IS NOT NULL
     OR EXISTS (SELECT 1 FROM public.customers AS c WHERE c.source_enquiry_id = _enquiry_id) THEN
    RAISE EXCEPTION 'This enquiry has already been converted.' USING ERRCODE = '23505';
  END IF;

  IF _application_number !~ '^SE[0-9]+$' THEN
    RAISE EXCEPTION 'A valid application number is required.' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.user_roles AS ur
    WHERE ur.user_id = _customer_user_id AND ur.role = 'customer'::public.app_role
  ) THEN
    RAISE EXCEPTION 'The customer login is not ready.' USING ERRCODE = '23514';
  END IF;

  v_customer_name := btrim(COALESCE(_registration ->> 'customer_name', ''));
  v_mobile_number := btrim(COALESCE(_registration ->> 'mobile_number', ''));
  v_agreement_type := btrim(COALESCE(_registration ->> 'agreement_type', ''));
  v_token_number := btrim(COALESCE(_registration ->> 'token_number', ''));
  v_assigned_staff_id := NULLIF(_registration ->> 'assigned_staff_id', '')::uuid;
  v_total := COALESCE(NULLIF(_registration ->> 'total_amount', '')::numeric, 0);
  v_received := COALESCE(NULLIF(_registration ->> 'payment_received', '')::numeric, 0);
  v_commission := COALESCE(NULLIF(_registration ->> 'source_commission', '')::numeric, 0);
  v_commission_paid := COALESCE(NULLIF(_registration ->> 'commission_paid', '')::numeric, 0);

  IF length(v_customer_name) < 2 OR length(v_mobile_number) < 6
     OR length(v_agreement_type) < 2 OR v_token_number = '' OR v_assigned_staff_id IS NULL THEN
    RAISE EXCEPTION 'Client name, mobile number, type of work, token number, and assigned staff are required.' USING ERRCODE = '22023';
  END IF;
  IF v_total < 0 OR v_received < 0 OR v_commission < 0 OR v_commission_paid < 0 THEN
    RAISE EXCEPTION 'Fees, received amount, and commission values cannot be negative.' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.staff AS s WHERE s.id = v_assigned_staff_id AND s.is_active) THEN
    RAISE EXCEPTION 'Select an active staff member for this workflow.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.customers AS c WHERE c.token_number = v_token_number) THEN
    RAISE EXCEPTION 'Token number already exists. Enter a different token number.' USING ERRCODE = '23505';
  END IF;

  v_payment_status := CASE
    WHEN v_received <= 0 THEN 'pending'::public.payment_status
    WHEN v_received >= v_total THEN 'paid'::public.payment_status
    ELSE 'partial'::public.payment_status
  END;

  INSERT INTO public.customers (
    user_id, application_number, customer_name, mobile_number, customer_email,
    agreement_type, property_address, registration_date, current_status,
    appointment_date, appointment_location, appointment_time,
    payment_status, payment_amount, agreement_charges, registration_charges,
    service_charges, other_charges, total_amount, payment_received, balance_amount,
    payment_method, payment_date, assigned_staff_id, verification_partner_user_id,
    verification_partner_name, token_number, source_agent, work_type,
    registration_handling_type, verification_noc_status, pending_item,
    workflow_status, notes, custom_fields, source_commission, commission_paid,
    source_enquiry_id
  ) VALUES (
    _customer_user_id,
    _application_number,
    v_customer_name,
    v_mobile_number,
    NULLIF(btrim(COALESCE(_registration ->> 'customer_email', '')), ''),
    v_agreement_type,
    NULLIF(_registration ->> 'property_address', ''),
    COALESCE(NULLIF(_registration ->> 'registration_date', '')::date, CURRENT_DATE),
    'application_created'::public.registration_status,
    NULLIF(_registration ->> 'appointment_date', '')::timestamptz,
    NULLIF(_registration ->> 'appointment_location', ''),
    NULLIF(_registration ->> 'appointment_time', ''),
    v_payment_status,
    v_total,
    COALESCE(NULLIF(_registration ->> 'agreement_charges', '')::numeric, 0),
    COALESCE(NULLIF(_registration ->> 'registration_charges', '')::numeric, 0),
    COALESCE(NULLIF(_registration ->> 'service_charges', '')::numeric, 0),
    COALESCE(NULLIF(_registration ->> 'other_charges', '')::numeric, 0),
    v_total,
    v_received,
    GREATEST(0, v_total - v_received),
    NULLIF(_registration ->> 'payment_method', ''),
    NULLIF(_registration ->> 'payment_date', '')::date,
    v_assigned_staff_id,
    NULLIF(_registration ->> 'verification_partner_user_id', '')::uuid,
    NULLIF(_registration ->> 'verification_partner_name', ''),
    v_token_number,
    NULLIF(_registration ->> 'source_agent', ''),
    NULLIF(_registration ->> 'work_type', ''),
    NULLIF(_registration ->> 'registration_handling_type', ''),
    NULLIF(_registration ->> 'verification_noc_status', ''),
    NULLIF(_registration ->> 'pending_item', ''),
    NULLIF(_registration ->> 'workflow_status', ''),
    NULLIF(_registration ->> 'notes', ''),
    CASE
      WHEN jsonb_typeof(_registration -> 'custom_fields') = 'object' THEN _registration -> 'custom_fields'
      ELSE '{}'::jsonb
    END,
    v_commission,
    v_commission_paid,
    _enquiry_id
  ) RETURNING * INTO v_customer;

  UPDATE public.enquiries
  SET converted_customer_id = v_customer.id,
      enquiry_status = 'Converted',
      updated_at = now()
  WHERE id = _enquiry_id;

  RETURN v_customer;
END;
$function$;

REVOKE ALL ON FUNCTION public.convert_enquiry_to_workflow(uuid, uuid, uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.convert_enquiry_to_workflow(uuid, uuid, uuid, text, jsonb) TO service_role;