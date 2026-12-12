-- 마킹데이 노트북 버전: 클라우드에 함께 올리는 설정 키를 넓혀요 (js/account.js SYNC_KEYS와 같게)
alter table public.user_data drop constraint if exists user_data_key_check;
alter table public.user_data add constraint user_data_key_check check (key in ('notes', 'goals', 'dday', 'noiseLv', 'study', 'todos', 'cards', 'exams', 'cuts', 'cp'));
