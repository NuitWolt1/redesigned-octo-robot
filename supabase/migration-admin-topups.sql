-- Allow and record admin balance top-ups in the user's operation history.
alter table public.user_history drop constraint if exists user_history_op_type_check;
alter table public.user_history
  add constraint user_history_op_type_check
  check (op_type in ('topup', 'admin_topup', 'profit'));
notify pgrst, 'reload schema';
