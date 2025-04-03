// config.js
// REMOVED GRID_SIZE as it was causing confusion. World units are the base.
export const MAZE_CELL_SIZE = 20; // Size of one maze square in WORLD UNITS.
export const DRAWING_RESOLUTION = 100; // Internal grid size for drawing within one maze square (e.g., 100x100). Higher means more detail.
// Define player size in WORLD UNITS now.
export const PLAYER_WORLD_SIZE = 1; // Visual size of the player in world units (diameter)
// Reduce collision radius slightly more to fit 1-pixel gaps (1 pixel = CELL_SIZE / RESOLUTION = 0.2 units wide)
export const PLAYER_COLLISION_RADIUS = 0.09; // Player collision radius in world units. Allows fitting in 1-pixel gaps.
export const MOUSE_SENSITIVITY = 0.01; // Player movement speed factor relative to mouse movement (Pointer Lock)
export const PLAYER_COLOR = 'blue'; // Default color if avatar fails
export const OTHER_PLAYER_COLOR = 'red'; // Default color if avatar fails
export const DRAWING_AREA_BORDER_COLOR = 'rgba(0, 255, 0, 0.7)'; // Border around the square being edited
export const SELECTED_COLOR_BORDER = '3px solid #000'; // Border for the selected palette color
export const SELECTED_BRUSH_BORDER = '3px solid blue'; // Border for the selected brush size

// --- Input Speeds ---
// Max world units per second for continuous movement (Joystick/Keyboard)
export const PLAYER_CONTINUOUS_MOVE_SPEED = 10.0; // Renamed from JOYSTICK_MAX_SPEED
// Mobile Joystick configuration (deadzone only now)
export const JOYSTICK_DEADZONE = 0.1; // Ignore joystick input below this magnitude (0 to 1)

// Zoom configuration
export const INITIAL_ZOOM = 25.0; // Initial zoom level
export const MIN_ZOOM = 0.5; // Minimum zoom level (much more zoomed out)
export const MAX_ZOOM = 80.0; // Maximum zoom level (reduced from 120.0)
// BASE zoom sensitivity. This will be dynamically adjusted based on current zoom level.
// Significantly increased base sensitivity for faster zooming overall.
export const ZOOM_SENSITIVITY_BASE = 0.001; // Increased base sensitivity from 0.0003

// Brush sizes (radius in internal drawing resolution units)
export const BRUSH_SIZES = [0.5, 1, 3, 5, 8, 15]; // New sizes: 0.5, 1, 3, 5, 8, 15
export const DEFAULT_BRUSH_INDEX = 2; // Default to the third brush size (index 2 = size 3 radius)

// Map Reset Vote Threshold
export const RESET_VOTE_THRESHOLD = 0.6; // 60% of connected players needed to reset

// --- Chat ---
export const CHAT_MESSAGE_MAX_LENGTH = 150; // Max characters per chat message

// --- Edit Feature ---
export const EDIT_TIME_LIMIT_MS = 2 * 60 * 1000; // 2 minutes in milliseconds

// Palette: Colors marked with isWall: false are floors (passable).
// Colors marked with isWall: true are walls (blocking).
// Index 0 MUST be a floor color used for initializing empty cells and background.
// Maze state structure for `maze`: { "x,y": { data: [[...]], ownerId: "...", ownerUsername: "..." } }
export const PALETTE = [
    // Floor Colors (Passable - LIGHT & Colorful)
    { name: 'White Floor', color: '#FFFFFF', isWall: false }, // Default floor (index 0) MUST BE FLOOR (White)
    { name: 'Yellow', color: '#FFFF63', isWall: false },      // Yellow (Changed from Light Yellow)
    { name: 'Pale Green', color: '#98FB98', isWall: false },   // Pale Green
    { name: 'Light Blue', color: '#ADD8E6', isWall: false },   // Light Blue
    { name: 'Pink', color: '#FFB6C1', isWall: false },         // Light Pink
    { name: 'Lavender', color: '#E6E6FA', isWall: false },     // Lavender
    { name: 'Aquamarine', color: '#7FFFD4', isWall: false },   // Aquamarine (Changed from Mint Cream)
    { name: 'Peach Puff', color: '#FFDAB9', isWall: false },   // Peach

    // Wall Colors (Blocking - DARK & Colorful)
    { name: 'Black Wall', color: '#000000', isWall: true },    // Default wall (index 8) - Black
    { name: 'Navy Blue', color: '#000080', isWall: true },    // Navy
    { name: 'Forest Green', color: '#228B22', isWall: true },  // Forest Green
    { name: 'Maroon', color: '#800000', isWall: true },       // Maroon
    { name: 'Indigo', color: '#4B0082', isWall: true },       // Indigo
    { name: 'Dark Slate Gray', color: '#2F4F4F', isWall: true },// Dark Slate Gray
    { name: 'Saddle Brown', color: '#8B4513', isWall: true }, // Saddle Brown
    { name: 'Purple', color: '#800080', isWall: true },       // Purple
];

export const DEFAULT_FLOOR_INDEX = 0; // Index in PALETTE for the default floor color (White)
export const DEFAULT_WALL_INDEX = 8; // Index in PALETTE for the initial drawing color (Black Wall)