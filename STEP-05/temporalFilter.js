/**
 * ==============================================================================
 * MAPBIOMAS COLOMBIA - COLLECTION 3
 * STEP 05: TEMPORAL FILTER
 * ==============================================================================
 * @version       1.0
 * @update        December 2024
 * @attribution   MapBiomas Colombia (Fundacion Gaia Amazonas)
 * @description   Applies a sliding-window temporal filter to reduce class noise
 *                across the time series. Isolated changes that revert within
 *                3, 4, or 5 years are corrected to the surrounding dominant
 *                class. Filter is applied per class in a user-defined priority
 *                order. Specific classes and years can be excluded.
 * @inputs        - Classification ImageCollection or single Image
 *                - Region Vector FeatureCollection
 * @outputs       - Earth Engine Asset: temporally filtered classification image
 *                  saved to the 'clasificacion-ft' folder.
 * ==============================================================================
 */

// ==============================================================================
// 1. USER PARAMETERS
// ==============================================================================

var param = {
  regionCode: 30434,
  country: 'COLOMBIA',
  previewYears: [1985, 1986, 1994, 2000, 2023, 2024],
  versionInput: 3,
  versionOutput: 4,
  exportOptions: {
    driveFolder: 'DRIVE-EXPORT',
    exportClassifToDrive: false,
    exportStatistics: false,
  },
  exclusion: {
    classes: [31, 23], // Class IDs to exclude from temporal filter across all years
    years: [],         // Years to exclude from temporal filter (all classes)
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

// Filter execution order — the first class listed takes priority over subsequent ones.
var orderExecFirst  = [21, 3, 21];  // Applied to the first year of the series
var orderExecLast   = [3, 21, 21];  // Applied to the last year of the series
var orderExecMiddle = [21, 3];      // Applied to all intermediate years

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
  .select(['swir1_median', 'nir_median', 'red_median']);

var inputImage = null;
if (param.versionInput < 1) {
  var assetPath = assets.classification + '/' + param.country + '-' + param.regionCode;
  inputImage = ee.Image(assetPath + '-' + param.versionInput);
} else {
  inputImage = ee.ImageCollection(assets.classificationFilters)
    .filter(ee.Filter.eq('code_region', param.regionCode))
    .filter(ee.Filter.eq('version', param.versionInput))
    .first();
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

// Align all time-series bands — missing bands are filled with a masked placeholder
var bandsOccurrence = ee.Dictionary(
  bandNames.cat(inputImage.bandNames()).reduce(ee.Reducer.frequencyHistogram())
);

var bandsDictionary = bandsOccurrence.map(function(key, value) {
  return ee.Image(
    ee.Algorithms.If(
      ee.Number(value).eq(2),
      inputImage.select([key]).byte(),
      ee.Image().rename([key]).byte().updateMask(inputImage.select(0))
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

// Replace masked pixels with class 27 to allow filter propagation
var classification27 = ee.Image();
bandNames.getInfo().forEach(function(bName) {
  var imageY = inputImage.select(bName);
  var band0 = ee.Image(27).updateMask(region.rasterMask);
  band0 = band0.where(imageY.gte(0), imageY);
  classification27 = classification27.addBands(band0.rename(bName));
});
inputImage = classification27.select(bandNames);

// Year ranges for each window size (upper bound shrinks as window grows)
var years3 = ['1986','1987','1988','1989','1990','1991','1992','1993','1994','1995','1996','1997','1998','1999','2000',
              '2001','2002','2003','2004','2005','2006','2007','2008','2009','2010','2011','2012','2013','2014','2015',
              '2016','2017','2018','2019','2020','2021','2022','2023','2024'];
var years4 = ['1986','1987','1988','1989','1990','1991','1992','1993','1994','1995','1996','1997','1998','1999','2000',
              '2001','2002','2003','2004','2005','2006','2007','2008','2009','2010','2011','2012','2013','2014','2015',
              '2016','2017','2018','2019','2020','2021','2022','2023'];
var years5 = ['1986','1987','1988','1989','1990','1991','1992','1993','1994','1995','1996','1997','1998','1999','2000',
              '2001','2002','2003','2004','2005','2006','2007','2008','2009','2010','2011','2012','2013','2014','2015',
              '2016','2017','2018','2019','2020','2021','2022'];

// Apply temporal filters in the defined priority order
var filtered = inputImage;

for (var iClass = 0; iClass < orderExecFirst.length; iClass++) {
  filtered = mask3first(orderExecFirst[iClass], filtered);
}

for (var iClass = 0; iClass < orderExecLast.length; iClass++) {
  filtered = mask3last(orderExecLast[iClass], filtered);
}

for (var iClass = 0; iClass < orderExecMiddle.length; iClass++) {
  filtered = window3years(filtered, orderExecMiddle[iClass]);
}

for (var iClass = 0; iClass < orderExecMiddle.length; iClass++) {
  filtered = window4years(filtered, orderExecMiddle[iClass]);
  filtered = window5years(filtered, orderExecMiddle[iClass]);
}

for (var iClass = 0; iClass < orderExecMiddle.length; iClass++) {
  filtered = window3years(filtered, orderExecMiddle[iClass]);
}

// Remove class 27 placeholder — restore original mask
var classificationZero = ee.Image();
bandNames.getInfo().forEach(function(bName) {
  var imageY = filtered.select(bName);
  var band0 = imageY.updateMask(imageY.unmask().gt(0));
  classificationZero = classificationZero.addBands(band0.rename(bName));
});

var classifFt = classificationZero.select(bandNames);

// Restore excluded classes to their original values
if (param.exclusion.classes.length > 0) {
  var classifExcluded = ee.List([]);
  param.exclusion.classes.forEach(function(targetClass) {
    var classifCode = inputImage.eq(targetClass).selfMask();
    classifExcluded = classifExcluded.add(inputImage.updateMask(classifCode).selfMask());
  });
  classifExcluded = ee.ImageCollection(classifExcluded).max();
  Map.addLayer(classifExcluded, {}, 'Excluded classes', false);
  classifFt = classifFt.blend(classifExcluded);
  print('Classes excluded from temporal filter', param.exclusion.classes);
}

// Restore excluded years to their original values
if (param.exclusion.years.length > 0) {
  var yearExclude = inputImage.select(bandNamesExclude);
  classifFt = classifFt.addBands(yearExclude, null, true);
  print('Years excluded from temporal filter', param.exclusion.years);
}

filtered = classifFt.select(bandNames).updateMask(region.rasterMask);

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

if (param.exportOptions.exportClassifToDrive) {
  Export.image.toDrive({
    image: filtered.toInt8(),
    description: filename + '-DRIVE',
    folder: param.exportOptions.driveFolder,
    scale: 30,
    maxPixels: 1e13,
    region: region.vector.geometry().bounds()
  });
}

if (param.exportOptions.exportStatistics) {
  getAreas(filtered, region.vector);
}

// ==============================================================================
// 6. VISUALIZATION
// ==============================================================================

param.previewYears.forEach(function(year) {
  var visYear = { bands: 'classification_' + year, min: 0, max: mapbiomasPalette.length - 1, palette: mapbiomasPalette };

  Map.addLayer(
    mosaic.filter(ee.Filter.eq('year', year)).mosaic().updateMask(region.rasterMask),
    { bands: ['swir1_median', 'nir_median', 'red_median'], gain: [0.08, 0.06, 0.08], gamma: 0.65 },
    'Mosaic ' + year, false
  );
  Map.addLayer(inputImage, visYear, 'Original ' + year, false);
  Map.addLayer(filtered, visYear, 'Filtered ' + year, false);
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

/**
 * Corrects a 1-year isolated change: restores value if surrounded by the same class.
 */
function mask3(value, year, image) {
  var mask = image.select('classification_' + (parseInt(year) - 1)).eq(value)
    .and(image.select('classification_' + (year)).neq(value))
    .and(image.select('classification_' + (parseInt(year) + 1)).eq(value));
  var changedImg = image.select('classification_' + (year)).mask(mask.eq(1)).where(mask.eq(1), value);
  return image.select('classification_' + year).blend(changedImg);
}

/**
 * Corrects a 2-year isolated change: restores value if bounded by the same class.
 */
function mask4(value, year, image) {
  var mask = image.select('classification_' + (parseInt(year) - 1)).eq(value)
    .and(image.select('classification_' + (year)).neq(value))
    .and(image.select('classification_' + (parseInt(year) + 1)).neq(value))
    .and(image.select('classification_' + (parseInt(year) + 2)).eq(value));
  var changedImg  = image.select('classification_' + (year)).mask(mask.eq(1)).where(mask.eq(1), value);
  var changedImg1 = image.select('classification_' + (parseInt(year) + 1)).mask(mask.eq(1)).where(mask.eq(1), value);
  return image.select('classification_' + year).blend(changedImg).blend(changedImg1);
}

/**
 * Corrects a 3-year isolated change: restores value if bounded by the same class.
 */
function mask5(value, year, image) {
  var mask = image.select('classification_' + (parseInt(year) - 1)).eq(value)
    .and(image.select('classification_' + (year)).neq(value))
    .and(image.select('classification_' + (parseInt(year) + 1)).neq(value))
    .and(image.select('classification_' + (parseInt(year) + 2)).neq(value))
    .and(image.select('classification_' + (parseInt(year) + 3)).eq(value));
  var changedImg  = image.select('classification_' + (year)).mask(mask.eq(1)).where(mask.eq(1), value);
  var changedImg1 = image.select('classification_' + (parseInt(year) + 1)).mask(mask.eq(1)).where(mask.eq(1), value);
  var changedImg2 = image.select('classification_' + (parseInt(year) + 2)).mask(mask.eq(1)).where(mask.eq(1), value);
  return image.select('classification_' + year).blend(changedImg).blend(changedImg1).blend(changedImg2);
}

/**
 * Applies 3-year window filter across all intermediate years for a given class.
 */
function window3years(image, value) {
  var imgOut = image.select('classification_1985');
  for (var iYear = 0; iYear < years3.length; iYear++) {
    imgOut = imgOut.addBands(mask3(value, years3[iYear], image));
  }
  imgOut = imgOut.addBands(image.select('classification_2025'));
  return imgOut;
}

/**
 * Applies 4-year window filter across all intermediate years for a given class.
 */
function window4years(image, value) {
  var imgOut = image.select('classification_1985');
  for (var iYear = 0; iYear < years4.length; iYear++) {
    imgOut = imgOut.addBands(mask4(value, years4[iYear], image));
  }
  imgOut = imgOut.addBands(image.select('classification_2024'));
  imgOut = imgOut.addBands(image.select('classification_2025'));
  return imgOut;
}

/**
 * Applies 5-year window filter across all intermediate years for a given class.
 */
function window5years(image, value) {
  var imgOut = image.select('classification_1985');
  for (var iYear = 0; iYear < years5.length; iYear++) {
    imgOut = imgOut.addBands(mask5(value, years5[iYear], image));
  }
  imgOut = imgOut.addBands(image.select('classification_2023'));
  imgOut = imgOut.addBands(image.select('classification_2024'));
  imgOut = imgOut.addBands(image.select('classification_2025'));
  return imgOut;
}

/**
 * Applies 3-year edge filter to the first year of the series.
 */
function mask3first(value, image) {
  var mask = image.select('classification_1985').neq(value)
    .and(image.select('classification_1986').eq(value))
    .and(image.select('classification_1987').eq(value));
  var changedImg = image.select('classification_1985').mask(mask.eq(1)).where(mask.eq(1), value);
  var imgOut = image.select('classification_1985').blend(changedImg);
  imgOut = imgOut.addBands([
    image.select('classification_1986'), image.select('classification_1987'),
    image.select('classification_1988'), image.select('classification_1989'),
    image.select('classification_1990'), image.select('classification_1991'),
    image.select('classification_1992'), image.select('classification_1993'),
    image.select('classification_1994'), image.select('classification_1995'),
    image.select('classification_1996'), image.select('classification_1997'),
    image.select('classification_1998'), image.select('classification_1999'),
    image.select('classification_2000'), image.select('classification_2001'),
    image.select('classification_2002'), image.select('classification_2003'),
    image.select('classification_2004'), image.select('classification_2005'),
    image.select('classification_2006'), image.select('classification_2007'),
    image.select('classification_2008'), image.select('classification_2009'),
    image.select('classification_2010'), image.select('classification_2011'),
    image.select('classification_2012'), image.select('classification_2013'),
    image.select('classification_2014'), image.select('classification_2015'),
    image.select('classification_2016'), image.select('classification_2017'),
    image.select('classification_2018'), image.select('classification_2019'),
    image.select('classification_2020'), image.select('classification_2021'),
    image.select('classification_2022'), image.select('classification_2023'),
    image.select('classification_2024'), image.select('classification_2025')
  ]);
  return imgOut;
}

/**
 * Applies 3-year edge filter to the last year of the series.
 */
function mask3last(value, image) {
  var mask = image.select('classification_2023').eq(value)
    .and(image.select('classification_2024').eq(value))
    .and(image.select('classification_2025').neq(value));
  var changedImg = image.select('classification_2025').mask(mask.eq(1)).where(mask.eq(1), value);
  var imgOut = image.select('classification_1985');
  imgOut = imgOut.addBands([
    image.select('classification_1986'), image.select('classification_1987'),
    image.select('classification_1988'), image.select('classification_1989'),
    image.select('classification_1990'), image.select('classification_1991'),
    image.select('classification_1992'), image.select('classification_1993'),
    image.select('classification_1994'), image.select('classification_1995'),
    image.select('classification_1996'), image.select('classification_1997'),
    image.select('classification_1998'), image.select('classification_1999'),
    image.select('classification_2000'), image.select('classification_2001'),
    image.select('classification_2002'), image.select('classification_2003'),
    image.select('classification_2004'), image.select('classification_2005'),
    image.select('classification_2006'), image.select('classification_2007'),
    image.select('classification_2008'), image.select('classification_2009'),
    image.select('classification_2010'), image.select('classification_2011'),
    image.select('classification_2012'), image.select('classification_2013'),
    image.select('classification_2014'), image.select('classification_2015'),
    image.select('classification_2016'), image.select('classification_2017'),
    image.select('classification_2018'), image.select('classification_2019'),
    image.select('classification_2020'), image.select('classification_2021'),
    image.select('classification_2022'), image.select('classification_2023'),
    image.select('classification_2024')
  ]);
  imgOut = imgOut.addBands(image.select('classification_2025').blend(changedImg));
  return imgOut;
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
  var classIds = ee.List.sequence(0, 68);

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
      folder: 'P10-TemporalFilter-CLASSIFICATION'
    });
  });
}
