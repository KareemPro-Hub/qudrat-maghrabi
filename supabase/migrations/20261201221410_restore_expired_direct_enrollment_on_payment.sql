CREATE OR REPLACE FUNCTION public.finalize_paymob_payment(p_attempt_id uuid, p_transaction_id text, p_order_id text DEFAULT NULL::text, p_method text DEFAULT NULL::text)
 RETURNS TABLE(student_id uuid, course_id uuid, enrollment_id uuid, already_paid boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_attempt public.payment_attempts%rowtype;
  v_reservation_status text;
  v_existing_expiry timestamptz;
  v_new_expiry timestamptz;
begin
  if p_transaction_id is null or btrim(p_transaction_id) = '' then
    raise exception 'A provider transaction ID is required';
  end if;

  select pa.* into v_attempt
  from public.payment_attempts pa
  where pa.id = p_attempt_id and pa.provider = 'paymob'
  for update;
  if not found then
    raise exception 'Payment attempt was not found';
  end if;

  student_id := v_attempt.student_id;
  course_id := v_attempt.course_id;
  enrollment_id := v_attempt.enrollment_id;

  if v_attempt.status = 'paid' then
    already_paid := true;
    return next;
    return;
  end if;

  if v_attempt.subscription_product_id is not null then
    if v_attempt.subscription_duration_months not in (1, 3, 6) then
      raise exception 'Invalid subscription duration snapshot';
    end if;
    select e.expires_at into v_existing_expiry
    from public.enrollments e
    where e.id = v_attempt.enrollment_id
      and e.student_id = v_attempt.student_id
      and e.course_id = v_attempt.course_id
    for update;
    if not found then
      raise exception 'Enrollment linked to payment attempt was not found';
    end if;
    v_new_expiry := greatest(coalesce(v_existing_expiry, now()), now())
      + make_interval(months => v_attempt.subscription_duration_months);
  end if;

  if v_attempt.discount_code_id is not null then
    select r.status into v_reservation_status
    from private.discount_code_reservations r
    where r.attempt_id = v_attempt.id
      and r.discount_code_id = v_attempt.discount_code_id
      and r.student_id = v_attempt.student_id
    for update;
    if not found or v_reservation_status <> 'pending' then
      raise exception 'A valid discount reservation is required';
    end if;
  end if;

  update public.payment_attempts pa
  set status = 'paid',
      provider_transaction_id = p_transaction_id,
      provider_order_id = coalesce(p_order_id, pa.provider_order_id),
      payment_method = coalesce(nullif(btrim(p_method), ''), 'paymob'),
      failure_reason = null,
      paid_at = now()
  where pa.id = v_attempt.id;

  update public.enrollments e
  set payment_status = 'paid',
      payment_method = 'paymob',
      payment_reference = p_transaction_id,
      amount_paid = v_attempt.amount_minor / 100.0,
      discount_code_id = v_attempt.discount_code_id,
      enrolled_at = now(),
      expires_at = case
        when v_new_expiry is not null then v_new_expiry
        when e.expires_at <= now() then null
        else e.expires_at
      end
  where e.id = v_attempt.enrollment_id
    and e.student_id = v_attempt.student_id
    and e.course_id = v_attempt.course_id;
  if not found then
    raise exception 'Enrollment linked to payment attempt was not found';
  end if;

  if v_attempt.discount_code_id is not null then
    update public.discount_codes dc
    set used_count = used_count + 1
    where dc.id = v_attempt.discount_code_id;
    if not found then
      raise exception 'Discount code linked to payment attempt was not found';
    end if;

    update private.discount_code_reservations
    set status = 'redeemed', updated_at = now()
    where attempt_id = v_attempt.id and status = 'pending';
    if not found then
      raise exception 'Discount reservation could not be completed';
    end if;
  end if;

  already_paid := false;
  return next;
end;
$function$;

CREATE OR REPLACE FUNCTION public.redeem_discount_code(p_code text, p_course_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_code public.discount_codes%rowtype; v_uid uuid := auth.uid(); v_user_email text; v_enrollment_id uuid;
begin
  if v_uid is null then return jsonb_build_object('success', false, 'message', 'يجب تسجيل الدخول أولًا'); end if;
  select lower(trim(u.email)) into v_user_email from auth.users u where u.id = v_uid;
  if v_user_email is null then return jsonb_build_object('success', false, 'message', 'تعذر التحقق من البريد الإلكتروني للحساب'); end if;
  select * into v_code from public.discount_codes where upper(code) = upper(trim(p_code)) for update;
  if not found then return jsonb_build_object('success', false, 'message', 'كود الخصم غير صحيح'); end if;
  if not v_code.is_active then return jsonb_build_object('success', false, 'message', 'كود الخصم غير مفعّل حاليًا'); end if;
  if v_code.applies_to <> 'course' or v_code.target_course_id <> p_course_id then return jsonb_build_object('success', false, 'message', 'هذا الكود مخصص لكورس آخر'); end if;
  if nullif(trim(v_code.allowed_email), '') is not null and lower(trim(v_code.allowed_email)) <> v_user_email then return jsonb_build_object('success', false, 'message', 'هذا الكود مخصص لحساب آخر'); end if;
  if v_code.expires_at is not null and v_code.expires_at < now() then return jsonb_build_object('success', false, 'message', 'انتهت صلاحية هذا الكود'); end if;
  if v_code.max_uses is not null and (v_code.used_count + (select count(*) from private.discount_code_reservations r where r.discount_code_id = v_code.id and r.status = 'pending' and r.expires_at >= now())) >= v_code.max_uses then return jsonb_build_object('success', false, 'message', 'تم استخدام هذا الكود بالحد الأقصى المسموح'); end if;
  if not exists (select 1 from public.courses where id = p_course_id and is_published = true) then return jsonb_build_object('success', false, 'message', 'الكورس غير موجود'); end if;
  if v_code.discount_percent < 100 then return jsonb_build_object('success', true, 'redeemed', false, 'discount_percent', v_code.discount_percent); end if;
  select id into v_enrollment_id from public.enrollments where student_id = v_uid and course_id = p_course_id;
  if v_enrollment_id is null then
    insert into public.enrollments (student_id, course_id, payment_status, amount_paid, payment_method, discount_code_id) values (v_uid, p_course_id, 'paid', 0, 'discount_code', v_code.id) returning id into v_enrollment_id;
  else
    update public.enrollments set payment_status = 'paid', amount_paid = 0, payment_method = 'discount_code', discount_code_id = v_code.id, enrolled_at = now(), expires_at = null where id = v_enrollment_id;
  end if;
  update public.discount_codes set used_count = used_count + 1 where id = v_code.id;
  return jsonb_build_object('success', true, 'redeemed', true, 'discount_percent', 100, 'enrollment_id', v_enrollment_id);
end;
$function$;
