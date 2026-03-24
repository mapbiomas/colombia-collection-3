/**
 * ==============================================================================
 * MAPBIOMAS COLOMBIA - COLLECTION 3
 * STEP 03-2: AREA CALCULATION FOR TRAINING SAMPLE EXTRACTION
 * ==============================================================================
 * @version       1.0
 * @update        December 2024
 * @attribution   MapBiomas Colombia (Fundacion Gaia Amazonas)
 * @description   Calculates the area (in km²) for each class within a specified
 *                region to balance training samples. The calculation is based
 *                either on a specific reference year (with remapping applied)
 *                or on the pre-calculated stable pixels image.
 * @inputs        - Base Classification Image or Stable Pixels Image
 *                - Region Vector FeatureCollection
 * @outputs       - Earth Engine Asset: FeatureCollection with area statistics.
 *                - Google Drive (CSV): Table containing the calculated areas.
 * ==============================================================================
 */

// ==============================================================================
// 1. USER PARAMETERS
// ==============================================================================

var param = {
  regionId: 30434,
  referenceYear: "", // Leave as '' to use stable pixels, or specify a year (e.g., 2020)
  remap: {
    // Must match the remap used in the stable pixels generation step
    from: [3, 4, 5, 6, 9, 11, 12, 13, 14, 15, 18, 19, 20, 21, 22, 23, 24, 25, 26, 29, 30, 31, 32, 33, 34, 35, 49, 50],
    to:   [3, 3, 3, 3, 9, 3,  12, 13, 21, 21, 21, 21, 21, 21, 25, 23, 25, 25, 25, 29, 25, 31, 32, 33, 34, 35, 49, 50]
  },
  exclusion: {
    classes: [13],
    years: [],
    polygons: [],
    shape: ""
  },
  driveFolder: "AREAS-ESTABLES-",
  ciclo: "ciclo-1"
};

// ==============================================================================
// 2. IMPORTS & ASSETS
// ==============================================================================

var leyendaPanel = require('users/mapbiomas_caribe/public_repo_mbcolombia:mbcolombia-col3/modules/leyendaC3');
var mapbiomasPalette = require('users/mapbiomas_caribe/public_repo_mbcolombia:mbcolombia-col3/modules/Palettes.js').get('ColombiaCol3');
var basePath = 'projects/ee-mapbiomasdeveloper/assets/'
var assets = {
  regions: basePath + 'PUBLIC_ASSETS/AUXILIARY_DATA/VECTORS/clasificacion-regiones-3-buffer-250m',
  clasificacionBase: 'projects/mapbiomas-public/assets/colombia/collection2/mapbiomas_colombia_collection2_integration_v1',
  stablePixels: basePath + 'LULC/COLLECTION3/SAMPLES/STABLE_SAMPLES/stable-samples/',
  canopy_height: "users/nlang/ETH_GlobalCanopyHeight_2020_10m_v1"
};

// ==============================================================================
// 3. INITIALIZATION
// ==============================================================================

var version = getVersion(param.ciclo);

var region = getRegion(assets.regions, "", param.regionId);
var rasterMask = region.rasterMask;

var country = region.vector.first().get("pais").getInfo()
  .toUpperCase()
  .replace("Ú", "U")
  .replace(" ", "_");

var baseName = country + "-" + param.regionId + "-" + version.inputVPixelesEstables.toString();

var classes = ee.List.sequence(1, 68);
classes = classes.removeAll(param.exclusion.classes).getInfo();

// ==============================================================================
// 4. REFERENCE IMAGE SETUP & AREA CALCULATION
// ==============================================================================

var reference;

if (param.referenceYear) {
  reference = ee.Image(assets.clasificacionBase)
    .select("classification_" + param.referenceYear.toString())
    .updateMask(rasterMask);

  reference = remapBands(reference, param.remap.from, param.remap.to);
} else {
  reference = ee.Image(assets.stablePixels + "ME-" + baseName);
}

var areas = getAreas(reference, classes, region.vector);
print('Area layer per class:', areas);

// ==============================================================================
// 5. VISUALIZATION
// ==============================================================================

var viz = { min: 0, max: mapbiomasPalette.length-1, palette: mapbiomasPalette, format: 'png' };

Map.addLayer(reference, viz, 'Reference Layer');

// ==============================================================================
// 6. EXPORT
// ==============================================================================

var tableName = 'ac-' + country + '-' + param.regionId + '-' + version.outputVCalcArea.toString();
print('Exporting Table Name:', tableName);

exportFeatures(
  areas,
  tableName,
  basePath + 'LULC/COLLECTION3/SAMPLES/AREAS_CLASE_REGION/' + tableName,
  param.driveFolder
);

// ==============================================================================
// HELPER FUNCTIONS
// ==============================================================================

/**
 * Assigns versioning based on the cycle.
 */
function getVersion(cicle) {
  var version = {
    "ciclo-1": { inputVPixelesEstables: 1, outputVCalcArea: 1 },
    "ciclo-2": { inputVPixelesEstables: 1, outputVCalcArea: 1 }
  };
  return version[cicle];
}

/**
 * Generates the Region of Interest (ROI) vector and raster mask.
 */
function getRegion(regionPath, regionImagePath, regionId) {
  var regionFeature = ee.FeatureCollection(regionPath)
    .filter(ee.Filter.eq('id_regionC', regionId));

  var setVersion = function(item) { return item.set("version", 1); };
  var regionMask = regionFeature
    .map(setVersion)
    .reduceToImage(["version"], ee.Reducer.first());

  return { vector: regionFeature, rasterMask: regionMask };
}

/**
 * Calculates areas (in km²) per class based on the reference image.
 * Appends the area values as properties (e.g., ID3, ID4) to the region feature.
 */
function getAreas(image, classes, regionParams) {
  var reducer = {
    reducer: ee.Reducer.sum(),
    geometry: regionParams.geometry(),
    scale: 30,
    maxPixels: 1e13
  };

  var propFilter = ee.Filter.neq('item', 'OBJECTID');

  classes.forEach(function(classId) {
    var imageArea = ee.Image.pixelArea()
      .divide(1e6)
      .mask(image.eq(classId))
      .reduceRegion(reducer);

    var area = ee.Number(imageArea.get('area')).round();

    regionParams = regionParams.map(function(item) {
      var props = item.propertyNames();
      var selectProperties = props.filter(propFilter);
      return item
        .select(selectProperties)
        .set('ID' + classId.toString(), area);
    });
  });

  return regionParams;
}

/**
 * Remaps pixel values for all bands in the image based on provided class arrays.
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
      return previousBand.addBands(image
        .select(bandName)
        .rename(ee.String('classification_').cat(bandName.split('_').get(2))));
    },
    ee.Image(image.select([actualBandNames.get(0)])
      .rename(ee.String('classification_').cat(ee.String(actualBandNames.get(0)).split('_').get(2))))
  );

  return ee.Image(singleClass);
}

/**
 * Exports calculated area statistics to a GEE Asset and optionally to Google Drive.
 */
function exportFeatures(features, tableName, tableId, driveFolder) {
  Export.table.toAsset({
    collection: features,
    description: tableName,
    assetId: tableId,
  });

  var featuresTable = ee.FeatureCollection([
    ee.Feature(null, features.first().toDictionary())
  ]);

  if (driveFolder !== '' && driveFolder) {
    Export.table.toDrive({
      collection: featuresTable,
      description: tableName + '-DRIVE',
      folder: driveFolder,
      fileFormat: 'CSV',
    });
  }
}
