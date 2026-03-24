/**
 * ==============================================================================
 * MAPBIOMAS COLOMBIA - COLLECTION 3
 * STEP 05: GENERAL MAP SPATIAL FILTER
 * ==============================================================================
 * @version       1.0
 * @update        December 2024
 * @attribution   MapBiomas Colombia (Fundacion Gaia Amazonas)
 * @description   Applies geometry-based spatial remapping to the classification
 *                image. Each geometry defines a spatial area and a class
 *                transition (from → to) applied over a specified year range.
 * @inputs        - Classification ImageCollection or single Image
 *                - Region Vector FeatureCollection
 *                - Geometry FeatureCollections with 'periodo' and 'remap' properties
 * @outputs       - Earth Engine Asset: spatially filtered classification image
 *                  saved to the 'clasificacion-ft' folder.
 * @geom_struct   REMAP GEOMETRY FEATURES (remapGeometry):
 *                Each item must be a FeatureCollection imported in the Code Editor.
 *                Each feature within the collection must contain two string properties:
 *                - 'periodo': Comma-separated start and end year (e.g., '1985,2024')
 *                - 'remap':   Comma-separated from and to class IDs (e.g., '3,35')
 * ==============================================================================
 */

// ==============================================================================
// 1. USER PARAMETERS
// ==============================================================================

var param = {
  regionCode: 30434,
  country: 'COLOMBIA',
  previewYears: [1996, 1997, 1998, 1999, 2022, 2023, 2024],
  versionInput: 11,
  versionOutput: 2,
  // Each entry is a FeatureCollection imported in the Code Editor.
  // Features must have 'periodo' (e.g., '1985,2024') and 'remap' (e.g., '3,35') properties.
  remapGeometry: [
    From21_to_75_23_25,
    From21_to_75_22_25,
    From21_to_75_21_25,

    From3_to_9_12_25,
    From3_to_9_21_25,
    From3_to_9_25_25,
    From3_to_9_22_25,
    From3_to_9_10_25,
    From3_to_9_87_25,
    From3_to_9_13_25,
    From3_to_9_11_17,
    From3_to_9_11_25,
    From3_to_9_17_25,
    From_3_to_9_05_25,
    From3_to_9_12_22,
    From3_to_9_13_23,

    From3_to_35_11_25,
    From3_to_35_21_25,

    From25_to_23_85_25,

    From27_to_33_85_33,

    From33_to_31_22_25,
    From33_to_31_85_25,
    From_33_to_31_96_25,
    From_33_to_31_85_25
  ]
};

// Years to process across the full time series.
// Years with no classification band will show a layer error in the map panel
// but will not stop the script from running.
var years = [
  1985, 1986, 1987, 1988, 1989, 1990, 1991, 1992, 1993, 1994,
  1995, 1996, 1997, 1998, 1999, 2000, 2001, 2002, 2003, 2004,
  2005, 2006, 2007, 2008, 2009, 2010, 2011, 2012, 2013, 2014,
  2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024,
  2025
];

// ==============================================================================
// 2. IMPORTS & ASSETS
// ==============================================================================

var leyendaPanel = require('users/mapbiomas_caribe/public_repo_mbcolombia:mbcolombia-col3/modules/leyendaC3');
var palettes = require('users/mapbiomas_caribe/public_repo_mbcolombia:mbcolombia-col3/modules/Palettes.js');
var mapbiomasPalette = palettes.get('ColombiaCol3');

var basePath = 'projects/ee-mapbiomasdeveloper/assets/';
var assets = {
  regions:               basePath + 'PUBLIC_ASSETS/AUXILIARY_DATA/VECTORS/clasificacion-regiones-3-buffer-250m',
  regionesMosaicos:      basePath + 'PUBLIC_ASSETS/AUXILIARY_DATA/VECTORS/regiones-mosaicos-2024-buffer-250',
  classification:        basePath + 'LULC/COLLECTION3/clasificacion',
  classificationFilters: basePath + 'LULC/COLLECTION3/clasificacion-ft'
};

// ==============================================================================
// 3. INITIALIZATION & DATA LOADING
// ==============================================================================

var region = getRegion(assets.regions, param.regionCode);
var mosaics = getMosaic(region.vector);

var mosaic = mosaics.select(['swir1_median', 'nir_median', 'red_median', 'swir2_median', 'blue_median']);

var corine = ee.FeatureCollection('users/mapbiomas_caribe/cobertura_tierra_clc_2018')
  .filterBounds(region.vector);

var palmCorine = corine.filter(ee.Filter.eq('codigo', 2232))
  .map(function(feature) {
    return feature.set('periodo', '1985,2024').set('remap', '3,35').set('value', 1);
  });

var targetImage = null;
if (param.versionInput == 1 || param.versionInput == 1) {
  var assetPath = assets.classification + '/' + param.country + '-' + param.regionCode;
  targetImage = ee.Image(assetPath + '-' + param.versionInput);
} else {
  targetImage = ee.ImageCollection(assets.classificationFilters)
    .filter(ee.Filter.eq('code_region', param.regionCode))
    .filter(ee.Filter.eq('version', param.versionInput))
    .first();
}

print('targetImage', targetImage);

// ==============================================================================
// 4. PROCESSING
// ==============================================================================

// --- Band alignment: ensure all time-series bands are present in the image ---

var bandNames = ee.List(
  years.map(function(year) {
    return 'classification_' + String(year);
  })
);

var bandsOccurrence = ee.Dictionary(
  bandNames.cat(targetImage.bandNames()).reduce(ee.Reducer.frequencyHistogram())
);

var bandsDictionary = bandsOccurrence.map(function(key, value) {
  return ee.Image(
    ee.Algorithms.If(
      ee.Number(value).eq(2),
      targetImage.select([key]).byte(),
      ee.Image().rename([key]).byte().updateMask(targetImage.select(0))
    )
  );
});

var imageAllBands = ee.Image(
  bandNames.iterate(
    function(band, image) {
      return ee.Image(image).addBands(bandsDictionary.get(ee.String(band)));
    },
    ee.Image().select()
  )
);

targetImage = imageAllBands;

// --- Geometry-based spatial remapping ---

var temp1, temp2, filterProp, counter;
var attributes = [];
var filtered = ee.Image([]);

param.remapGeometry.forEach(function(geo) {
  temp1 = geo.getInfo().features[0].properties;
  temp2 = temp1.periodo.split(',');
  temp1 = temp1.remap.split(',');
  attributes[attributes.length] = {
    from: parseInt(temp1[0]),
    to: parseInt(temp1[1]),
    startYear: temp2[0],
    endYear: temp2[1],
  };
});

print(attributes);

var geomRemaps = param.remapGeometry;

years.forEach(function(year) {
  temp1 = targetImage.select('classification_' + year);
  counter = 0;

  geomRemaps.forEach(function(geo) {
    filterProp = attributes[counter];
    if ((filterProp.startYear <= year) && (year <= filterProp.endYear)) {

      geo = geo.map(function(feature) {
        return feature.set('value', 1);
      });

      var geoRaster = geo
        .reduceToImage(['value'], ee.Reducer.first())
        .clipToBoundsAndScale({
          geometry: geo.geometry(),
          scale: 30
        });

      geoRaster = geoRaster.where(temp1.eq(filterProp.from), filterProp.from)
        .eq(filterProp.from).selfMask().multiply(filterProp.from);

      temp2 = geoRaster;
      temp1 = temp1.where(temp2.eq(filterProp.from), filterProp.to);
    }
    counter = counter + 1;
  });

  filtered = filtered.addBands(temp1);
});

print('filtered', filtered);

filtered = filtered
  .select(bandNames)
  .updateMask(region.rasterMask);

// ==============================================================================
// 5. EXPORT
// ==============================================================================

var filename = param.country + '-' + param.regionCode + '-' + param.versionOutput;

filtered = filtered
  .set('code_region', param.regionCode)
  .set('pais', param.country)
  .set('version', param.versionOutput)
  .set('process', 'temporal filter')
  .set('paso', 'P07');

print(filtered);

Export.image.toAsset({
  image: filtered,
  description: filename,
  assetId: assets.classificationFilters + '/' + filename,
  pyramidingPolicy: { '.default': 'mode' },
  region: region.vector.geometry().bounds(),
  scale: 30,
  maxPixels: 1e13
});

// ==============================================================================
// 6. VISUALIZATION
// ==============================================================================

var viz = {
  min: 0,
  max: mapbiomasPalette.length - 1,
  palette: mapbiomasPalette
};

param.previewYears.forEach(function(year) {
  var visPreview = { bands: 'classification_' + year, min: 0, max: mapbiomasPalette.length - 1, palette: mapbiomasPalette };
  var mosaicYear = mosaic.filter(ee.Filter.eq('year', year)).mosaic().updateMask(region.rasterMask);

  Map.addLayer(mosaicYear, { bands: ['swir1_median', 'nir_median', 'red_median'], gain: [0.08, 0.06, 0.08], gamma: 0.65 }, 'Mosaic Green ' + year, false);
  Map.addLayer(mosaicYear, { bands: ['swir2_median', 'swir1_median', 'red_median'], gain: [0.1, 0.06, 0.1] }, 'Mosaic Beta β ' + year, false);
  Map.addLayer(mosaicYear, { bands: ['nir_median', 'swir1_median', 'red_median'], gain: [0.05, 0.04, 0.08], gamma: 0.45 }, 'Mosaic Gamma ɣ ' + year, false);
  Map.addLayer(mosaicYear, { bands: ['swir2_median', 'nir_median', 'blue_median'], gain: [0.05, 0.04, 0.08] }, 'Mosaic Phi φ ' + year, false);
  Map.addLayer(mosaicYear, { bands: ['nir_median', 'swir1_median', 'red_median'], gain: [0.06, 0.08, 0.2] }, 'Mosaic Red ' + year, false);

  Map.addLayer(targetImage, visPreview, 'Original ' + year, false);
  Map.addLayer(filtered, visPreview, 'Filtered ' + year, false);
});

// ==============================================================================
// HELPER FUNCTIONS
// ==============================================================================

/**
 * Generates the Region of Interest (ROI) vector and raster mask.
 */
function getRegion(regionPath, regionId) {
  var regionFeature = ee.FeatureCollection(regionPath)
    .filter(ee.Filter.eq('id_regionC', regionId));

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
  var mosaicsCol = [
    'projects/mapbiomas-colombia/assets/MOSAICOS/mosaics-3-ct',
    'projects/mapbiomas-raisg/MOSAICOS/mosaics-6',
    'projects/mapbiomas-colombia/assets/MOSAICOS/mosaics-3',
    'projects/mapbiomas-raisg/MOSAICOS/col-amazonia-pathrow'
  ];

  var mosaicCollectionsList = mosaicsCol.map(function(path) {
    return ee.ImageCollection(path);
  });

  var mergedMosaics = mosaicCollectionsList[0]
    .merge(mosaicCollectionsList[1])
    .merge(mosaicCollectionsList[2])
    .merge(mosaicCollectionsList[3])
    .filter(ee.Filter.eq('country', 'COLOMBIA'));

  var regionMosaics = ee.FeatureCollection(assets.regionesMosaicos);

  return mergedMosaics
    .filterBounds(regionObj)
    .map(function(img) {
      return img
        .clip(regionMosaics.filter(ee.Filter.eq('id_region', img.get('region_code'))))
        .clip(regionObj);
    });
}
