import { initGame } from 'setup';
// No imports needed here, everything handled by setup

// WebsimSocket is globally available
const room = new WebsimSocket();

// Initialize the game
initGame(room).catch(error => {
  console.error("Failed to initialize Websim room or game:", error);
  // Display an error message to the user
  document.body.innerHTML = `<div style="color: red; text-align: center; padding: 20px;">Error connecting to multiplayer service. Please try refreshing. Details: ${error.message || 'Unknown'}</div>`;
});