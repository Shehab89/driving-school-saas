-- Solo plan: €30 a month excl. BTW (agreed with the first customer school, 13 Dec 2026).
-- WhatsApp is not offered for now, so the Solo plan no longer says it is
-- included. Team and School stay as they are.
UPDATE plans SET name = 'Solo (1 instructor)', monthly_price_cents = 3000,
       features = '{"whatsapp_ai": false, "stripe": true, "solo_app": true}'
 WHERE code = 'starter';
