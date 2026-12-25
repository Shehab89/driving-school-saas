-- Push notifications for the browser versions of the apps (Drivolt Student and
-- Drivolt Instructor added to a phone's home screen, or open in a browser that
-- supports Web Push). The token is the browser's push endpoint (a URL); its two
-- encryption keys are kept next to it.
ALTER TABLE push_devices DROP CONSTRAINT push_devices_platform_check;
ALTER TABLE push_devices ADD CONSTRAINT push_devices_platform_check CHECK (platform IN ('android','ios','web'));
ALTER TABLE push_devices ADD COLUMN web_keys jsonb;
ALTER TABLE push_devices ADD CONSTRAINT push_devices_web_keys CHECK ((platform = 'web') = (web_keys IS NOT NULL));
