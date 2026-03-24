/**
 * ==============================================================================
 * MAPBIOMAS COLOMBIA - COLLECTION 3
 * STEP 04: RANDOM FOREST CLASSIFICATION
 * ==============================================================================
 * @version       1.0
 * @update        December 2024
 * @attribution   MapBiomas Colombia (Fundacion Gaia Amazonas)
 * @description   Trains a Random Forest classifier using pre-calculated
 *                training samples and multitemporal mosaic variables. Applies
 *                the trained model to classify land cover across all specified
 *                years and computes variable importance and accuracy metrics.
 * @inputs        - Training samples (FeatureCollections)
 *                - Multitemporal Mosaics
 *                - Auxiliary Topographical Data (HAND, Slope, Altitude)
 *                - User-defined auxiliary polygons (via Code Editor imports)
 * @outputs       - Earth Engine Asset: Multi-band image containing the
 *                classification for all years.
 *                - Google Drive: Classification image (optional) and Variable
 *                Importance CSV (optional).
 * @geom_struct   EXTRA STABLE SAMPLES (additionalSamples):
 *                Must be imported as a FeatureCollection in the Code Editor.
 *                No properties required on features — class ID and sample
 *                count are defined via the 'classes' and 'points' arrays
 *                in the param object (parallel to 'polygons').
 *
 *                NON-STABLE SAMPLES (additionalSamplesNoStable):
 *                Must be imported as a FeatureCollection in the Code Editor.
 *                Each feature must contain the following properties:
 *                - 't0'        : first year the sample is valid (e.g., 2018)
 *                - 't1'        : last year the sample is valid (e.g., 2023)
 *                - 'reference' : class ID (e.g., 3)
 * ==============================================================================
 */

// ==============================================================================
// 1. USER PARAMETERS
// ==============================================================================

var param = {
  country: 'COLOMBIA',
  regionId: 30434,
  trees: 50,
  samples_start_end: [1985, 2025],
  variables: [
    // Spectral band selection; leave empty to use all available bands
    // "pri_median",
    // "gcvi_dry",
    // "nir_dry",
    // "swir1_dry",
    // "ndvi_wet",
    // "evi2_wet",
    // "ndwi_mcfeeters_amp",
    // "ndvi_stdDev",
    // "ndwi_gao_median",
    // "ndfi_wet",
    // "swir2_min",
    // "npv_stdDev",
    // "wefi_amp",
    // "shade_median",
    // "fns_stdDev",
    // "snow_median",
    // "ndwi_mcfeeters_median",
    // "swir1_median",
    // "soil_median",
    // "swir2_median",
    // "gv_amp",
    // "savi_wet",
    // "red_median",
    // "ndsi_median",
    // "swir2_wet",
    // "hallcover_median",
    // "pri_dry",
    // "ndwi_gao_wet",
    // "nir_median",
    // "nir_min",
    // "gvs_median",
    // "evi2_stdDev",
    // "red_min",
    // "ndvi_median",
    // "ndfi_stdDev",
    // "savi_median",
    // "green_min",
    // "gvs_dry",
    // "snow_min",
    // "nir_wet",
    // "red_wet",
    // "wefi_wet",
    // "nir_stdDev",
    // "evi2_median",
    // "soil_amp",
    // "ndwi_gao_amp",
    // "gcvi_wet",
    // "gcvi_median",
    // "savi_stdDev",
    // "wefi_stdDev",
    // "sefi_stdDev",
    // "ndfi_amp",
    // "npv_median",
    // "evi2_amp",
    // "gvs_stdDev",
    // "soil_stdDev",
    // "ndfi_median",
    // "gv_stdDev",
    // "swir1_wet",
    // "ndvi_dry",
    // "ndfi_dry",
    // "evi2_dry",
    // "green_dry",
    // "ndfib_amp",
    // "blue_median",
    // "gv_median",
    // "savi_dry",
    // "ndfib_median",
    // "textG_median",
    // "fns_dry",
    // "nuaci_median",
    // "swir1_min",
    // "ndwi_gao_dry",
    // "ndvi_amp",
    // "red_dry",
    // "sefi_median",
    // "gvs_wet",
    // "green_median",
    // "swir2_dry",
    // "ndsi_min",
    // "sefi_dry",
    // "blue_median",
  ],
  // useHands: false,
  // cicle: 'ciclo-2',
  input_samples: 1,
  out_clasific: 1,
  tileScale: 16,

  // EXTRA STABLE SAMPLES: FeatureCollection imported in the Code Editor.
  // No properties required on features — class and point count are defined
  // in 'classes' and 'points' below (parallel arrays to 'polygons').
  additionalSamples: {
    polygons: [Muestra25],
    classes: [25],
    points: [1000]
  },

  // NON-STABLE SAMPLES: FeatureCollection imported in the Code Editor.
  // Each feature must have: 't0' (start year), 't1' (end year), 'reference' (class ID).
  // Reference: Muestra24_1985_1990, Muestra27_1985_1990, Muestra27_1985
  additionalSamplesNoStable: {
    polygons: [
      Muestra3_2023_2024,
      Muestra33_2023,
      Muestra25_1996,
    ],
  }, // All pixels intersecting the mosaic are used — no sampling applied

  yearsPreview: [ // Years to render in the map panel
    //1985, 1986, 1987, 1988, 1989, 1990, 1991, 1992, 1993, 1994, 1995, 1996, 1997, 1998, 1999,
    //2000, 2001, 2002, 2003, 2004, 2005, 2006, 2007, 2008, 2009, 2010, 2011, 2012, 2013, 2014,
    2015, 2016, 2017, 2018, 2019, 2020, 2021,
    //2022,
    2023, 2024, 2025
  ],

  years: [ // Years to process and export; remove years with no mosaic coverage for this region
    // 1985, 1986, 1987, 1988, 1989, 1990, 1991, 1992, 1993, 1994, 1995,
    // 1996, 1997, 1998, 1999, 2000, 2001, 2002, 2003, 2004, 2005, 2006,
    // 2007, 2008, 2009, 2010, 2011, 2012, 2013, 2014, 2015, 2016, 2017,
    2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025
  ],

  driveFolder: 'RF-CLASSIFICATION',
  canopy_height: {
    viewCanopy_height: true,
    canopy_height_thr: 9, // Threshold (meters) using Global Canopy Height 2020 — classes 3 and 6
  },
  showstats: false,
  exports: {
    importance_variable: true,
    classification_drive: false
  }
};

// ==============================================================================
// 2. IMPORTS & ASSETS
// ==============================================================================

var basePath = 'projects/ee-mapbiomasdeveloper/assets/';

var leyendaPanel = require('users/mapbiomas_caribe/public_repo_mbcolombia:mbcolombia-col3/modules/leyendaC3');
var palettes = require('users/mapbiomas_caribe/public_repo_mbcolombia:mbcolombia-col3/modules/Palettes.js');
var mapbiomasPalette = palettes.get('ColombiaCol3');

// Topographical and auxiliary layers
var hand30_100 = ee.ImageCollection("users/gena/global-hand/hand-100");
var hand30_1000 = ee.Image("users/gena/GlobalHAND/30m/hand-1000");
var hand90_1000 = ee.Image("users/gena/GlobalHAND/90m-global/hand-1000");
var hand30_5000 = ee.Image("users/gena/GlobalHAND/30m/hand-5000");
var swbd = ee.Image("MODIS/MOD44W/MOD44W_005_2000_02_24");
var altitude = ee.Image("JAXA/ALOS/AW3D30_V1_1");
var srtm = ee.Image("USGS/SRTMGL1_003");
var raster = ee.Image(basePath + 'PUBLIC_ASSETS/AUXILIARY_DATA/RASTERS/col-clasificacion-regiones-6');

// ==============================================================================
// 3. INITIALIZATION & DATA PREPARATION
// ==============================================================================

var region = ee.FeatureCollection(basePath + 'PUBLIC_ASSETS/AUXILIARY_DATA/VECTORS/clasificacion-regiones-3-buffer-250m')
  .filter(ee.Filter.eq('id_regionC', param.regionId));

var regionMask = region
  .map(function(item) { return item.set('version', 1); })
  .reduceToImage(['version'], ee.Reducer.first());

var geom = ee.FeatureCollection(region.geometry().bounds())
  .map(function(item) { return item.set('version', 1); })
  .reduceToImage(['version'], ee.Reducer.first());

Map.addLayer(region, {}, 'Classification Region');

// Local aliases
var country = param.country;
var regionId = param.regionId;
var variables = param.variables;
// var useHands = param.useHands;
var nBands = variables.length;
// var cicle = param.cicle;
var trees = param.trees;
var additionalSamples = param.additionalSamples;
var yearsPreview = param.yearsPreview;
var driveFolder = param.driveFolder;
var years = param.years;
var vSamples = param.input_samples;
var vOutClas = param.out_clasific;

// Training samples
var samplesPath = basePath + 'LULC/COLLECTION3/MUESTRAS/STABLE_POINTS/';
var trainingSamples = ee.FeatureCollection(
  samplesPath + 'samples-COLOMBIA-' + param.regionId + '-' +
  param.samples_start_end[0] + '-' + param.samples_start_end[1] + '-p03-' + vSamples
);

// Output initialization
var variablesImportance = ee.FeatureCollection([]);
var classified = ee.Image(0);

// Topographic variables
altitude = altitude.select('AVE').updateMask(regionMask).rename('altitude');
var slppost = ee.Image('projects/mapbiomas-raisg/MOSAICOS/slppost2_30_v2').updateMask(regionMask).rename('slppost');
var slope = ee.Terrain.slope(altitude).int8().rename('slope');
var thresholds = [0, 1, 2, 5, 10];

// HAND water probability layers
hand30_100 = ee.ImageCollection(hand30_100).mosaic().focal_mean(0.1);
swbd = swbd.select('water_mask');
var swbdMask = swbd.unmask().not().focal_median(1);

var HANDm = ee.List([]);
thresholds.map(function(th) {
  var water = hand30_100.lte(th)
    .focal_max(1)
    .focal_mode(2, 'circle', 'pixels', 5).mask(swbdMask);
  HANDm = HANDm.add(water.mask(water).set('hand', 'water_HAND_<_' + th + 'm'));
});

var HAND_water = ee.ImageCollection(HANDm);

hand30_100  = hand30_100.rename('hand30_100');
hand30_1000 = hand30_1000.rename('hand30_1000');
hand30_5000 = hand30_5000.rename('hand30_5000');
hand90_1000 = hand90_1000.rename('hand90_1000');
HAND_water  = HAND_water.toBands().rename([
  'water_HAND_0m', 'water_HAND_1m', 'water_HAND_2m',
  'water_HAND_5m', 'water_HAND_10m'
]);

HAND_water = ee.ImageCollection([ee.Image(0), ee.Image(0), ee.Image(0), ee.Image(0), ee.Image(0)])
  .toBands()
  .rename(['water_HAND_0m', 'water_HAND_1m', 'water_HAND_2m', 'water_HAND_5m', 'water_HAND_10m'])
  .where(HAND_water.gte(0), HAND_water);

var hands = hand30_100
  .addBands(hand30_1000).addBands(hand30_5000)
  .addBands(hand90_1000).addBands(HAND_water)
  .updateMask(regionMask);

var shademask2 = ee.Image("projects/mapbiomas-raisg/MOSAICOS/shademask2_v2").rename('shademask2');

// Load mosaics
var mosaics = getMosaic(region);

// ==============================================================================
// 4. CLASSIFICATION LOOP
// ==============================================================================

var regionsNoStableSample = ee.FeatureCollection(param.additionalSamplesNoStable.polygons).flatten();
var yearst0 = regionsNoStableSample.aggregate_min('t0').getInfo();
var yearst1 = regionsNoStableSample.aggregate_max('t1').getInfo();

var insidePolygons = ee.FeatureCollection(additionalSamples.polygons)
  .flatten()
  .reduceToImage(['id'], ee.Reducer.first());

var outsidePolygons = insidePolygons.mask().eq(0).selfMask();
outsidePolygons = geom.updateMask(outsidePolygons);

var outsideVector = outsidePolygons.reduceToVectors({
  reducer: ee.Reducer.countEvery(),
  geometry: region.geometry().bounds(),
  scale: 30,
  maxPixels: 1e13
});

years.forEach(function(year) {

  var yearMosaic = mosaics.filter(ee.Filter.eq('year', year)).median();
  var yearMosaicAllBand = yearMosaic;

  if (variables.length > 0) yearMosaic = yearMosaic.select(variables);

  var bands = yearMosaic.bandNames();
  var contained = bands.containsAll(ee.List(variables));

  var yearSamples = trainingSamples.filter(ee.Filter.eq('year', year));

  if (additionalSamples.polygons.length > 0) {
    var newSamples = resampleCover(yearMosaic, additionalSamples);
    yearSamples = yearSamples.filterBounds(outsideVector).merge(newSamples);
  }

  var nClasSample = ee.List(
    ee.Algorithms.If(
      contained,
      yearSamples.reduceColumns(ee.Reducer.toList(), ['reference']).get('list'),
      null
    )
  );
  nClasSample = nClasSample.reduce(ee.Reducer.countDistinct());

  if (param.additionalSamplesNoStable.polygons.length > 0 & year >= yearst0 & year <= yearst1) {
    var PolygonsYear = regionsNoStableSample
      .filterBounds(region)
      .filter(ee.Filter.and(ee.Filter.lte('t0', year), ee.Filter.gte('t1', year)));

    var newNoStableSamples = yearMosaic.sampleRegions(PolygonsYear, ['reference'], 50, null, 4, true);
    yearSamples = newNoStableSamples.merge(yearSamples);
  }

  var yearTrainingSamples = yearSamples.randomColumn('random', 2);
  var training = yearTrainingSamples.filter(ee.Filter.lt('random', 0.70));
  var testing = yearTrainingSamples.filter(ee.Filter.gte('random', 0.70));

  var classifier = ee.Classifier.smileRandomForest({
    numberOfTrees: trees,
    variablesPerSplit: 1
  });

  classifier = ee.Classifier(
    ee.Algorithms.If(
      contained,
      ee.Algorithms.If(
        ee.Algorithms.IsEqual(nClasSample, 1),
        null,
        classifier.train(training, 'reference', bands)
      ),
      null
    )
  );

  var explainer = ee.Dictionary(
    ee.Algorithms.If(
      contained,
      ee.Algorithms.If(
        ee.Algorithms.IsEqual(nClasSample, 1),
        null,
        classifier.explain()
      ),
      null
    )
  );

  var importances = ee.Feature(
    ee.Algorithms.If(
      contained,
      ee.Algorithms.If(
        ee.Algorithms.IsEqual(nClasSample, 1),
        null,
        ee.Feature(null, ee.Dictionary(explainer.get('importance')))
          .set('_trees', explainer.get('numberOfTrees'))
          .set('_oobError', explainer.get('outOfBagErrorEstimate'))
          .set('_year', year)
      ),
      null
    )
  );

  variablesImportance = variablesImportance.merge(ee.FeatureCollection([importances]));

  if (param.showstats) {
    var dicimp = importances.toDictionary().remove(['_oobError', '_trees', '_year']).getInfo();
    var dictv = [[{label: 'Bandas', role: 'domain', type: 'string'}, {label: 'Importancia', role: 'data', type: 'number'}]];
    for (var key in dicimp) { dictv.push([key, dicimp[key]]); }

    var chart = ui.Chart(dictv).setChartType('ColumnChart').setOptions({
      title: 'Importancia año ' + year,
      legend: {position: 'none'},
      hAxis: {title: 'Banda', titleTextStyle: {italic: false, bold: true}},
      vAxis: {title: 'Importancia', titleTextStyle: {italic: false, bold: true}},
      colors: ['1d6b99']
    });
    print(chart);

    var ltf = ee.List(yearTrainingSamples.aggregate_array('reference')).distinct().sort();
    var dcft = {};
    for (var i = 0; i < ltf.size().getInfo(); i++) {
      dcft[ltf.get(i).getInfo()] = yearTrainingSamples.aggregate_array('reference').frequency(ltf.get(i).getInfo());
    }
    print("Puntos entrenados por clase " + year, dcft);
    print("Puntos de entrenamiento año " + year, training.size().getInfo());
    print("Puntos de validacion año " + year, testing.size().getInfo());

    var numTrees = ee.List.sequence(5, 100, 5);
    var accuracies = numTrees.map(function(t) {
      var classifierc = ee.Classifier.smileRandomForest(t).train({
        features: training,
        classProperty: 'reference',
        inputProperties: bands
      });
      return training.classify(classifierc).errorMatrix('reference', 'classification').accuracy();
    });
    print(ui.Chart.array.values({
      array: ee.Array(accuracies),
      axis: 0,
      xLabels: numTrees
    }).setOptions({
      hAxis: {title: 'Numero de arboles'},
      vAxis: {title: 'Exactitud'},
      title: 'Exactitud por número de árboles ' + year
    }));

    var validation_random = testing.classify(classifier);
    var errorMatrix_random = validation_random.errorMatrix('reference', 'classification');
    print('Valor de Consumidor ' + year + ": ", errorMatrix_random.consumersAccuracy());
    print('Valor de Productor ' + year + ": ", errorMatrix_random.producersAccuracy());
    print('Coeficiente Kappa ' + year + ": ", errorMatrix_random.kappa());
  }

  var img = yearMosaic.classify(classifier)
    .select(['classification'], ['classification_' + year]);

  var maskBand = ee.Image(27).rename('classification_' + year);

  classified = ee.Image(
    ee.Algorithms.If(
      contained,
      ee.Algorithms.If(
        ee.Algorithms.IsEqual(nClasSample, 1),
        classified.addBands(maskBand),
        classified.addBands(img)
      ),
      classified.addBands(maskBand)
    )
  ).unmask(27).updateMask(regionMask).toByte();

  if (yearsPreview.indexOf(year) > -1) {
    Map.addLayer(yearMosaicAllBand.updateMask(regionMask), {bands: ['swir1_median', 'nir_median', 'red_median'], gain: [0.08, 0.06, 0.2]}, 'MosaicGreen ' + year, false);
    Map.addLayer(yearMosaicAllBand.updateMask(regionMask), {bands: ['nir_median', 'swir1_median', 'red_median'], gain: [0.06, 0.08, 0.2]}, 'MosaicRed ' + year, false);
    Map.addLayer(yearMosaicAllBand.updateMask(regionMask), {bands: ['swir2_median', 'swir1_median', 'red_median'], gain: [0.1, 0.06, 0.1]}, 'MosaicBeta ' + year, false);
    Map.addLayer(img.select('classification_' + year).updateMask(regionMask), {min: 0, max: mapbiomasPalette.length - 1, palette: mapbiomasPalette}, 'Clasificación ' + year, false);
  }

  return classified;
});

classified = classified.slice(1).toInt8().set({
  code_region: regionId,
  pais: country,
  version: vOutClas,
  RFtrees: trees,
  samples_version: vSamples,
  descripcion: 'clasificacion-v1',
  paso: 'P04'
});

// ==============================================================================
// 5. EXPORT
// ==============================================================================

var filename = country + '-' + regionId + '-' + vOutClas;
var imageId = basePath + 'LULC/COLLECTION3/clasificacion/' + filename;
print('filename', filename);
print('imageId', imageId);

Export.image.toAsset({
  image: classified,
  description: filename,
  assetId: imageId,
  scale: 30,
  pyramidingPolicy: {'.default': 'mode'},
  maxPixels: 1e13,
  region: region.geometry().bounds()
});

if (param.exports.classification_drive) {
  Export.image.toDrive({
    image: classified,
    description: filename + '-DRIVE',
    folder: driveFolder,
    scale: 30,
    maxPixels: 1e13,
    region: region.geometry().bounds()
  });
}

if (param.exports.importance_variable) {
  Export.table.toDrive({
    collection: variablesImportance,
    description: 'IMPORTANCE-TABLE-' + filename,
    folder: driveFolder,
    fileFormat: 'CSV',
  });
}

// ==============================================================================
// HELPER FUNCTIONS
// ==============================================================================

/**
 * Retrieves and merges image mosaics clipped to the region, with altitude band added.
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

  var region_mosaics = ee.FeatureCollection(basePath + 'PUBLIC_ASSETS/AUXILIARY_DATA/VECTORS/regiones-mosaicos-2024-buffer-250');

  return mergedMosaics
    .filterBounds(regionObj)
    .map(function(img) {
      return img
        .clip(region_mosaics.filter(ee.Filter.eq('id_region', img.get('region_code'))))
        .clip(regionObj)
        .addBands([altitude]);
    });
}

/**
 * Generates additional random samples from specified user polygons.
 */
function resampleCover(mosaic, additionalSamples) {
  var polygons = additionalSamples.polygons,
      classIds = additionalSamples.classes,
      points = additionalSamples.points,
      newSamples = [];

  polygons.forEach(function(polygon, i) {
    var newSample = mosaic.sample({
      numPixels: points[i],
      region: polygon,
      scale: 30,
      projection: "EPSG:4326",
      seed: 1,
      geometries: true,
      tileScale: param.tileScale,
    }).map(function(item) {
      return item.set("reference", classIds[i]);
    });
    newSamples.push(newSample);
  });

  return ee.FeatureCollection(newSamples).flatten();
}

// ==============================================================================
// AUXILIARY / REFERENCE LAYERS
// ==============================================================================

var BosqueSeco = ee.FeatureCollection(basePath + "PUBLIC_ASSETS/AUXILIARY_DATA/VECTORS/BST");
// Map.addLayer(BosqueSeco.style({ color: 'red', fillColor: '00000000'}), {}, 'Bosque Seco', false);

var dataset = ee.Image("UMD/hansen/global_forest_change_2023_v1_11");
for (var i = 01; i <= 23; i++) {
  // Map.addLayer(dataset.select('lossyear').eq(i).selfMask().clip(region), {min: 0, max: 1, palette: ['#ff4d4d']}, 'DefHansen ' + i, false);
}

// Map.addLayer(ee.FeatureCollection('users/mapbiomas_andessur/Insumos/BST').style({ color: 'red', fillColor: '00000000'}),{},'Bosque Seco', false);
// Map.addLayer(ee.Image(basePath + "PUBLIC_ASSETS/AUXILIARY_DATA/RASTERS/IDEAM2021").clip(region),{min: 0, max: 3, palette: ['369163','1f8b4a','ffeeaf','ffeeaf']},'BnB IDEAM21',false);
// Map.addLayer(ee.FeatureCollection(basePath + 'PUBLIC_ASSETS/AUXILIARY_DATA/VECTORS/PlantacionesForestales2020'), {color:'lightgreen',fillColor: '77942E'} , "Plantaciones",false);
// Map.addLayer(ee.FeatureCollection(basePath + "PUBLIC_ASSETS/AUXILIARY_DATA/VECTORS/PalmaAceiteColombia2018"), {color: 'blue'},'Palma_Aceite',false);
// Map.addLayer(ee.FeatureCollection(basePath + "PUBLIC_ASSETS/AUXILIARY_DATA/VECTORS/Grillas_1k_coca_2021"), {color:'orange',fillColor: '77942E'} , "Coca_2021",false);
// Map.addLayer(ee.FeatureCollection(basePath +  "PUBLIC_ASSETS/AUXILIARY_DATA/VECTORS/paramos_col").style({ color: 'cyan', fillColor: '00000000'}),{},'Paramos', false);
