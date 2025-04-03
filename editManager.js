// editManager.js - Handles checking eligibility and displaying the "Edit Square" button

import { EDIT_TIME_LIMIT_MS } from 'config';
import { getPlayerMazeSquare } from './mazeUtils.js';
import { startDrawing } from './drawing.js'; // Import startDrawing to initiate edit

let roomRef = null;
let editButtonRef = null;
let currentEditTarget = null; // { x: number, y: number } | null
let editButtonClickListener = null; // Store the listener to remove it later

/**
 * Initializes the edit manager.
 * @param {object} _room - The Websim room object.
 */
export function initEditManager(_room) {
    roomRef = _room;
    editButtonRef = document.getElementById('edit-square-button');

    if (!editButtonRef) {
        console.error("EditManager: Could not find the 'edit-square-button' element.");
    } else {
        // Make the button always visible block-level element by default
        editButtonRef.style.display = 'block';
        // Disable it initially until eligibility is checked
        editButtonRef.disabled = true;
        editButtonRef.classList.add('disabled'); // Add disabled class for styling
        editButtonRef.title = "Enter a square you drew recently to edit it";
    }

    console.log("Edit Manager initialized.");
}

/**
 * Checks if the player is inside an owned square eligible for editing and updates the button state.
 * To be called when player position or maze state potentially changes.
 * @param {number} playerX - Current world X coordinate of the player.
 * @param {number} playerY - Current world Y coordinate of the player.
 */
export function checkEditEligibility(playerX, playerY) {
    if (!roomRef || !editButtonRef) {
        return; // Cannot proceed without refs
    }

    // Ensure button is always displayed
    editButtonRef.style.display = 'block';

    if (!roomRef.roomState?.maze) {
        // Disable if maze state is unavailable
        editButtonRef.disabled = true;
        editButtonRef.classList.add('disabled');
        editButtonRef.title = "Cannot determine edit eligibility";
        // Remove listener if button is disabled
        if (editButtonClickListener) {
            editButtonRef.removeEventListener('click', editButtonClickListener);
            editButtonClickListener = null;
        }
        currentEditTarget = null;
        return;
    }


    const { mazeX, mazeY } = getPlayerMazeSquare({ x: playerX, y: playerY });
    const mazeKey = `${mazeX},${mazeY}`;
    const squareData = roomRef.roomState.maze[mazeKey];

    let isEligible = false;
    let eligibleTarget = null;
    let eligibilityReason = "Enter a square you drew recently to edit it";

    if (squareData) {
        const isOwned = squareData.ownerId === roomRef.clientId;
        const hasTimestamp = !!squareData.lastEditTimestamp;
        const isWithinTime = hasTimestamp && (Date.now() - squareData.lastEditTimestamp <= EDIT_TIME_LIMIT_MS);
        const isNotStartSquare = !(mazeX === 0 && mazeY === 0);

        if (!isOwned) {
            eligibilityReason = "You do not own this square";
        } else if (!isNotStartSquare) {
             eligibilityReason = "Cannot edit the Start Square";
        } else if (!hasTimestamp) {
            eligibilityReason = "Square missing edit timestamp";
        } else if (!isWithinTime) {
            const timeRemaining = EDIT_TIME_LIMIT_MS - (Date.now() - squareData.lastEditTimestamp);
            const minutesLeft = Math.floor(timeRemaining / 60000);
            const secondsLeft = Math.floor((timeRemaining % 60000) / 1000);
            eligibilityReason = `Edit time limit expired`; // (${minutesLeft}m ${secondsLeft}s ago)`; // Keep it simple
        } else {
            // All conditions met
            isEligible = true;
            eligibleTarget = { x: mazeX, y: mazeY };
            eligibilityReason = `Click to edit square (${mazeX}, ${mazeY})`;
        }
    } else {
         eligibilityReason = "Enter a square you drew recently to edit it";
    }


    // Update button state based on eligibility
    editButtonRef.disabled = !isEligible;
    editButtonRef.title = eligibilityReason; // Update tooltip
    if (isEligible) {
        editButtonRef.classList.remove('disabled'); // Remove disabled class
        // Check if the target is different from the current one, or if no listener exists
        if (!currentEditTarget || currentEditTarget.x !== eligibleTarget.x || currentEditTarget.y !== eligibleTarget.y || !editButtonClickListener) {
            currentEditTarget = eligibleTarget;

            // Remove previous listener if it exists
            if (editButtonClickListener) {
                editButtonRef.removeEventListener('click', editButtonClickListener);
            }

            // Create and add new listener
            editButtonClickListener = () => handleEditClick(currentEditTarget.x, currentEditTarget.y);
            editButtonRef.addEventListener('click', editButtonClickListener);
            // console.log(`EditManager: Added listener for square (${currentEditTarget.x}, ${currentEditTarget.y})`);
        }
    } else {
        editButtonRef.classList.add('disabled'); // Add disabled class
        // Remove listener if button is disabled
        if (editButtonClickListener) {
            editButtonRef.removeEventListener('click', editButtonClickListener);
            editButtonClickListener = null;
            // console.log(`EditManager: Removed listener, no eligible square.`);
        }
        currentEditTarget = null;
    }
}

/**
 * Handles the click event for the "Edit" button.
 * @param {number} mazeX - The X coordinate of the square to edit.
 * @param {number} mazeY - The Y coordinate of the square to edit.
 */
function handleEditClick(mazeX, mazeY) {
    // Double-check eligibility right before starting, in case state changed rapidly
    const player = roomRef.presence?.[roomRef.clientId];
    if (!player) return;
    
    const { mazeX: currentMazeX, mazeY: currentMazeY } = getPlayerMazeSquare(player);
    const mazeKey = `${currentMazeX},${currentMazeY}`;
    const squareData = roomRef.roomState?.maze?.[mazeKey];

    if (currentMazeX !== mazeX || currentMazeY !== mazeY ||
        !squareData ||
        squareData.ownerId !== roomRef.clientId ||
        !squareData.lastEditTimestamp ||
        (Date.now() - squareData.lastEditTimestamp > EDIT_TIME_LIMIT_MS) ||
        (mazeX === 0 && mazeY === 0))
    {
        console.warn(`EditManager: Edit cancelled, eligibility lost for square (${mazeX}, ${mazeY}).`);
        // Re-run eligibility check to update button state correctly
        checkEditEligibility(player.x, player.y);
        return;
    }
    
    console.log(`EditManager: Edit button clicked for square (${mazeX}, ${mazeY}). Starting drawing...`);
    if (editButtonRef) {
        // Hide button immediately while drawing controls are shown
        // Note: style.css rule also hides it when #controls are visible
        editButtonRef.style.display = 'none';
    }
    startDrawing(mazeX, mazeY); // Call drawing.js function to start the edit
}