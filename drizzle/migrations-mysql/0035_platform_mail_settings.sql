ALTER TABLE `app_settings` ADD COLUMN `smtp_url` text;--> statement-breakpoint
ALTER TABLE `app_settings` ADD COLUMN `cf_account_id` text;--> statement-breakpoint
ALTER TABLE `app_settings` ADD COLUMN `cf_token` text;--> statement-breakpoint
ALTER TABLE `app_settings` ADD COLUMN `cf_email_worker_name` text;--> statement-breakpoint
ALTER TABLE `app_settings` ADD COLUMN `inbound_webhook_secret` text;
