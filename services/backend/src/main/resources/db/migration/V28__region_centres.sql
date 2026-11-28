-- Administrative centre of a region: the point the disease map draws the region at. A region added later gets its
-- centre in the same migration; a region without one is simply not shown on the map. Both columns are set or
-- both are empty, as for the point of a field.
ALTER TABLE regions
    ADD COLUMN latitude numeric(8, 6) CHECK (latitude BETWEEN -90 AND 90),
    ADD COLUMN longitude numeric(9, 6) CHECK (longitude BETWEEN -180 AND 180),
    ADD CONSTRAINT regions_centre_together CHECK ((latitude IS NULL) = (longitude IS NULL));

UPDATE regions SET latitude = 53.2833, longitude = 69.3833 WHERE code = 'akmola';
UPDATE regions SET latitude = 50.2839, longitude = 57.167 WHERE code = 'aktobe';
UPDATE regions SET latitude = 43.8667, longitude = 77.0667 WHERE code = 'almaty';
UPDATE regions SET latitude = 49.9483, longitude = 82.6275 WHERE code = 'east_kazakhstan';
UPDATE regions SET latitude = 42.9, longitude = 71.3667 WHERE code = 'zhambyl';
UPDATE regions SET latitude = 49.8047, longitude = 73.1094 WHERE code = 'karaganda';
UPDATE regions SET latitude = 53.2144, longitude = 63.6246 WHERE code = 'kostanay';
UPDATE regions SET latitude = 52.2873, longitude = 76.9674 WHERE code = 'pavlodar';
UPDATE regions SET latitude = 54.8667, longitude = 69.15 WHERE code = 'north_kazakhstan';
UPDATE regions SET latitude = 43.2973, longitude = 68.2518 WHERE code = 'turkistan';
