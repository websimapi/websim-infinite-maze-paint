// drawing.js
import {
    MAZE_CELL_SIZE, DRAWING_RESOLUTION,
    PALETTE, DEFAULT_FLOOR_INDEX, DEFAULT_WALL_INDEX,
    SELECTED_COLOR_BORDER, BRUSH_SIZES, DEFAULT_BRUSH_INDEX, SELECTED_BRUSH_BORDER
} from 'config';
import { lockCameraToSquare, unlockCamera } from './camera.js';
import { initDrawingInput, removeDrawingListeners } from './drawingInput.js';
import { getIsMobile, hideJoystick, showJoystick } from './input.js';
import { initImageImport } from './imageImport.js';
// Import AI moderation check
import { checkDrawingSfw } from './moderation.js';
// Import sendSystemMessage for moderation notifications
import { sendSystemMessage } from './chat.js';
import { cancelDrawing } from './drawingCancellation.js';
import { teleportPlayersInSquare } from './teleportUtils.js'; // Add this import
import { isDrawingModified } from './drawingValidation.js'; // Import the new validation function

let roomRef;
let canvasRef;
let mazeRef;
// ... existing variable declarations ...
let controlsContainerRef;
let drawingControlsRef;
let paletteContainerRef;
let brushContainerRef;
let finishDrawingButtonRef;
let undoDrawingButtonRef;
let importImageButtonRef;
let importImageInputRef;
let cancelDrawingButtonRef;

let drawingMode = false;
let currentDrawingSquare = null;
let drawingData = null;
let currentDrawingColorIndex = DEFAULT_WALL_INDEX;
let currentBrushIndex = DEFAULT_BRUSH_INDEX;
let paletteButtons = [];
let brushButtons = [];
let currentTool = 'brush'; // Default tool

let drawingHistory = [];
const MAX_HISTORY_DEPTH = 20;

export const getDrawingMode = () => drawingMode;
export const getCurrentDrawingSquare = () => currentDrawingSquare;
export const getDrawingData = () => drawingData;
const getCurrentDrawingColorIndexInternal = () => currentDrawingColorIndex;
const getCurrentBrushIndexInternal = () => currentBrushIndex;
// Function to get current tool, used by drawingInput.js
export const getCurrentTool = () => currentTool; // Export this getter

function deepCopyDrawingData(data) {
    if (!data) return null;
    return data.map(row => [...row]);
}

export function saveUndoState() {
    if (!drawingData) return;

    if (drawingHistory.length > 0) {
        const lastState = drawingHistory[drawingHistory.length - 1];
        // Simple string comparison might be slow for large data, but easy
        if (JSON.stringify(lastState) === JSON.stringify(drawingData)) {
            // console.log("Undo: State unchanged, not saving duplicate.");
            return; // Don't save if data hasn't changed since last save
        }
    }

    // console.log("Undo: Saving state", drawingHistory.length + 1);
    drawingHistory.push(deepCopyDrawingData(drawingData));
    if (drawingHistory.length > MAX_HISTORY_DEPTH) {
        drawingHistory.shift(); // Remove the oldest state
    }
    updateUndoButtonState();

    // Add this line to update the finish button state whenever the drawing changes
    updateFinishButtonState();
}

function undoLastDrawAction() {
    if (drawingHistory.length <= 1) { // Need at least initial state + one change to undo
        console.log("Undo: No actions to undo.");
        return;
    }

    drawingHistory.pop(); // Remove the current state
    drawingData = deepCopyDrawingData(drawingHistory[drawingHistory.length - 1]); // Restore the previous state
    // console.log("Undo: Restored state", drawingHistory.length);
    updateUndoButtonState();
    updateFinishButtonState(); // Also update finish button state on undo
}

function updateUndoButtonState() {
    if (undoDrawingButtonRef) {
        // Can undo if there's more than just the initial saved state
        undoDrawingButtonRef.disabled = drawingHistory.length <= 1;
    }
}

function updateFinishButtonState() {
    if (!finishDrawingButtonRef || !drawingData) return;

    // Always re-enable finish button when starting to edit an existing square
    const existingSquareData = mazeRef?.[`${currentDrawingSquare?.x},${currentDrawingSquare?.y}`]?.data;
    if (existingSquareData) {
        finishDrawingButtonRef.disabled = false;
        finishDrawingButtonRef.classList.remove('disabled');
        finishDrawingButtonRef.title = 'Complete and save your changes';
        return; // Don't check modification for existing squares initially
    }


    // For NEW squares, check if drawing has been modified from the initial state (all DEFAULT_WALL_INDEX)
    const isModified = isDrawingModified(drawingData, DEFAULT_WALL_INDEX);

    // Disable the button if the drawing hasn't been modified
    finishDrawingButtonRef.disabled = !isModified;

    // Also update visual appearance to indicate disabled state
    if (!isModified) {
        finishDrawingButtonRef.classList.add('disabled');
        finishDrawingButtonRef.title = 'Please draw something before finishing';
    } else {
        finishDrawingButtonRef.classList.remove('disabled');
        finishDrawingButtonRef.title = 'Complete and save your drawing';
    }
}

export function initDrawing(
    _room, _canvas, _maze,
    _drawingControls, _paletteContainer, _brushContainer,
    _finishDrawingButton, _undoDrawingButton,
    _importImageButton, _importImageInput,
    _cancelDrawingButton
) {
    roomRef = _room;
    canvasRef = _canvas;
    mazeRef = _maze;
    controlsContainerRef = document.getElementById('controls'); // Get reference to main controls container
    drawingControlsRef = _drawingControls;
    paletteContainerRef = _paletteContainer;
    brushContainerRef = _brushContainer;
    finishDrawingButtonRef = _finishDrawingButton;
    undoDrawingButtonRef = _undoDrawingButton;
    importImageButtonRef = _importImageButton; // Store reference
    importImageInputRef = _importImageInput; // Store reference
    cancelDrawingButtonRef = _cancelDrawingButton; // Store reference to cancel button

    // Hide the entire controls container initially
    if (controlsContainerRef) {
        controlsContainerRef.style.display = 'none';
    }

    setupDrawingControlsInternal(); // Setup palette, brushes, buttons

    // Initialize drawing input listeners (touch/mouse)
    initDrawingInput(
        canvasRef,
        getDrawingMode,
        getCurrentDrawingSquare,
        getDrawingData,
        getCurrentDrawingColorIndexInternal,
        getCurrentBrushIndexInternal,
        // Add new parameter for getting the current tool
        getCurrentTool // Pass the exported getter function
    );

    // Return the interface needed by the renderer
    return {
        getDrawingMode,
        getCurrentDrawingSquare,
        getDrawingData,
    };
}

// Called by setup.js when the maze state reference changes
export function updateMazeReference(_maze) {
    mazeRef = _maze;
}

function selectPaletteButton(index) {
    // Ensure index is valid, fallback to default wall or 0
    if (index < 0 || index >= PALETTE.length) {
        console.warn(`Invalid palette index selected: ${index}. Falling back.`);
        index = DEFAULT_WALL_INDEX; // Try default wall first
        if (index < 0 || index >= PALETTE.length) index = 0; // Absolute fallback
    }
    currentDrawingColorIndex = index;
    paletteButtons.forEach((button, i) => {
        if (button) { // Ensure button exists at this index
            if (i === index) {
                button.classList.add('selected');
                button.style.border = SELECTED_COLOR_BORDER; // Use configured border
            } else {
                button.classList.remove('selected');
                button.style.border = '1px solid #ccc'; // Default border
            }
        }
    });
}

function selectBrushButton(index) {
    // Ensure index is valid, fallback to default brush or 0
    if (index < 0 || index >= BRUSH_SIZES.length) {
        console.warn(`Invalid brush index selected: ${index}. Falling back.`);
        index = DEFAULT_BRUSH_INDEX; // Try default brush first
        if (index < 0 || index >= BRUSH_SIZES.length) index = 0; // Absolute fallback
    }
    currentBrushIndex = index;
    brushButtons.forEach((button, i) => {
        if (button) { // Ensure button exists at this index
            if (i === index) {
                button.classList.add('selected');
                button.style.border = SELECTED_BRUSH_BORDER; // Use configured border
            } else {
                button.classList.remove('selected');
                button.style.border = '1px solid #ccc'; // Default border
            }
        }
    });
}

function setupDrawingControlsInternal() {
    if (!paletteContainerRef || !brushContainerRef || !finishDrawingButtonRef || !undoDrawingButtonRef || !importImageButtonRef || !importImageInputRef || !cancelDrawingButtonRef) { // Added cancel button check
        console.error("Drawing controls setup failed: Missing required container or button elements.");
        return;
    }

    // --- Palette Setup ---
    paletteContainerRef.innerHTML = ''; // Clear previous buttons
    paletteButtons = []; // Reset button array
    const lightContainer = document.createElement('div');
    lightContainer.id = 'palette-light';
    const darkContainer = document.createElement('div');
    darkContainer.id = 'palette-dark';
    PALETTE.forEach((item, index) => {
        const button = document.createElement('button');
        button.classList.add('palette-button');
        button.style.backgroundColor = item.color;
        button.title = `${item.name}${item.isWall ? ' (Wall)' : ' (Floor)'}`;
        button.onclick = () => selectPaletteButton(index);
        // Separate into light/dark containers based on isWall
        if (item.isWall) darkContainer.appendChild(button);
        else lightContainer.appendChild(button);
        paletteButtons[index] = button; // Store button reference by index
    });
    paletteContainerRef.appendChild(lightContainer);
    paletteContainerRef.appendChild(darkContainer);

    // Select initial color (default wall), ensure it's valid
    let initialSelectColorIndex = DEFAULT_WALL_INDEX;
    if (initialSelectColorIndex < 0 || initialSelectColorIndex >= PALETTE.length) {
        // Fallback logic if default indices are somehow invalid
        initialSelectColorIndex = DEFAULT_FLOOR_INDEX;
        if (initialSelectColorIndex < 0 || initialSelectColorIndex >= PALETTE.length) {
             initialSelectColorIndex = 0;
        }
    }
    currentDrawingColorIndex = initialSelectColorIndex; // Set internal state
    selectPaletteButton(currentDrawingColorIndex); // Update palette UI

    // --- Brush Setup ---
    brushContainerRef.innerHTML = ''; // Clear previous buttons
    brushButtons = []; // Reset button array
    const brushRow = document.createElement('div');
    brushRow.classList.add('brush-row');

    // Add brush sizes
    BRUSH_SIZES.forEach((radius, index) => {
        const button = document.createElement('button');
        button.classList.add('brush-button');
        const diameter = radius * 2; // Use diameter for display
        // Display integer if whole number, otherwise one decimal place
        button.textContent = `${Number.isInteger(diameter) ? diameter : diameter.toFixed(1)}`;
        button.title = `Brush Diameter ${diameter}`;
        button.onclick = () => {
            selectBrushButton(index);
            // Also set the current tool to brush
            currentTool = 'brush';
             // Deselect fill bucket if it was selected
             const fillButton = brushButtons[brushButtons.length - 1];
             if(fillButton) {
                 fillButton.classList.remove('selected');
                 fillButton.style.border = '1px solid #ccc';
             }
        };
        brushRow.appendChild(button);
        brushButtons[index] = button; // Store button reference by index
    });

    // Add fill bucket button to the brush row
    const fillButton = document.createElement('button');
    fillButton.classList.add('fill-bucket-button');
    fillButton.innerHTML = '&#12919;';
    fillButton.title = 'Fill Bucket Tool';
    fillButton.onclick = () => {
        // Deselect all brush buttons
        brushButtons.forEach((btn, idx) => {
            // Skip the fill bucket itself (last element)
            if (btn && idx < brushButtons.length - 1) {
                btn.classList.remove('selected');
                btn.style.border = '1px solid #ccc'; // Default border
            }
        });
        // Select the fill button
        fillButton.classList.add('selected');
        fillButton.style.border = SELECTED_BRUSH_BORDER;
        // Set the current tool
        currentTool = 'fill';
    };
    brushRow.appendChild(fillButton);
    // Store reference to fill button (last item in brushButtons array)
    brushButtons.push(fillButton);

    brushContainerRef.appendChild(brushRow);

    // Select initial brush size (default), ensure it's valid
    let initialBrushIndex = DEFAULT_BRUSH_INDEX;
    if (initialBrushIndex >= BRUSH_SIZES.length || initialBrushIndex < 0) {
         initialBrushIndex = 0; // Fallback to first brush
    }
    currentBrushIndex = initialBrushIndex; // Set internal state
    selectBrushButton(currentBrushIndex); // Update UI
    // Also set the current tool to brush initially
    currentTool = 'brush';

    // --- Action Button Setup ---
    finishDrawingButtonRef.onclick = () => finishDrawing(); // Attach finish handler
    undoDrawingButtonRef.onclick = undoLastDrawAction; // Attach undo handler
    cancelDrawingButtonRef.onclick = () => cancelDrawing(roomRef, finishDrawing, getCurrentDrawingSquare); // Attach cancel handler
    updateUndoButtonState(); // Set initial disabled state for undo

    // Initialize image import functionality, passing the input, button, and callback
    initImageImport(importImageInputRef, importImageButtonRef, handleImageImported);
}

// Called by input.js when player enters an unclaimed square
// OR by editManager.js when player clicks "Edit"
export function startDrawing(mazeX, mazeY) {
    const mazeKey = `${mazeX},${mazeY}`;
    const currentClaims = roomRef.roomState.drawingSquares || {};
    const existingClaimant = currentClaims[mazeKey];

    // Prevent drawing on the start square
    if (mazeX === 0 && mazeY === 0) {
        console.warn("Cannot draw on the Start Square (0, 0).");
        return;
    }

    // Prevent starting if someone else is already drawing there (according to latest room state)
    if (existingClaimant && existingClaimant !== roomRef.clientId) {
        console.warn(`Cannot start drawing at (${mazeX}, ${mazeY}): Square is being drawn by ${existingClaimant}.`);
        return;
    }

    // Prevent starting if already in drawing mode
    if (drawingMode) {
        console.warn("Cannot start drawing: Already in drawing mode.");
        return;
    }

    console.log(`Entering drawing mode for square ${mazeX}, ${mazeY}`);
    document.exitPointerLock(); // Ensure pointer lock is released

    // --- Set Drawing Mode State ---
    drawingMode = true;
    currentDrawingSquare = { x: mazeX, y: mazeY };
    lockCameraToSquare(mazeX, mazeY); // Lock camera view onto the square
    if (getIsMobile()) {
        hideJoystick(); // Hide joystick on mobile
    }

    // --- Claim Square in Room State ---
    roomRef.updateRoomState({
        drawingSquares: { [mazeKey]: roomRef.clientId } // Set claim
    });

    // --- Initialize Drawing Data ---
    // Use mazeRef which is kept up-to-date by setup.js
    const existingSquareData = mazeRef?.[mazeKey]?.data;
    let initialFillIndex;
    let initialSelectColorIndex; // Color to pre-select in palette

    if (existingSquareData) {
        // Load existing data if the square was previously drawn (EDITING)
        drawingData = deepCopyDrawingData(existingSquareData);
        initialSelectColorIndex = DEFAULT_WALL_INDEX; // Start with wall color selected when editing
        console.log(`Loading existing data for editing square (${mazeKey})`);
    } else {
        // Create new blank data, filled with default WALL color (NEW DRAWING)
        initialFillIndex = DEFAULT_WALL_INDEX; // Fill with wall color
        drawingData = Array.from({ length: DRAWING_RESOLUTION }, () => Array(DRAWING_RESOLUTION).fill(initialFillIndex));
        initialSelectColorIndex = DEFAULT_FLOOR_INDEX; // Start with floor color selected for new squares
        console.log(`Creating new drawing data for square (${mazeKey})`);
    }

    // Reset undo history and save the initial state (blank or loaded)
    drawingHistory = [];
    saveUndoState(); // Save the very first state

    // --- Setup UI ---
    // Select appropriate initial color in the palette
    // Validate initialSelectColorIndex before using it
    if (initialSelectColorIndex < 0 || initialSelectColorIndex >= PALETTE.length) {
        // Fallback logic if default indices are somehow invalid
        initialSelectColorIndex = existingSquareData ? DEFAULT_WALL_INDEX : DEFAULT_FLOOR_INDEX;
        if (initialSelectColorIndex < 0 || initialSelectColorIndex >= PALETTE.length) {
             initialSelectColorIndex = existingSquareData ? (PALETTE.findIndex(p => p.isWall) !== -1 ? PALETTE.findIndex(p => p.isWall) : 0) : 0;
        }
    }
    selectPaletteButton(initialSelectColorIndex); // Update palette UI
    selectBrushButton(currentBrushIndex); // Ensure current brush is highlighted

    // Show drawing controls
    if (controlsContainerRef) {
        controlsContainerRef.style.display = 'flex'; // Show the main container
    }
    canvasRef.style.cursor = 'crosshair'; // Set drawing cursor
    updateUndoButtonState(); // Update undo button state (should be disabled initially)

    // Add this line to set initial finish button state
    updateFinishButtonState();
}

// Called when 'Finish Drawing' button is clicked or exit is forced
export function finishDrawing(forceExit = false) {
    if (!drawingMode || !currentDrawingSquare) {
        return; // Not drawing, nothing to do
    }

    const mazeKey = `${currentDrawingSquare.x},${currentDrawingSquare.y}`;
    console.log(`Finishing drawing for square ${mazeKey}. Force Exit: ${forceExit}`);

    // --- Store local state before clearing ---
    const finishedData = drawingData; // Keep reference to the final drawing data
    const ownerId = roomRef.clientId; // Store owner ID
    const ownerUsername = roomRef.peers[ownerId]?.username || 'Unknown'; // Store username

    // --- Update Room State (Save or Release Claim) ---
    if (!forceExit && finishedData) {
        console.log(`Saving finished drawing for square ${mazeKey}`);
        // --- Store last edited timestamp ---
        const lastEditTimestamp = Date.now();

        roomRef.updateRoomState({
            // Update the maze state with the finished data and owner
            maze: {
                [mazeKey]: {
                    data: finishedData,
                    ownerId: ownerId, // Assign ownership
                    ownerUsername: ownerUsername, // Store username at time of save
                    lastEditTimestamp: lastEditTimestamp // Store the timestamp
                }
            },
            // Remove the drawing claim for this square
            drawingSquares: {
                [mazeKey]: null // Set claim to null
            }
        });

        // --- Start Async Moderation Check (Don't block UI) ---
        console.log("Moderation: Starting async AI check...");
        checkDrawingSfw(finishedData, mazeKey)
            .then(moderationResult => {
                console.log("Moderation: Async check complete.", moderationResult);
                if (!moderationResult.isSfw) {
                    // Moderation FAILED asynchronously
                    console.log(`Moderation: Drawing ${mazeKey} by ${ownerUsername} rejected by async check. Removing from maze.`);

                    // Get x,y coordinates from mazeKey
                    const [mazeX, mazeY] = mazeKey.split(',').map(Number);

                    // Teleport any players inside the deleted square
                    teleportPlayersInSquare(roomRef, mazeX, mazeY);

                    // Remove the previously saved drawing
                    roomRef.updateRoomState({
                        maze: {
                            [mazeKey]: null
                        }
                    });

                    // Send system message about rejection, including username
                    // Check if sendSystemMessage function exists before calling
                    if (typeof sendSystemMessage === 'function') {
                        const reason = moderationResult.reason || 'Inappropriate content';
                        const messageText = `Drawing at (${mazeKey}) by ${ownerUsername} was removed by moderation: ${reason}`
                        sendSystemMessage(messageText);
                    } else {
                         console.error("Drawing.js: sendSystemMessage function not available for moderation notice.");
                    }

                } else {
                    // Moderation passed, drawing is already saved, do nothing.
                    console.log(`Moderation: Drawing ${mazeKey} by ${ownerUsername} passed async check.`);
                }
            })
            .catch(error => {
                // Handle errors during the async moderation check itself
                console.error(`Moderation: Error during async check for ${mazeKey}:`, error);
                // Decide if you want to inform the user or just log.
                // The drawing remains saved in this error case.
            });
        // --- End Async Moderation Check ---

    } else {
        // Forced exit or no data
        // Ensure the drawing claim is released if held by the current client
        if (roomRef.roomState?.drawingSquares?.[mazeKey] === ownerId) {
            console.log(`Releasing drawing claim for ${mazeKey} due to force exit or missing data.`);
            roomRef.updateRoomState({
                drawingSquares: {
                    [mazeKey]: null // Set claim to null
                }
            });
        }
    }

    // --- Clean up Drawing Listeners and Mode (IMMEDIATELY) ---
    removeDrawingListeners(); // Remove mouse/touch listeners
    drawingMode = false;
    drawingData = null;
    currentDrawingSquare = null;
    drawingHistory = []; // Clear undo history

    // --- Final UI/Camera Cleanup (IMMEDIATELY) ---
    unlockCamera(); // Unlock camera view
    updateUndoButtonState(); // Reset undo button state
    if (controlsContainerRef) {
        controlsContainerRef.style.display = 'none'; // Hide drawing controls
    }
    canvasRef.style.cursor = 'default'; // Reset cursor

    // Show joystick again if on mobile
    if (getIsMobile()) {
       showJoystick();
    }
}

function handleImageImported(importedData) {
     if (!drawingMode || !drawingData) {
        console.warn("Image imported but not in drawing mode. Ignoring.");
        return;
     }
     if (!importedData || !Array.isArray(importedData) || importedData.length !== DRAWING_RESOLUTION) {
         console.error("Received invalid data from image import.");
         return;
     }

     console.log("Applying imported image data to current drawing.");
     drawingData = importedData; // Replace current data
     saveUndoState(); // Save this imported state as a new undo step
     updateFinishButtonState(); // Add this line to update button state after import
}