-- Lesson types the school names itself ("Dubbele les 90 min", "Proefles",
-- "Motorles", ...), each with its own length and price.
--
-- category keeps the four built-in meanings the app relies on (an exam is
-- still an exam for the CBR feature and reports), so lessons.lesson_type and
-- its CHECK stay as they are. lessons.lesson_name is a copy of the type's
-- name at booking time: renaming a type later does not rewrite old lessons,
-- invoices or e-mails.
CREATE TABLE lesson_kinds (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id        uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  name             text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 60),
  category         text NOT NULL DEFAULT 'practical' CHECK (category IN ('practical','exam_prep','exam','assessment')),
  minutes          integer NOT NULL CHECK (minutes BETWEEN 15 AND 480),
  price_cents      integer NOT NULL CHECK (price_cents BETWEEN 0 AND 1000000),
  -- Students may pick this type themselves when they book online.
  student_bookable boolean NOT NULL DEFAULT true,
  is_active        boolean NOT NULL DEFAULT true,
  position         integer NOT NULL DEFAULT 0,
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (school_id, id)
);
CREATE UNIQUE INDEX lesson_kinds_name_unique ON lesson_kinds(school_id, lower(btrim(name))) WHERE is_active;
CREATE INDEX lesson_kinds_school ON lesson_kinds(school_id, position);
ALTER TABLE lesson_kinds ENABLE ROW LEVEL SECURITY;
ALTER TABLE lesson_kinds FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON lesson_kinds USING (school_id = app_current_school_id()) WITH CHECK (school_id = app_current_school_id());

ALTER TABLE lessons ADD COLUMN lesson_kind_id uuid;
ALTER TABLE lessons ADD COLUMN lesson_name text CHECK (lesson_name IS NULL OR length(lesson_name) <= 60);
ALTER TABLE lessons ADD CONSTRAINT lessons_lesson_kind_fk
  FOREIGN KEY (school_id, lesson_kind_id) REFERENCES lesson_kinds(school_id, id) ON DELETE SET NULL (lesson_kind_id);
CREATE INDEX lessons_lesson_kind ON lessons(lesson_kind_id) WHERE lesson_kind_id IS NOT NULL;

-- Every existing school starts with four types built from its old price list,
-- named in the school's language. Only the normal lesson is bookable by
-- students (as before: students could only book normal lessons).
INSERT INTO lesson_kinds (school_id, name, category, minutes, price_cents, student_bookable, position)
SELECT s.id,
       CASE s.locale WHEN 'nl' THEN d.nl WHEN 'ar' THEN d.ar ELSE d.en END,
       d.category,
       ss.default_lesson_minutes,
       COALESCE((ss.lesson_type_prices ->> d.category)::int, ss.default_lesson_price_cents),
       d.category = 'practical',
       d.position
  FROM schools s
  JOIN school_settings ss ON ss.school_id = s.id
 CROSS JOIN (VALUES
   ('practical',  'Driving lesson', 'Rijles',         'درس قيادة',       1),
   ('exam_prep',  'Exam training',  'Examentraining', 'تدريب للامتحان',  2),
   ('exam',       'Practical exam', 'Praktijkexamen', 'امتحان عملي',     3),
   ('assessment', 'Trial lesson',   'Proefles',       'درس تجريبي',      4)
 ) AS d(category, en, nl, ar, position);

-- Existing lessons point at the matching new type; their name stays empty so
-- they keep the label they always had.
UPDATE lessons l SET lesson_kind_id = k.id
  FROM lesson_kinds k
 WHERE k.school_id = l.school_id AND k.category = l.lesson_type;
