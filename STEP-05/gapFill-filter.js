/**
 * ==============================================================================
 * MAPBIOMAS COLOMBIA - COLLECTION 3
 * STEP 05: TEMPORAL GAP-FILL FILTER
 * ==============================================================================
 * @version       1.0
 * @update        December 2024
 * @attribution   MapBiomas Colombia (Fundacion Gaia Amazonas)
 * @description   Applies a bidirectional temporal gap-fill to the classification
 *                image, propagating known pixel values forward (t0 → tn) and
 *                backward (tn → t0) to fill masked areas across the time series.
 *                Class 27 pixels are treated as no-data and filled. Specific
 *                classes and years can be excluded from the fill.
 * @inputs        - Classification ImageCollection or single Image
 *                - Region Vector FeatureCollection
 * @outputs       - Earth Engine Asset: gap-filled classification image saved to
 *                  the 'clasificacion-ft' folder.
 *                - Earth Engine Asset: gap-fill metadata image (pixel source year)
 *                  saved to the 'metadata' folder.
 * ==============================================================================
 */

// ==============================================================================
// 1. USER PARAMETERS
// ==============================================================================

var param = {
  regionCode: 30434,
  country: 'COLOMBIA',
  previewYears: [1985, 2022, 2023, 2024],
  versionInput: 2,
  versionOutput: 3,
  exportOptions: {
    driveFolder: 'DRIVE-EXPORT',
    exportClassifToDrive: false,
    exportStatistics: false,
  },
  exclusion: {
    classes: [], // Class IDs to exclude from gap-fill across all years
    years: [],   // Years to exclude from gap-fill (all classes)
  }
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
  classificationFilters: basePath + 'LULC/COLLECTION3/clasificacion-ft',
  metadata:              basePath + 'LULC/COLLECTION3/metadata'
};

// ==============================================================================
// 3. INITIALIZATION & DATA LOADING
// ==============================================================================

var region = getRegion(assets.regions, param.regionCode);
var mosaics = getMosaic(region.vector);
var mosaic = mosaics.select(['swir1_median', 'nir_median', 'red_median']);

var targetImage = null;
if (param.versionInput == 1 || param.versionInput == 1 || param.versionInput == 1) {
  print('here');
  var assetPath = assets.classification + '/' + param.country + '-' + param.regionCode;
  targetImage = ee.Image(assetPath + '-' + param.versionInput);
} else {
  targetImage = ee.ImageCollection(assets.classificationFilters)
    .filter(ee.Filter.eq('code_region', param.regionCode))
    .filter(ee.Filter.eq('version', param.versionInput))
    .min();
}
print('targetImage', targetImage);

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

// Mask excluded years before gap-fill
if (param.exclusion.years.length > 0) {
  var yearMaskExclude = ee.Image(0);
  param.exclusion.years.forEach(function(year) {
    yearMaskExclude = yearMaskExclude.addBands(ee.Image(0).rename('classification_' + String(year)));
  });
  yearMaskExclude = yearMaskExclude.slice(1).selfMask();
  print(yearMaskExclude);
}

var originalImage = targetImage;
if (param.exclusion.years.length > 0) {
  targetImage = targetImage.addBands(yearMaskExclude, null, true);
}

// Treat class 27 pixels as no-data
var classification = ee.Image();
var bandNamesAll = targetImage.bandNames();

bandNamesAll.getInfo().forEach(function(bandName) {
  var imageY = targetImage.select(bandName);
  var band0 = imageY.updateMask(imageY.unmask().neq(27));
  classification = classification.addBands(band0.rename(bandName));
});
targetImage = classification.select(bandNamesAll);

// Align all time-series bands — missing bands are filled with a masked placeholder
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

// Build pixel-year image to track gap-fill source year
var imagePixelYear = ee.Image.constant(years)
  .updateMask(imageAllBands)
  .rename(bandNames);

var imageFilledTnT0 = applyGapFill(imageAllBands);
var imageFilledYear = applyGapFill(imagePixelYear);

// Rebuild band-aligned image using class 27 as explicit no-data fill
var bandsDictionaryTwo = bandsOccurrence.map(function(key, value) {
  return ee.Image(
    ee.Algorithms.If(
      ee.Number(value).eq(2),
      originalImage.select([key]).byte(),
      ee.Image(27).rename([key]).byte().updateMask(targetImage.select(0))
    )
  );
});

var imageAllBandsTwo = ee.Image(
  bandNames.iterate(
    function(band, image) {
      return ee.Image(image).addBands(bandsDictionaryTwo.get(ee.String(band)));
    },
    ee.Image().select()
  )
);

var classOriginal = imageAllBandsTwo;
var classFiltered = imageFilledTnT0.select(bandNames);

// Restore excluded classes to their original values
if (param.exclusion.classes.length > 0) {
  param.exclusion.classes.forEach(function(targetClass) {
    classFiltered = classFiltered.where(classFiltered.eq(targetClass), classOriginal);
  });
  print('Classes excluded from gap-fill', param.exclusion.classes);
}

// Restore excluded years to their original values
if (param.exclusion.years.length > 0) {
  var yearExclude = originalImage.select(bandNamesExclude);
  classFiltered = classFiltered.addBands(yearExclude, null, true);
  print('Years excluded from gap-fill', param.exclusion.years);
}

imageFilledTnT0 = classFiltered.select(bandNames);

// ==============================================================================
// 5. EXPORT
// ==============================================================================

var imageName = param.country + '-' + param.regionCode + '-' + param.versionOutput;

imageFilledTnT0 = imageFilledTnT0.select(bandNames)
  .set('code_region', param.regionCode)
  .set('pais', param.country)
  .set('version', param.versionOutput)
  .set('process', 'gapfill')
  .set('paso', 'P07');

print('Gapfill Asset', imageFilledTnT0);

Export.image.toAsset({
  image: imageFilledTnT0,
  description: imageName,
  assetId: assets.classificationFilters + '/' + imageName,
  pyramidingPolicy: { '.default': 'mode' },
  region: region.vector.geometry().bounds(),
  scale: 30,
  maxPixels: 1e13
});

var imageNameMetadata = param.country + '-' + param.regionCode + '-' + param.versionOutput + '-metadata';

imageFilledYear = imageFilledYear
  .set('code_region', param.regionCode)
  .set('pais', param.country)
  .set('version', param.versionOutput)
  .set('process', 'gapfill metadata')
  .set('paso', 'P07');

print('Gapfill metadata', imageFilledYear);

Export.image.toAsset({
  image: imageFilledYear,
  description: imageNameMetadata,
  assetId: assets.metadata + '/' + imageNameMetadata,
  pyramidingPolicy: { '.default': 'mode' },
  region: region.vector.geometry().bounds(),
  scale: 30,
  maxPixels: 1e13
});

if (param.exportOptions.exportClassifToDrive) {
  Export.image.toDrive({
    image: imageFilledTnT0.select(bandNames).toInt8(),
    description: imageName + '-DRIVE',
    folder: param.exportOptions.driveFolder,
    scale: 30,
    maxPixels: 1e13,
    region: region.vector.geometry().bounds()
  });
}

if (param.exportOptions.exportStatistics) {
  getAreas(imageFilledTnT0.select(bandNames), region.vector);
}

// ==============================================================================
// 6. VISUALIZATION
// ==============================================================================

var viz = {
  min: 0,
  max: mapbiomasPalette.length - 1,
  palette: mapbiomasPalette,
  format: 'png'
};

param.previewYears.forEach(function(year) {
  var visYear = { bands: ['classification_' + year], min: 0, max: mapbiomasPalette.length - 1, palette: mapbiomasPalette, format: 'png' };

  Map.addLayer(
    mosaic.filter(ee.Filter.eq('year', year)).mosaic().updateMask(region.rasterMask),
    { bands: ['swir1_median', 'nir_median', 'red_median'], gain: [0.08, 0.06, 0.08], gamma: 0.65 },
    'Mosaic ' + year, false
  );

  Map.addLayer(originalImage, visYear, 'Original ' + year, false);
  Map.addLayer(imageFilledTnT0.select(bandNames), visYear, 'Gap-fill ' + year, false);
});

Map.addLayer(
  region.vector.style({ color: 'ff0000', fillColor: 'ff000000' }),
  { format: 'png' },
  'Region ' + param.regionCode, false
);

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
 * Applies forward (t0 → tn) and backward (tn → t0) temporal gap-fill.
 */
function applyGapFill(image) {
  var imageFilledT0Tn = bandNames.slice(1).iterate(
    function(bandName, previousImage) {
      var currentImage = image.select(ee.String(bandName));
      previousImage = ee.Image(previousImage);
      currentImage = currentImage.unmask(previousImage.select([0]));
      return currentImage.addBands(previousImage);
    },
    ee.Image(image.select([bandNames.get(0)]))
  );

  imageFilledT0Tn = ee.Image(imageFilledT0Tn);

  var bandNamesReversed = bandNames.reverse();

  var imageFilledTnT0 = bandNamesReversed.slice(1).iterate(
    function(bandName, previousImage) {
      var currentImage = imageFilledT0Tn.select(ee.String(bandName));
      previousImage = ee.Image(previousImage);
      currentImage = currentImage.unmask(
        previousImage.select(previousImage.bandNames().length().subtract(1))
      );
      return previousImage.addBands(currentImage);
    },
    ee.Image(imageFilledT0Tn.select([bandNamesReversed.get(0)]))
  );

  return ee.Image(imageFilledTnT0).select(bandNames);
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
      description: 'COVERAGE-STATISTICS',
      fileFormat: 'CSV',
      folder: 'P05-GapFill-CLASSIFICATION'
    });
  });
}
