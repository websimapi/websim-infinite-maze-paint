// setup.js - Handles initialization of modules and game setup

import {
    MAZE_CELL_SIZE, DRAWING_RESOLUTION,
} from 'config';
import { initDrawing, getDrawingMode, getCurrentDrawingSquare, getDrawingData, updateMazeReference as updateDrawingMazeRef, finishDrawing, startDrawing as startDrawingFunc } from 'drawing'; 
import { initPlayers, updatePlayerAvatars, clearPlayers } from 'players';
import { setupInputHandling, updateMazeReference as updateInputMazeRef, updatePlayerMovementFromContinuousInput, updateInputDrawingSquaresRef } from 'input';
import { getPlayerMazeSquare } from './mazeUtils.js';
import { initCamera } from './camera.js';
// Import renderer functions
import { initRenderer, drawFrame, updateRendererMazeReference } from './renderer.js';
// Import cache update function explicitly if needed outside renderer (currently not needed)
// import { updateCacheMazeRef } from './squareRendererCache.js';
import { initChat, handleRoomStateUpdate as handleChatUpdate, sendSystemMessage } from './chat.js';
import { initUI, updateResetButtonVisual } from './ui.js';
// --- Map Manager Import Updated ---
import { initMapManager, createInitialMazeSquare, checkResetVotes, getInitialStartSquareData, resetMap } from './mapManager.js';
// --- Admin Module Import Added ---
import { initAdmin, updateAdminButtonVisibility } from './admin.js'; 
// --- Settings Module Import Added ---
import { initSettings } from './settings.js'; 
// Import button handlers
import { initButtonHandlers, setRoomReference } from './buttonHandlers.js';
// --- Edit Manager Import Added ---
import { initEditManager, checkEditEligibility } from './editManager.js'; 

// NOTE: imageImport is initialized within drawing.js/setupDrawingControlsInternal

// --- DOM Element References ---
const canvas = document.getElementById('maze-canvas');
const ctx = canvas.getContext('2d');
const gameContainer = document.getElementById('game-container');
const playerInfoDiv = document.getElementById('player-info');
const playerListDiv = document.getElementById('player-list'); 
const controlsContainer = document.getElementById('controls');
const drawingControls = document.getElementById('drawing-controls');
const paletteContainer = document.getElementById('palette-container');
const brushContainer = document.getElementById('brush-container');
const finishDrawingButton = document.getElementById('finish-drawing-button');
const undoDrawingButton = document.getElementById('undo-drawing-button');
const importImageButton = document.getElementById('import-image-button');
const importImageInput = document.getElementById('import-image-input');
const chatMessagesDiv = document.getElementById('chat-messages');
const chatInput = document.getElementById('chat-input');
const cancelDrawingButton = document.getElementById('cancel-drawing-button');

// --- Module State ---
let room;
let maze = {}; 
let drawingInterface = null;
let lastTimestamp = 0;
let drawingSquares = {}; 
let chatState = {}; 
let lastPlayerPosition = { x: null, y: null }; 

// --- Utility Functions ---
function resizeCanvas() {
    if (!canvas || !gameContainer) return;
    const width = gameContainer.clientWidth;
    const height = gameContainer.clientHeight;
    if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        console.log(`Canvas resized to ${width}x${height}`);
    }
}

// --- Game Loop ---
function gameLoop(timestamp) {
    if (!lastTimestamp) lastTimestamp = timestamp; 
    const deltaTime = Math.max(0, Math.min(0.1, (timestamp - lastTimestamp) / 1000)); 
    lastTimestamp = timestamp;

    resizeCanvas(); 
    updatePlayerMovementFromContinuousInput(deltaTime);
    drawFrame();

    requestAnimationFrame(gameLoop);
}

// --- Subscriptions and Handlers ---
function subscribeToUpdates() {
    // Presence Subscription (Player movements, joins, leaves, votes)
    room.subscribePresence((currentPresence) => {
        const currentPeers = room.peers || {};
        const currentDrawingSquaresState = room.roomState?.drawingSquares || {}; 
        const drawingSquareUpdates = {}; 
        let needsDrawingUpdate = false; 

        // --- Player List Table Generation ---
        let playerTableHtml = '<table id="player-list-table"><thead><tr><th>Username</th><th>Position</th></tr></thead><tbody>';

        let activePlayerCount = 0;
        let voteCount = 0;

        const presentPlayerIds = new Set(Object.keys(currentPresence || {}));
        const allKnownPeerIds = new Set(Object.keys(currentPeers || {}));

        allKnownPeerIds.forEach(clientId => {
            const playerState = currentPresence[clientId];
            const peerInfo = currentPeers[clientId];

            if (peerInfo) {
                let usernameCell = '';
                let positionCell = '';

                if (presentPlayerIds.has(clientId)) {
                    const isActive = playerState && playerState.x !== undefined && playerState.y !== undefined;
                    const hasVoted = playerState?.voteToReset === true;
                    const voteIndicator = hasVoted ? ' <span style="color: red; font-weight: bold;" title="Voted to Reset">🔄</span>' : '';

                    if (isActive) {
                        const { mazeX, mazeY } = getPlayerMazeSquare(playerState);
                        usernameCell = `${peerInfo.username}${voteIndicator}`;
                        positionCell = `(${mazeX}, ${mazeY})`;
                        activePlayerCount++;
                        if (hasVoted) voteCount++;

                        // --- Check Edit Eligibility for Local Player ---
                        if (clientId === room.clientId) {
                           // Check if position actually changed to avoid redundant checks
                           if (lastPlayerPosition.x !== playerState.x || lastPlayerPosition.y !== playerState.y) {
                               checkEditEligibility(playerState.x, playerState.y);
                               lastPlayerPosition.x = playerState.x;
                               lastPlayerPosition.y = playerState.y;
                           }
                        }
                        // --- End Edit Eligibility Check ---

                    } else {
                        // Player is connecting or has no position data
                        usernameCell = `${peerInfo.username}`;
                        positionCell = '(...)';
                        // Clean up any drawing claims held by connecting players
                        for (const mazeKey in currentDrawingSquaresState) {
                            if (currentDrawingSquaresState[mazeKey] === clientId) {
                                console.warn(`Connecting player ${clientId} holds claim for square ${mazeKey}. Releasing.`);
                                drawingSquareUpdates[mazeKey] = null;
                                needsDrawingUpdate = true;
                            }
                        }
                         // Hide edit button if local player is connecting
                        if (clientId === room.clientId) {
                            checkEditEligibility(-Infinity, -Infinity); 
                            lastPlayerPosition = { x: null, y: null };
                        }
                    }
                     playerTableHtml += `<tr data-client-id="${clientId}"><td>${usernameCell}</td><td>${positionCell}</td></tr>`;

                } else {
                     // Player is known but not in current presence (disconnected)
                     console.log(`Player ${peerInfo.username} (${clientId}) disconnected.`);
                     // Clean up any drawing claims held by disconnected players
                     for (const mazeKey in currentDrawingSquaresState) {
                         if (currentDrawingSquaresState[mazeKey] === clientId) {
                             console.log(`Disconnected player ${clientId} was drawing square ${mazeKey}. Releasing claim.`);
                             drawingSquareUpdates[mazeKey] = null; 
                             needsDrawingUpdate = true;
                         }
                     }
                     // Do NOT add row for disconnected players to the table
                      // Hide edit button if local player disconnected (shouldn't happen often, but safe)
                      if (clientId === room.clientId) {
                          checkEditEligibility(-Infinity, -Infinity); 
                          lastPlayerPosition = { x: null, y: null };
                      }
                }
            }
        });
        // --- End Peer Iteration ---

        if (allKnownPeerIds.size === 0) {
            playerTableHtml += '<tr><td colspan="2">No players online</td></tr>';
        } else if (presentPlayerIds.size === 0) { 
            playerTableHtml += '<tr><td colspan="2">Connecting...</td></tr>';
        } else if (activePlayerCount === 0 && presentPlayerIds.size > 0) {
            // This case might mean players are present but have no position data yet
             // Player rows are already added above with '(...)', so no extra message needed here
        }


        playerTableHtml += '</tbody></table>';
        if (playerListDiv) playerListDiv.innerHTML = playerTableHtml;

        // Update self info
        const selfState = currentPresence[room.clientId];
        if (selfState && selfState.x !== undefined && selfState.y !== undefined) {
            const { mazeX, mazeY } = getPlayerMazeSquare(selfState);
            if (playerInfoDiv) playerInfoDiv.textContent = `(${mazeX}, ${mazeY})`;
        } else if (playerInfoDiv) {
            playerInfoDiv.textContent = '(?, ?)';
        }
        if (selfState) {
            updateResetButtonVisual(selfState.voteToReset === true);
        }

        // Send drawing square claim releases if needed
        if (needsDrawingUpdate) {
            console.log("Sending drawing square claim release update:", drawingSquareUpdates);
            room.updateRoomState({ drawingSquares: drawingSquareUpdates });
        }

        // Check votes
        checkResetVotes(activePlayerCount, voteCount);

        // Update admin button visibility based on current user/peers
        updateAdminButtonVisibility();
    });

    room.subscribeRoomState((currentRoomState) => {
        const newMaze = currentRoomState.maze || {};
        let shouldForceUpdateModules = false;

        const startSquareKey = '0,0';
        const currentStartSquare = newMaze[startSquareKey];
        const expectedStartSquareData = getInitialStartSquareData();

        if (!expectedStartSquareData) {
            console.error("Setup: CRITICAL - Start square data not available from mapManager!");
        } else if (!currentStartSquare || currentStartSquare.ownerId !== 'system' || !currentStartSquare.data) {
            console.warn(`Start square ${startSquareKey} missing or modified in room state! Restoring.`);
            newMaze[startSquareKey] = expectedStartSquareData;
            room.updateRoomState({ maze: { [startSquareKey]: expectedStartSquareData } });
            shouldForceUpdateModules = true;
        }

        const mazeStateChanged = maze !== newMaze; 

        if (mazeStateChanged || shouldForceUpdateModules) {
            maze = newMaze;
            updateDrawingMazeRef(maze);
            updateInputMazeRef(maze);
            updateRendererMazeReference(maze);

             // If maze state changed, re-check edit eligibility based on the updated data
            const selfState = room.presence?.[room.clientId];
            if (selfState?.x !== undefined && selfState?.y !== undefined) {
                checkEditEligibility(selfState.x, selfState.y);
            } else {
                 checkEditEligibility(-Infinity, -Infinity); 
            }
        }

        const newDrawingSquares = currentRoomState.drawingSquares || {};
        if (drawingSquares !== newDrawingSquares) {
            drawingSquares = newDrawingSquares;
            updateInputDrawingSquaresRef(drawingSquares);

            if (getDrawingMode() && getCurrentDrawingSquare()) {
                const currentKey = `${getCurrentDrawingSquare().x},${getCurrentDrawingSquare().y}`;
                if (drawingSquares[currentKey] !== room.clientId) {
                    console.warn(`Drawing claim for ${currentKey} removed unexpectedly (Server claim is now: ${drawingSquares[currentKey]}). Exiting drawing mode locally.`);
                    finishDrawing(true);
                }
            }
        }

        const newChatState = currentRoomState.chat || {};
        if (chatState !== newChatState) {
            chatState = newChatState;
            handleChatUpdate(currentRoomState);
        }

        // Update admin button visibility (e.g., if self username changes, unlikely but safe)
        updateAdminButtonVisibility();
    });

    room.subscribePresenceUpdateRequests((updateRequest, fromClientId) => {
        const currentPresence = room.presence[room.clientId] || {};
        let needsUpdate = false;
        let updatePayload = {};

        if (updateRequest.voteToReset === null) {
            if (currentPresence.voteToReset === true) {
                console.log(`Received request from ${fromClientId} (likely map reset) to clear vote. Clearing local vote.`);
                updatePayload.voteToReset = null;
                needsUpdate = true;
                updateResetButtonVisual(false);
            }
        }

        if (updateRequest.type === 'forceTeleport' && updateRequest.targetX !== undefined && updateRequest.targetY !== undefined) {
            console.log(`Received force teleport request from ${fromClientId} (likely map reset) to (${updateRequest.targetX}, ${updateRequest.targetY}).`);
            updatePayload.x = updateRequest.targetX;
            updatePayload.y = updateRequest.targetY;
            if (currentPresence.voteToReset === true) {
                updatePayload.voteToReset = null;
                updateResetButtonVisual(false);
            }
            needsUpdate = true;
        }

        if (needsUpdate) {
            room.updatePresence(updatePayload);
        }
    });
}

export async function initGame(_room) {
    room = _room;
    console.log("Initializing game...");

    // Set the room reference in button handlers first, in case UI handlers get triggered early
    setRoomReference(room);

    initUI(room);
    initSettings(room); 

    // Explicitly initialize button handlers to ensure they're set up early
    initButtonHandlers();

    initPlayers(room, canvas, gameContainer);
    initCamera(room, canvas);

    initMapManager(room, updateResetButtonVisual, sendSystemMessage);

    initAdmin(room, (initiator) => resetMap(initiator || "Admin"));

    drawingInterface = initDrawing(
        room, canvas, maze,
        drawingControls, paletteContainer, brushContainer,
        finishDrawingButton, undoDrawingButton,
        importImageButton, importImageInput,
        cancelDrawingButton
    );

    // --- Initialize Edit Manager AFTER Drawing ---
    initEditManager(room);

    initRenderer(room, canvas, ctx, maze, drawingInterface);

    // Pass startDrawingFunc from drawing.js to input handling
    setupInputHandling(room, maze, canvas, drawingSquares, chatInput, startDrawingFunc);

    initChat(room, chatMessagesDiv, chatInput);

    try {
        await room.initialize();
        console.log(`Websim room initialized. Client ID: ${room.clientId}`);
    } catch (error) {
        console.error("FATAL: Failed to initialize Websim room:", error);
        document.body.innerHTML = `<div style="color: red; text-align: center; padding: 20px; font-size: 1.2em;">
            Error connecting to the multiplayer service. Please check your connection and try refreshing the page.
            <br><br>Details: ${error.message || 'Unknown error'}</div>`;
        return;
    }

    console.log("Performing post-initialization state sync...");
    const initialPresenceUpdate = {};
    let needsInitialPresenceUpdate = false;
    const currentPlayerPresence = room.presence[room.clientId];

    if (!currentPlayerPresence?.x || !currentPlayerPresence?.y) {
        const startSquareCenterX = MAZE_CELL_SIZE * 0.5;
        const startSquareCenterY = MAZE_CELL_SIZE * 0.5;
        const startYOffset = -MAZE_CELL_SIZE * 0.1; 
        initialPresenceUpdate.x = startSquareCenterX;
        initialPresenceUpdate.y = startSquareCenterY + startYOffset;
        needsInitialPresenceUpdate = true;
        console.log("Post-init: Setting initial player position.");
        lastPlayerPosition = { x: initialPresenceUpdate.x, y: initialPresenceUpdate.y }; 
    } else {
         lastPlayerPosition = { x: currentPlayerPresence.x, y: currentPlayerPresence.y }; 
    }
    if (currentPlayerPresence?.voteToReset === true) { 
        initialPresenceUpdate.voteToReset = null;
        needsInitialPresenceUpdate = true;
        console.log("Post-init: Clearing lingering vote flag.");
    }

    if (needsInitialPresenceUpdate) {
        room.updatePresence(initialPresenceUpdate);
    }

    const initialRoomStateUpdates = {}; 
    let needsInitialStateUpdate = false;
    const currentRoomState = room.roomState || {};

    const currentMazeState = currentRoomState.maze || {};
    const expectedStartSquareData = getInitialStartSquareData(); 
    const startSquareKey = '0,0';

    if (!currentRoomState.maze) { 
        console.log("Post-init: No maze found in room state, creating initial square.");
        if (expectedStartSquareData) {
            initialRoomStateUpdates.maze = { [startSquareKey]: expectedStartSquareData };
            needsInitialStateUpdate = true;
            maze = initialRoomStateUpdates.maze; 
        } else {
            console.error("Post-init: CRITICAL - Failed to get initial start square data for initial maze state!");
        }
    } else { 
        maze = currentMazeState; 
        if (expectedStartSquareData && (!maze[startSquareKey] || maze[startSquareKey].ownerId !== 'system' || !maze[startSquareKey].data)) {
            console.warn(`Post-init: Start square ${startSquareKey} missing or invalid. Restoring.`);
            if (!initialRoomStateUpdates.maze) initialRoomStateUpdates.maze = {};
            initialRoomStateUpdates.maze[startSquareKey] = expectedStartSquareData;
            needsInitialStateUpdate = true;
            maze[startSquareKey] = expectedStartSquareData; 
        } else if (!expectedStartSquareData) {
            console.error("Post-init: CRITICAL - Failed to get initial start square data for maze validation!");
        }
    }
    updateDrawingMazeRef(maze);
    updateInputMazeRef(maze);
    updateRendererMazeReference(maze); 

    const currentPeers = room.peers || {}; 
    const currentPeerIds = new Set(Object.keys(currentPeers));
    let currentDrawingClaims = currentRoomState.drawingSquares || {};
    let claimsCleaned = false;
    for (const key in currentDrawingClaims) {
        const claimantId = currentDrawingClaims[key];
        if (claimantId && !currentPeerIds.has(claimantId)) {
            console.warn(`Post-init: Removing stale drawing claim for ${key} by non-existent player ${claimantId}`);
            if (!initialRoomStateUpdates.drawingSquares) initialRoomStateUpdates.drawingSquares = {};
            initialRoomStateUpdates.drawingSquares[key] = null; 
            needsInitialStateUpdate = true;
            claimsCleaned = true;
            if (currentDrawingClaims) delete currentDrawingClaims[key]; 
        }
    }
    if (claimsCleaned) {
        console.log("Post-init: Cleaned stale drawing claims.");
    }
    drawingSquares = currentDrawingClaims || {}; 
    updateInputDrawingSquaresRef(drawingSquares); 

    const currentChatState = currentRoomState.chat || {};
    if (!currentRoomState.chat || Object.keys(currentChatState).length === 0) {
        console.log("Post-init: No chat found, initializing with welcome message.");
        const timestamp = Date.now();
        const initialChat = {
            [`${timestamp}-system`]: { username: 'System', message: 'Welcome to Infinite Maze Paint!', timestamp: timestamp, clientId: 'system' }
        };
        initialRoomStateUpdates.chat = initialChat;
        needsInitialStateUpdate = true;
        chatState = initialChat; 
        handleChatUpdate({ chat: chatState }); 
    } else {
        console.log("Post-init: Chat history found.");
        chatState = currentChatState; 
        handleChatUpdate({ chat: chatState }); 
    }

    if (needsInitialStateUpdate) {
        console.log("Sending initial room state updates:", initialRoomStateUpdates);
        room.updateRoomState(initialRoomStateUpdates);
    }

    subscribeToUpdates();

    // Perform initial edit eligibility check after setup
    const selfState = room.presence?.[room.clientId];
    if (selfState?.x !== undefined && selfState?.y !== undefined) {
        checkEditEligibility(selfState.x, selfState.y);
    }

    window.addEventListener('resize', resizeCanvas);
    resizeCanvas(); 

    lastTimestamp = performance.now(); 
    requestAnimationFrame(gameLoop);
    console.log("Game initialization complete. Starting game loop.");
}