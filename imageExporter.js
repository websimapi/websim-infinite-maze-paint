// imageExporter.js - Functions to generate and download images of the maze

import {
    MAZE_CELL_SIZE, DRAWING_RESOLUTION,
    PALETTE, DEFAULT_FLOOR_INDEX, DEFAULT_WALL_INDEX
} from 'config';

// --- Helper Functions ---

/**
 * Triggers a browser download for a given data URL and filename.
 * @param {string} dataUrl - The data URL of the image (e.g., from canvas.toDataURL()).
 * @param {string} filename - The desired filename for the download.
 */
function triggerDownload(dataUrl, filename) {
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = filename;
    document.body.appendChild(link); // Required for Firefox
    link.click();
    document.body.removeChild(link);
}

/**
 * Creates a pattern for unclaimed squares (similar to renderer).
 * @param {CanvasRenderingContext2D} ctx - A context to create the pattern on.
 * @returns {CanvasPattern | string} The fill style for unclaimed areas.
 */
function createUnclaimedPatternForExport(ctx) {
    const patternCanvas = document.createElement('canvas');
    const patternCtx = patternCanvas.getContext('2d');
    const size = 10; // Pattern tile size
    patternCanvas.width = size;
    patternCanvas.height = size;

    // Base color (default wall color)
    patternCtx.fillStyle = PALETTE[DEFAULT_WALL_INDEX]?.color || '#000000';
    patternCtx.fillRect(0, 0, size, size);

    // Diagonal lines
    patternCtx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    patternCtx.lineWidth = 0.5;
    const step = 2;
    for (let i = -size; i < size * 2; i += step) {
        patternCtx.beginPath();
        patternCtx.moveTo(i, 0);
        patternCtx.lineTo(i + size, size);
        patternCtx.stroke();
    }

    return ctx.createPattern(patternCanvas, 'repeat');
}

// --- Export Functions ---

/**
 * Generates and downloads an image of a specific maze square.
 * Uses current drawing data if the player is actively editing that square.
 * @param {object} room - The Websim room object.
 * @param {number} mazeX - The X coordinate of the maze square.
 * @param {number} mazeY - The Y coordinate of the maze square.
 * @param {object|null} currentDrawing - Info about the square currently being drawn {x, y, data}, or null.
 */
export async function exportCurrentSquareImage(room, mazeX, mazeY, currentDrawing) {
    const mazeKey = `${mazeX},${mazeY}`;
    console.log(`Exporting image for square: ${mazeKey}`);

    const offscreenCanvas = document.createElement('canvas');
    offscreenCanvas.width = DRAWING_RESOLUTION;
    offscreenCanvas.height = DRAWING_RESOLUTION;
    const ctx = offscreenCanvas.getContext('2d', { alpha: false }); // No transparency needed
    if (!ctx) {
        throw new Error("Could not create offscreen canvas context");
    }

    // Determine the data to draw
    let squareData = null;
    if (currentDrawing && currentDrawing.x === mazeX && currentDrawing.y === mazeY && currentDrawing.data) {
        squareData = currentDrawing.data; // Use in-progress drawing data
        console.log("Using current drawing data for export.");
    } else {
        const mazeState = room.roomState?.maze || {};
        squareData = mazeState[mazeKey]?.data; // Use saved maze data
    }

    if (squareData) {
        // Draw the pixels from the square data
        for (let y = 0; y < DRAWING_RESOLUTION; y++) {
            if (!squareData[y]) continue;
            for (let x = 0; x < DRAWING_RESOLUTION; x++) {
                if (squareData[y][x] === undefined) continue;

                let colorIndex = squareData[y][x] ?? DEFAULT_FLOOR_INDEX;
                if (colorIndex < 0 || colorIndex >= PALETTE.length) {
                    colorIndex = DEFAULT_FLOOR_INDEX;
                }
                const paletteEntry = PALETTE[colorIndex];
                ctx.fillStyle = paletteEntry ? paletteEntry.color : PALETTE[DEFAULT_FLOOR_INDEX].color;
                ctx.fillRect(x, y, 1, 1); // Draw single pixel
            }
        }
    } else {
        // Square doesn't exist or has no data, fill with default wall color
        console.log("Square data not found, filling with default wall color.");
        ctx.fillStyle = PALETTE[DEFAULT_WALL_INDEX]?.color || '#000000';
        ctx.fillRect(0, 0, DRAWING_RESOLUTION, DRAWING_RESOLUTION);
    }

    // Generate data URL and trigger download
    const dataUrl = offscreenCanvas.toDataURL('image/png');
    const filename = `maze_square_${mazeX}_${mazeY}.png`;
    triggerDownload(dataUrl, filename);
    console.log(`Image for square ${mazeKey} ready for download.`);
}

/**
 * Generates and downloads an image of the entire discovered maze map.
 * @param {object} room - The Websim room object.
 */
export async function exportWholeMapImage(room) {
    console.log("Starting whole map image export...");
    const mazeState = room.roomState?.maze || {};
    const mazeKeys = Object.keys(mazeState).filter(key => mazeState[key]?.data); // Only keys with data

    if (mazeKeys.length === 0) {
        alert("The maze is empty, nothing to save!");
        return;
    }

    // 1. Determine Bounds
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    mazeKeys.forEach(key => {
        const [x, y] = key.split(',').map(Number);
        if (!isNaN(x) && !isNaN(y)) {
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
            minY = Math.min(minY, y);
            maxY = Math.max(maxY, y);
        }
    });

    // 2. Calculate Canvas Size
    const numSquaresX = maxX - minX + 1;
    const numSquaresY = maxY - minY + 1;
    const canvasWidth = numSquaresX * DRAWING_RESOLUTION;
    const canvasHeight = numSquaresY * DRAWING_RESOLUTION;

    // Simple limit to prevent excessively large images
    const MAX_DIMENSION = 16384; // Common browser limit, may vary
    if (canvasWidth > MAX_DIMENSION || canvasHeight > MAX_DIMENSION) {
         throw new Error(`Map too large (${canvasWidth}x${canvasHeight}). Maximum dimension allowed is ${MAX_DIMENSION}px.`);
        // TODO: Offer scaling option in the future?
    }
     console.log(`Map bounds: (${minX},${minY}) to (${maxX},${maxY}). Image size: ${canvasWidth}x${canvasHeight}`);

    // 3. Create Offscreen Canvas
    const offscreenCanvas = document.createElement('canvas');
    offscreenCanvas.width = canvasWidth;
    offscreenCanvas.height = canvasHeight;
    const ctx = offscreenCanvas.getContext('2d', { alpha: false }); // No transparency
     if (!ctx) {
        throw new Error("Could not create offscreen canvas context for whole map");
    }


    // 4. Draw Background / Unclaimed Areas
    const unclaimedPattern = createUnclaimedPatternForExport(ctx);
    ctx.fillStyle = unclaimedPattern;
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    console.log("Filled background pattern.");

    // 5. Draw Each Claimed Square
    for (let currentY = minY; currentY <= maxY; currentY++) {
        for (let currentX = minX; currentX <= maxX; currentX++) {
            const mazeKey = `${currentX},${currentY}`;
            const squareData = mazeState[mazeKey]?.data;

            if (squareData) {
                // Calculate the top-left corner position for this square on the large canvas
                const destX = (currentX - minX) * DRAWING_RESOLUTION;
                const destY = (currentY - minY) * DRAWING_RESOLUTION;

                // Draw the pixels for this square
                for (let y = 0; y < DRAWING_RESOLUTION; y++) {
                    if (!squareData[y]) continue;
                    for (let x = 0; x < DRAWING_RESOLUTION; x++) {
                        if (squareData[y][x] === undefined) continue;

                        let colorIndex = squareData[y][x] ?? DEFAULT_FLOOR_INDEX;
                        if (colorIndex < 0 || colorIndex >= PALETTE.length) {
                            colorIndex = DEFAULT_FLOOR_INDEX;
                        }
                        const paletteEntry = PALETTE[colorIndex];
                        ctx.fillStyle = paletteEntry ? paletteEntry.color : PALETTE[DEFAULT_FLOOR_INDEX].color;
                        ctx.fillRect(destX + x, destY + y, 1, 1); // Draw single pixel
                    }
                }
                 // if ((currentX + currentY) % 10 === 0) console.log(`Drew square ${mazeKey}`); // Progress logging
            }
            // else: Unclaimed square - already filled by the background pattern
        }
    }
    console.log("Finished drawing all squares.");

    // 6. Generate data URL and trigger download
    // Using PNG is generally better for this type of graphic
    const dataUrl = offscreenCanvas.toDataURL('image/png');
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `maze_map_${timestamp}.png`;
    triggerDownload(dataUrl, filename);
    console.log("Whole map image ready for download.");
}