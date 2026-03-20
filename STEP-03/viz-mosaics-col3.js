/**
 * ==============================================================================
 * MAPBIOMAS COLOMBIA - COLLECTION 3
 * MULTITEMPORAL CLASSIFICATION VISUALIZATION GRID
 * ==============================================================================
 * @version       1.0
 * @update        December 2024
 * @attribution   MapBiomas Colombia (Fundación Natura / Raisg)
 * @description   Generates a synchronized grid of maps to visually inspect
 *                multitemporal mosaics and land cover classifications across
 *                the entire time series.
 * @inputs        - Mosaic image collections
 *                - Base Classification Image (e.g., Col 2 integration)
 *                - Region Vector FeatureCollection
 * @outputs       - User Interface (UI): A synchronized grid of map panels
 *                rendered directly in the Earth Editor console.
 * ==============================================================================
 */

// ==============================================================================
// 1. USER PARAMETERS
// ==============================================================================

var param = {
  regionId: 30434,
  country: "COLOMBIA",
  numColumns: 4,
  version_input: 1,
  coleccion: 3
};

var years = [
  1985, 1986, 1987, 1988, 1989, 1990, 1991, 1992, 1993, 1994,
  1995, 1996, 1997, 1998, 1999, 2000, 2001, 2002, 2003, 2004,
  2005, 2006, 2007, 2008, 2009, 2010, 2011, 2012, 2013, 2014,
  2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025
];

// ==============================================================================
// 2. IMPORTS & ASSETS
// ==============================================================================

var palettes = require('users/mapbiomas_caribe/public_repo_mbcolombia:mbcolombia-col3/modules/Palettes.js');
var mapbiomasPalette = palettes.get('ColombiaCol3');
var basePath = 'projects/ee-mapbiomasdeveloper/assets/';
var assets = {
  regions: basePath + 'PUBLIC_ASSETS/AUXILIARY_DATA/VECTORS/clasificacion-regiones-3-buffer-250m',
  clasificacionBase: 'projects/mapbiomas-public/assets/colombia/collection2/mapbiomas_colombia_collection2_integration_v1',
  regionesMosaicos: basePath + 'PUBLIC_ASSETS/AUXILIARY_DATA/VECTORS/regiones-mosaicos-2024'
};

// ==============================================================================
// 3. INITIALIZATION & DATA LOADING
// ==============================================================================

var region = getRegion(assets.regions, param.regionId);
var mosaics = getMosaic(region.vector);

var classBase = ee.Image(assets.clasificacionBase)
  .updateMask(region.rasterMask);

var viz = { min: 0, max: mapbiomasPalette.length - 1, palette: mapbiomasPalette, format: 'png' };

// ==============================================================================
// 4. UI MAP GRID CONSTRUCTION
// ==============================================================================

var maps = [];

years.forEach(function(year) {
  var classYear = classBase.select('classification_' + year);
  var mosaicYear = mosaics.filter(ee.Filter.eq('year', year))
    .mean()
    .clip(region.vector);

  var map = ui.Map();

  map.add(ui.Label(year, {
    position: 'bottom-left',
    fontWeight: 'bold'
  }));

  map.addLayer(mosaicYear, {bands: ['swir1_median', 'nir_median', 'red_median'], gain: [0.08, 0.06, 0.2]}, 'Mosaic Green ' + year, false);
  map.addLayer(mosaicYear, {bands: ['nir_median', 'swir1_median', 'red_median'], gain: [0.06, 0.08, 0.2]}, 'Mosaic Red ' + year, true);
  map.addLayer(mosaicYear, {bands: ['swir2_median', 'swir1_median', 'red_median'], gain: [0.1, 0.06, 0.1]}, 'Mosaic Beta β ' + year, false);
  map.addLayer(mosaicYear, {bands: ['nir_median', 'swir1_median', 'red_median'], gain: [0.05, 0.04, 0.08], gamma: 0.45}, 'Mosaic Gamma ɣ ' + year, false);
  map.addLayer(mosaicYear, {bands: ['swir2_median', 'nir_median', 'blue_median'], gain: [0.05, 0.04, 0.08]}, 'Mosaic Phi φ ' + year, false);

  map.addLayer(classYear, viz, 'Classification ' + year, false);
  map.addLayer(ee.Image().paint(region.vector, 1, 2), {palette: ['cccccc']}, 'Region Boundary', false);

  map.drawingTools().setLinked(true);

  maps.push(map);
});

var linker = ui.Map.Linker(maps);

// ==============================================================================
// 5. UI RENDERING
// ==============================================================================

var title = ui.Label(
  "Multitemporal mosaics - MapBiomas Colombia C" + param.coleccion + " - Region: " + param.regionId,
  {
    stretch: "horizontal",
    textAlign: "center",
    fontWeight: "bold",
    fontSize: "24px",
  }
);

var rows = [];
for (var i = 0; i < maps.length; i += param.numColumns) {
  var rowMaps = maps.slice(i, i + param.numColumns);
  rows.push(ui.Panel(rowMaps, ui.Panel.Layout.Flow("horizontal"), {stretch: "both"}));
}

var mapGrid = ui.Panel(rows, ui.Panel.Layout.Flow("vertical"), {stretch: "both"});

ui.root.widgets().reset([title, mapGrid]);
ui.root.setLayout(ui.Panel.Layout.Flow("vertical"));

// ==============================================================================
// HELPER FUNCTIONS
// ==============================================================================

/**
 * Generates the Region of Interest (ROI) vector and raster mask.
 */
function getRegion(regionPath, regionId) {
  var regionFeature = ee.FeatureCollection(regionPath)
    .filterMetadata("id_regionC", "equals", regionId);

  var setVersion = function(item) { return item.set('version', 1); };
  var regionMask = regionFeature
    .map(setVersion)
    .reduceToImage(['version'], ee.Reducer.first());

  return { vector: regionFeature, rasterMask: regionMask };
}

/**
 * Retrieves and merges image mosaics filtered by the region of interest.
 */
function getMosaic(regionObj) {
  var mosaics_col = [
    'projects/mapbiomas-colombia/assets/MOSAICOS/mosaics-3-ct',
    'projects/mapbiomas-raisg/MOSAICOS/mosaics-6',
    'projects/mapbiomas-colombia/assets/MOSAICOS/mosaics-3',
    'projects/mapbiomas-raisg/MOSAICOS/col-amazonia-pathrow'
  ];

  var mosaicCollectionsList = mosaics_col.map(function(path) {
    return ee.ImageCollection(path);
  });

  var mergedMosaics = mosaicCollectionsList[0]
    .merge(mosaicCollectionsList[1])
    .merge(mosaicCollectionsList[2])
    .merge(mosaicCollectionsList[3])
    .filter(ee.Filter.eq('country', 'COLOMBIA'));

  var regionMosaics = ee.FeatureCollection(assets.regionesMosaicos)

  return mergedMosaics
    .filterBounds(regionObj)
    .map(function(img) {
      return img
        .clip(regionMosaics.filter(ee.Filter.eq('id_region', img.get('region_code'))))
        .clip(regionObj);
    });
}
