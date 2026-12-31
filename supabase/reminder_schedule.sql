-- 알림 예약: remind 함수를 배포하고 Secrets를 넣은 뒤, SQL Editor에서 한 번 실행하세요.
-- <프로젝트 ID>와 <CRON_SECRET>을 실제 값으로 바꾸고, 바꾼 파일은 저장소에 올리지 마세요.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('<CRON_SECRET>', 'cron_secret');

select cron.schedule('daily-bible-reminders', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://<프로젝트 ID>.supabase.co/functions/v1/remind',
    headers := jsonb_build_object('x-cron-secret',
      (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    timeout_milliseconds := 20000
  );
$$);
