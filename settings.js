// settings.js - Handles user configurable settings and preferences

import { teleportToStart } from './teleportUtils.js';

// Default values from config
let defaultKeyboardSpeed = 10.0;
let defaultMouseSensitivity = 0.01;

// References
let roomRef;
let settingsButtonRef;
let settingsModalRef;
let closeSettingsModalButtonRef;

// Settings inputs
let keyboardSpeedSliderRef;
let keyboardSpeedValueRef;
let mouseSensitivitySliderRef;
let mouseSensitivityValueRef;
let teleportHomeButtonRef;

// Settings values
let currentKeyboardSpeed = defaultKeyboardSpeed;
let currentMouseSensitivity = defaultMouseSensitivity;

/**
 * Initializes the settings module and UI
 * @param {object} _room - The Websim room reference
 */
export function initSettings(_room) {
    roomRef = _room;
    
    // Get references to DOM elements
    settingsButtonRef = document.getElementById('settings-button');
    settingsModalRef = document.getElementById('settings-modal');
    closeSettingsModalButtonRef = settingsModalRef?.querySelector('.modal-close');
    keyboardSpeedSliderRef = document.getElementById('keyboard-speed');
    keyboardSpeedValueRef = document.getElementById('keyboard-speed-value');
    mouseSensitivitySliderRef = document.getElementById('mouse-sensitivity');
    mouseSensitivityValueRef = document.getElementById('mouse-sensitivity-value');
    teleportHomeButtonRef = document.getElementById('teleport-home-button');
    
    if (!settingsButtonRef || !settingsModalRef || !closeSettingsModalButtonRef || 
        !keyboardSpeedSliderRef || !keyboardSpeedValueRef || 
        !mouseSensitivitySliderRef || !mouseSensitivityValueRef || 
        !teleportHomeButtonRef) {
        console.error("Settings: Could not find all required DOM elements");
        return;
    }
    
    // Setup event listeners
    settingsButtonRef.addEventListener('click', openSettingsModal);
    closeSettingsModalButtonRef.addEventListener('click', closeSettingsModal);
    settingsModalRef.addEventListener('click', (event) => {
        if (event.target === settingsModalRef) {
            closeSettingsModal();
        }
    });
    
    // Keyboard speed slider
    keyboardSpeedSliderRef.addEventListener('input', handleKeyboardSpeedChange);
    
    // Mouse sensitivity slider
    mouseSensitivitySliderRef.addEventListener('input', handleMouseSensitivityChange);
    
    // Teleport home button
    teleportHomeButtonRef.addEventListener('click', handleTeleportHome);
    
    // Set initial values
    keyboardSpeedSliderRef.value = defaultKeyboardSpeed;
    keyboardSpeedValueRef.textContent = defaultKeyboardSpeed.toFixed(1);
    mouseSensitivitySliderRef.value = defaultMouseSensitivity;
    mouseSensitivityValueRef.textContent = defaultMouseSensitivity.toFixed(3);
    
    console.log("Settings module initialized");
}

// --- Modal Control ---
function openSettingsModal() {
    settingsModalRef.style.display = 'block';
}

function closeSettingsModal() {
    settingsModalRef.style.display = 'none';
}

// --- Event Handlers ---
function handleKeyboardSpeedChange(event) {
    const newValue = parseFloat(event.target.value);
    currentKeyboardSpeed = newValue;
    keyboardSpeedValueRef.textContent = newValue.toFixed(1);
    updateContinuousMoveSpeed(newValue);
}

function handleMouseSensitivityChange(event) {
    const newValue = parseFloat(event.target.value);
    currentMouseSensitivity = newValue;
    mouseSensitivityValueRef.textContent = newValue.toFixed(3);
    updateMouseSensitivity(newValue);
}

function handleTeleportHome() {
    if (!roomRef) return;
    
    teleportToStart(roomRef);
    closeSettingsModal(); // Close settings after teleporting
}

// --- Getters for other modules ---
export function getKeyboardSpeed() {
    return currentKeyboardSpeed;
}

export function getMouseSensitivity() {
    return currentMouseSensitivity;
}

// --- Integration with other modules ---

/**
 * Updates the continuous movement speed in input.js
 * @param {number} speed - The new speed value
 */
function updateContinuousMoveSpeed(speed) {
    if (typeof window.setPlayerContinuousMoveSpeed === 'function') {
        window.setPlayerContinuousMoveSpeed(speed);
    } else {
        console.warn("Settings: setPlayerContinuousMoveSpeed function not available");
    }
}

/**
 * Updates the mouse sensitivity in input.js
 * @param {number} sensitivity - The new sensitivity value
 */
function updateMouseSensitivity(sensitivity) {
    if (typeof window.setMouseSensitivity === 'function') {
        window.setMouseSensitivity(sensitivity);
    } else {
        console.warn("Settings: setMouseSensitivity function not available");
    }
}