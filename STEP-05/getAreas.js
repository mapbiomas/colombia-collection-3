/**
 * ==============================================================================
 * MAPBIOMAS COLOMBIA - COLLECTION 3
 * STEP 05: FILTER AREA STATISTICS EXPORT
 * ==============================================================================
 * @version       1.0
 * @update        March 2026
 * @attribution   MapBiomas Colombia (Fundacion Gaia Amazonas)
 * @description   Calculates and exports the total area (in km²) for each
 *                land cover class present in the classification image.
 *                Class IDs are discovered dynamically from the image using
 *                a frequency histogram. Set param.type to 'classification'
 *                to load from the RF output (clasificacion/) or 'filter' to
 *                load from the post-processing outputs (clasificacion-ft/).
 * @inputs        - Classification or filtered image loaded by regionId, version
 *                  and type from the corresponding asset collection.
 *                - Region Vector FeatureCollection
 *                  (clasificacion-regiones-3-buffer-250m)
 * @outputs       - CSV exported to Google Drive (folder STATS-COLLECTION3)
 * ==============================================================================
 */

// ==============================================================================
// 1. USER PARAMETERS
// ==============================================================================

var param = {
  regionCode:  30434,
  country:     'COLOMBIA',
  version:     6,
  type:        'filter',        // 'classification' (STEP-04) or 'filter' (STEP-05)
  folder:      'STATS-COLLECTION3',
  previewYear: 2022
};

// ==============================================================================
// 2. IMPORTS & ASSETS
// ==============================================================================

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

var years = [
  1985, 1986, 1987, 1988, 1989, 1990, 1991, 1992, 1993, 1994,
  1995, 1996, 1997, 1998, 1999, 2000, 2001, 2002, 2003, 2004,
  2005, 2006, 2007, 2008, 2009, 2010, 2011, 2012, 2013, 2014,
  2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024,
  2025
];

var region = getRegion(assets.regions, param.regionCode);

var imagePath = param.type === 'classification'
  ? assets.classification
  : assets.classificationFilters;

var image = ee.Image(
  imagePath + '/' + param.country + '-' + param.regionCode + '-' + param.version
);

print('Classification image (type: ' + param.type + ', v' + param.version + '):', image);

// Load mosaics for visualization
var mosaicRegion = param.regionCode.toString().slice(0, 3);
var mosaics = getMosaic(region.vector)
  .filter(ee.Filter.eq('region_code', Number(mosaicRegion)))
  .select(['swir1_median', 'nir_median', 'red_median']);

// Discover unique class IDs present in the image from the frequency histogram
var idsValues = ee.List([]);

years.forEach(function(year) {
  var bandName = 'classification_' + year;
  var freqHist = ee.Dictionary(
    image.reduceRegion({
      reducer:   ee.Reducer.frequencyHistogram(),
      geometry:  region.vector.geometry(),
      scale:     30,
      maxPixels: 1e13
    }).get(bandName)
  );
  idsValues = idsValues.add(freqHist.keys());
});

idsValues = idsValues.flatten().distinct().map(function(id) {
  return ee.Number.parse(id);
});

print('Class IDs found in image:', idsValues);

// ==============================================================================
// 4. AREA CALCULATION
// ==============================================================================

getAreas(image, region.vector);

// ==============================================================================
// 5. EXPORT
// ==============================================================================

// Export is triggered inside getAreas()

// ==============================================================================
// 6. VISUALIZATION
// ==============================================================================

Map.centerObject(region.vector, 8);

Map.addLayer(
  region.vector.style({ fillColor: '00000000', color: 'red' }),
  {},
  'Region ' + param.regionCode,
  true
);

years.forEach(function(year) {
  var mosaicYear = mosaics
    .filter(ee.Filter.eq('year', year))
    .mosaic()
    .updateMask(region.rasterMask);

  Map.addLayer(
    mosaicYear,
    { bands: ['swir1_median', 'nir_median', 'red_median'], gain: [0.08, 0.06, 0.08], gamma: 0.65 },
    'Mosaic ' + year,
    false
  );

  Map.addLayer(
    image.select('classification_' + year),
    { min: 0, max: mapbiomasPalette.length - 1, palette: mapbiomasPalette },
    'Classification ' + year,
    false
  );
});

// ==============================================================================
// FUNCTIONS
// ==============================================================================

/**
 * Computes per-class area statistics (km²) for each year band and exports
 * the result to Drive as a CSV. Class IDs are taken from the dynamically
 * discovered idsValues list.
 * @param {ee.Image}             image   Multi-band classification image.
 * @param {ee.FeatureCollection} region  Region used for area reduction.
 */
function getAreas(image, region) {
  var pixelArea = ee.Image.pixelArea();

  var reducer = {
    reducer:   ee.Reducer.sum(),
    geometry:  region.geometry(),
    scale:     30,
    maxPixels: 1e13
  };

  var classIds  = ee.List(idsValues);
  var bandNames = image.bandNames();

  bandNames.evaluate(function(bands, error) {
    if (error) print(error.message);

    var yearsAreas = [];

    bands.forEach(function(band) {
      var year      = ee.String(band).split('_').get(1);
      var yearImage = image.select([band]);

      // Area per class (km²)
      var covers = classIds.map(function(classId) {
        classId = ee.Number(classId).int8();
        var coverArea = yearImage.eq(classId).multiply(pixelArea).divide(1e6);
        return coverArea.reduceRegion(reducer).get(band);
      }).add(year);

      // Column keys: ID00, ID01, ..., IDxx, year
      var keys = classIds.map(function(item) {
        item = ee.Number(item).int8();
        return ee.String(
          ee.Algorithms.If(
            item.lt(10),
            ee.String('ID0').cat(ee.String(item)),
            ee.String('ID').cat(ee.String(item))
          )
        );
      }).add('year');

      yearsAreas.push(ee.Feature(null, ee.Dictionary.fromLists(keys, covers)));
    });

    Export.table.toDrive({
      collection:  ee.FeatureCollection(yearsAreas),
      description: 'C3-STATS-' + param.country + '-' + param.regionCode + '-' + param.version,
      fileFormat:  'CSV',
      folder:      param.folder
    });
  });
}


/**
 * Generates the Region of Interest (ROI) vector and raster mask.
 * @param  {string} regionPath  Asset path of the region FeatureCollection.
 * @param  {number} regionId    id_regionC value to filter by.
 * @return {Object}             { vector: ee.FeatureCollection, rasterMask: ee.Image }
 */
function getRegion(regionPath, regionId) {
  var regionFeature = ee.FeatureCollection(regionPath)
    .filter(ee.Filter.eq('id_regionC', regionId));

  var regionMask = regionFeature
    .map(function(f) { return f.set('version', 1); })
    .reduceToImage(['version'], ee.Reducer.first());

  return { vector: regionFeature, rasterMask: regionMask };
}


/**
 * Retrieves and merges image mosaics filtered to the region of interest.
 * @param  {ee.FeatureCollection} regionObj  Target region.
 * @return {ee.ImageCollection}              Clipped and filtered mosaic collection.
 */
function getMosaic(regionObj) {
  var regionMosaicos = ee.FeatureCollection(assets.regionesMosaicos);

  var mosaicCollection = ee.ImageCollection('projects/mapbiomas-colombia/assets/MOSAICOS/mosaics-3-ct')
    .merge(ee.ImageCollection('projects/mapbiomas-raisg/MOSAICOS/mosaics-6'))
    .merge(ee.ImageCollection('projects/mapbiomas-colombia/assets/MOSAICOS/mosaics-3'))
    .merge(ee.ImageCollection('projects/mapbiomas-raisg/MOSAICOS/col-amazonia-pathrow'))
    .filter(ee.Filter.eq('country', 'COLOMBIA'));

  return mosaicCollection
    .filterBounds(regionObj)
    .map(function(img) {
      return img
        .clip(regionMosaicos.filter(ee.Filter.eq('id_region', img.get('region_code'))))
        .clip(regionObj);
    });
}
