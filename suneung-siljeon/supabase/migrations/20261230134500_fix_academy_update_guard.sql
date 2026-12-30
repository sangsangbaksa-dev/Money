-- 학원에서 시험을 고치거나 이미 채점한 학생을 다시 저장하면 실패하던 것을 고칩니다.
-- 원인: ac_keep_links()가 한 식에서 두 표의 칸을 함께 읽었습니다. PL/pgSQL은 앞 조건이 거짓이어도
-- 그 표에 없는 칸(ac_exams의 exam_id, ac_results의 class_id)에서 오류를 냅니다.
-- 표 이름을 먼저 가른 뒤에만 칸을 읽습니다. 시험의 반, 결과의 시험·학생을 바꿀 수 없는 규칙은 그대로입니다.
-- 여러 번 실행해도 결과가 같습니다. 파일을 배포하는 것만으로는 적용되지 않으니 Supabase에서 따로 실행합니다.
begin;
create or replace function public.ac_keep_links() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'ac_exams' then
    if new.class_id is distinct from old.class_id then raise exception 'class_id cannot change'; end if;
  elsif tg_table_name = 'ac_results' then
    if new.exam_id is distinct from old.exam_id or new.roster_id is distinct from old.roster_id then
      raise exception 'exam_id/roster_id cannot change';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.ac_keep_links() from public, anon, authenticated;
commit;
