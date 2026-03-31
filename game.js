// ============================================================
// ECHOES BEFORE DAWN — game.js
// This file controls all the game logic.
// ============================================================


// ── DIFFICULTY SETTINGS ──────────────────────────────────────
// Each mode has a time limit (seconds), a flow target to win,
// and a timerStep (how fast the sunrise bar fills each second)
const DIFFICULTIES = {
    easy:   { label: 'Easy',   time: 90, target: 70,  timerStep: 1.1 },
    normal: { label: 'Normal', time: 60, target: 80,  timerStep: 1.7 },
    hard:   { label: 'Hard',   time: 40, target: 100, timerStep: 2.5 }
};


// ── FACTS ─────────────────────────────────────────────────────
// These rotate in the fact ticker during gameplay
const facts = [
    "703 million people live more than 30 minutes from clean water.",
    "Women and girls spend up to 6 hours a day collecting water.",
    "1 in 10 people worldwide lacks access to safe water.",
    "Clean water can reduce child mortality by up to 21%.",
    "$40 gives one person clean water for life.",
    "charity: water has funded 100,000+ projects in 29 countries."
];


// ── MILESTONE MESSAGES ────────────────────────────────────────
// These pop up when the player hits certain flow amounts.
// 'triggered' tracks whether we have shown each one already.
const milestones = [
    { threshold: 50,  msg: "Halfway there! Keep going 💪",       triggered: false },
    { threshold: 65,  msg: "Great path! Flow is building 🌊",     triggered: false },
    { threshold: 80,  msg: "Village unlocked! Tap it to win! 🏘", triggered: false },
    { threshold: 90,  msg: "Strong flow! Almost home 🌟",         triggered: false },
    { threshold: 100, msg: "Incredible flow! 💧",                 triggered: false }
];


// ── POOL POSITIONS ────────────────────────────────────────────
// x and y are percentage positions on the screen.
// type: 'spring' = start node, 'add' = adds flow, 'drain' = removes flow
const POOL_LAYOUT = [
    { id: 0, x: 14, y: 62, type: 'spring' },
    { id: 1, x: 32, y: 48, type: 'add'    },
    { id: 2, x: 22, y: 72, type: 'drain'  },
    { id: 3, x: 50, y: 55, type: 'add'    },
    { id: 4, x: 42, y: 75, type: 'drain'  },
    { id: 5, x: 65, y: 45, type: 'add'    },
    { id: 6, x: 60, y: 70, type: 'add'    }
];

// ── ADJACENCY MAP ─────────────────────────────────────────────
// Defines which pools are neighbors of each pool.
// Example: pool 0 (spring) is adjacent to pools 1 and 2.
const NEIGHBORS = {
    0: [1, 2],
    1: [0, 2, 3],
    2: [0, 1, 4],
    3: [1, 4, 5, 6],
    4: [2, 3, 6],
    5: [3, 6],
    6: [3, 4, 5]
};


// ── GAME STATE ────────────────────────────────────────────────
// This object holds all the current values while the game runs.
// We reset this every time a new game starts.
let gameState = {
    mode: 'normal',
    target: 80,
    totalTime: 60,
    timerStep: 1.7,
    currentFlow: 30,
    sunriseProgress: 0,
    path: [0],
    flowChain: [30],
    pools: [],
    gameStatus: 'playing',
    sunriseInterval: null,
    factIndex: 0
};


// ── SOUND EFFECTS ─────────────────────────────────────────────
// We use HTML <audio> elements defined in game.html.
// Free sounds available at: https://pixabay.com/sound-effects/
// Place your audio files in an /audio folder and link them in game.html.

function playSound(name) {
    // Get the audio element by its ID (e.g. id="sound-tap")
    const sound = document.getElementById(`sound-${name}`);
    if (sound) {
        sound.currentTime = 0; // rewind so it can replay quickly
        sound.play().catch(function() {}); // silently ignore autoplay errors
    }
}


// ── INIT GAME ─────────────────────────────────────────────────
// Called when the page loads and when the player resets.
function initGame() {

    // Get the difficulty the player chose on the start screen
    const mode = localStorage.getItem('gameMode') || 'normal';
    const diff = DIFFICULTIES[mode];

    // Reset all game state values
    gameState.mode = mode;
    gameState.target = diff.target;
    gameState.totalTime = diff.time;
    gameState.timerStep = diff.timerStep;
    gameState.currentFlow = 30;
    gameState.sunriseProgress = 0;
    gameState.path = [0];
    gameState.flowChain = [30];
    gameState.pools = [];
    gameState.gameStatus = 'playing';
    gameState.sunriseInterval = null;
    gameState.factIndex = 0;

    // Reset all milestone triggers so they can fire again
    for (let i = 0; i < milestones.length; i++) {
        milestones[i].triggered = false;
    }

    // Build the pool objects with randomized values
    for (let i = 0; i < POOL_LAYOUT.length; i++) {
        const layout = POOL_LAYOUT[i];
        let value = 30; // default for spring

        // Add pools get a random positive value between 10 and 34
        if (layout.type === 'add') {
            value = Math.floor(Math.random() * 25) + 10;
        }

        // Drain pools get a random negative value between -5 and -19
        if (layout.type === 'drain') {
            value = -(Math.floor(Math.random() * 15) + 5);
        }

        gameState.pools.push({
            id: layout.id,
            x: layout.x,
            y: layout.y,
            type: layout.type,
            value: value,
            state: 'locked' // all pools start locked
        });
    }

    // The spring (pool 0) starts as already tapped
    gameState.pools[0].state = 'tapped';

    // Unlock the pools adjacent to the spring
    const springNeighbors = NEIGHBORS[0];
    for (let i = 0; i < springNeighbors.length; i++) {
        const neighborId = springNeighbors[i];
        gameState.pools[neighborId].state = 'clickable';
    }

    // Update text on screen to match the difficulty
    document.getElementById('mode-badge').textContent = diff.label;
    document.getElementById('village-label').textContent = `needs ≥ ${diff.target}`;
    document.getElementById('flow-needed').textContent = `≥ ${diff.target} needed`;

    // Render everything
    renderPools();
    updateUI();
    rotateFacts();
    startSunriseTimer();
}


// ── RENDER POOLS ──────────────────────────────────────────────
// Clears the pool container and redraws all pool elements.
function renderPools() {
    const container = document.getElementById('pool-container');
    container.innerHTML = ''; // clear existing pools

    for (let i = 0; i < gameState.pools.length; i++) {
        const pool = gameState.pools[i];

        // Create the main pool div
        const poolEl = document.createElement('div');
        poolEl.className = `pool ${pool.type} ${pool.state}`;
        poolEl.style.left = `${pool.x}%`;
        poolEl.style.top = `${pool.y}%`;
        poolEl.id = `pool-${pool.id}`;

        // Inner glow ring
        const ring = document.createElement('div');
        ring.className = 'pool-ring';
        poolEl.appendChild(ring);

        // Checkmark badge on tapped pools (not the spring)
        if (pool.state === 'tapped' && pool.type !== 'spring') {
            const badge = document.createElement('div');
            badge.className = 'pool-checkmark';
            badge.textContent = '✓';
            poolEl.appendChild(badge);
        }

        // Value label above the pool
        const valLabel = document.createElement('div');
        valLabel.className = 'pool-value';

        if (pool.type === 'spring') {
            valLabel.classList.add('spring-lbl');
            valLabel.textContent = 'START: 30';
        } else if (pool.value > 0) {
            valLabel.classList.add('positive');
            valLabel.textContent = `+${pool.value}`;
        } else {
            valLabel.classList.add('negative');
            valLabel.textContent = `${pool.value}`;
        }

        poolEl.appendChild(valLabel);

        // Click to tap a clickable pool
        if (pool.state === 'clickable') {
            poolEl.addEventListener('click', function() {
                tapPool(pool.id);
            });
        }

        // Click an already-tapped pool to undo it
        if (pool.state === 'tapped' && pool.type !== 'spring') {
            poolEl.addEventListener('click', function() {
                undoPool(pool.id);
            });
        }

        container.appendChild(poolEl);
    }

    drawLines();
}


// ── DRAW LINES ────────────────────────────────────────────────
// Draws dashed SVG lines connecting each tapped pool in order.
function drawLines() {
    const svg = document.getElementById('connection-lines');
    svg.innerHTML = '';

    for (let i = 0; i < gameState.path.length - 1; i++) {
        const id1 = gameState.path[i];
        const id2 = gameState.path[i + 1];

        // Find the two pools by their ID
        let pool1 = null;
        let pool2 = null;

        for (let j = 0; j < gameState.pools.length; j++) {
            if (gameState.pools[j].id === id1) pool1 = gameState.pools[j];
            if (gameState.pools[j].id === id2) pool2 = gameState.pools[j];
        }

        if (pool1 && pool2) {
            const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
            line.setAttribute('x1', `${pool1.x}%`);
            line.setAttribute('y1', `${pool1.y}%`);
            line.setAttribute('x2', `${pool2.x}%`);
            line.setAttribute('y2', `${pool2.y}%`);
            line.setAttribute('class', 'path-line');
            svg.appendChild(line);
        }
    }
}


// ── TAP POOL ──────────────────────────────────────────────────
// Called when the player taps a clickable pool.
function tapPool(poolId) {

    if (gameState.gameStatus !== 'playing') return;

    // Find the pool that was tapped
    let pool = null;
    for (let i = 0; i < gameState.pools.length; i++) {
        if (gameState.pools[i].id === poolId) {
            pool = gameState.pools[i];
        }
    }

    if (!pool || pool.state !== 'clickable') return;

    playSound('tap');

    // Animate a value label flying off the pool (DOM element added then removed)
    const poolEl = document.getElementById(`pool-${poolId}`);
    if (poolEl) {
        const flyOff = document.createElement('div');
        flyOff.className = 'fly-off';
        flyOff.textContent = pool.value > 0 ? `+${pool.value}` : `${pool.value}`;
        flyOff.style.color = pool.value > 0 ? '#2de8b8' : '#e05080';
        poolEl.appendChild(flyOff);

        setTimeout(function() {
            if (flyOff.parentNode) {
                flyOff.parentNode.removeChild(flyOff);
            }
        }, 800);
    }

    // Apply the pool's value to the current flow
    const newFlow = gameState.currentFlow + pool.value;
    gameState.currentFlow = newFlow;

    // Record this tap in the path and chain arrays
    gameState.path.push(poolId);
    gameState.flowChain.push(newFlow);

    // Mark this pool as tapped
    pool.state = 'tapped';

    // Lock all currently clickable pools
    for (let i = 0; i < gameState.pools.length; i++) {
        if (gameState.pools[i].state === 'clickable') {
            gameState.pools[i].state = 'locked';
        }
    }

    // Unlock the neighbors of the newly tapped pool
    const neighbors = NEIGHBORS[poolId];
    for (let i = 0; i < neighbors.length; i++) {
        const neighborId = neighbors[i];
        for (let j = 0; j < gameState.pools.length; j++) {
            if (gameState.pools[j].id === neighborId && gameState.pools[j].state === 'locked') {
                gameState.pools[j].state = 'clickable';
            }
        }
    }

    checkMilestones(newFlow);
    checkGameEnd();
    renderPools();
    updateUI();
}


// ── UNDO POOL ─────────────────────────────────────────────────
// Called when the player taps an already-tapped pool to undo it.
// Only the last tapped pool can be undone.
function undoPool(poolId) {

    if (gameState.gameStatus !== 'playing') return;

    // Only allow undoing the very last pool in the path (not the spring)
    const lastTappedId = gameState.path[gameState.path.length - 1];
    if (poolId !== lastTappedId || poolId === 0) return;

    playSound('undo');

    // Remove the last pool from path and chain
    gameState.path.pop();
    gameState.flowChain.pop();

    // Restore flow to what it was before this tap
    gameState.currentFlow = gameState.flowChain[gameState.flowChain.length - 1];

    // Mark the undone pool as clickable again
    for (let i = 0; i < gameState.pools.length; i++) {
        if (gameState.pools[i].id === poolId) {
            gameState.pools[i].state = 'clickable';
        }
    }

    // Lock all other clickable pools
    for (let i = 0; i < gameState.pools.length; i++) {
        if (gameState.pools[i].state === 'clickable' && gameState.pools[i].id !== poolId) {
            gameState.pools[i].state = 'locked';
        }
    }

    // Re-unlock the neighbors of the new last pool
    const newLastId = gameState.path[gameState.path.length - 1];
    const newNeighbors = NEIGHBORS[newLastId];
    for (let i = 0; i < newNeighbors.length; i++) {
        const neighborId = newNeighbors[i];
        for (let j = 0; j < gameState.pools.length; j++) {
            if (gameState.pools[j].id === neighborId && gameState.pools[j].state === 'locked') {
                gameState.pools[j].state = 'clickable';
            }
        }
    }

    renderPools();
    updateUI();
}


// ── MILESTONES ────────────────────────────────────────────────
// Check if the current flow has crossed any milestone thresholds.
function checkMilestones(flow) {
    for (let i = 0; i < milestones.length; i++) {
        const milestone = milestones[i];

        // Only trigger each milestone once
        if (!milestone.triggered && flow >= milestone.threshold) {
            milestone.triggered = true;
            showMilestone(milestone.msg);
            playSound('milestone');
        }
    }
}

function showMilestone(msg) {
    const el = document.getElementById('milestone-msg');
    el.textContent = msg;
    el.classList.add('visible');

    // Auto-hide after 3 seconds
    setTimeout(function() {
        el.classList.remove('visible');
    }, 3000);
}


// ── UPDATE UI ─────────────────────────────────────────────────
// Refreshes all HUD elements to reflect the current game state.
function updateUI() {

    // Sunrise bar
    document.getElementById('sunrise-progress').style.width = `${gameState.sunriseProgress}%`;
    document.getElementById('sunrise-percent').textContent = `${Math.round(gameState.sunriseProgress)}%`;

    // Flow number — turns yellow when target is met
    const flowEl = document.getElementById('flow-value');
    flowEl.textContent = gameState.currentFlow;
    if (gameState.currentFlow >= gameState.target) {
        flowEl.style.color = '#FFC907';
    } else {
        flowEl.style.color = '#2de8b8';
    }

    // Chain trail — e.g. "30 › +25 › 55 › -12 › 43"
    let chainText = '30';
    for (let i = 1; i < gameState.path.length; i++) {
        const poolId = gameState.path[i];
        let pool = null;
        for (let j = 0; j < gameState.pools.length; j++) {
            if (gameState.pools[j].id === poolId) pool = gameState.pools[j];
        }
        if (pool) {
            const sign = pool.value > 0 ? '+' : '';
            chainText += ` › ${sign}${pool.value} › ${gameState.flowChain[i]}`;
        }
    }
    document.getElementById('chain-display').textContent = chainText;

    // Pulse the village icon when the player has enough flow to win
    const villageEl = document.getElementById('game-village');
    if (gameState.currentFlow >= gameState.target) {
        villageEl.classList.add('reachable');
    } else {
        villageEl.classList.remove('reachable');
    }
}


// ── FACT ROTATION ─────────────────────────────────────────────
// Rotates through the facts array every 6 seconds.
function rotateFacts() {
    setInterval(function() {
        if (gameState.gameStatus !== 'playing') return;

        // Advance to the next fact, looping back to 0 at the end
        gameState.factIndex = (gameState.factIndex + 1) % facts.length;

        const factEl = document.getElementById('fact-text');
        factEl.style.opacity = '0';

        setTimeout(function() {
            factEl.textContent = facts[gameState.factIndex];
            factEl.style.opacity = '1';
        }, 400);

    }, 6000);
}


// ── SUNRISE TIMER ─────────────────────────────────────────────
// Fills the sunrise bar over time. Loss triggers when it hits 100%.
function startSunriseTimer() {

    if (gameState.sunriseInterval) {
        clearInterval(gameState.sunriseInterval);
    }

    gameState.sunriseInterval = setInterval(function() {

        if (gameState.gameStatus !== 'playing') {
            clearInterval(gameState.sunriseInterval);
            return;
        }

        // Increase progress and cap at 100
        gameState.sunriseProgress = gameState.sunriseProgress + gameState.timerStep;
        if (gameState.sunriseProgress > 100) {
            gameState.sunriseProgress = 100;
        }

        updateUI();

        // Trigger loss when bar is full
        if (gameState.sunriseProgress >= 100) {
            gameState.gameStatus = 'lost';
            clearInterval(gameState.sunriseInterval);
            setTimeout(showEndModal, 400);
        }

    }, 1000);
}


// ── CHECK GAME END ────────────────────────────────────────────
// Called after every tap — checks if the player has won.
function checkGameEnd() {
    if (gameState.currentFlow >= gameState.target) {
        gameState.gameStatus = 'won';
        clearInterval(gameState.sunriseInterval);
        setTimeout(showEndModal, 400);
    }
}


// ── SHOW END MODAL ────────────────────────────────────────────
// Shows the win or lose modal depending on game status.
function showEndModal() {

    if (gameState.gameStatus === 'won') {

        document.getElementById('final-flow-win').textContent = gameState.currentFlow;

        // Build the equation chain for the win screen
        let chain = '30';
        for (let i = 1; i < gameState.path.length; i++) {
            const poolId = gameState.path[i];
            let pool = null;
            for (let j = 0; j < gameState.pools.length; j++) {
                if (gameState.pools[j].id === poolId) pool = gameState.pools[j];
            }
            if (pool) {
                const sign = pool.value > 0 ? '+' : '';
                chain += ` › ${sign}${pool.value}`;
            }
        }
        chain += ` › ${gameState.currentFlow} ✓`;
        document.getElementById('final-chain-win').textContent = chain;

        document.getElementById('win-modal').classList.add('active');
        playSound('win');
        createConfetti();

    } else {

        document.getElementById('final-flow-lose').textContent = gameState.currentFlow;
        document.getElementById('lose-target').textContent = `≥ ${gameState.target}`;

        // Show a random fact on the lose screen
        const randomIndex = Math.floor(Math.random() * facts.length);
        document.getElementById('lose-fact').textContent = facts[randomIndex];

        document.getElementById('lose-modal').classList.add('active');
        playSound('lose');
    }
}


// ── CONFETTI ──────────────────────────────────────────────────
// Creates falling confetti pieces on the win screen.
function createConfetti() {
    const colors = ['#FFC907', '#2de8b8', '#4FCB53', '#FF902A', '#F5402C', '#2E9DF7'];

    for (let i = 0; i < 120; i++) {
        const piece = document.createElement('div');
        piece.className = 'confetti';

        piece.style.left = `${Math.random() * 100}vw`;
        piece.style.width = `${Math.random() * 10 + 5}px`;
        piece.style.height = piece.style.width;
        piece.style.background = colors[Math.floor(Math.random() * colors.length)];
        piece.style.animationDelay = `${Math.random() * 2}s`;

        if (Math.random() > 0.5) {
            piece.style.borderRadius = '50%';
        }

        document.body.appendChild(piece);

        // Remove confetti after animation ends
        setTimeout(function() {
            if (piece.parentNode) {
                piece.parentNode.removeChild(piece);
            }
        }, 5000);
    }
}


// ── RESET GAME ────────────────────────────────────────────────
// Resets everything and starts a fresh game.
function resetGame() {
    document.getElementById('win-modal').classList.remove('active');
    document.getElementById('lose-modal').classList.remove('active');
    document.getElementById('milestone-msg').classList.remove('visible');

    // Remove leftover confetti from the DOM
    const confettiPieces = document.querySelectorAll('.confetti');
    for (let i = 0; i < confettiPieces.length; i++) {
        confettiPieces[i].remove();
    }

    initGame();
}


// ── SHARE ─────────────────────────────────────────────────────
// Lets the player share their score.
function shareGame() {
    const modeName = DIFFICULTIES[gameState.mode].label;
    const text = `I guided water to Amara's village with a flow of ${gameState.currentFlow} on ${modeName} mode! Can you beat it? 💧 #charitywater`;

    if (navigator.share) {
        navigator.share({
            title: 'Echoes Before Dawn',
            text: text,
            url: window.location.origin
        }).catch(function() {
            copyLinkToClipboard();
        });
    } else {
        copyLinkToClipboard();
    }
}

function copyLinkToClipboard() {
    navigator.clipboard.writeText(window.location.origin).then(function() {
        alert('Link copied to clipboard!');
    }).catch(function() {
        alert(`Visit: ${window.location.origin}`);
    });
}


// ── START ─────────────────────────────────────────────────────
// Run initGame as soon as the page is ready.
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initGame);
} else {
    initGame();
}