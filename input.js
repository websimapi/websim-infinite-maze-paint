import nipplejs from 'nipplejs';
import { isWall, getPlayerMazeSquare } from './mazeUtils.js';
import { getDrawingMode } from './drawing.js';
import {
    MOUSE_SENSITIVITY,
    MAZE_CELL_SIZE, DRAWING_RESOLUTION,
    PLAYER_CONTINUOUS_MOVE_SPEED,
    JOYSTICK_DEADZONE
} from 'config';
import { isCameraLocked } from './camera.js';
import { calculateValidMove } from './collision.js';

let roomRef;
let mazeRef;
let canvasRef;
let chatInputRef;
let drawingSquaresRef;
let joystickContainerRef;
let isPointerLocked = false;
let joystickManager = null;
let joystickActive = false;
let currentJoystickVector = { x: 0, y: 0 };
let keyboardInputVector = { x: 0, y: 0 };
let pressedKeys = new Set();
let isMobileDevice = false;
let startDrawingFunc = null;

let mouseSensitivity = MOUSE_SENSITIVITY;
let playerContinuousMoveSpeed = PLAYER_CONTINUOUS_MOVE_SPEED;

window.setMouseSensitivity = function(value) {
    mouseSensitivity = value;
    console.log(`Mouse sensitivity updated to ${value}`);
};

window.setPlayerContinuousMoveSpeed = function(value) {
    playerContinuousMoveSpeed = value;
    console.log(`Continuous move speed updated to ${value}`);
};

function checkIsMobile() {
    let check = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
    if (!check) {
        check = window.matchMedia("(pointer: coarse)").matches;
    }
    if (!check) {
        check = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    }
    return check;
}

export const getIsMobile = () => isMobileDevice;

function isChatFocused() {
    return document.activeElement === chatInputRef;
}

/**
 * Checks for square transitions (entering new squares) and handles claiming or blocking entry.
 * Allows entry into squares being drawn by others, but triggers drawing for unclaimed squares.
 * @param {object} currentPlayer - The current player's presence state { x, y, ... }.
 * @param {number} finalX - The player's X position *after* collision checks.
 * @param {number} finalY - The player's Y position *after* collision checks.
 * @returns {{blockMovement: boolean}} - Indicates if movement should be blocked (e.g., when starting to draw).
 */
function checkAndHandleSquareTransition(currentPlayer, finalX, finalY) {
    let targetX = finalX;
    let targetY = finalY;
    let shouldUpdatePresence = false;
    let blockMovement = false; // Initialize blockMovement to false

    const isNoClipMode = roomRef.presence[roomRef.clientId]?.adminNoClip === true;

    // If noclip is on, just update position and return (no blocking)
    if (isNoClipMode) {
        roomRef.updatePresence({ x: finalX, y: finalY });
        return { blockMovement: false };
    }

    // Get current and potential maze square coordinates
    const { mazeX: currentMazeX, mazeY: currentMazeY } = getPlayerMazeSquare(currentPlayer);
    const { mazeX: potentialMazeX, mazeY: potentialMazeY } = getPlayerMazeSquare({ x: finalX, y: finalY });

    // Check if the player is entering a new square
    if (potentialMazeX !== currentMazeX || potentialMazeY !== currentMazeY) {
        const newMazeKey = `${potentialMazeX},${potentialMazeY}`;
        // Check if the potential square is truly unclaimed (no data in mazeRef)
        const isLocallyUnclaimed = !mazeRef?.[newMazeKey]?.data;
        const isStartSquare = potentialMazeX === 0 && potentialMazeY === 0;

        // *** REMOVED check for isLocallyClaimedByOther ***
        // Players can now enter squares being drawn by others. Collision is handled by isWall/calculateValidMove.

        // If entering an unclaimed square (and not the start square), initiate drawing.
        if (isLocallyUnclaimed && !isStartSquare) {
            if (startDrawingFunc) {
                console.log(`Attempting to enter unclaimed square (${potentialMazeX}, ${potentialMazeY}). Starting drawing.`);
                startDrawingFunc(potentialMazeX, potentialMazeY); // Call the drawing start function
                // Prevent movement *into* the square while drawing is initiated
                targetX = currentPlayer.x;
                targetY = currentPlayer.y;
                blockMovement = true; // Block movement this frame because we started drawing
            } else {
                // Should not happen if setup is correct, but handle defensively
                console.warn(`Cannot claim square (${potentialMazeX}, ${potentialMazeY}): startDrawing function not provided.`);
                // Prevent movement into the square
                targetX = currentPlayer.x;
                targetY = currentPlayer.y;
                blockMovement = true;
            }
        } else {
            // Square is claimed (or the start square), allow movement.
            // Position update will happen below.
            shouldUpdatePresence = true;
        }
    } else {
        // Not entering a new square, allow movement.
        shouldUpdatePresence = true;
    }

    // Update presence only if movement isn't blocked and position actually changed
    if (!blockMovement && shouldUpdatePresence && (targetX !== currentPlayer.x || targetY !== currentPlayer.y)) {
        // Check for minimal movement to avoid unnecessary updates
        const distMovedSq = (targetX - currentPlayer.x)**2 + (targetY - currentPlayer.y)**2;
        if (distMovedSq > 1e-6) { // Use a small threshold
            roomRef.updatePresence({ x: targetX, y: targetY });
        }
    }

    // Return whether movement was blocked this frame (due to initiating drawing)
    return { blockMovement };
}

function handleMouseMoveLocked(event) {
    // Don't move via mouse look if using keyboard/joystick, locked, etc.
    if (keyboardInputVector.x !== 0 || keyboardInputVector.y !== 0 || joystickActive || !isPointerLocked || isChatFocused() || getDrawingMode() || isCameraLocked() || !roomRef || !roomRef.presence || !roomRef.clientId) {
        return;
    }

    const player = roomRef.presence[roomRef.clientId];
    if (!player || player.x === undefined || player.y === undefined) return; // No player data

    const dx = event.movementX || 0;
    const dy = event.movementY || 0;

    const moveDeltaX = dx * mouseSensitivity;
    const moveDeltaY = dy * mouseSensitivity;

    const isNoClipMode = player.adminNoClip === true; // Check noclip status

    // Calculate final position after collision checks
    const { x: finalX, y: finalY } = calculateValidMove(player.x, player.y, moveDeltaX, moveDeltaY, mazeRef, isNoClipMode);

    // Check for square transitions and handle potential drawing start/blocking
    // This function now also handles the presence update if movement is allowed
    checkAndHandleSquareTransition(player, finalX, finalY);
}

function updateKeyboardInputVector() {
    keyboardInputVector = { x: 0, y: 0 };
    let dx = 0;
    let dy = 0;

    // Use WASD or Arrow Keys
    if (pressedKeys.has('w') || pressedKeys.has('arrowup')) dy -= 1;
    if (pressedKeys.has('s') || pressedKeys.has('arrowdown')) dy += 1;
    if (pressedKeys.has('a') || pressedKeys.has('arrowleft')) dx -= 1;
    if (pressedKeys.has('d') || pressedKeys.has('arrowright')) dx += 1;

    // Normalize the vector
    const length = Math.sqrt(dx * dx + dy * dy);
    if (length > 0) {
        keyboardInputVector.x = dx / length;
        keyboardInputVector.y = dy / length;
    }
}

function handleKeyDown(event) {
    if (isChatFocused() || getDrawingMode()) return; // Ignore if typing in chat or drawing

    const key = event.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
        event.preventDefault(); // Prevent page scrolling
        if (!pressedKeys.has(key)) {
            pressedKeys.add(key);
            updateKeyboardInputVector();
        }
    }
}

function handleKeyUp(event) {
    const key = event.key.toLowerCase();
    if (pressedKeys.has(key)) {
        pressedKeys.delete(key);
        updateKeyboardInputVector();
    }
}

// --- Joystick Handlers ---
function handleJoystickMove(evt, data) {
    joystickActive = true;
    const angle = data.angle.radian;
    const force = Math.min(1, data.force); // Clamp force to max 1

    // Apply deadzone
    if (force < JOYSTICK_DEADZONE) {
        currentJoystickVector = { x: 0, y: 0 };
        return;
    }

    // Scale effective magnitude based on deadzone
    const effectiveMagnitude = (force - JOYSTICK_DEADZONE) / (1 - JOYSTICK_DEADZONE);

    // Calculate vector components (invert Y-axis for typical screen coordinates)
    currentJoystickVector = {
        x: Math.cos(angle) * effectiveMagnitude,
        y: -Math.sin(angle) * effectiveMagnitude
    };
}

function handleJoystickEnd(evt, data) {
    joystickActive = false;
    currentJoystickVector = { x: 0, y: 0 };
}

export function updatePlayerMovementFromContinuousInput(deltaTime) {
    // Ignore movement if drawing, camera locked, or chat focused
    if (getDrawingMode() || isCameraLocked() || isChatFocused()) {
        // Ensure vectors are reset if input stops while conditions met
        if (currentJoystickVector.x !== 0 || currentJoystickVector.y !== 0) {
            currentJoystickVector = { x: 0, y: 0 };
            joystickActive = false;
        }
        if (keyboardInputVector.x !== 0 || keyboardInputVector.y !== 0) {
            keyboardInputVector = { x: 0, y: 0 };
            pressedKeys.clear(); // Clear keys if movement stops due to these conditions
        }
        return;
    }

    let moveVector = { x: 0, y: 0 };
    // Prioritize keyboard input over joystick if both active
    if (keyboardInputVector.x !== 0 || keyboardInputVector.y !== 0) {
        moveVector = keyboardInputVector;
    } else if (currentJoystickVector.x !== 0 || currentJoystickVector.y !== 0) {
        moveVector = currentJoystickVector;
    } else {
        return; // No continuous input detected
    }

    // Basic checks for room and player state
    if (!roomRef || !roomRef.presence || !roomRef.clientId) return;
    const player = roomRef.presence[roomRef.clientId];
    if (!player || player.x === undefined || player.y === undefined) return;

    // Calculate movement delta based on speed and time
    const moveDeltaX = moveVector.x * playerContinuousMoveSpeed * deltaTime;
    const moveDeltaY = moveVector.y * playerContinuousMoveSpeed * deltaTime;

    if (moveDeltaX === 0 && moveDeltaY === 0) return; // No actual movement

    const isNoClipMode = player.adminNoClip === true; // Check noclip status

    // Calculate final valid position after checking collisions
    const { x: finalX, y: finalY } = calculateValidMove(player.x, player.y, moveDeltaX, moveDeltaY, mazeRef, isNoClipMode);

    // Check for square transitions, handle drawing start/blocking, and update presence if needed
    const { blockMovement } = checkAndHandleSquareTransition(player, finalX, finalY);

    // If movement was blocked (because drawing started), reset input vectors to stop further movement attempts immediately
    if (blockMovement) {
        if (keyboardInputVector.x !== 0 || keyboardInputVector.y !== 0) {
            keyboardInputVector = { x: 0, y: 0 };
            pressedKeys.clear(); // Clear keys as well
        }
        // Reset joystick vector (even if it wasn't the primary input source)
        if (currentJoystickVector.x !== 0 || currentJoystickVector.y !== 0) {
             currentJoystickVector = { x: 0, y: 0 };
             // joystickActive is handled by its own end event
        }
    }
}

// --- Pointer Lock Handlers ---
function handlePointerLockChange() {
    if (document.pointerLockElement === canvasRef) {
        console.log('Pointer Lock active');
        isPointerLocked = true;
        document.addEventListener("mousemove", handleMouseMoveLocked, false);
    } else {
        console.log('Pointer Lock released');
        isPointerLocked = false;
        document.removeEventListener("mousemove", handleMouseMoveLocked, false);
        // Reset keyboard state when lock is released
        pressedKeys.clear();
        updateKeyboardInputVector();
    }
}

function handlePointerLockError() {
    console.error('Pointer Lock Error');
    isPointerLocked = false;
    document.removeEventListener("mousemove", handleMouseMoveLocked, false);
    // Reset keyboard state on error too
    pressedKeys.clear();
    updateKeyboardInputVector();
}

// --- Joystick Visibility Control ---
export function hideJoystick() {
    if (isMobileDevice && joystickContainerRef) {
        joystickContainerRef.style.display = 'none';
    }
}

export function showJoystick() {
    // Only show if mobile AND the container has the visibility class
    if (isMobileDevice && joystickContainerRef) {
        // Check if the visibility class is present before showing
        if (joystickContainerRef.classList.contains('mobile-controls-visible')) {
             joystickContainerRef.style.display = 'block';
        }
    }
}

// --- Initialization ---
export function setupInputHandling(_room, _maze, _canvas, _drawingSquares, _chatInput, _startDrawingFunc) {
    roomRef = _room;
    mazeRef = _maze;
    canvasRef = _canvas;
    drawingSquaresRef = _drawingSquares;
    chatInputRef = _chatInput;
    startDrawingFunc = _startDrawingFunc; // Store the function to call when entering unclaimed squares
    isMobileDevice = checkIsMobile();
    console.log("Input: Is Mobile Device:", isMobileDevice);

    joystickContainerRef = document.getElementById('joystick-container');
    const zoomButtonsContainer = document.getElementById('zoom-buttons');

    // Setup mobile controls (joystick/zoom buttons) if applicable
    if (isMobileDevice) {
        if (joystickContainerRef) {
            // Add class to make it visible
            joystickContainerRef.classList.add('mobile-controls-visible');
            joystickContainerRef.style.display = 'block'; // Ensure it's displayed
            const options = {
                zone: joystickContainerRef, // The element the joystick lives in
                mode: 'static', // Keep joystick in one place
                position: { left: '50%', top: '50%' }, // Center it in the zone
                color: 'grey', // Or any color you prefer
                size: 100, // Diameter of the joystick area
                threshold: JOYSTICK_DEADZONE, // Use configured deadzone
                fadeTime: 150, // How long it takes to fade after release
            };
            joystickManager = nipplejs.create(options);
            joystickManager.on('move', handleJoystickMove);
            joystickManager.on('end', handleJoystickEnd);
            console.log("Input: Joystick initialized for mobile.");
        } else {
            console.error("Input: Joystick container not found!");
        }
        // Show zoom buttons
        if (zoomButtonsContainer) {
            zoomButtonsContainer.classList.add('mobile-controls-visible');
             zoomButtonsContainer.style.display = 'flex'; // Ensure it's displayed (flex for column layout)
            console.log("Input: Zoom buttons shown for mobile.");
        }
    } else {
        // Hide mobile controls on desktop
        if (joystickContainerRef) {
            joystickContainerRef.classList.remove('mobile-controls-visible');
             joystickContainerRef.style.display = 'none'; // Ensure hidden
        }
        if (zoomButtonsContainer) {
            zoomButtonsContainer.classList.remove('mobile-controls-visible');
             zoomButtonsContainer.style.display = 'none'; // Ensure hidden
        }
    }

    // Add click listener for pointer lock (Desktop only behavior)
    canvasRef.addEventListener('click', () => {
        // Request pointer lock only if not drawing, not locked, not camera locked, joystick not active, chat not focused
        if (!getDrawingMode() && !isPointerLocked && !isCameraLocked() && !joystickActive && !isChatFocused()) {
            canvasRef.requestPointerLock = canvasRef.requestPointerLock ||
                                         canvasRef.mozRequestPointerLock ||
                                         canvasRef.webkitRequestPointerLock;
            if (canvasRef.requestPointerLock) {
                canvasRef.requestPointerLock();
            } else {
                console.warn("Input: Pointer Lock API not available.");
            }
        }
    }, false);

    // Listen for pointer lock changes/errors
    document.addEventListener('pointerlockchange', handlePointerLockChange, false);
    document.addEventListener('mozpointerlockchange', handlePointerLockChange, false);
    document.addEventListener('webkitpointerlockchange', handlePointerLockChange, false);

    document.addEventListener('pointerlockerror', handlePointerLockError, false);
    document.addEventListener('mozpointerlockerror', handlePointerLockError, false);
    document.addEventListener('webkitpointerlockerror', handlePointerLockError, false);

    // Add keyboard listeners
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('keyup', handleKeyUp);

    console.log("Input: Pointer lock and Keyboard listeners added.");
}

// --- Update References ---
// Called by setup.js when maze state updates
export function updateMazeReference(_maze) {
    mazeRef = _maze;
}

// Called by setup.js when drawing square claims update
export function updateInputDrawingSquaresRef(_drawingSquares) {
    drawingSquaresRef = _drawingSquares;
}