-- A file's scheme is named by the syllabus it is placed on (issue #12), not by a four-digit year.
--   The app now takes a file's scheme from its class's curriculum (curricula.version_label, with a trailing "scheme"
--   dropped: '2024 scheme' -> '2024'), so a university whose versions are called 'R21' or 'Revised' can be tagged too.
--   20261214000500 allowed only '^[0-9]{4}$' on files.scheme and in public.tag_value_ok (which tag_events and
--   update_file_tags both check). Both now take any name of 1 to 40 characters, with no control characters and no
--   space at either end. Every value the old check allowed still passes, so no row changes.

alter table public.files drop constraint if exists files_scheme_check;
alter table public.files add constraint files_scheme_check
  check (scheme is null or (char_length(scheme) between 1 and 40 and scheme = btrim(scheme) and scheme !~ '[[:cntrl:]]'));

create or replace function public.tag_value_ok(p_axis text, p_value text) returns boolean
language sql immutable set search_path = ''
as $$
  select p_value is null or case p_axis
    when 'form' then p_value in ('handwritten', 'typed', 'slides', 'printed_scan', 'mixed')
    when 'role' then p_value in ('notes', 'paper', 'solutions', 'lab', 'assignment', 'syllabus', 'textbook', 'notice', 'other')
    when 'language' then p_value in ('en', 'ml', 'hi', 'ml-Latn', 'mixed')
    when 'scheme' then char_length(p_value) between 1 and 40 and p_value = btrim(p_value) and p_value !~ '[[:cntrl:]]'
    else false end
$$;
-- create or replace keeps the grants from 20261214000500 (authenticated may execute; public and anon may not).
