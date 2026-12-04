ALTER TABLE `app_settings` ADD COLUMN `smtp_url` text;
ALTER TABLE `app_settings` ADD COLUMN `cf_account_id` text;
ALTER TABLE `app_settings` ADD COLUMN `cf_token` text;
ALTER TABLE `app_settings` ADD COLUMN `cf_email_worker_name` text;
ALTER TABLE `app_settings` ADD COLUMN `inbound_webhook_secret` text;
