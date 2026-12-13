#!/usr/bin/env bash
# Rebuilds bundled map data from Natural Earth (public domain) GeoJSON.
# Source: https://github.com/nvkelso/natural-earth-vector (raw GeoJSON mirror of naturalearthdata.com)
set -euo pipefail
SRC=${NE_SRC:-/tmp/ne}
OUT_APP=app/public/geo
OUT_SHARED=shared/geo
mkdir -p "$SRC" "$OUT_APP" "$OUT_SHARED"
B=https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson
for f in ne_50m_land ne_50m_lakes ne_50m_admin_0_boundary_lines_land ne_50m_admin_1_states_provinces_lines ne_50m_admin_1_states_provinces; do
  [ -f "$SRC/$f.geojson" ] || curl -sSf -o "$SRC/$f.geojson" "$B/$f.geojson"
done
MS="npx mapshaper"
# Land without Antarctica, simplified for low/regional zoom
$MS "$SRC/ne_50m_land.geojson" -filter-fields -filter 'this.bounds[3] > -58' -simplify 18% keep-shapes -o precision=0.01 format=geojson "$OUT_APP/land.json"
$MS "$SRC/ne_50m_lakes.geojson" -filter 'scalerank <= 1' -filter-fields name -simplify 30% keep-shapes -o precision=0.01 format=geojson "$OUT_APP/lakes.json"
$MS "$SRC/ne_50m_admin_0_boundary_lines_land.geojson" -filter-fields -simplify 25% -o precision=0.01 format=geojson "$OUT_APP/borders.json"
$MS "$SRC/ne_50m_admin_1_states_provinces_lines.geojson" -filter 'ADM0_A3 === "CAN" || ADM0_A3 === "USA"' -filter-fields -simplify 25% -o precision=0.01 format=geojson "$OUT_APP/admin1.json"
# Province/state polygons for server-side scope tests (Canada + USA), heavily simplified
$MS "$SRC/ne_50m_admin_1_states_provinces.geojson" -filter 'adm0_a3 === "CAN" || adm0_a3 === "USA"' -filter-fields adm0_a3,postal,name,name_fr -simplify 15% keep-shapes -o precision=0.02 format=geojson "$OUT_SHARED/admin1-polygons.json"
ls -la "$OUT_APP" "$OUT_SHARED"
