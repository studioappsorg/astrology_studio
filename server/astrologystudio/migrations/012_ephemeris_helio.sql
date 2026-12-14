-- AstrologyStudio ·
-- server/astrologystudio/migrations/012_ephemeris_helio.sql
--
-- 012:
--
-- Heliocentric positions for each cached month, for the Ephemeris page's heliocentric view:
-- {"YYYY-MM-DD": {body: {lon, lat, speed, decl}}} at noon UT. NULL for a month cached before
-- they were kept; it is fetched again the first time it's wanted heliocentric.
--
-- Copyright (c) 2026 Gavin Melhuish
-- MIT License; see LICENSE in the project root.
-- SPDX-License-Identifier: MIT

ALTER TABLE ephemeris_months ADD COLUMN helio TEXT;
