import path from 'node:path';
import { paths, sourceUrls, usCountryCodes, ourAirportsSource } from '../constants';
import { Database } from '../database';
import { downloadFile, removePath, sqlString } from '../files';
import { logStep } from '../log';

// OurAirports is small (two CSV files), so it is fully replaced on every run.
export async function loadOurAirports(database: Database): Promise<void> {
  const folder = path.join(paths.rawFolder, ourAirportsSource);
  const airportsFile = path.join(folder, 'airports.csv');
  const runwaysFile = path.join(folder, 'runways.csv');

  await downloadFile({ url: sourceUrls.ourAirportsAirports, destination: airportsFile, label: ourAirportsSource });
  await downloadFile({ url: sourceUrls.ourAirportsRunways, destination: runwaysFile, label: ourAirportsSource });

  const countryList = usCountryCodes.map((code) => sqlString(code)).join(', ');

  await database.inTransaction(async () => {
    await database.run('DELETE FROM runways');
    await database.run('DELETE FROM airports');

    // Only US airports with an IATA code (the code BTS uses) that are real airports.
    // When two rows share an IATA code, the larger airport type wins.
    await database.run(`
      INSERT INTO airports
      SELECT
        iata_code,
        ident,
        name,
        type,
        iso_country,
        replace(iso_region, iso_country || '-', ''),
        municipality,
        latitude_deg,
        longitude_deg,
        elevation_ft
      FROM read_csv(${sqlString(airportsFile)}, header = true, all_varchar = false)
      WHERE iso_country IN (${countryList})
        AND iata_code IS NOT NULL
        AND type IN ('large_airport', 'medium_airport', 'small_airport', 'seaplane_base')
      QUALIFY row_number() OVER (
        PARTITION BY iata_code
        ORDER BY CASE type WHEN 'large_airport' THEN 1 WHEN 'medium_airport' THEN 2 ELSE 3 END
      ) = 1
    `);

    // Open runways of the airports kept above.
    await database.run(`
      INSERT INTO runways
      SELECT
        airports.airport_code,
        runway_rows.id,
        runway_rows.length_ft,
        runway_rows.width_ft,
        runway_rows.surface,
        runway_rows.lighted = 1,
        runway_rows.le_ident,
        runway_rows.le_latitude_deg,
        runway_rows.le_longitude_deg,
        runway_rows.le_heading_degT,
        runway_rows.he_ident,
        runway_rows.he_latitude_deg,
        runway_rows.he_longitude_deg
      FROM read_csv(${sqlString(runwaysFile)}, header = true) AS runway_rows
      JOIN airports ON airports.ident = runway_rows.airport_ident
      WHERE runway_rows.closed = 0
    `);
  });

  removePath(folder);

  const countRows = await database.readRows(
    'SELECT (SELECT count(*) FROM airports) AS airport_count, (SELECT count(*) FROM runways) AS runway_count',
  );
  logStep(ourAirportsSource, `saved ${countRows[0].airport_count} airports and ${countRows[0].runway_count} runways`);
}
