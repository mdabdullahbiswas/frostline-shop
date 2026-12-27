DELETE FROM orders WHERE is_demo = 1;
--> statement-breakpoint
ALTER TABLE orders DROP COLUMN is_demo;
--> statement-breakpoint
ALTER TABLE leads RENAME TO messages;
--> statement-breakpoint
ALTER TABLE messages RENAME COLUMN business_type TO message;
