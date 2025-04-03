// buttonHandlers.js - Centralizes button event handlers to avoid initialization order issues

import { updateResetButtonVisual } from './ui.js';
import { exportCurrentSquareImage, exportWholeMapImage } from './imageExporter.js';
import { getPlayerMazeSquare } from './mazeUtils.js';
import { getDrawingMode, getCurrentDrawingSquare, getDrawingData } from 'drawing';
import { teleportToStart } from './teleportUtils.js';
import { initChatToggle } from './chatToggle.js'; // NEW: import the chat toggle module

let roomRef;
let infoModalRef;
let statsModalRef;
let homeButtonListenerAdded = false;

// Function to safely get room reference
export function setRoomReference(_room) {
    roomRef = _room;
}

// Initialize all button click handlers
export function initButtonHandlers() {
    // --- Info Modal Button Logic ---
    const infoButton = document.getElementById('info-button');
    infoModalRef = document.getElementById('info-modal');
    const closeInfoModalButton = infoModalRef?.querySelector('.modal-close');

    if (infoButton && infoModalRef && closeInfoModalButton) {
        infoButton.addEventListener('click', openInfoModal);
        closeInfoModalButton.addEventListener('click', closeInfoModal);
        infoModalRef.addEventListener('click', (event) => {
            if (event.target === infoModalRef) {
                closeInfoModal();
            }
        });
    } else {
        console.error("ButtonHandlers: Could not find info modal elements");
    }

    // --- Stats Modal Button Logic ---
    const statsButton = document.getElementById('stats-button');
    statsModalRef = document.getElementById('stats-modal');
    const closeStatsModalButton = statsModalRef?.querySelector('.modal-close');

    if (statsButton && statsModalRef && closeStatsModalButton) {
        statsButton.addEventListener('click', openStatsModal);
        closeStatsModalButton.addEventListener('click', closeStatsModal);
        statsModalRef.addEventListener('click', (event) => {
            if (event.target === statsModalRef) {
                closeStatsModal();
            }
        });
    } else {
        console.error("ButtonHandlers: Could not find stats modal elements");
    }

    // --- Reset Button Logic ---
    const resetButton = document.getElementById('reset-button');
    if (resetButton) {
        resetButton.addEventListener('click', handleResetButtonClick);
    } else {
        console.error("ButtonHandlers: Could not find reset button");
    }

    // --- Home Button Logic ---
    const homeButton = document.getElementById('home-button');
    if (homeButton && !homeButtonListenerAdded) {
        homeButton.addEventListener('click', () => {
            if (window.confirm("Are you sure you want to return to the start square (0, 0)? This will also cancel your reset vote if you placed one.")) {
                if (roomRef) {
                    teleportToStart(roomRef);
                } else {
                    console.error("ButtonHandlers: Room reference not available for teleport");
                }
            }
        });
        homeButtonListenerAdded = true;
        console.log("ButtonHandlers: Home button listener added");
    } else if (homeButtonListenerAdded) {
        console.log("ButtonHandlers: Home button listener already added, skipping");
    } else if (!homeButton) {
        console.error("ButtonHandlers: Could not find home button");
    }

    // --- Save Image Button Logic ---
    const saveImageButton = document.getElementById('save-image-button');
    if (saveImageButton) {
        saveImageButton.addEventListener('click', handleSaveImageClick);
    } else {
        console.error("ButtonHandlers: Could not find save image button");
    }

    // --- Chat Toggle Logic ---
    initChatToggle();

    console.log("ButtonHandlers: All button handlers initialized");
}

// --- Info Modal Functions ---
function openInfoModal() {
    if (infoModalRef) infoModalRef.style.display = 'block';
}

function closeInfoModal() {
    if (infoModalRef) infoModalRef.style.display = 'none';
}

// --- Stats Modal Functions ---
function openStatsModal() {
    calculateAndDisplayStats();
    if (statsModalRef) statsModalRef.style.display = 'block';
}

function closeStatsModal() {
    if (statsModalRef) statsModalRef.style.display = 'none';
}

// --- Reset Button Function ---
function handleResetButtonClick() {
    if (!roomRef) {
        console.error("ButtonHandlers: Room reference not available for reset vote");
        return;
    }
    
    const currentPresence = roomRef.presence[roomRef.clientId] || {};
    const currentVote = currentPresence.voteToReset === true;
    const newVote = !currentVote;

    console.log(`ButtonHandlers: Player ${roomRef.clientId} ${newVote ? 'voted to reset' : 'revoked reset vote'}.`);
    roomRef.updatePresence({ voteToReset: newVote });
    updateResetButtonVisual(newVote);
}

// --- Save Image Function ---
async function handleSaveImageClick() {
    if (!roomRef) {
        console.error("ButtonHandlers: Room reference not available for save image");
        return;
    }

    const saveWhole = window.confirm("Save entire discovered map as image? (Cancel to save only the current square)");

    try {
        if (saveWhole) {
            // Show a temporary message as this might take time
            const tempMsg = document.createElement('div');
            tempMsg.textContent = 'Generating whole map image... Please wait.';
            tempMsg.style.position = 'fixed';
            tempMsg.style.top = '50%';
            tempMsg.style.left = '50%';
            tempMsg.style.transform = 'translate(-50%, -50%)';
            tempMsg.style.padding = '20px';
            tempMsg.style.background = 'rgba(0,0,0,0.8)';
            tempMsg.style.color = 'white';
            tempMsg.style.borderRadius = '5px';
            tempMsg.style.zIndex = '9999';
            document.body.appendChild(tempMsg);

            // Use setTimeout to allow the message to render before blocking thread
            setTimeout(async () => {
                try {
                    await exportWholeMapImage(roomRef);
                } catch (err) {
                    console.error("Error generating whole map image:", err);
                    alert("Error generating whole map image. It might be too large. Check console for details.");
                } finally {
                    // Remove the message
                    if (tempMsg.parentNode) {
                        tempMsg.parentNode.removeChild(tempMsg);
                    }
                }
            }, 50); // Short delay

        } else {
            const player = roomRef.presence[roomRef.clientId];
            if (!player || player.x === undefined || player.y === undefined) {
                alert("Could not determine your current location to save the square.");
                return;
            }
            const { mazeX, mazeY } = getPlayerMazeSquare(player);

            // Pass drawing state if currently drawing this square
            let currentDrawing = null;
            if (getDrawingMode()) {
                const drawingSquare = getCurrentDrawingSquare();
                if (drawingSquare && drawingSquare.x === mazeX && drawingSquare.y === mazeY) {
                    currentDrawing = {
                        x: mazeX,
                        y: mazeY,
                        data: getDrawingData()
                    };
                }
            }
            await exportCurrentSquareImage(roomRef, mazeX, mazeY, currentDrawing);
        }
    } catch (error) {
        console.error("Error saving image:", error);
        alert("An error occurred while saving the image. Check the console for details.");
    }
}

// --- Stats Calculation & Display ---
function calculateAndDisplayStats() {
    if (!roomRef) {
        console.error("ButtonHandlers: Room reference not available for stats");
        return;
    }

    const mazeStatsContent = document.getElementById('maze-stats-content');
    const leaderboardContent = document.getElementById('leaderboard-content');

    if (!mazeStatsContent || !leaderboardContent) {
        console.error("ButtonHandlers: Could not find stats modal content elements");
        return;
    }

    const maze = roomRef.roomState.maze || {};
    const peers = roomRef.peers || {};
    const mazeKeys = Object.keys(maze);

    // 1. Maze Size and Bounds
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    let totalSquares = 0;

    mazeKeys.forEach(key => {
        const squareData = maze[key];
        if (squareData && squareData.data) { // Count only squares with actual data
            totalSquares++;
            const [x, y] = key.split(',').map(Number);
            if (!isNaN(x) && !isNaN(y)) {
                minX = Math.min(minX, x);
                maxX = Math.max(maxX, x);
                minY = Math.min(minY, y);
                maxY = Math.max(maxY, y);
            }
        }
    });

    let mazeStatsHtml = `<p>Total Claimed Squares: ${totalSquares}</p>`;
    if (totalSquares > 0) {
        mazeStatsHtml += `<p>Bounds (X): ${minX} to ${maxX}</p>`;
        mazeStatsHtml += `<p>Bounds (Y): ${minY} to ${maxY}</p>`;
    } else {
        mazeStatsHtml += `<p>The maze is empty!</p>`;
    }
    mazeStatsContent.innerHTML = mazeStatsHtml;

    // 2. Leaderboard (Top Contributors)
    const ownerCounts = {};
    mazeKeys.forEach(key => {
        const squareData = maze[key];
        if (squareData && squareData.ownerId && squareData.ownerId !== 'system') {
            const ownerId = squareData.ownerId;
            // Use cached username from squareData if available, otherwise fallback to peers lookup
            const username = squareData.ownerUsername || peers[ownerId]?.username || `User (${ownerId.substring(0, 4)})`;
            
            if (!ownerCounts[ownerId]) {
                ownerCounts[ownerId] = { count: 0, username: username };
            }
            ownerCounts[ownerId].count += 1;
        }
    });

    const leaderboard = Object.entries(ownerCounts)
        .map(([ownerId, data]) => ({
            username: data.username,
            count: data.count
        }))
        .sort((a, b) => b.count - a.count) // Sort descending by count
        .slice(0, 10); // Take top 10

    let leaderboardHtml = '';
    if (leaderboard.length > 0) {
        leaderboardHtml += '<ol>';
        leaderboard.forEach(entry => {
            leaderboardHtml += `<li>${entry.username}: ${entry.count} squares</li>`;
        });
        leaderboardHtml += '</ol>';
    } else {
        leaderboardHtml = '<p>No contributions tracked yet.</p>';
    }
    leaderboardContent.innerHTML = leaderboardHtml;
}