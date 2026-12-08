-- Update initial seed defaultCity from Bengaluru to Chennai
UPDATE "AppSettings"
SET "defaultCity" = 'Chennai'
WHERE "id" = 'default' AND "defaultCity" = 'Bengaluru';
