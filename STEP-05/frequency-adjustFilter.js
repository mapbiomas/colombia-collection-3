/**
 * ==============================================================================
 * MAPBIOMAS COLOMBIA - COLLECTION 3
 * STEP 05: ADJUSTED FREQUENCY FILTER
 * ==============================================================================
 * @version       1.0
 * @update        December 2024
 * @attribution   MapBiomas Colombia (Fundacion Gaia Amazonas)
 * @description   Applies a frequency-based majority filter with optional spatial
 *                restriction to a user-drawn region. When REGION_APPLY contains
 *                features, the filter result is applied only within that area and
 *                the original classification is preserved elsewhere. Designed for
 *                targeted corrections after the main frequency filter pass.
 * @inputs        - Classification ImageCollection or single Image
 *                - Region Vector FeatureCollection
 *                - REGION_APPLY FeatureCollection (optional, Code Editor import)
 * @outputs       - Earth Engine Asset: adjusted frequency-filtered classification
 *                  image saved to the 'clasificacion-ft' folder.
 * @geom_struct   REGION_APPLY:
 *                Optional FeatureCollection imported in the Code Editor.
 *                When features are present, the filter is applied only within
 *                the geometries of this collection. No specific properties are
 *                required — only the geometry is used.
 * ==============================================================================
 */

// ==============================================================================
// 1. USER PARAMETERS
// ==============================================================================

var param = {
  regionCode: 30434,
  country: 'COLOMBIA',
  previewYear: 2023,
  ffNatural: {
    nativeClasses: [3, 33], // Class IDs considered native vegetation
    minNativeVeg: 90,       // Min % native vegetation frequency to apply filter
    percMajorityNat: 60,    // Min % majority to assign a native class
  },
  ffUse: {
    useClasses: [],        // Class IDs considered land use
    minUseCover: 60,       // Min % land use frequency to apply filter
    percMajorityUse: 40,   // Min % majority to assign a land use class
  },
  versionInput: 5,
  versionOutput: 6,
  exportOptions: {
    driveFolder: 'DRIVE-EXPORT',
    exportClassifToDrive: false,
    exportStatistics: false,
  },
  exclusion: {
    classes: [], // Class IDs to exclude from frequency filter across all years
    years: [],   // Years to exclude from frequency filter (all classes)
  },
  // true:  preserve first/last year continuity (edge correction applied)
  // false: apply filter uniformly to all years
  excludeFirstLastYear: false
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

var mosaicRegion = param.regionCode.toString().slice(0, 3);
var mosaic = mosaics
  .filter(ee.Filter.eq('region_code', Number(mosaicRegion)))
  .select(['swir1_median', 'nir_median', 'red_median'])
  .filter(ee.Filter.eq('year', param.previewYear));

var classifInput = null;
if (param.versionInput < 2) {
  var assetPath = assets.classification + '/' + param.country + '-' + param.regionCode;
  classifInput = ee.Image(assetPath + '-' + param.versionInput);
} else {
  classifInput = ee.ImageCollection(assets.classificationFilters)
    .filter(ee.Filter.eq('code_region', param.regionCode))
    .filter(ee.Filter.eq('version', param.versionInput))
    .min();
}

print('classifInput', classifInput);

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
  bandNames.cat(classifInput.bandNames()).reduce(ee.Reducer.frequencyHistogram())
);

var bandsDictionary = bandsOccurrence.map(function(key, value) {
  return ee.Image(
    ee.Algorithms.If(
      ee.Number(value).eq(2),
      classifInput.select([key]).byte(),
      ee.Image(27).rename([key]).byte().updateMask(classifInput.select(0))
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
classifInput = imageAllBands.select(bandNames);

print('classifInput Processed', classifInput);

// Apply frequency filter
var classifFreqFilter = freqFilter(classifInput);
var classOriginal = classifInput;

// Restrict filter result to REGION_APPLY if features are present
// REGION_APPLY is a FeatureCollection imported in the Code Editor (see @geom_struct)
print('REGION_APPLY', REGION_APPLY);
print('REGION_APPLY has features', (REGION_APPLY.getInfo().features.length > 0));
if (REGION_APPLY.getInfo().features.length > 0) {
  var tempClip = classifFreqFilter.clip(REGION_APPLY).selfMask();
  classifFreqFilter = classOriginal.where(tempClip.gt(0), tempClip);
  print('Filter applied to specific region only');
}

// Compute first- and last-year continuity masks to protect series edges
var t0 = 1985;
var t1 = 2025;

var classifBase = classifInput;

var firstYearSelect = ee.Image(
  bandNames.iterate(
    function(bandName, previousImage) {
      var currentImage = classifBase.select(ee.String(bandName));
      previousImage = ee.Image(previousImage);
      currentImage = currentImage.eq(previousImage.select(0)).multiply(currentImage);
      return ee.Image(previousImage).addBands(currentImage);
    },
    ee.Image(classifBase.select([bandNames.get(0)]))
  )
).select(bandNames);

var firstYear = ee.Image(
  ee.List.sequence(t0, t1).iterate(firstYearContinuityClass, firstYearSelect.select(0))
).select(bandNames);

var lastYearSelect = ee.Image(
  bandNames.iterate(
    function(bandName, previousImage) {
      var currentImage = classifBase.select(ee.String(bandName));
      previousImage = ee.Image(previousImage);
      currentImage = currentImage.eq(previousImage.select(0)).multiply(currentImage);
      return ee.Image(previousImage).addBands(currentImage);
      // bandNames.get(40) is index 40 → year 2025 (41 total years)
    },
    ee.Image(classifBase.select([bandNames.get(40)]))
  )
).select(bandNames);

var lastYearSelectRev = lastYearSelect.select(bandNames.reverse());

var lastYear = ee.Image(
  ee.List.sequence(t0, t1).iterate(lastYearContinuityClass, lastYearSelectRev.select(0))
).select(bandNames);

var continuityFirstLastYear = firstYear.selfMask().unmask(lastYear.selfMask());

if (param.excludeFirstLastYear) {
  classifFreqFilter = classifFreqFilter.blend(continuityFirstLastYear);
}

// Restore excluded classes to their original values
var classFiltered = classifFreqFilter;

if (param.exclusion.classes.length > 0) {
  var classifExcluded = ee.List([]);
  param.exclusion.classes.forEach(function(targetClass) {
    var classifCode = classOriginal.eq(targetClass).selfMask();
    classifExcluded = classifExcluded.add(classOriginal.updateMask(classifCode).selfMask());
  });
  classifExcluded = ee.ImageCollection(classifExcluded).max();
  Map.addLayer(classifExcluded, {}, 'Excluded classes', false);
  classFiltered = classFiltered.blend(classifExcluded);
  print('Classes excluded from frequency filter', param.exclusion.classes);
}

// Restore excluded years to their original values
if (param.exclusion.years.length > 0) {
  var yearExclude = classOriginal.select(bandNamesExclude);
  classFiltered = classFiltered.addBands(yearExclude, null, true);
  print('Years excluded from frequency filter', param.exclusion.years);
}

classifFreqFilter = classFiltered.select(bandNames).updateMask(region.rasterMask);

classifFreqFilter = classifFreqFilter
  .set('code_region', param.regionCode)
  .set('pais', param.country)
  .set('version', param.versionOutput)
  .set('process', 'frequency filter')
  .set('paso', 'P06');

print('Final Filtered Image', classifFreqFilter);

// ==============================================================================
// 5. EXPORT
// ==============================================================================

var filename = param.country + '-' + param.regionCode + '-' + param.versionOutput;

Export.image.toAsset({
  image: classifFreqFilter,
  description: filename,
  assetId: assets.classificationFilters + '/' + filename,
  pyramidingPolicy: { '.default': 'mode' },
  region: region.vector.geometry().bounds(),
  scale: 30,
  maxPixels: 1e13
});

if (param.exportOptions.exportClassifToDrive) {
  Export.image.toDrive({
    image: classifFreqFilter.toInt8(),
    description: filename + '-DRIVE',
    folder: param.exportOptions.driveFolder,
    scale: 30,
    maxPixels: 1e13,
    region: region.vector.geometry().bounds()
  });
}

if (param.exportOptions.exportStatistics) {
  getAreas(classifFreqFilter, region.vector);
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

Map.addLayer(
  region.vector.style({ color: 'ff0000', fillColor: 'ff000000' }),
  { format: 'png' },
  'Region ' + param.regionCode, false
);

Map.addLayer(
  mosaic.mosaic().updateMask(region.rasterMask),
  { bands: ['swir1_median', 'nir_median', 'red_median'], gain: [0.08, 0.06, 0.2] },
  'Mosaic ' + param.previewYear, false
);

Map.addLayer(classifInput, visYear, 'Original ' + param.previewYear, false);
Map.addLayer(classifFreqFilter, visYear, 'Filtered ' + param.previewYear, false);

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
 * Applies a frequency-based majority filter for native and land use classes.
 */
function freqFilter(image) {
  var exp = '100*((b(0)+b(1)+b(2)+b(3)+b(4)+b(5)+b(6)+b(7)+b(8)+b(9)+b(10)+b(11)+b(12)+b(13)+b(14)+b(15)' +
    '+b(16)+b(17)+b(18)+b(19)+b(20)+b(21)+b(22)+b(23)+b(24)+b(25)+b(26)+b(27)+b(28)+b(29)+b(30)+b(31)+b(32)+b(33)+b(34)+b(35)+b(36)+b(37)+b(38)+b(39)+b(40))/41)';

  var frequencyNat = ee.Image(0);
  param.ffNatural.nativeClasses.forEach(function(targetClass) {
    frequencyNat = frequencyNat.addBands(image.eq(targetClass).expression(exp).rename('class' + targetClass));
  });
  var vegMask = ee.Image(0).where(frequencyNat.reduce('sum').gt(param.ffNatural.minNativeVeg), 1);
  var vegMap = ee.Image(0);
  param.ffNatural.nativeClasses.forEach(function(targetClass) {
    vegMap = vegMap.where(vegMask.eq(1).and(frequencyNat.select('class' + targetClass).gt(param.ffNatural.percMajorityNat)), targetClass);
  });
  vegMap = vegMap.updateMask(vegMap.neq(0));

  var frequencyUse = ee.Image(0);
  param.ffUse.useClasses.forEach(function(targetClass) {
    frequencyUse = frequencyUse.addBands(image.eq(targetClass).expression(exp).rename('class' + targetClass));
  });
  var useMask = ee.Image(0).where(frequencyUse.reduce('sum').gt(param.ffUse.minUseCover), 1);
  var useMap = ee.Image(0);
  param.ffUse.useClasses.forEach(function(targetClass) {
    useMap = useMap.where(useMask.eq(1).and(frequencyUse.select('class' + targetClass).gt(param.ffUse.percMajorityUse)), targetClass);
  });
  useMap = useMap.updateMask(useMap.neq(0));

  return image.where(vegMap, vegMap).where(useMap, useMap);
}

/**
 * Iterates forward through the time series to propagate first-year class continuity.
 */
function firstYearContinuityClass(year, previousImage2) {
  var currentImage = firstYearSelect.select(ee.Number(year).subtract(t0));
  previousImage2 = ee.Image(previousImage2);
  var num = ee.Number(year).subtract(t0);
  currentImage = currentImage.where(previousImage2.select(num).eq(0), 0);
  return ee.Image(previousImage2).addBands(currentImage);
}

/**
 * Iterates backward through the time series to propagate last-year class continuity.
 */
function lastYearContinuityClass(year, previousImage2) {
  var currentImage = lastYearSelectRev.select(ee.Number(year).subtract(t0));
  previousImage2 = ee.Image(previousImage2);
  var num = ee.Number(year).subtract(t0);
  currentImage = currentImage.where(previousImage2.select(num).eq(0), 0);
  return ee.Image(previousImage2).addBands(currentImage);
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
  var classIds = ee.List.sequence(0, 50);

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
      folder: 'P-FrequencyFilter-CLASSIFICATION'
    });
  });
}
