// chatToggle.js - Handles toggling the chat (show/hide) functionality.
// This new module replaces the inline toggleChatVisibility code in buttonHandlers.js.
export function initChatToggle() {
  const toggleChatButton = document.getElementById('toggle-chat-button');
  const chatContainer = document.getElementById('chat-container');
  if (!toggleChatButton || !chatContainer) {
    console.error("ChatToggle: Required elements not found.");
    return;
  }
  // Assume chat is visible by default
  let isVisible = true;
  // Set initial state if needed
  toggleChatButton.addEventListener('click', () => {
    isVisible = !isVisible;
    // Toggle the chat container display: use 'flex' (the original visible style) when showing and 'none' when hidden.
    chatContainer.style.display = isVisible ? 'flex' : 'none';
    // Update the button icon/text.
    toggleChatButton.textContent = isVisible ? '💬' : '🗨️';
  });
}