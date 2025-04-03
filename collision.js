// collision.js
// Contains collision detection logic extracted from input.js

import { MAZE_CELL_SIZE, DRAWING_RESOLUTION, PLAYER_COLLISION_RADIUS } from 'config';
import { isWall } from './mazeUtils.js';

/**
 * Calculates the final valid position after moving from (currentX, currentY) by (deltaX, deltaY).
 * Handles collisions with defined walls and sliding.
 * Uses multi-point checking to prevent clipping through thin walls.
 * @param {number} currentX - Starting X position in world units.
 * @param {number} currentY - Starting Y position in world units.
 * @param {number} deltaX - Proposed change in X in world units.
 * @param {number} deltaY - Proposed change in Y in world units.
 * @param {object} mazeData - The current maze state { "x,y": { data: [...], ... } }.
 * @param {boolean} [noClipMode=false] - Whether to ignore wall collisions (admin only).
 * @returns {{x: number, y: number}} - The final valid position { x: finalX, y: finalY } after collision checks.
 */
export function calculateValidMove(currentX, currentY, deltaX, deltaY, mazeData, noClipMode = false) {
    const proposedX = currentX + deltaX;
    const proposedY = currentY + deltaY;

    // If noclip mode is enabled, bypass all collision checks
    if (noClipMode) {
        return { x: proposedX, y: proposedY };
    }

    const distance = Math.sqrt(deltaX * deltaX + deltaY * deltaY);
    if (distance === 0) {
        return { x: currentX, y: currentY }; // No movement
    }

    // Determine step size: Use a fraction of the collision radius, but ensure it's not excessively large.
    // Minimum step size ensures we don't skip over very thin walls.
    // Ensure steps are small enough relative to pixel size, especially with small collision radius.
    const pixelWorldSize = MAZE_CELL_SIZE / DRAWING_RESOLUTION;
    const stepSize = Math.max(PLAYER_COLLISION_RADIUS * 0.5, pixelWorldSize * 0.5); // Smaller steps: half radius or half pixel size
    const numSteps = Math.max(1, Math.ceil(distance / stepSize));

    let potentialX = currentX;
    let potentialY = currentY;

    const moveUnitX = deltaX / distance; // Normalized direction vector
    const moveUnitY = deltaY / distance;

    for (let i = 1; i <= numSteps; i++) {
        const intermediateX = currentX + (deltaX * i / numSteps);
        const intermediateY = currentY + (deltaY * i / numSteps);

        // --- Multi-Point Collision Check ---
        // Check center and points offset by the radius in cardinal directions.
        const checkPoints = [
            { x: intermediateX, y: intermediateY }, // Center
            { x: intermediateX + PLAYER_COLLISION_RADIUS, y: intermediateY }, // Right
            { x: intermediateX - PLAYER_COLLISION_RADIUS, y: intermediateY }, // Left
            { x: intermediateX, y: intermediateY + PLAYER_COLLISION_RADIUS }, // Down
            { x: intermediateX, y: intermediateY - PLAYER_COLLISION_RADIUS }, // Up
            // Optional: Add diagonal checks for even smaller radii / higher precision needs
            //{ x: intermediateX + PLAYER_COLLISION_RADIUS * 0.707, y: intermediateY + PLAYER_COLLISION_RADIUS * 0.707 }, // Down-Right
            //{ x: intermediateX - PLAYER_COLLISION_RADIUS * 0.707, y: intermediateY + PLAYER_COLLISION_RADIUS * 0.707 }, // Down-Left
            //{ x: intermediateX + PLAYER_COLLISION_RADIUS * 0.707, y: intermediateY - PLAYER_COLLISION_RADIUS * 0.707 }, // Up-Right
            //{ x: intermediateX - PLAYER_COLLISION_RADIUS * 0.707, y: intermediateY - PLAYER_COLLISION_RADIUS * 0.707 }, // Up-Left
        ];

        let collisionDetected = false;
        for (const point of checkPoints) {
            // Check ONLY against defined walls within claimed squares
            if (isWall(point.x, point.y, mazeData, { ignoreUnclaimed: true })) {
                collisionDetected = true;
                break; // Stop checking points if collision found
            }
        }
        // --- End Multi-Point Check ---


        if (collisionDetected) {
            // Collision detected. Try sliding from the *last valid position* (potentialX, potentialY).
            // The amount to slide by is the remaining portion of this single step.
            const singleStepDeltaX = (deltaX / numSteps);
            const singleStepDeltaY = (deltaY / numSteps);

            let slid = false;

            // Attempt 1: Try moving only along X axis from the last valid spot
            const slideCheckX = potentialX + singleStepDeltaX;
            // Use multi-point check for the slide attempt as well
            const slideCheckPointsX = [
                { x: slideCheckX, y: potentialY },
                { x: slideCheckX + PLAYER_COLLISION_RADIUS, y: potentialY },
                { x: slideCheckX - PLAYER_COLLISION_RADIUS, y: potentialY },
                { x: slideCheckX, y: potentialY + PLAYER_COLLISION_RADIUS },
                { x: slideCheckX, y: potentialY - PLAYER_COLLISION_RADIUS },
            ];
            let collisionOnSlideX = false;
            for (const point of slideCheckPointsX) {
                if (isWall(point.x, point.y, mazeData, { ignoreUnclaimed: true })) {
                    collisionOnSlideX = true;
                    break;
                }
            }

            if (!collisionOnSlideX) {
                potentialX = slideCheckX;
                // potentialY remains the same
                slid = true;
            } else {
                // Attempt 2: Try moving only along Y axis from the last valid spot
                const slideCheckY = potentialY + singleStepDeltaY;
                // Use multi-point check for the slide attempt as well
                const slideCheckPointsY = [
                    { x: potentialX, y: slideCheckY },
                    { x: potentialX + PLAYER_COLLISION_RADIUS, y: slideCheckY },
                    { x: potentialX - PLAYER_COLLISION_RADIUS, y: slideCheckY },
                    { x: potentialX, y: slideCheckY + PLAYER_COLLISION_RADIUS },
                    { x: potentialX, y: slideCheckY - PLAYER_COLLISION_RADIUS },
                ];
                let collisionOnSlideY = false;
                for (const point of slideCheckPointsY) {
                    if (isWall(point.x, point.y, mazeData, { ignoreUnclaimed: true })) {
                        collisionOnSlideY = true;
                        break;
                    }
                }

                if (!collisionOnSlideY) {
                    // potentialX remains the same
                    potentialY = slideCheckY;
                    slid = true;
                }
            }

            // If no slide was possible, potentialX/Y remain at the last valid position before this step.
            // Stop checking further steps after collision/slide attempt.
            break;
        } else {
            // No collision at this step, update potential position
            potentialX = intermediateX;
            potentialY = intermediateY;
        }
    }
    // At this point, (potentialX, potentialY) is the position after moving and colliding/sliding ONLY with defined walls.
    return { x: potentialX, y: potentialY };
}