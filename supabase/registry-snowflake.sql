-- Update the existing starter description without overwriting other edits.
update public.registry_gifts
set description = replace(description, 'little Who', 'little Snowflake')
where description like '%little Who%';
