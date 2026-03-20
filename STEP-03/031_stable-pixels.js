/**
 * ==============================================================================
 * MAPBIOMAS COLOMBIA - COLLECTION 3
 * STEP 03-1: CALCULATION OF STABLE PIXELS AND EXCLUSION AREAS
 * ==============================================================================
 * @version       1.0
 * @update        December 2024
 * @attribution   MapBiomas Colombia (GAIA AMAZON FUNDATION)
 * @description   Generates stable pixel masks from time-series land use/land
 *                cover (LULC) classifications. These masks are used for training
 *                sample extraction in subsequent steps. The script applies class
 *                remapping, temporal gap-filling, spatial exclusions, and canopy
 *                height refinements to ensure sample purity.
 * @inputs        - Base Classification Image (e.g., Col 2 integration)
 *                - Region and Mosaic Vector FeatureCollections
 *                - ETH Global Canopy Height (10m)
 *                - Manual exclusion polygons (via Code Editor imports)
 * @geom_struct   MANUAL EXCLUSION POLYGONS:
 *                Must be imported as a FeatureCollection. Each feature within
 *                the collection must contain two string properties for remapping:
 *                - 'original': Comma-separated class IDs to replace (e.g., '21,25,33')
 *                - 'new': Comma-separated target class IDs (e.g., '27,27,27')
 * @outputs       - Earth Engine Asset: A single-band image representing stable
 *                pixels per region (saved to the 'muestras-estables' folder).
 * ==============================================================================
 */

// ==============================================================================
// 1. USER PARAMETERS
// ==============================================================================

var param = {
  regionId: 30434,
  yearsPreview: [1985, 2023],
  remap: {
    from: [3, 4, 5, 6, 9, 11, 12, 13, 14, 15, 18, 19, 20, 21, 22, 23, 24, 25, 26, 29, 30, 31, 32, 33, 34, 35, 49, 50, 68],
    to:   [3, 3, 3, 3, 9, 3,  12, 13, 21, 21, 21, 21, 21, 21, 25, 25, 25, 25, 25, 29, 25, 31, 32, 33, 34, 35, 49, 50, 68]
  },
  exclusion: {
    years: [],
    classes: [13],
    polygons: [de_21_25_33_a_27], // Assumes geometry drawn in the Code Editor imports
    shape: ''
  },
  canopy_height: {
    useCanopy_height: true,
    canopy_height_thrClass3: 20 // Mask threshold (meters) for Class 3 (Forest) using 2020 data
  },
  driveFolder: 'ESTABLES-GENERAL-',
  ciclo: 'ciclo-1'
};

// ==============================================================================
// 2. IMPORTS & ASSETS
// ==============================================================================

var leyendaPanel = require('users/mapbiomas_caribe/public_repo_mbcolombia:mbcolombia-col3/modules/leyendaC3');
var palettes = require('users/mapbiomas_caribe/public_repo_mbcolombia:mbcolombia-col3/modules/Palettes.js');
var basePath = 'projects/ee-mapbiomasdeveloper/assets/'
var assets = {
  basePath: basePath + 'LULC/COLLECTION3/MUESTRAS/MUESTRAS_ESTABLES',
  regions:  basePath + 'PUBLIC_ASSETS/AUXILIARY_DATA/VECTORS/clasificacion-regiones-3-buffer-250m',
  clasificacionBase: 'projects/mapbiomas-public/assets/colombia/collection2/mapbiomas_colombia_collection2_integration_v1',
  canopy_height: 'users/nlang/ETH_GlobalCanopyHeight_2020_10m_v1',
  regionesMosaicos: basePath + 'PUBLIC_ASSETS/AUXILIARY_DATA/VECTORS/regiones-mosaicos-2024'
};

// ==============================================================================
// 3. INITIALIZATION & MASKING
// ==============================================================================

var versionOutput = param.ciclo.slice(-1);

var regionId = param.regionId;
var region = getRegion(assets.regions, regionId);
var regionMask = region.rasterMask;

var country = region.vector.first().get('pais').getInfo().toUpperCase();
country = country.replace('Ú', 'U').replace(' ', '_');
var countryRegion = country + '-' + regionId;

var shapePath = assets.basePath + country + '/';
var fullRegionMask = excludeAreas(regionMask, shapePath, param.exclusion.shape);

// ==============================================================================
// 4. IMAGE PROCESSING (Classification, Remap, Gap Fill)
// ==============================================================================

var image = ee.Image(assets.clasificacionBase).updateMask(fullRegionMask);

image = selectBands(image, param.exclusion.years);
image = remapBands(image, param.remap.from, param.remap.to);
image = applyGapFill(image);

// ==============================================================================
// 5. STABLE PIXELS EXTRACTION & REFINEMENT
// ==============================================================================

var validClasses = ee.List.sequence(1, 68).removeAll(param.exclusion.classes).getInfo();

var stablePixels = getStablePixels(image, validClasses);

if (param.canopy_height.useCanopy_height) {
  var canopyHeightImg = ee.Image(assets.canopy_height);
  var isLowCanopy = canopyHeightImg.lte(param.canopy_height.canopy_height_thrClass3);

  stablePixels = stablePixels
    .where(stablePixels.eq(3).and(isLowCanopy.eq(1)), 0)
    .selfMask();
}

stablePixels = remapWithPolygons(stablePixels, param.exclusion.polygons);

var props = {
  code_region: param.regionId,
  pais: country,
  version: versionOutput.toString(),
  paso: 'P03'
};
stablePixels = stablePixels.set(props);

// ==============================================================================
// 6. VISUALIZATION
// ==============================================================================

var mapbiomasPalette = palettes.get('ColombiaCol3');
var vizParams = { min: 0, max: mapbiomasPalette.length - 1, palette: mapbiomasPalette, format: 'png' };

var mosaics = getMosaic(region.vector);

param.yearsPreview.forEach(function(year) {
  var classYear = image.select('classification_' + year);
  var yearMosaic = mosaics.filter(ee.Filter.eq('year', year));

  Map.addLayer(yearMosaic, { bands: ['nir_median', 'swir1_median', 'red_median'], gain: [0.06, 0.08, 0.2] }, 'MosaicRed ' + year, false);
  Map.addLayer(yearMosaic, { bands: ['swir1_median', 'nir_median', 'red_median'], gain: [0.08, 0.06, 0.2] }, 'MOSAICO ' + year, false);
  Map.addLayer(classYear, vizParams, 'Classification ' + year, false);
});

if (param.canopy_height.useCanopy_height) {
  Map.addLayer(
    canopyHeightImg.updateMask(regionMask),
    { min: 1, max: 35, palette: ["ff0000","ff9e0f","fcff0c","4fff13","08cc16"] },
    'Canopy Height',
    true
  );
}

Map.addLayer(stablePixels, vizParams, 'Stable Pixels');

// ==============================================================================
// 7. EXPORT
// ==============================================================================

var imageName = 'ME-' + countryRegion + '-' + versionOutput;
var assetId = assets.basePath + '/muestras-estables/' + imageName;

Export.image.toAsset({
  image: stablePixels.toInt8(),
  description: imageName,
  assetId: assetId,
  scale: 30,
  pyramidingPolicy: { '.default': 'mode' },
  maxPixels: 1e13,
  region: region.vector.geometry().bounds()
});

// ==============================================================================
// HELPER FUNCTIONS
// ==============================================================================

/**
 * Retrieves and merges image mosaics filtered by the region of interest.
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

  var regionMosaics = ee.FeatureCollection(assets.regionesMosaicos)

  return mergedMosaics
    .filterBounds(regionObj)
    .map(function(img) {
      return img
        .clip(regionMosaics.filter(ee.Filter.eq('id_region', img.get('region_code'))))
        .clip(regionObj);
    });
}

/**
 * Generates the Region of Interest (ROI) vector and raster mask.
 */
function getRegion(regionPath, regionId) {
  var regionFeature = ee.FeatureCollection(regionPath)
    .filterMetadata("id_regionC", "equals", regionId);

  var setVersion = function(item) { return item.set('version', 1); };
  var regionRasterMask = regionFeature
    .map(setVersion)
    .reduceToImage(['version'], ee.Reducer.first());

  return { vector: regionFeature, rasterMask: regionRasterMask };
}

/**
 * Excludes specific shapes/polygons from the base image.
 */
function excludeAreas(baseImage, shapePath, shapeName) {
  if (shapePath !== '' && shapeName !== '') {
    var exclusionRegions = ee.FeatureCollection(shapePath + shapeName);
    var setVersion = function(item) { return item.set('version', 1); };

    var exclusionMask = exclusionRegions
      .map(setVersion)
      .reduceToImage(['version'], ee.Reducer.first())
      .eq(1);

    return baseImage.where(exclusionMask.eq(1), 0).selfMask();
  }
  return baseImage;
}

/**
 * Selects specific yearly bands from the classification image.
 */
function selectBands(img, years) {
  if (years.length === 0) return img;

  var bandsToRemove = years.map(function(year) {
    return 'classification_' + year;
  });

  var bandsToKeep = img.bandNames().removeAll(bandsToRemove);
  return img.select(bandsToKeep);
}

/**
 * Remaps pixel values for all bands in the image based on provided class arrays.
 */
function remapBands(img, originalClasses, newClasses) {
  var bandNames = img.bandNames().getInfo();
  var collectionList = ee.List([]);

  bandNames.forEach(function(bandName) {
    var remapped = img.select(bandName).remap(originalClasses, newClasses);
    collectionList = collectionList.add(remapped.int8().rename(bandName));
  });

  var collectionRemap = ee.ImageCollection(collectionList);
  var mappedImage = collectionRemap.toBands();

  // Remove automatic index prefixes added by toBands()
  var actualBandNames = mappedImage.bandNames();
  var singleClass = actualBandNames.slice(1).iterate(
    function(bandName, previousBand) {
      bandName = ee.String(bandName);
      var suffix = bandName.split('_').get(2);
      var cleanName = ee.String('classification_').cat(suffix);
      return ee.Image(previousBand).addBands(mappedImage.select(bandName).rename(cleanName));
    },
    ee.Image(mappedImage.select([actualBandNames.get(0)])
      .rename(ee.String('classification_').cat(ee.String(actualBandNames.get(0)).split('_').get(2))))
  );

  return ee.Image(singleClass);
}

/**
 * Applies forward (t0 to tn) and backward (tn to t0) temporal gap-filling.
 */
function applyGapFill(img) {
  var bandNames = img.bandNames();

  // Forward pass (t0 -> tn)
  var imageFilledForward = bandNames.slice(1).iterate(
    function(bandName, previousImage) {
      var currentImg = img.select(ee.String(bandName));
      previousImage = ee.Image(previousImage);
      currentImg = currentImg.unmask(previousImage.select([0]));
      return currentImg.addBands(previousImage);
    },
    ee.Image(img.select([bandNames.get(0)]))
  );
  imageFilledForward = ee.Image(imageFilledForward);

  // Backward pass (tn -> t0)
  var bandNamesReversed = bandNames.reverse();
  var imageFilledBackward = bandNamesReversed.slice(1).iterate(
    function(bandName, previousImage) {
      var currentImg = imageFilledForward.select(ee.String(bandName));
      previousImage = ee.Image(previousImage);
      currentImg = currentImg.unmask(previousImage.select(previousImage.bandNames().length().subtract(1)));
      return previousImage.addBands(currentImg);
    },
    ee.Image(imageFilledForward.select([bandNamesReversed.get(0)]))
  );

  return ee.Image(imageFilledBackward).select(bandNames);
}

/**
 * Extracts pixels that remained the same class throughout the entire time series.
 */
function getStablePixels(img, classes) {
  var bandNames = img.bandNames();
  var stableImages = [];

  classes.forEach(function(classId) {
    var previousBand = img.select([bandNames.get(0)]).eq(classId);

    var singleClassStable = ee.Image(
      bandNames.slice(1).iterate(
        function(bandName, prevBand) {
          return img.select(ee.String(bandName)).eq(classId).multiply(prevBand);
        },
        previousBand
      )
    );

    singleClassStable = singleClassStable
      .updateMask(singleClassStable.eq(1))
      .multiply(classId);

    stableImages.push(singleClassStable);
  });

  var finalStableImage = ee.Image();
  for (var i = 0; i < classes.length; i++) {
    finalStableImage = finalStableImage.blend(stableImages[i]);
  }

  return finalStableImage;
}

/**
 * Remaps areas enclosed by user-drawn polygons using per-feature class mappings.
 */
function remapWithPolygons(stableImg, polygons) {
  if (polygons.length === 0) return stableImg;

  polygons.forEach(function(polygon) {
    var excludedColl = polygon.map(function(layer) {
      var area = stableImg.clip(layer);

      var from = ee.String(layer.get('original')).split(',').map(function(item) {
        return ee.Number.parse(item);
      });
      var to = ee.String(layer.get('new')).split(',').map(function(item) {
        return ee.Number.parse(item);
      });

      return area.remap(from, to);
    });

    var excludedMosaic = ee.ImageCollection(excludedColl).mosaic();
    stableImg = excludedMosaic.unmask(stableImg).rename('reference');
    stableImg = stableImg.mask(stableImg.neq(27));
  });

  return stableImg;
}
