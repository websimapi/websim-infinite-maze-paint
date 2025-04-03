// chat.js

import { CHAT_MESSAGE_MAX_LENGTH } from 'config';

let roomRef;
let messagesContainerRef;
let inputElementRef;
let lastMessageTimestamp = 0;
const MAX_MESSAGES_DISPLAY = 100; // Limit messages kept in the DOM

export function initChat(_room, _messagesContainer, _inputElement) {
    roomRef = _room;
    messagesContainerRef = _messagesContainer;
    inputElementRef = _inputElement;

    if (!roomRef || !messagesContainerRef || !inputElementRef) {
        console.error("Chat init failed: Missing required elements or room reference.");
        return;
    }

    // Event listener for sending messages
    inputElementRef.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            event.preventDefault(); // Prevent default form submission/newline
            const message = inputElementRef.value.trim();
            if (message) {
                sendMessage(message);
                inputElementRef.value = ''; // Clear input field
            }
        }
    });

    // Prevent game input (like pointer lock) when chat input is focused
    inputElementRef.addEventListener('focus', () => {
        console.log("Chat input focused");
        // We might need a more robust way to signal input module to pause
    });
    inputElementRef.addEventListener('blur', () => {
        console.log("Chat input blurred");
        // Signal input module to resume?
    });

    console.log("Chat initialized.");
    // Display initial messages on load
    handleRoomStateUpdate(roomRef.roomState);
}

function displayMessage(username, message, timestamp, isSelf = false, isSystem = false) {
    if (!messagesContainerRef) return;

    const messageElement = document.createElement('p');
    const usernameSpan = document.createElement('span');
    usernameSpan.classList.add('message-username');
    usernameSpan.textContent = username + ':';

    const messageSpan = document.createElement('span');
    messageSpan.textContent = ' ' + message; // Add space after username

    if (isSystem) {
        messageElement.classList.add('message-system');
        // Italicize system messages
        const italicElement = document.createElement('em');
        italicElement.textContent = message;
        messageElement.appendChild(italicElement);
    } else {
         messageElement.appendChild(usernameSpan);
         messageElement.appendChild(messageSpan);
    }

    if (isSelf) {
        messageElement.classList.add('message-self');
    }

    messageElement.dataset.timestamp = timestamp; // Store timestamp for potential cleanup

    messagesContainerRef.appendChild(messageElement);

    // Keep chat scrolled to the bottom
    messagesContainerRef.scrollTop = messagesContainerRef.scrollHeight;

    // Optional: Limit DOM nodes
    if (messagesContainerRef.children.length > MAX_MESSAGES_DISPLAY) {
        messagesContainerRef.removeChild(messagesContainerRef.firstElementChild);
    }
}

// Sends a message from the current user
function sendMessage(message) {
    if (!roomRef || !message) return;

    // Truncate message if it exceeds the max length
    const truncatedMessage = message.slice(0, CHAT_MESSAGE_MAX_LENGTH);

    const timestamp = Date.now();
    const messageId = `${timestamp}-${roomRef.clientId}`; // Unique ID
    const username = roomRef.peers[roomRef.clientId]?.username || 'User';

    // Store message in room state under a 'chat' object, using the unique ID as key
    roomRef.updateRoomState({
        chat: {
            [messageId]: {
                username: username,
                message: truncatedMessage, // Use truncated message
                timestamp: timestamp,
                clientId: roomRef.clientId // Include sender ID
            }
        }
    });
}

// Function to send a system message (e.g., for map reset or moderation)
export function sendSystemMessage(message) {
    if (!roomRef || !message) return;

    const timestamp = Date.now();
    const messageId = `${timestamp}-system-${Math.random().toString(16).substring(2, 8)}`; // Unique ID for system message

    // Store message in room state under a 'chat' object
    roomRef.updateRoomState({
        chat: {
            [messageId]: {
                username: 'System', // Special username
                message: message, // System messages aren't truncated here, assuming they are controlled
                timestamp: timestamp,
                clientId: 'system' // Special client ID
            }
        }
    });
}

// Function to be called from game.js when room state updates
export function handleRoomStateUpdate(currentRoomState) {
    if (!messagesContainerRef || !currentRoomState || !currentRoomState.chat) {
        return; // Nothing to do if chat state doesn't exist
    }

    const chatMessages = currentRoomState.chat;
    const messageIds = Object.keys(chatMessages);

    // Sort messages by timestamp to ensure correct order
    messageIds.sort((a, b) => {
        const tsA = chatMessages[a]?.timestamp || 0;
        const tsB = chatMessages[b]?.timestamp || 0;
        return tsA - tsB;
    });

    let newMessagesFound = false;
    messageIds.forEach(messageId => {
        const messageData = chatMessages[messageId];
        // Check if message exists, has a timestamp, and is newer than the last one processed
        if (messageData && messageData.timestamp && messageData.timestamp > lastMessageTimestamp) {
            const isSelf = messageData.clientId === roomRef.clientId;
            const isSystem = messageData.clientId === 'system';
            displayMessage(messageData.username, messageData.message, messageData.timestamp, isSelf, isSystem);
            lastMessageTimestamp = messageData.timestamp; // Update last processed timestamp
            newMessagesFound = true;
        }
    });

    if (newMessagesFound) {
        console.log(`Processed chat messages up to timestamp ${lastMessageTimestamp}`);
    }

    // Simple cleanup: remove very old messages from state (e.g., older than 1 hour)
    // Note: This might conflict if multiple clients try to clean up. A more robust
    // server-side or leader-based cleanup would be better. For now, let it grow.
    // const oneHourAgo = Date.now() - (60 * 60 * 1000);
    // const cleanupUpdates = {};
    // let needsCleanup = false;
    // messageIds.forEach(id => {
    //     if (chatMessages[id]?.timestamp < oneHourAgo) {
    //         cleanupUpdates[id] = null;
    //         needsCleanup = true;
    //     }
    // });
    // if (needsCleanup) {
    //     console.log("Cleaning up old chat messages...");
    //     roomRef.updateRoomState({ chat: cleanupUpdates });
    // }
}