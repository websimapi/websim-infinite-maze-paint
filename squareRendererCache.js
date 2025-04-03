// squareRendererCache.js - Handles caching of pre-rendered maze square canvases

import {
    DRAWING_RESOLUTION,
    PALETTE, DEFAULT_FLOOR_INDEX
} from 'config';

let imageCache = new Map(); // Cache for pre-rendered maze square canvases: { [mazeKey]: { canvas: OffscreenCanvas, sourceDataRef: Array } }
let lastMazeStateRef = null; // Keep track of the maze state object reference

/**
 * Updates the reference to the global maze state for cache pruning.
 * @param {object} mazeState - The current maze state object from room.roomState.maze.
 */
export function updateCacheMazeRef(mazeState) {
    lastMazeStateRef = mazeState;
}

/**
 * Creates or retrieves a pre-rendered canvas image for a maze square.
 * Checks cache validity based on the source data reference.
 * @param {string} mazeKey - The key for the maze square (e.g., "x,y").
 * @param {object} squareInfo - The data object for the square { data: [...], ownerId: ... }.
 * @returns {HTMLCanvasElement | null} A canvas element with the rendered square, or null if data is invalid/missing.
 */
export function getOrCreateSquareImage(mazeKey, squareInfo) {
    const cachedEntry = imageCache.get(mazeKey);

    // Check if cache is valid: entry exists AND the data reference hasn't changed
    if (cachedEntry && squareInfo && cachedEntry.sourceDataRef === squareInfo.data) {
        return cachedEntry.canvas;
    }

    // Cache invalid or missing, or data changed - Regenerate
    if (!squareInfo || !squareInfo.data || !Array.isArray(squareInfo.data)) {
        imageCache.delete(mazeKey); // Remove potentially stale entry
        return null; // No valid data to draw
    }

    // --- Generate new image ---
    const offscreenCanvas = document.createElement('canvas');
    offscreenCanvas.width = DRAWING_RESOLUTION;
    offscreenCanvas.height = DRAWING_RESOLUTION;
    const offCtx = offscreenCanvas.getContext('2d', { alpha: false }); // No transparency needed
    if (!offCtx) {
        console.error(`SquareRendererCache: Failed to create offscreen context for ${mazeKey}`);
        return null;
    }

    const cellData = squareInfo.data;
    let hasDrawnPixels = false;

    // Draw the pixels from the square data
    for (let y = 0; y < DRAWING_RESOLUTION; y++) {
        // Ensure the row exists before accessing it
        if (!cellData[y] || !Array.isArray(cellData[y])) continue;

        for (let x = 0; x < DRAWING_RESOLUTION; x++) {
            // Ensure the cell value exists before using it
            if (cellData[y][x] === undefined || cellData[y][x] === null) continue;

            let colorIndex = cellData[y][x]; // Already checked for undefined/null

            // Validate color index against palette bounds
            if (colorIndex < 0 || colorIndex >= PALETTE.length || !PALETTE[colorIndex]) {
                // Fallback for invalid index within a defined square
                // console.warn(`SquareRendererCache: Invalid color index ${colorIndex} at ${mazeKey}[${x},${y}]. Using default floor.`);
                colorIndex = DEFAULT_FLOOR_INDEX;
            }

            const paletteEntry = PALETTE[colorIndex];
            // Ensure the palette entry itself is valid before accessing color
            if (!paletteEntry) {
                 // console.warn(`SquareRendererCache: Invalid palette entry for index ${colorIndex} at ${mazeKey}[${x},${y}]. Using default floor color.`);
                 offCtx.fillStyle = PALETTE[DEFAULT_FLOOR_INDEX]?.color || '#FFFFFF';
            } else {
                 offCtx.fillStyle = paletteEntry.color;
            }

            offCtx.fillRect(x, y, 1, 1); // Draw single pixel
            hasDrawnPixels = true;
        }
    }

    // If no pixels were valid/drawn but the data array existed, fill with default floor.
    // This covers cases where a square might have been created with malformed data.
    if (!hasDrawnPixels) {
         console.warn(`SquareRendererCache: No valid pixels drawn for square ${mazeKey}, filling with default floor.`);
         offCtx.fillStyle = PALETTE[DEFAULT_FLOOR_INDEX]?.color || '#FFFFFF';
         offCtx.fillRect(0, 0, DRAWING_RESOLUTION, DRAWING_RESOLUTION);
    }


    // Store in cache with a reference to the source data array
    imageCache.set(mazeKey, { canvas: offscreenCanvas, sourceDataRef: squareInfo.data });
    // console.log(`SquareRendererCache: Cached image for square ${mazeKey}`); // DEBUG

    return offscreenCanvas;
}

/**
 * Prunes the image cache if the global maze state object reference has changed.
 * Removes entries for squares no longer present or whose data reference differs.
 * @param {object} currentMazeState - The current maze state object.
 */
export function pruneImageCacheIfNeeded(currentMazeState) {
    // Check if the reference is the same. If so, no need to prune globally.
    // Individual square updates are handled by the check in getOrCreateSquareImage.
    if (currentMazeState === lastMazeStateRef) {
        return;
    }
     // console.log("SquareRendererCache: Maze state object reference changed. Pruning cache..."); // DEBUG

    // Maze state object reference has changed, prune entries for keys not present
    // or whose data reference differs from the new state.
    const currentKeys = new Set(Object.keys(currentMazeState || {}));
    let prunedCount = 0;
    for (const [key, cachedEntry] of imageCache.entries()) {
        const currentSquareInfo = currentMazeState ? currentMazeState[key] : undefined;
        // Remove if:
        // 1. Key no longer exists in currentMazeState
        // 2. Key exists, but squareInfo is missing/invalid
        // 3. Key exists, squareInfo exists, but the data reference is different
        if (!currentKeys.has(key) || !currentSquareInfo || !currentSquareInfo.data || currentSquareInfo.data !== cachedEntry.sourceDataRef) {
            imageCache.delete(key);
            prunedCount++;
        }
    }
    // if (prunedCount > 0) console.log(`SquareRendererCache: Pruned ${prunedCount} stale cache entries.`); // DEBUG

    // Update the reference tracker AFTER pruning
    updateCacheMazeRef(currentMazeState);
}