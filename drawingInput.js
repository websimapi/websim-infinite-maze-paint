// drawingInput.js
import {
    MAZE_CELL_SIZE, DRAWING_RESOLUTION,
    BRUSH_SIZES
} from 'config';
import { getCurrentTransform } from './camera.js';
import { saveUndoState } from './drawing.js';
import { applyFillBucket } from './drawingTools.js';

let canvasRef;
let isDrawing = false;
let lastDrawGridX = null;
let lastDrawGridY = null;
let processingPointerDown = false; // Flag to prevent double execution
let strokeOccurred = false; // Flag to track if any drawing happened during pointer down

// Functions provided by drawing.js
let getDrawingModeFunc;
let getCurrentDrawingSquareFunc;
let getDrawingDataFunc;
let getCurrentDrawingColorIndexFunc;
let getCurrentBrushIndexFunc;
let getCurrentToolFunc; // New function to get the current tool

export function initDrawingInput(
    _canvas,
    _getDrawingMode,
    _getCurrentDrawingSquare,
    _getDrawingData,
    _getCurrentDrawingColorIndex,
    _getCurrentBrushIndex,
    _getCurrentTool // New parameter
) {
    canvasRef = _canvas;
    getDrawingModeFunc = _getDrawingMode;
    getCurrentDrawingSquareFunc = _getCurrentDrawingSquare;
    getDrawingDataFunc = _getDrawingData;
    getCurrentDrawingColorIndexFunc = _getCurrentDrawingColorIndex;
    getCurrentBrushIndexFunc = _getCurrentBrushIndex;
    getCurrentToolFunc = _getCurrentTool; // Store the tool getter function

    // Use pointer events for unified handling if available, otherwise fallback
    if (window.PointerEvent) {
        canvasRef.addEventListener('pointerdown', handlePointerDown);
        // Move/Up listeners added dynamically in handlePointerDown
    } else {
        canvasRef.addEventListener('mousedown', handlePointerDown);
        canvasRef.addEventListener('touchstart', handlePointerDown, { passive: false });
        // Move/Up listeners added dynamically
    }

    console.log("Drawing input initialized with touch/mouse support.");
}

// Calculates drawing grid coordinates from canvas coordinates, accounting for camera transform
function getDrawingGridCoords(canvasX, canvasY) {
    const currentDrawingSquare = getCurrentDrawingSquareFunc();
    if (!currentDrawingSquare) return null;

    const { offsetX, offsetY, zoom } = getCurrentTransform();
    const worldX = (canvasX - offsetX) / zoom;
    const worldY = (canvasY - offsetY) / zoom;

    const drawingSquareWorldOriginX = currentDrawingSquare.x * MAZE_CELL_SIZE;
    const drawingSquareWorldOriginY = currentDrawingSquare.y * MAZE_CELL_SIZE;

    const innerWorldX = worldX - drawingSquareWorldOriginX;
    const innerWorldY = worldY - drawingSquareWorldOriginY;

    const drawGridX = (innerWorldX / MAZE_CELL_SIZE) * DRAWING_RESOLUTION;
    const drawGridY = (innerWorldY / MAZE_CELL_SIZE) * DRAWING_RESOLUTION;

    return { drawGridX: drawGridX, drawGridY: drawGridY };
}

// Applies the brush to the drawing data
// Returns true if any pixels were changed, false otherwise
function applyBrush(centerX, centerY) {
    const drawingData = getDrawingDataFunc();
    const currentBrushIndex = getCurrentBrushIndexFunc();
    const currentDrawingColorIndex = getCurrentDrawingColorIndexFunc();
    let changed = false;

    if (!drawingData || currentBrushIndex === undefined || currentDrawingColorIndex === undefined) return false;

    const brushRadius = BRUSH_SIZES[currentBrushIndex];
    const brushRadiusSq = brushRadius * brushRadius;

    // Special case for 0.5 pixel brush (smallest brush) to avoid gaps
    if (brushRadius === 0.5) {
        // Just color the exact pixel, no radius calculation
        const pixelX = Math.floor(centerX);
        const pixelY = Math.floor(centerY);

        // Ensure the coordinates are valid
        if (pixelY >= 0 && pixelY < DRAWING_RESOLUTION &&
            pixelX >= 0 && pixelX < DRAWING_RESOLUTION) {
            if (drawingData[pixelY][pixelX] !== currentDrawingColorIndex) {
                drawingData[pixelY][pixelX] = currentDrawingColorIndex;
                changed = true;
            }
        }
        return changed;
    }

    // Normal brush logic for larger brushes
    const startX = Math.max(0, Math.floor(centerX - brushRadius));
    const endX = Math.min(DRAWING_RESOLUTION, Math.ceil(centerX + brushRadius));
    const startY = Math.max(0, Math.floor(centerY - brushRadius));
    const endY = Math.min(DRAWING_RESOLUTION, Math.ceil(centerY + brushRadius));

    for (let y = startY; y < endY; y++) {
        for (let x = startX; x < endX; x++) {
            if (!drawingData[y] || x < 0 || x >= DRAWING_RESOLUTION) continue;

            const dx = x - centerX + 0.5;
            const dy = y - centerY + 0.5;
            if (dx * dx + dy * dy <= brushRadiusSq) {
                if (drawingData[y][x] !== currentDrawingColorIndex) {
                    drawingData[y][x] = currentDrawingColorIndex;
                    changed = true; // Mark as changed
                }
            }
        }
    }
    return changed;
}

// Simple Linear Interpolation to draw a line between two points
// Returns true if any pixels were changed, false otherwise
function drawLine(x1, y1, x2, y2) {
    let changed = false;
    const dx = Math.abs(x2 - x1);
    const dy = Math.abs(y2 - y1);
    const currentBrushIndex = getCurrentBrushIndexFunc();
    const brushRadius = BRUSH_SIZES[currentBrushIndex];

    // Special case for 0.5 pixel brush (smallest brush) to avoid gaps
    if (brushRadius === 0.5) {
        // Use Bresenham's line algorithm for pixel-perfect 1px wide lines
        const drawingData = getDrawingDataFunc();
        const currentDrawingColorIndex = getCurrentDrawingColorIndexFunc();

        // Bresenham implementation for perfect 1px lines
        let x = Math.floor(x1);
        let y = Math.floor(y1);
        const x2Floor = Math.floor(x2);
        const y2Floor = Math.floor(y2);

        const absX = Math.abs(x2Floor - x);
        const absY = Math.abs(y2Floor - y);
        const signX = x < x2Floor ? 1 : -1;
        const signY = y < y2Floor ? 1 : -1;

        let err = (absX > absY ? absX : -absY) / 2;

        while (true) {
            // Ensure coordinates are valid before setting
            if (y >= 0 && y < DRAWING_RESOLUTION && x >= 0 && x < DRAWING_RESOLUTION) {
                if (drawingData[y][x] !== currentDrawingColorIndex) {
                    drawingData[y][x] = currentDrawingColorIndex;
                    changed = true;
                }
            }

            if (x === x2Floor && y === y2Floor) break;

            const e2 = err;
            if (e2 > -absX) {
                err -= absY;
                x += signX;
            }
            if (e2 < absY) {
                err += absX;
                y += signY;
            }
        }

        return changed;
    }

    // Regular interpolation for larger brushes
    const steps = Math.max(1, Math.ceil(Math.max(dx, dy)));

    if (steps <= 1 && x1 === x2 && y1 === y2) {
        return applyBrush(x2, y2);
    }

    for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const currentX = x1 + t * (x2 - x1);
        const currentY = y1 + t * (y2 - y1);
        if (applyBrush(currentX, currentY)) {
            changed = true;
        }
    }
    return changed;
}

// Draws at the given *client* coordinates (relative to viewport)
// Incorporates line drawing between events.
// Returns true if drawing occurred, false otherwise.
function drawAtClientCoords(clientX, clientY) {
    const drawingMode = getDrawingModeFunc();
    const drawingData = getDrawingDataFunc();
    let didDraw = false;

    if (!drawingMode || !drawingData) {
        lastDrawGridX = null;
        lastDrawGridY = null;
        return false;
    }

    const rect = canvasRef.getBoundingClientRect();
    const canvasX = clientX - rect.left;
    const canvasY = clientY - rect.top;

    const coords = getDrawingGridCoords(canvasX, canvasY);
    if (coords) {
        const { drawGridX, drawGridY } = coords;
        const currentTool = getCurrentToolFunc(); // Use the getter function

        if (currentTool === 'fill') {
            // Use the fill bucket tool
            if (applyFillBucket(drawingData, drawGridX, drawGridY, getCurrentDrawingColorIndexFunc())) {
                didDraw = true;
            }
            // Reset last drawing coords since fill doesn't use line interpolation
            lastDrawGridX = null;
            lastDrawGridY = null;
        } else {
            // Use the brush tool (default)
            if (lastDrawGridX !== null && lastDrawGridY !== null) {
                if (drawLine(lastDrawGridX, lastDrawGridY, drawGridX, drawGridY)) {
                    didDraw = true;
                }
            } else {
                if (applyBrush(drawGridX, drawGridY)) {
                     didDraw = true;
                }
            }
            lastDrawGridX = drawGridX;
            lastDrawGridY = drawGridY;
        }
    } else {
        lastDrawGridX = null;
        lastDrawGridY = null;
    }
    return didDraw;
}

// --- Unified Event Handlers (Pointer Down/Move/Up) ---

function handlePointerDown(event) {
    // Prevent processing if already handling a pointer down event or not in drawing mode
    if (processingPointerDown || !getDrawingModeFunc()) return;
    // Ignore right-clicks or multi-touch
    if ((event.pointerType === 'mouse' && event.button !== 0) || (event.pointerType === 'touch' && !event.isPrimary)) return;
    // Ignore if pointer locked
    if (document.pointerLockElement === canvasRef) return;

    processingPointerDown = true; // Set the flag
    event.preventDefault();

    isDrawing = true;
    strokeOccurred = false; // Reset stroke flag for this new interaction
    lastDrawGridX = null;
    lastDrawGridY = null;

    // Use pointer event properties if available
    const clientX = event.clientX;
    const clientY = event.clientY;

    if (drawAtClientCoords(clientX, clientY)) {
        strokeOccurred = true; // Mark that drawing happened
    }

    // Add move/up listeners based on event type
    if (window.PointerEvent) {
        document.addEventListener('pointermove', handlePointerMove);
        document.addEventListener('pointerup', handlePointerUp);
        document.addEventListener('pointercancel', handlePointerUp);
    } else {
        // Fallback for separate mouse/touch listeners
        document.addEventListener('mousemove', handlePointerMove);
        document.addEventListener('mouseup', handlePointerUp);
        document.addEventListener('touchmove', handlePointerMove, { passive: false });
        document.addEventListener('touchend', handlePointerUp);
        document.addEventListener('touchcancel', handlePointerUp);
    }

    // Reset the flag slightly later to avoid race conditions with rapid events
    setTimeout(() => { processingPointerDown = false; }, 50);
}

function handlePointerMove(event) {
    if (!isDrawing || !getDrawingModeFunc()) return;
    // Ignore if pointer locked
    if (document.pointerLockElement === canvasRef) return;

    // Only prevent default for touchmove to allow scrolling when not drawing
    if (event.pointerType === 'touch' || event.type === 'touchmove') {
       event.preventDefault();
    }

    const clientX = event.clientX;
    const clientY = event.clientY;
    if (drawAtClientCoords(clientX, clientY)) {
        strokeOccurred = true; // Mark that drawing happened
    }
}

function handlePointerUp(event) {
    // Ignore if not drawing or if it's a non-primary touch ending
    if (!isDrawing || (event.pointerType === 'touch' && !event.isPrimary)) {
        // If it's a non-primary touch ending, but we ARE drawing (e.g. primary touch still down), don't stop drawing.
        // However, if touches length is 0, it means all touches ended.
        if (!(event.touches && event.touches.length > 0)) {
           // Only truly end drawing if all touches are up
        } else {
            return; // Don't end drawing if other touches remain
        }
    }

    // Save state ONLY if drawing actually occurred during this interaction
    if (strokeOccurred) {
         saveUndoState();
         strokeOccurred = false; // Reset for next interaction
    }

    isDrawing = false;
    lastDrawGridX = null;
    lastDrawGridY = null;

    removeDrawingListeners();
    processingPointerDown = false; // Ensure flag is reset on pointer up/cancel
}

// Function to explicitly remove listeners
export function removeDrawingListeners() {
    isDrawing = false;
    lastDrawGridX = null;
    lastDrawGridY = null;
    processingPointerDown = false; // Reset flag
    strokeOccurred = false; // Reset flag

    if (window.PointerEvent) {
        document.removeEventListener('pointermove', handlePointerMove);
        document.removeEventListener('pointerup', handlePointerUp);
        document.removeEventListener('pointercancel', handlePointerUp);
    } else {
        document.removeEventListener('mousemove', handlePointerMove);
        document.removeEventListener('mouseup', handlePointerUp);
        document.removeEventListener('touchmove', handlePointerMove);
        document.removeEventListener('touchend', handlePointerUp);
        document.removeEventListener('touchcancel', handlePointerUp);
    }
}