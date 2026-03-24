/**
 * ==============================================================================
 * MAPBIOMAS COLOMBIA - COLLECTION 3
 * STEP 05: JOIN COLLECTIONS 2 AND 3
 * ==============================================================================
 * @version       1.0
 * @update        December 2024
 * @attribution   MapBiomas Colombia (Fundacion Gaia Amazonas)
 * @description   Merges the Collection 2 integration image with new yearly bands
 *                from Collection 3, extending the time series beyond the
 *                Collection 2 coverage.
 * @inputs        - Collection 2 integration image
 *                - Collection 3 classification ImageCollection
 *                - Region Vector FeatureCollection
 * @outputs       - Earth Engine Asset: joined classification image saved to the
 *                  'clasificacion-ft' folder.
 * ==============================================================================
 */

// ==============================================================================
// 1. USER PARAMETERS
// ==============================================================================

var param = {
  regionId: 30434,
  country: 'COLOMBIA',
  versionInput: 1,    // Collection 3 input version
  versionOutput: 11,  // Output version
  listYearAdd: [2024, 2025], // Years from Collection 3 to append to Collection 2
  remap: { // Class remapping applied to Collection 2 before joining
    from: [3, 4, 5, 6, 9, 11, 12, 13, 14, 15, 18, 19, 20, 21, 22, 23, 24, 25, 26, 29, 30, 31, 32, 33, 34, 35, 49, 50, 68],
    to:   [3, 3, 3, 3, 9, 3,  12, 13, 21, 21, 21, 21, 21, 21, 25, 23, 25, 25, 25, 29, 25, 31, 32, 33, 34, 3, 49, 50, 68]
  },
};

// Years to preview in the map (for visualization only).
// Years with no classification band will show a layer error in the map panel
// but will not stop the script from running.
var years = [2023, 2024, 2025];

// ==============================================================================
// 2. IMPORTS & ASSETS
// ==============================================================================

var leyendaPanel = require('users/mapbiomas_caribe/public_repo_mbcolombia:mbcolombia-col3/modules/leyendaC3');
var palettes = require('users/mapbiomas_caribe/public_repo_mbcolombia:mbcolombia-col3/modules/Palettes.js');
var mapbiomasPalette = palettes.get('ColombiaCol3');

var basePath = 'projects/ee-mapbiomasdeveloper/assets/';
var assets = {
  regions:             basePath + 'PUBLIC_ASSETS/AUXILIARY_DATA/VECTORS/clasificacion-regiones-3-buffer-250m',
  regionesMosaicos:    basePath + 'PUBLIC_ASSETS/AUXILIARY_DATA/VECTORS/regiones-mosaicos-2024-buffer-250',
  classification:      basePath + 'LULC/COLLECTION3/clasificacion',
  classificationFilters: basePath + 'LULC/COLLECTION3/clasificacion-ft',
  classificationCol2:  'projects/mapbiomas-public/assets/colombia/collection2/mapbiomas_colombia_collection2_integration_v1'
};

// ==============================================================================
// 3. INITIALIZATION & DATA LOADING
// ==============================================================================

var region = getRegion(assets.regions, param.regionId);
var mosaics = getMosaic(region.vector);

var country = region.vector.first().get('pais').getInfo().toUpperCase();
country = country.replace('Ú', 'U').replace(' ', '_');

var bandNamesAdd = ee.List(
  param.listYearAdd.map(function(year) {
    return 'classification_' + year;
  })
);

var collection3 = ee.ImageCollection(assets.classification)
  .filter(ee.Filter.eq('code_region', param.regionId))
  .filter(ee.Filter.eq('version', param.versionInput))
  .mosaic();

var collection3Sel = collection3.select(bandNamesAdd);

var collection2 = ee.Image(assets.classificationCol2)
  .updateMask(region.rasterMask);

// ==============================================================================
// 4. PROCESSING
// ==============================================================================

collection2 = remapBands(collection2, param.remap.from, param.remap.to);

var classified = collection2.addBands(collection3Sel, null, true)
  .toInt8()
  .set({
    code_region: param.regionId,
    pais: country,
    version: param.versionOutput,
    descripcion: 'clasificacion-v2',
    paso: 'P06.2-1'
  });

var filename = country + '-' + param.regionId + '-' + param.versionOutput;

// ==============================================================================
// 5. EXPORT
// ==============================================================================

Export.image.toAsset({
  image: classified,
  description: filename,
  assetId: assets.classificationFilters + '/' + filename,
  scale: 30,
  pyramidingPolicy: { '.default': 'mode' },
  maxPixels: 1e13,
  region: region.vector.geometry().bounds()
});

print('collection3', collection3);
print('collection3Sel', collection3Sel);
print('collection2', collection2);
print('classified', classified);

// ==============================================================================
// 6. VISUALIZATION
// ==============================================================================

var viz = {
  min: 0,
  max: mapbiomasPalette.length - 1,
  palette: mapbiomasPalette,
  format: 'png'
};

var rgb = ['swir1_median', 'nir_median', 'red_median'];

years.forEach(function(year) {
  var mosaicYear = mosaics.filter(ee.Filter.eq('year', year))
    .mosaic()
    .clip(region.vector);

  var collection2Viz = collection2.select('classification_' + year);
  var classifiedViz = classified.select('classification_' + year);

  Map.addLayer(mosaicYear, { bands: rgb, gain: [0.08, 0.06, 0.2] }, 'Mosaic ' + year, false);

  if (year < 2024) {
    Map.addLayer(collection2Viz, viz, 'Collection2 ' + year, false);
  }

  Map.addLayer(classifiedViz, viz, 'Classified Join ' + year, false);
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
 * Remaps pixel values for all bands based on provided class arrays.
 */
function remapBands(image, originalClasses, newClasses) {
  var bandNames = image.bandNames().getInfo();
  var collectionList = ee.List([]);

  bandNames.forEach(function(bandName) {
    var remapped = image.select(bandName).remap(originalClasses, newClasses);
    collectionList = collectionList.add(remapped.int8().rename(bandName));
  });

  var collectionRemap = ee.ImageCollection(collectionList);
  image = collectionRemap.toBands();

  var actualBandNames = image.bandNames();
  var singleClass = actualBandNames.slice(1).iterate(
    function(bandName, previousBand) {
      bandName = ee.String(bandName);
      previousBand = ee.Image(previousBand);
      return previousBand.addBands(
        image.select(bandName)
          .rename(ee.String('classification_').cat(bandName.split('_').get(2)))
      );
    },
    ee.Image(image.select([actualBandNames.get(0)])
      .rename(ee.String('classification_').cat(ee.String(actualBandNames.get(0)).split('_').get(2))))
  );

  return ee.Image(singleClass);
}
