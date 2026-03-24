/**
 * ==============================================================================
 * MAPBIOMAS COLOMBIA - COLLECTION 3
 * STEP 05: SPATIAL FILTER
 * ==============================================================================
 * @version       1.0
 * @update        December 2024
 * @attribution   MapBiomas Colombia (Fundacion Gaia Amazonas)
 * @description   Applies a spatial filter to remove isolated pixel patches from
 *                the classification. Patches with fewer connected pixels than
 *                the minimum threshold are replaced by the focal mode of their
 *                neighborhood. Connectivity can be 4- or 8-connected. Specific
 *                classes and years can be excluded from the filter.
 * @inputs        - Classification ImageCollection or single Image
 *                - Region Vector FeatureCollection
 * @outputs       - Earth Engine Asset: spatially filtered classification image
 *                  saved to the 'clasificacion-ft' folder.
 * ==============================================================================
 */

// ==============================================================================
// 1. USER PARAMETERS
// ==============================================================================

var param = {
  regionCode: 30434,
  country: 'COLOMBIA',
  eightConnected: true,    // true: 8-connected; false: 4-connected
  previewYear: 2023,
  versionInput: 5,
  versionOutput: 7,
  exportOptions: {
    driveFolder: 'DRIVE-EXPORT',
    exportClassifToDrive: false,
    exportStatistics: false,
  },
  exclusion: {
    classes: [], // Class IDs to exclude from spatial filter across all years
    years: [],   // Years to exclude from spatial filter (all classes)
  },
  disablePyramiding: true, // true: reproject layers at 30m for accurate visualization
};

// Minimum number of connected pixels for a patch to be retained.
// Patches smaller than this are replaced by the focal mode.
var minConnectPixel = 5;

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
var mosaic = mosaics.select(['swir1_median', 'nir_median', 'red_median']);

var inputImage = null;
if (param.versionInput == 1 || param.versionInput == 1 || param.versionInput == 1) {
  var assetPath = assets.classification + '/' + param.country + '-' + param.regionCode;
  inputImage = ee.Image(assetPath + '-' + param.versionInput);
} else {
  inputImage = ee.ImageCollection(assets.classificationFilters)
    .filter(ee.Filter.eq('code_region', param.regionCode))
    .filter(ee.Filter.eq('version', param.versionInput))
    .mosaic();
}

print('inputImage', inputImage);

// ==============================================================================
// 4. PROCESSING
// ==============================================================================

var bandNames = ee.List(
  years.map(function(year) {
    return 'classification_' + String(year);
  })
);

var bandNamesExclude = ee.List(
  param.exclusion.years.map(function(year) {
    return 'classification_' + String(year);
  })
);

// Align all time-series bands — missing bands are filled with class 27 placeholder
var bandsOccurrence = ee.Dictionary(
  bandNames.cat(inputImage.bandNames()).reduce(ee.Reducer.frequencyHistogram())
);

var bandsDictionary = bandsOccurrence.map(function(key, value) {
  return ee.Image(
    ee.Algorithms.If(
      ee.Number(value).eq(2),
      inputImage.select([key]).byte(),
      ee.Image(27).rename([key]).byte().updateMask(inputImage.select(0))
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
inputImage = imageAllBands;

// Add connected pixel count bands for each year
inputImage = inputImage.addBands(
  inputImage
    .connectedPixelCount(100, param.eightConnected)
    .rename(bandNames.map(function(band) {
      return ee.String(band).cat('_connected');
    }))
);

// Apply focal mode to patches smaller than minConnectPixel — first year handled separately
var startYear = '1985';
var modeStart = inputImage.select('classification_' + startYear).focal_mode(1, 'square', 'pixels');
modeStart = modeStart.mask(inputImage.select('classification_' + startYear + '_connected').lte(minConnectPixel));
var classOutTotal = inputImage.select('classification_' + startYear).blend(modeStart);

var yearsList = [
  '1986','1987','1988','1989','1990','1991','1992','1993','1994','1995',
  '1996','1997','1998','1999','2000','2001','2002','2003','2004','2005',
  '2006','2007','2008','2009','2010','2011','2012','2013','2014','2015',
  '2016','2017','2018','2019','2020','2021','2022','2023','2024','2025'
];

for (var iYear = 0; iYear < yearsList.length; iYear++) {
  var yearStr = yearsList[iYear];
  var modeImg = inputImage.select('classification_' + yearStr).focal_mode(1, 'square', 'pixels');
  modeImg = modeImg.mask(inputImage.select('classification_' + yearStr + '_connected').lte(minConnectPixel));
  var classOut = inputImage.select('classification_' + yearStr).blend(modeImg);
  classOutTotal = classOutTotal.addBands(classOut);
}

var classifSpatial = classOutTotal.select(bandNames);

// Restore excluded classes to their original values
if (param.exclusion.classes.length > 0) {
  var classifExcluded = ee.List([]);
  inputImage = inputImage.select(bandNames);
  param.exclusion.classes.forEach(function(targetClass) {
    var classifCode = inputImage.eq(targetClass).selfMask();
    classifExcluded = classifExcluded.add(inputImage.updateMask(classifCode).selfMask());
  });
  classifExcluded = ee.ImageCollection(classifExcluded).max();
  Map.addLayer(classifExcluded, {}, 'Excluded classes', false);
  classifSpatial = classifSpatial.blend(classifExcluded);
  print('Classes excluded from spatial filter', param.exclusion.classes);
}

// Restore excluded years to their original values
if (param.exclusion.years.length > 0) {
  var yearExclude = inputImage.select(bandNamesExclude);
  classifSpatial = classifSpatial.addBands(yearExclude, null, true);
  print('Years excluded from spatial filter', param.exclusion.years);
}

classOutTotal = classifSpatial.select(bandNames)
  .updateMask(region.rasterMask)
  .set('code_region', param.regionCode)
  .set('pais', param.country)
  .set('version', param.versionOutput)
  .set('process', 'spatial filter')
  .set('paso', 'P07');

print('Result', classOutTotal);

// ==============================================================================
// 5. EXPORT
// ==============================================================================

var filename = param.country + '-' + param.regionCode + '-' + param.versionOutput;

Export.image.toAsset({
  image: classOutTotal,
  description: filename,
  assetId: assets.classificationFilters + '/' + filename,
  pyramidingPolicy: { '.default': 'mode' },
  region: region.vector.geometry().bounds(),
  scale: 30,
  maxPixels: 1e13
});

if (param.exportOptions.exportClassifToDrive) {
  Export.image.toDrive({
    image: classOutTotal.toInt8(),
    description: filename + '-DRIVE',
    folder: param.exportOptions.driveFolder,
    scale: 30,
    maxPixels: 1e13,
    region: region.vector.geometry().bounds()
  });
}

if (param.exportOptions.exportStatistics) {
  getAreas(classOutTotal, region.vector);
}

// ==============================================================================
// 6. VISUALIZATION
// ==============================================================================

var visYear = {
  bands: 'classification_' + param.previewYear,
  min: 0,
  max: mapbiomasPalette.length - 1,
  palette: mapbiomasPalette,
  format: 'png'
};

var mosaicYear = mosaic.filter(ee.Filter.eq('year', param.previewYear))
  .mosaic()
  .updateMask(region.rasterMask);

Map.addLayer(
  mosaicYear,
  { bands: ['swir1_median', 'nir_median', 'red_median'], gain: [0.08, 0.06, 0.08], gamma: 0.65 },
  'Mosaic ' + param.previewYear, false
);

// When disablePyramiding is true, reproject to 30m to bypass pyramiding and show exact pixels
if (param.disablePyramiding) {
  Map.addLayer(inputImage.select(bandNames).reproject('EPSG:4326', null, 30), visYear, 'Original ' + param.previewYear, false);
  Map.addLayer(classOutTotal.reproject('EPSG:4326', null, 30), visYear, 'Spatial Filter ' + param.previewYear, false);
} else {
  Map.addLayer(inputImage.select(bandNames), visYear, 'Original ' + param.previewYear, false);
  Map.addLayer(classOutTotal, visYear, 'Spatial Filter ' + param.previewYear, false);
}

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

/**
 * Computes per-class area statistics (km²) for each year band and exports to Drive.
 */
function getAreas(image, regionVector) {
  var pixelArea = ee.Image.pixelArea();

  var reducer = {
    reducer: ee.Reducer.sum(),
    geometry: regionVector.geometry(),
    scale: 30,
    maxPixels: 1e13
  };

  var allBandNames = image.bandNames();
  var classIds = ee.List.sequence(0, 34);

  allBandNames.evaluate(function(bands, error) {
    if (error) print(error.message);

    var yearsAreas = [];

    bands.forEach(function(band) {
      var year = ee.String(band).split('_').get(1);
      var yearImage = image.select([band]);

      var covers = classIds.map(function(classId) {
        classId = ee.Number(classId).int8();
        var yearCoverImage = yearImage.eq(classId);
        var coverArea = yearCoverImage.multiply(pixelArea).divide(1e6);
        return coverArea.reduceRegion(reducer).get(band);
      }).add(year);

      var keys = classIds.map(function(item) {
        item = ee.Number(item).int8();
        var stringItem = ee.String(item);
        stringItem = ee.Algorithms.If(
          item.lt(10),
          ee.String('ID0').cat(stringItem),
          ee.String('ID').cat(stringItem)
        );
        return ee.String(stringItem);
      }).add('year');

      var dict = ee.Dictionary.fromLists(keys, covers);
      yearsAreas.push(ee.Feature(null, dict));
    });

    yearsAreas = ee.FeatureCollection(yearsAreas);

    Export.table.toDrive({
      collection: yearsAreas,
      description: 'COVERAGE-STATISTICS-' + param.country + '-' + param.regionCode + '-' + param.versionOutput,
      fileFormat: 'CSV',
      folder: 'P09-SpatialFilter-CLASSIFICATION'
    });
  });
}
