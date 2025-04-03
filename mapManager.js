// mapManager.js - Handles map reset logic and start square generation/validation

import {
    MAZE_CELL_SIZE, DRAWING_RESOLUTION,
    PALETTE, DEFAULT_FLOOR_INDEX, DEFAULT_WALL_INDEX,
    RESET_VOTE_THRESHOLD
} from 'config';

// Import necessary functions that will be passed during initialization
let roomRef;
let updateResetButtonVisualFunc;
let sendSystemMessageFunc;

let initialStartSquareData = null; // Store the canonical start square data
let isResettingMap = false; // Flag to prevent concurrent resets
let lastVoteResetTimestamp = null; // Timestamp of the last vote reset

/**
 * Initializes the map manager with necessary references.
 * @param {object} _room - The Websim room object.
 * @param {function} _updateResetButtonVisual - Function to update the reset button UI.
 * @param {function} _sendSystemMessage - Function to send system messages to chat.
 */
export function initMapManager(_room, _updateResetButtonVisual, _sendSystemMessage) {
    roomRef = _room;
    updateResetButtonVisualFunc = _updateResetButtonVisual;
    sendSystemMessageFunc = _sendSystemMessage;
    // Generate the start square data immediately if it doesn't exist
    if (!initialStartSquareData) {
        createInitialMazeSquare();
    }
}

/**
 * Generates the data for the initial start square (0,0).
 * Avoids regeneration if data already exists.
 * @returns {object} The maze data object for square 0,0: { data: [...], ownerId: 'system' }
 */
export function createInitialMazeSquare() {
    // Only generate if not already stored
    if (initialStartSquareData) return initialStartSquareData;

    const startSquareKey = '0,0';

    const text = "START";
    // Ensure default indices are valid, provide fallbacks
    const wallColorIndex = (DEFAULT_WALL_INDEX >= 0 && DEFAULT_WALL_INDEX < PALETTE.length) ? DEFAULT_WALL_INDEX : PALETTE.findIndex(p => p.isWall) ?? 0;
    const floorColorIndex = (DEFAULT_FLOOR_INDEX >= 0 && DEFAULT_FLOOR_INDEX < PALETTE.length && !PALETTE[DEFAULT_FLOOR_INDEX].isWall) ? DEFAULT_FLOOR_INDEX : 0;
    const textColorIndex = wallColorIndex; // Use wall color for text

    const textPixelHeight = 7;
    const textPixelWidthPerChar = 5;
    const textPixelSpacing = 1;
    const totalTextPixelWidth = text.length * textPixelWidthPerChar + (text.length - 1) * textPixelSpacing;
    const textStartX = Math.floor((DRAWING_RESOLUTION - totalTextPixelWidth) / 2);
    const textStartY = Math.floor((DRAWING_RESOLUTION - textPixelHeight) / 2);

    // Basic 5x7 font definition (1=draw, 0=background)
    const font = {
        'S': [ [0,1,1,1,0], [1,0,0,0,1], [0,1,0,0,0], [0,0,1,1,0], [0,0,0,0,1], [1,0,0,0,1], [0,1,1,1,0] ],
        'T': [ [1,1,1,1,1], [0,0,1,0,0], [0,0,1,0,0], [0,0,1,0,0], [0,0,1,0,0], [0,0,1,0,0], [0,0,1,0,0] ],
        'A': [ [0,1,1,1,0], [1,0,0,0,1], [1,0,0,0,1], [1,1,1,1,1], [1,0,0,0,1], [1,0,0,0,1], [1,0,0,0,1] ],
        'R': [ [1,1,1,1,0], [1,0,0,0,1], [1,0,0,0,1], [1,1,1,1,0], [1,0,1,0,0], [1,0,0,1,0], [1,0,0,0,1] ],
    };

    // Generate a background pattern using non-default floor colors
    const floorColors = PALETTE.filter(p => !p.isWall);
    const floorColorIndices = PALETTE.map((p, i) => ({...p, index: i}))
                                    .filter(p => !p.isWall && p.index !== floorColorIndex) // Exclude default floor
                                    .map(p => p.index);
    // Ensure we have at least one floor color index to use
    if (floorColorIndices.length === 0) floorColorIndices.push(floorColorIndex === 0 ? 1 : 0); // Add a fallback if only default existed

    // Initialize data with the background pattern
    const initialDrawingData = Array.from({ length: DRAWING_RESOLUTION }, (_, y) =>
        Array.from({ length: DRAWING_RESOLUTION }, (__, x) => {
            // Simple pattern using available floor indices
            const colorIndexOffset = (x + y * 2) % floorColorIndices.length;
            return floorColorIndices[colorIndexOffset];
        })
    );

    // Draw the text characters
    let currentX = textStartX;
    for (let charIndex = 0; charIndex < text.length; charIndex++) {
        const char = text[charIndex];
        const charData = font[char];
        if (charData) {
            for (let y = 0; y < charData.length; y++) {
                if (y >= textPixelHeight) continue;
                const row = charData[y];
                for (let x = 0; x < row.length; x++) {
                    if (x >= textPixelWidthPerChar) continue;
                    const targetX = currentX + x;
                    const targetY = textStartY + y;
                    // Check bounds before drawing
                    if (targetX >= 0 && targetX < DRAWING_RESOLUTION && targetY >= 0 && targetY < DRAWING_RESOLUTION) {
                        if (row[x] === 1) initialDrawingData[targetY][targetX] = textColorIndex;
                    }
                }
            }
            currentX += textPixelWidthPerChar + textPixelSpacing; // Advance X position
        } else {
            // If character not in font, still advance position to maintain spacing
            currentX += textPixelWidthPerChar + textPixelSpacing;
        }
    }

    // Draw border walls with openings
    const openingSizePixels = Math.max(1, Math.floor(DRAWING_RESOLUTION * 0.2)); // 20% opening
    const openingStart = Math.floor((DRAWING_RESOLUTION - openingSizePixels) / 2);
    const openingEnd = openingStart + openingSizePixels;
    const wallThickness = 3; // Thickness of the border wall

    for(let y=0; y<DRAWING_RESOLUTION; ++y){
        for(let x=0; x<DRAWING_RESOLUTION; ++x){
            let isWall = false;
            // Check if pixel is part of the border
            if (y < wallThickness || y >= DRAWING_RESOLUTION - wallThickness || x < wallThickness || x >= DRAWING_RESOLUTION - wallThickness) {
                isWall = true;
                // Check if pixel is part of an opening
                if ((y < wallThickness || y >= DRAWING_RESOLUTION - wallThickness) && (x >= openingStart && x < openingEnd)) { // Top/Bottom opening
                    isWall = false;
                }
                if ((x < wallThickness || x >= DRAWING_RESOLUTION - wallThickness) && (y >= openingStart && y < openingEnd)) { // Left/Right opening
                    isWall = false;
                }
            }
            if (isWall) {
                initialDrawingData[y][x] = wallColorIndex;
            }
        }
    }


    // Store the generated data locally
    initialStartSquareData = { data: initialDrawingData, ownerId: 'system', ownerUsername: 'System' }; // Add system username
    console.log("MapManager: Generated initial start square data.");
    return initialStartSquareData;
}

/**
 * Gets the locally stored initial start square data.
 * @returns {object | null} The maze data object for square 0,0, or null if not generated.
 */
export function getInitialStartSquareData() {
    return initialStartSquareData;
}

/**
 * Resets the entire map state, player positions, and votes.
 * Exported for use by the admin panel.
 * @param {string} [resetInitiator="Vote"] - Indicates who initiated the reset (e.g., "Vote", "Admin").
 */
export async function resetMap(resetInitiator = "Vote") {
    if (!roomRef || isResettingMap) return; // Prevent concurrent resets
    isResettingMap = true;
    console.log(`MapManager: Initiating map reset (Initiator: ${resetInitiator})...`);

    // Record timestamp only if reset is by vote
    if (resetInitiator === "Vote") {
        lastVoteResetTimestamp = Date.now();
        console.log(`MapManager: Vote reset cooldown started at ${lastVoteResetTimestamp}.`);
    }

    try {
        // 1. Regenerate and Prepare Maze Reset Payload
        const startSquareData = createInitialMazeSquare(); // Ensure we have the latest/correct start data
        const currentMazeState = roomRef.roomState?.maze || {};
        const mazeResetPayload = {};

        // Ensure start square is set correctly
        mazeResetPayload['0,0'] = startSquareData;

        // Set all *other* existing maze squares to null to delete them
        for (const key in currentMazeState) {
            if (key !== '0,0') {
                mazeResetPayload[key] = null;
            }
        }

        // Also clear any active drawing claims
        const drawingSquareResetPayload = {};
        const currentDrawingSquares = roomRef.roomState?.drawingSquares || {};
        for (const key in currentDrawingSquares) {
             drawingSquareResetPayload[key] = null;
        }

        // Send maze and drawing square reset updates
        await roomRef.updateRoomState({
            maze: mazeResetPayload,
            drawingSquares: drawingSquareResetPayload
        });
        console.log("MapManager: Map reset: Maze state reset (all except 0,0 cleared) and drawing claims cleared.");


        // 2. Reset Player Positions and Clear Votes
        const startSquareCenterX = MAZE_CELL_SIZE * 0.5;
        const startSquareCenterY = MAZE_CELL_SIZE * 0.5;
        const startYOffset = -MAZE_CELL_SIZE * 0.1; // Slightly above center
        const resetPlayerX = startSquareCenterX;
        const resetPlayerY = startSquareCenterY + startYOffset;

        // IMPROVED TELEPORT LOGIC: First teleport ourselves
        const selfUpdatePayload = {
            x: resetPlayerX,
            y: resetPlayerY,
            voteToReset: null // Clear own vote flag
        };
        roomRef.updatePresence(selfUpdatePayload);
        if (updateResetButtonVisualFunc) updateResetButtonVisualFunc(false); // Update UI immediately

        // Then teleport all other players, using presence to get the complete list
        const currentPresence = roomRef.presence || {};
        const teleportPromises = [];
        
        for (const clientId in currentPresence) {
            if (clientId !== roomRef.clientId) {
                // Request the other client to clear their vote and reset position
                const teleportPromise = new Promise(resolve => {
                    // Use a timeout to prevent potential blocking
                    setTimeout(() => {
                        roomRef.requestPresenceUpdate(clientId, {
                            voteToReset: null,
                            type: 'forceTeleport',
                            targetX: resetPlayerX,
                            targetY: resetPlayerY
                        });
                        resolve();
                    }, 10);
                });
                teleportPromises.push(teleportPromise);
            }
        }
        
        // Wait for all teleport requests to be sent
        await Promise.all(teleportPromises);
        console.log(`MapManager: Map reset: Self teleported & vote cleared. Requested teleport for ${teleportPromises.length} other players.`);

        // 3. Send Chat Notification
        if (sendSystemMessageFunc) {
            let message = "The map has been reset!";
            if (resetInitiator === "Vote") {
                 message = "The map has been reset by player vote!";
            } else if (resetInitiator === "Admin") {
                 const adminUsername = roomRef.peers[roomRef.clientId]?.username || "Administrator";
                 message = `The map has been reset by administrator ${adminUsername}.`;
            }
            sendSystemMessageFunc(message);
        }
    } catch (error) {
        console.error("MapManager: Error during map reset:", error);
    } finally {
        isResettingMap = false; // Allow resets again
    }
}

/**
 * Checks if the reset vote threshold has been met and triggers a reset if needed.
 * Accounts for the vote reset cooldown.
 * @param {number} activePlayerCount - Number of players currently considered active.
 * @param {number} voteCount - Number of players currently voting to reset.
 */
export function checkResetVotes(activePlayerCount, voteCount) {
    if (activePlayerCount > 0 && !isResettingMap) {
        const voteRatio = voteCount / activePlayerCount;
        // console.log(`Reset Vote Check: ${voteCount}/${activePlayerCount} (${(voteRatio * 100).toFixed(1)}%)`); // Debug log

        if (voteRatio >= RESET_VOTE_THRESHOLD) {
            // Check cooldown
            const now = Date.now();
            const cooldownMillis = 60 * 1000; // 1 minute
            const timeSinceLastVoteReset = now - lastVoteResetTimestamp;

            if (timeSinceLastVoteReset >= cooldownMillis) {
                console.log(`MapManager: Reset threshold met (${(voteRatio * 100).toFixed(1)}% >= ${(RESET_VOTE_THRESHOLD * 100).toFixed(1)}%). Triggering reset.`);
                resetMap("Vote"); // Trigger the reset initiated by voting
            } else {
                const remainingCooldown = Math.ceil((cooldownMillis - timeSinceLastVoteReset) / 1000);
                console.log(`MapManager: Reset threshold met, but vote reset is on cooldown. ${remainingCooldown}s remaining.`);
                // Optionally send a system message about the cooldown?
                // sendSystemMessageFunc(`Map reset vote passed, but waiting for cooldown (${remainingCooldown}s left).`);
            }
        }
    }
}