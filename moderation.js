// moderation.js - Handles AI-based content moderation for drawings

import {
    DRAWING_RESOLUTION, PALETTE, DEFAULT_FLOOR_INDEX
} from 'config';
import { teleportPlayersInSquare } from './teleportUtils.js';

/**
 * Creates a PNG data URL from drawing data (2D array of palette indices).
 * @param {Array<Array<number>>} drawingData - The 2D array of palette indices.
 * @returns {Promise<string>} A promise that resolves with the data URL string.
 */
async function createImageDataUrlFromDrawing(drawingData) {
    const offscreenCanvas = document.createElement('canvas');
    offscreenCanvas.width = DRAWING_RESOLUTION;
    offscreenCanvas.height = DRAWING_RESOLUTION;
    const ctx = offscreenCanvas.getContext('2d', { alpha: false });
    if (!ctx) {
        throw new Error("Could not create offscreen canvas context for moderation image");
    }

    // Fill background with default floor color first
    ctx.fillStyle = PALETTE[DEFAULT_FLOOR_INDEX]?.color || '#FFFFFF';
    ctx.fillRect(0, 0, DRAWING_RESOLUTION, DRAWING_RESOLUTION);

    // Draw the pixels from the drawing data
    for (let y = 0; y < DRAWING_RESOLUTION; y++) {
        if (!drawingData[y] || !Array.isArray(drawingData[y])) continue;
        for (let x = 0; x < DRAWING_RESOLUTION; x++) {
            if (drawingData[y][x] === undefined || drawingData[y][x] === null) continue;

            let colorIndex = drawingData[y][x];
            if (colorIndex < 0 || colorIndex >= PALETTE.length || !PALETTE[colorIndex]) {
                colorIndex = DEFAULT_FLOOR_INDEX; // Fallback
            }

            const paletteEntry = PALETTE[colorIndex];
             if (!paletteEntry) {
                 ctx.fillStyle = PALETTE[DEFAULT_FLOOR_INDEX]?.color || '#FFFFFF';
             } else {
                  ctx.fillStyle = paletteEntry.color;
             }

            ctx.fillRect(x, y, 1, 1); // Draw single pixel
        }
    }

    return offscreenCanvas.toDataURL('image/png');
}

/**
 * Checks if the provided drawing data is safe for work using an AI model.
 * @param {Array<Array<number>>} drawingData - The 2D array of palette indices.
 * @param {string} mazeKey - The maze coordinates in 'x,y' format for the square
 * @returns {Promise<{isSfw: boolean, reason: string | null}>} - A promise resolving to the moderation result. Defaults to SFW if check fails.
 */
export async function checkDrawingSfw(drawingData, mazeKey) {
    console.log("Moderation: Generating image for AI check...");
    try {
        const imageDataUrl = await createImageDataUrlFromDrawing(drawingData);
        console.log("Moderation: Sending image to AI for analysis...");

        // --- Call LLM for Moderation ---
        const completion = await websim.chat.completions.create({
            messages: [
                {
                    role: "system",
                    content: `Analyze the provided image, which is user-created pixel art for a game. Determine if the content is safe for work (SFW) and generally appropriate for all audiences.

Focus ONLY on blocking explicit content like:
1. Pornographic/sexual imagery
2. Realistic graphic violence 
3. Hate symbols (e.g., swastikas)

BE LENIENT with:
- Text-based content (even if mildly inappropriate)
- Stylized/cartoon violence
- Crude humor or mild profanity
- Political or social commentary

Err on the side of permissiveness unless the content is clearly pornographic or contains hate symbols. Remember these are pixelated, low-resolution drawings.

Respond ONLY with JSON matching this schema, and absolutely no other text:
{
  "isSfw": boolean, // true if safe for work, false only if explicitly pornographic/hateful
  "reason": string | null // Brief explanation if not SFW, null otherwise
}`,
                },
                {
                    role: "user",
                    content: [
                        {
                            type: "text",
                            text: "Is this pixel art image safe for work?"
                        },
                        {
                            type: "image_url",
                            image_url: { url: imageDataUrl },
                        },
                    ],
                },
            ],
            json: true, // Request JSON output
        });
        // --- End LLM Call ---

        console.log("Moderation: AI response received.");
        const result = JSON.parse(completion.content);

        // Validate the structure of the response
        if (typeof result?.isSfw !== 'boolean') {
             console.warn("Moderation: AI response missing or invalid 'isSfw' field. Defaulting to SFW.", result);
             return { isSfw: true, reason: 'AI response format invalid.' };
        }

        console.log("Moderation: Check complete.", result);
        return {
            isSfw: result.isSfw,
            // Ensure reason is null if SFW, and a string (even empty) if NSFW
            reason: result.isSfw ? null : (typeof result.reason === 'string' ? result.reason : 'Content deemed inappropriate.')
        };

    } catch (error) {
        console.error("Moderation: Error during AI check:", error);
        // Default to SFW in case of any error during the process
        return { isSfw: true, reason: 'Moderation check failed.' };
    }
}