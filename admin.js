// admin.js - Handles the moderation panel for designated admins

import { teleportPlayersInSquare } from './teleportUtils.js'; // Add this import at the top
import { isAuthorizedAdmin, showUnauthorizedError } from './adminAuth.js'; // Add this import at the top

let roomRef;
let resetMapFuncRef; // Function reference from mapManager
let adminPanel = null;
let adminButton = null; // Reference to the toggle button
let isPanelVisible = false;
const ADMIN_USERNAME = "BookwormKevin"; // The username allowed to access the panel

/**
 * Creates the HTML structure for the admin panel.
 */
function createAdminPanel() {
    if (adminPanel) return; // Already created

    adminPanel = document.createElement('div');
    adminPanel.id = 'admin-panel';
    adminPanel.style.display = 'none'; // Initially hidden

    adminPanel.innerHTML = `
        <h3>Admin Panel</h3>
        <div class="admin-section">
            <h4>Delete Square</h4>
            <label for="admin-delete-x">X:</label>
            <input type="number" id="admin-delete-x" name="admin-delete-x" step="1">
            <label for="admin-delete-y">Y:</label>
            <input type="number" id="admin-delete-y" name="admin-delete-y" step="1">
            <button id="admin-delete-button">Delete</button>
        </div>
        <div class="admin-section">
            <h4>Movement Options</h4>
            <label>
                <input type="checkbox" id="admin-noclip-checkbox"> NoClip Mode (Walk through walls)
            </label>
        </div>
        <div class="admin-section">
            <h4>Display Options</h4>
            <label>
                <input type="checkbox" id="admin-show-coords-checkbox"> Show Coordinates on Squares
            </label>
        </div>
        <hr>
        <div class="admin-section">
            <h4>Reset Map</h4>
            <button id="admin-reset-map-button">Reset Entire Map</button>
        </div>
        <button id="admin-close-button" class="modal-close" style="position: absolute; top: 5px; right: 10px;">&times;</button>
    `;

    document.body.appendChild(adminPanel);

    // Add event listeners for panel content
    document.getElementById('admin-delete-button')?.addEventListener('click', handleDeleteSquare);
    document.getElementById('admin-reset-map-button')?.addEventListener('click', handleResetMap);
    document.getElementById('admin-close-button')?.addEventListener('click', toggleAdminPanel);
    document.getElementById('admin-noclip-checkbox')?.addEventListener('change', handleNoClipToggle);
    document.getElementById('admin-show-coords-checkbox')?.addEventListener('change', handleShowCoordsToggle);
}

/**
 * Updates the visibility of the admin toggle button based on the user.
 */
function showAdminButtonIfAdmin() {
    if (!adminButton) {
        adminButton = document.getElementById('admin-panel-button');
        if (!adminButton) return; // Button not found in DOM yet
    }
    const currentUser = roomRef?.peers?.[roomRef.clientId];
    const isAdmin = currentUser && currentUser.username === ADMIN_USERNAME;
    adminButton.style.display = isAdmin ? 'flex' : 'none'; // Use flex to match other buttons
}

/**
 * Toggles the visibility of the admin panel itself.
 */
function toggleAdminPanel() {
    if (!adminPanel) createAdminPanel(); // Ensure panel exists

    const currentUser = roomRef?.peers?.[roomRef.clientId];
    if (!currentUser || currentUser.username !== ADMIN_USERNAME) {
         // If somehow triggered by non-admin, ensure it's hidden
         if (adminPanel) adminPanel.style.display = 'none';
         isPanelVisible = false;
         return;
    }

    isPanelVisible = !isPanelVisible;
    if (adminPanel) {
        adminPanel.style.display = isPanelVisible ? 'block' : 'none';
    }
}

/**
 * Handles the keydown event to listen for the admin panel toggle key.
 * @param {KeyboardEvent} event
 */
function handleKeyDown(event) {
    // Check if the user is the designated admin
    const currentUser = roomRef?.peers?.[roomRef.clientId];
    if (!currentUser || currentUser.username !== ADMIN_USERNAME) {
        // If panel exists and is visible, allow non-admin to hide it with the key
        if (adminPanel && isPanelVisible && event.key === '`') {
            event.preventDefault(); // Prevent typing ` if an input is focused
            toggleAdminPanel();
        }
        return;
    }

    // Toggle panel on backtick key (`) for admin
    if (event.key === '`') {
        event.preventDefault(); // Prevent typing the character if an input is focused
        toggleAdminPanel();
    }
}

/**
 * Handles the "Delete Square" button click.
 */
function handleDeleteSquare() {
    // Add authorization check before proceeding
    if (!isAuthorizedAdmin(roomRef)) {
        showUnauthorizedError("square deletion");
        return;
    }
    
    const inputX = document.getElementById('admin-delete-x');
    const inputY = document.getElementById('admin-delete-y');

    if (!inputX || !inputY) return;

    const mazeX = parseInt(inputX.value, 10);
    const mazeY = parseInt(inputY.value, 10);

    if (isNaN(mazeX) || isNaN(mazeY)) {
        alert("Admin Error: Please enter valid integer coordinates for X and Y.");
        return;
    }

    // Prevent deleting the start square
    if (mazeX === 0 && mazeY === 0) {
        alert("Admin Error: Cannot delete the Start Square (0, 0).");
        return;
    }

    const mazeKey = `${mazeX},${mazeY}`;

    console.log(`ADMIN ACTION: Deleting square ${mazeKey}`);
    
    // First, teleport any players who might be within this square
    teleportPlayersInSquare(roomRef, mazeX, mazeY);
    
    // Then delete the square
    roomRef.updateRoomState({
        maze: {
            [mazeKey]: null // Setting to null deletes the key
        },
        // Also ensure any drawing claim is removed
        drawingSquares: {
            [mazeKey]: null
        }
    });
}

/**
 * Handles the "Reset Map" button click.
 */
function handleResetMap() {
    // Add authorization check before proceeding
    if (!isAuthorizedAdmin(roomRef)) {
        showUnauthorizedError("map reset");
        return;
    }
    
    if (!resetMapFuncRef) {
        alert("Admin Error: Reset Map function is not available.");
        console.error("Admin Error: resetMapFuncRef is not defined.");
        return;
    }

    if (window.confirm("ADMIN ACTION: Are you sure you want to reset the ENTIRE map? This will delete all squares (except Start) and teleport all players.")) {
        console.log("ADMIN ACTION: Triggering full map reset.");
        // Call the reset function passed from mapManager, indicating admin initiator
        resetMapFuncRef("Admin");
        alert("Map reset initiated.");
        toggleAdminPanel(); // Close panel after reset
    }
}

/**
 * Handles the NoClip checkbox state change
 */
function handleNoClipToggle(event) {
    // Add authorization check before proceeding
    if (!isAuthorizedAdmin(roomRef)) {
        // Reset checkbox to original state
        event.target.checked = !event.target.checked;
        showUnauthorizedError("NoClip toggle");
        return;
    }
    
    const isNoClipEnabled = event.target.checked;
    
    if (!roomRef) return;
    
    console.log(`ADMIN ACTION: NoClip mode ${isNoClipEnabled ? 'enabled' : 'disabled'}`);
    
    // Store the noclip setting in the admin's presence
    roomRef.updatePresence({
        adminNoClip: isNoClipEnabled
    });
}

/**
 * Handles the Show Coordinates checkbox state change
 */
function handleShowCoordsToggle(event) {
    // Add authorization check before proceeding
    if (!isAuthorizedAdmin(roomRef)) {
        // Reset checkbox to original state
        event.target.checked = !event.target.checked;
        showUnauthorizedError("coordinate display toggle");
        return;
    }
    
    const isShowCoordsEnabled = event.target.checked;
    
    if (!roomRef) return;
    
    console.log(`ADMIN ACTION: Show coordinates ${isShowCoordsEnabled ? 'enabled' : 'disabled'}`);
    
    // Store the show coordinates setting in the admin's presence
    roomRef.updatePresence({
        adminShowCoords: isShowCoordsEnabled
    });
}

/**
 * Initializes the admin functionality.
 * @param {object} _room - The Websim room object.
 * @param {function} _resetMapFunc - Reference to the mapManager's resetMap function.
 */
export function initAdmin(_room, _resetMapFunc) {
    roomRef = _room;
    resetMapFuncRef = _resetMapFunc;

    // Create panel structure, get button reference, add listener for button
    createAdminPanel();
    adminButton = document.getElementById('admin-panel-button');
    if (adminButton) {
        adminButton.addEventListener('click', toggleAdminPanel); // Add listener to button
    } else {
        console.error("Admin Init: Could not find admin panel button element.");
    }

    // Add keydown listener to the document for the backtick toggle
    document.addEventListener('keydown', handleKeyDown);

    // Perform initial check for button visibility (peers might not be ready yet)
    showAdminButtonIfAdmin();

    console.log("Admin module initialized. Press ` key or use button as 'BookwormKevin' to toggle panel.");
}

/**
 * Exposed function to update button visibility, called from setup.js presence subscription.
 */
export function updateAdminButtonVisibility() {
    showAdminButtonIfAdmin();
}