/**
 * ==============================================================================
 * MAPBIOMAS COLOMBIA - COLLECTION 3
 * STEP 03-3: TRAINING SAMPLE GENERATION & VARIABLE SELECTION
 * ==============================================================================
 * @version       1.0
 * @update        December 2024
 * @attribution   MapBiomas Colombia (Fundación Natura / Raisg)
 * @description   Calculates proportional sample sizes based on class areas, 
 * generates stratified random points across stable pixels, and 
 * extracts multitemporal spectral variables and altitude data 
 * for training the Random Forest classifier.
 * @inputs        - Mosaic image collections
 * - Stable Pixels Image (Reference)
 * - Class Area Statistics (Table)
 * - ALOS AW3D30 Altitude
 * @outputs       - Earth Engine Asset: A merged FeatureCollection containing 
 * training samples for all years across the entire time series.
 * ==============================================================================
 */

// ==============================================================================
// 1. USER PARAMETERS
// ==============================================================================

var param = {
  country: 'COLOMBIA',
  regionId: 30434,
  gridName: '',  // Leave empty for region-based processing
  sampleSize: 1300,
  minSamples: 150,
  yearsPreview: [1985, 2023, 2024],
  ciclo: 'ciclo-1',
  tileScale: 16
};

// Define the full time series
var all_years = ee.List.sequence(1985, 2025);

// ==============================================================================
// 2. IMPORTS & ASSETS
// ==============================================================================

var palettes = require('users/mapbiomas_caribe/public_repo_mbcolombia:mbcolombia-col3/modules/Palettes.js');
var mapbiomasPalette = palettes.get('ColombiaCol3');

var basePath = 'projects/ee-mapbiomasdeveloper/assets/';
var assets = {
  regions: basePath + 'PUBLIC_ASSETS/AUXILIARY_DATA/VECTORS/clasificacion-regiones-3-buffer-250m',
  clasificacionBase: 'projects/mapbiomas-public/assets/colombia/collection2/mapbiomas_colombia_collection2_integration_v1',
  regionesMosaicos: basePath + 'PUBLIC_ASSETS/AUXILIARY_DATA/VECTORS/regiones-mosaicos-2024',
  stablePixels: basePath + 'LULC/COLLECTION3/MUESTRAS/MUESTRAS_ESTABLES/muestras-estables/',
  classAreas: basePath + 'LULC/COLLECTION3/MUESTRAS/AREAS_CLASE_REGION/',
  outputs: basePath + 'LULC/COLLECTION3/MUESTRAS/PUNTOS_ESTABLES/',
};

// ==============================================================================
// 3. INITIALIZATION & DATA LOADING
// ==============================================================================

// Get versioning parameters based on the cycle
var version = getVersion(param.ciclo);
var vMuestras = version.version_input_muestras;
var vAreas = version.version_input_areas;

// Load region
var region = getRegion(assets.regions, param.regionId);

// Format country strings
var countryUpper = region.vector.first().get('pais').getInfo().toUpperCase();
countryUpper = countryUpper.replace('Ú', 'U').replace(' ', '_');
var countryRegion = countryUpper + '-' + param.regionId;

// Load Altitude Data (ALOS AW3D30)
var altitude = ee.Image('JAXA/ALOS/AW3D30_V1_1')
  .select('AVE')
  .rename('altitude')
  .clip(region.vector);

var mosaics = getMosaic(region.vector, altitude);

// Load Reference Data
var stablePixels = ee.Image(assets.stablePixels + 'ME-' + countryRegion + '-' + vMuestras)
  .updateMask(region.rasterMask)
  .rename('reference');

var classAreas = ee.FeatureCollection(assets.classAreas + 'ac-' + countryRegion + '-' + vAreas);

// ==============================================================================
// 4. SAMPLE SIZE CALCULATION
// ==============================================================================

var classAreasDictionary = classAreas.first().toDictionary();

// Filter valid class columns (Exclude system IDs)
var classNames = classAreasDictionary.keys()
  .filter(ee.Filter.stringContains('item', 'ID'))
  .filter(ee.Filter.stringContains('item', 'OBJECTID').not())
  .filter(ee.Filter.stringContains('item', 'ORIG_FID').not())
  .filter(ee.Filter.stringContains('item', 'InPoly_FID').not());

// Extract numeric Class IDs
var classIds = classNames.map(function(name) {
  var classId = ee.String(name).split('D').get(1); // Splits 'ID3' -> '3'
  return ee.Number.parse(classId);
});
  
// Calculate area per class and total area
var areas = classNames.map(function(name) {
  return classAreasDictionary.get(name);
});
var totalArea = areas.reduce(ee.Reducer.sum());

// Calculate proportional number of samples per class
var pointsPerClass = areas.map(function(area) {
  return getPointsByArea(area, totalArea, param.sampleSize, param.minSamples);
});

// ==============================================================================
// 5. SAMPLE EXTRACTION
// ==============================================================================

// Extract spectral signatures for the random points across all years
var training = getSamples(stablePixels, mosaics, classIds, pointsPerClass, all_years);

var points = training.points;
var data = training.data;

// Print Statistics to Console
printStatistics(classNames, areas, pointsPerClass, totalArea);

// ==============================================================================
// 6. COMPILE AND EXPORT
// ==============================================================================

// Merge the yearly sample collections into a single FeatureCollection
var yearsArray = all_years.getInfo();
var allPoints = ee.FeatureCollection([]);

yearsArray.forEach(function(year) {
  var sampleYear = data.get('samples-' + year);
  var collection = ee.FeatureCollection(sampleYear).map(function(feature) {
    return feature.set('year', year);
  });
  allPoints = allPoints.merge(collection);   
});

var filename = 'samples-' + countryUpper + '-' + param.regionId + '-' + 
  yearsArray[0] + '-' + yearsArray[yearsArray.length - 1] + '-p03-' + version.version_out;

print('Exporting filename:', filename);
print('Total samples compiled:', allPoints.size());

Export.table.toAsset({
  collection: allPoints,
  description: filename,
  assetId: assets.outputs + filename
});

// ==============================================================================
// 7. VISUALIZATION
// ==============================================================================

var viz = { min: 0, max: mapbiomasPalette.length -1 , palette: mapbiomasPalette, format: 'png' };

var styledPoints = ee.FeatureCollection(points).map(function(point) {
  var classId = point.get('reference');
  var color = ee.List(mapbiomasPalette).get(classId);
  return point.set({ style: { color: color } });
});

Map.addLayer(stablePixels, viz, 'Stable Pixels (Reference)', false);  
Map.addLayer(styledPoints.style({ styleProperty: "style", width: 1.5 }), {}, 'Training Points');

// Preview specified years
param.yearsPreview.forEach(function(year) {
  var mosaicYear = mosaics.filter(ee.Filter.eq('year', year)).mean().clip(region.vector);
  Map.addLayer(mosaicYear, {bands: ['swir1_median', 'nir_median', 'red_median'], gain: [0.08, 0.06, 0.2]}, 'Mosaic ' + year, false);
});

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
 * Clips mosaics to the region and adds the altitude band.
 */
function getMosaic(regionObj, altitudeImg) {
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
        .clip(regionObj)
        .addBands([altitudeImg]);
    });
}

/**
 * Assigns versions based on the cycle parameters.
 */
function getVersion(cicle) { 
  var versions = {
    'ciclo-1': { version_input_areas: 1, version_input_muestras: 1, version_out: 1 },
    'ciclo-2': { version_input_areas: 2, version_input_muestras: 2, version_out: 2 }
  };
  return versions[cicle];
}

/**
 * Calculates the number of training points to drop based on proportional area.
 */
function getPointsByArea(singleArea, totalArea, sampleSize, minSamples) {
  return ee.Number(singleArea)
    .divide(totalArea)
    .multiply(sampleSize)
    .round()
    .int16()
    .max(minSamples);
}

/**
 * Generates stratified random points and extracts values from the mosaic for all years.
 */
function getSamples(stablePixelsImg, mosaicColl, classIds, pointsPerClass, yearsList) {
  
  // Format keys safely to avoid '1985.0' bugs (e.g. 'samples-1985')
  var keys = yearsList.map(function(year) {
    var stringYear = ee.Number(year).format('%d'); 
    return ee.String('samples-').cat(stringYear);
  });
  
  // 1. Generate the spatial points
  var sampledPoints = stablePixelsImg
    .addBands(ee.Image.pixelLonLat())
    .stratifiedSample({
        numPoints: 0,
        classBand: 'reference',
        region: stablePixelsImg.geometry(),
        scale: 30,
        seed: 1,
        geometries: true,
        dropNulls: true,
        classValues: classIds, 
        classPoints: pointsPerClass,
        tileScale: param.tileScale
    });

  // 2. Extract values from the mosaic for each year using the same points
  var trainingSamples = yearsList.map(function(year) {
    var yearMosaic = mosaicColl
      .filter(ee.Filter.eq('year', year))
      .mosaic();
    
    return stablePixelsImg.addBands(yearMosaic)
      .sampleRegions({
        collection: sampledPoints,
        properties: ['reference'],
        scale: 30,
        geometries: true,
        tileScale: param.tileScale
      });
  });
  
  return {
    data: ee.Dictionary.fromLists(keys, trainingSamples),
    points: sampledPoints
  };
}

/**
 * Formats and prints sample distribution statistics to the console.
 */
function printStatistics(classNames, areas, pointsPerClass, totalArea) {
  var zipped = classNames.zip(areas).zip(pointsPerClass);

  zipped = zipped.map(function(item){
    item = ee.List(item);
    var item0 = ee.List(item.get(0));
    var id = ee.String(item0.get(0)).replace('ID', 'Class '); 
    var area = ee.String(item0.get(1));
    var pts = ee.String(item.get(1));
    return ee.String(id).cat(', Area: ').cat(area).cat(', Samples: ').cat(pts);
  });

  zipped = zipped.filter(ee.Filter.stringContains('item', ': 0.0,').not());

  var samplesTotal = zipped.map(function(item){
    var pts = ee.String(item).split('Samples: ');
    return ee.Number.parse(ee.List(pts).get(1));
  }).reduce(ee.Reducer.sum());

  var globalStats = ee.Dictionary.fromLists(
    ['Total Area', 'Total Samples: '],
    [totalArea, samplesTotal]
  );

  print('Global Statistics', globalStats);
  print('Statistics by Class', zipped);
}