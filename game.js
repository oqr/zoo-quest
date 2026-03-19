// ============================================================
// Zoo Quest - Phase 1
// Top-down zoo builder with physics-based animal capture
// ============================================================

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

// --- Constants ---
const TILE = 32;
const CANVAS_W = 800;
const CANVAS_H = 600;
canvas.width = CANVAS_W;
canvas.height = CANVAS_H;

const PLAYER_SPEED = 3;
const NET_SPEED = 8;
const NET_GRAVITY = 0.15;
const INVENTORY_MAX = 10;

// --- Game State ---
const state = {
    scene: 'zoo',       // 'zoo', 'forest', 'title'
    coins: 0,
    inventory: [],       // animals currently carried
    zooAnimals: [],      // animals placed in zoo
    visitors: [],
    decorations: [],     // bought decorations placed in zoo
    paused: false,
    shopOpen: false,
    foodMenuOpen: false,
    biomeMenuOpen: false,
    holdingFood: null,    // null or { type, timer }
    placing: null,        // null or { id, name } -- decoration being placed
    workers: 0,           // number of zoo workers
    workerTimer: 0,       // countdown to next worker delivery
    editMode: false,      // decoration edit mode (move/delete)
    selectedDeco: -1,     // index of selected decoration
    draggingDeco: false,
};

// Rarity coin values - rarer animals attract more money
const RARITY_VALUE = { common: 1, uncommon: 2, rare: 4 };

// Shop items
const SHOP_ITEMS = [
    { id: 'flowers', name: 'Flower Bed', cost: 10, coinBonus: 0.15, icon: 'flower', desc: '+15% coin rate' },
    { id: 'bench', name: 'Park Bench', cost: 15, coinBonus: 0.10, icon: 'bench', desc: '+10% coin rate' },
    { id: 'fountain', name: 'Fountain', cost: 30, coinBonus: 0.25, icon: 'fountain', desc: '+25% coin rate' },
    { id: 'food_cart_american', name: 'American Food Cart', cost: 50, coinBonus: 0.35, icon: 'food_cart', desc: '+35% - Burgers, Fries, Hot Dogs', cuisine: 'american' },
    { id: 'food_cart_italian', name: 'Italian Food Cart', cost: 50, coinBonus: 0.35, icon: 'food_cart', desc: '+35% - Pizza, Pasta, Gelato', cuisine: 'italian' },
    { id: 'food_cart_japanese', name: 'Japanese Food Cart', cost: 55, coinBonus: 0.40, icon: 'food_cart', desc: '+40% - Sushi, Ramen, Takoyaki', cuisine: 'japanese' },
    { id: 'food_cart_chinese', name: 'Chinese Food Cart', cost: 55, coinBonus: 0.40, icon: 'food_cart', desc: '+40% - Dumplings, Noodles, Bao', cuisine: 'chinese' },
    { id: 'statue', name: 'Animal Statue', cost: 75, coinBonus: 0.40, icon: 'statue', desc: '+40% coin rate' },
    { id: 'garden', name: 'Garden', cost: 100, coinBonus: 0.50, icon: 'garden', desc: '+50% coin rate' },
    { id: 'bathroom', name: 'Restroom', cost: 40, coinBonus: 0.20, icon: 'bathroom', desc: '+20% - Visitors stay longer' },
    { id: 'worker', name: 'Zoo Worker', cost: 80, coinBonus: 0, icon: 'worker', desc: 'Auto-catches species you already have', isWorker: true },
];

function getCoinMultiplier() {
    let mult = 1.0;
    for (const d of state.decorations) {
        const item = SHOP_ITEMS.find(s => s.id === d.id);
        if (item) mult += item.coinBonus;
    }
    return mult;
}

function getAnimalValue() {
    let total = 0;
    for (const a of state.zooAnimals) {
        const def = ANIMAL_DEFS[a.type];
        if (def) total += RARITY_VALUE[def.rarity] || 1;
    }
    return total;
}

// --- Input ---
const keys = {};
const mouse = { x: 0, y: 0, down: false, clicked: false };

document.addEventListener('keydown', e => {
    keys[e.key.toLowerCase()] = true;
    if (e.key === 'Escape' && state.shopOpen) { state.shopOpen = false; return; }
    if (e.key === 'Escape' && state.foodMenuOpen) { state.foodMenuOpen = false; return; }
    if (e.key === 'Escape' && state.biomeMenuOpen) { state.biomeMenuOpen = false; return; }
    if (e.key === 'Escape' && state.editMode) { state.editMode = false; state.selectedDeco = -1; state.draggingDeco = false; return; }
    if (e.key === 'Escape' && state.placing) { state.placing = null; return; }
    if (e.key.toLowerCase() === 'm' && state.scene === 'zoo' && !state.shopOpen && !state.foodMenuOpen) {
        state.editMode = !state.editMode;
        state.selectedDeco = -1;
        state.draggingDeco = false;
        if (state.editMode) showMessage('Edit mode: click to select, drag to move, Delete to remove. Press M or ESC to exit.', 180);
        else showMessage('Edit mode off', 60);
        return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && state.editMode && state.selectedDeco >= 0) {
        e.preventDefault(); // prevent browser back navigation
        state.decorations.splice(state.selectedDeco, 1);
        state.selectedDeco = -1;
        showMessage('Decoration removed!', 60);
        return;
    }
    if (e.key === 'e') handleInteraction();
});
document.addEventListener('keyup', e => keys[e.key.toLowerCase()] = false);
canvas.addEventListener('mousemove', e => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = e.clientX - rect.left;
    mouse.y = e.clientY - rect.top;
});
canvas.addEventListener('mousedown', e => {
    mouse.down = true;
    mouse.clicked = true;
    if (state.shopOpen) {
        handleShopClick();
        mouse.clicked = false;
    }
    if (state.foodMenuOpen) {
        handleFoodClick();
        mouse.clicked = false;
    }
    if (state.biomeMenuOpen) {
        handleBiomeClick();
        mouse.clicked = false;
    }
    if (state.editMode && state.scene === 'zoo') {
        const wx = mouse.x + camera.x;
        const wy = mouse.y + camera.y;
        // Find clicked decoration (bigger radius for easier clicking)
        let found = -1;
        for (let di = state.decorations.length - 1; di >= 0; di--) {
            const dd = state.decorations[di];
            const dist = Math.sqrt((wx - dd.x) ** 2 + (wy - dd.y) ** 2);
            if (dist < 32) {
                found = di; break;
            }
        }
        if (found >= 0) {
            state.selectedDeco = found;
            state.draggingDeco = true;
        } else {
            state.selectedDeco = -1;
        }
        mouse.clicked = false;
    }
    if (state.placing && state.scene === 'zoo') {
        const placeX = mouse.x + camera.x;
        const placeY = mouse.y + camera.y;
        // Don't place inside habitats, building, or greenhouse
        const noPlace = [
            { x1: 2 * TILE, y1: 2 * TILE, x2: 11 * TILE, y2: 9 * TILE },
            { x1: 14 * TILE, y1: 2 * TILE, x2: 23 * TILE, y2: 9 * TILE },
            { x1: 2 * TILE, y1: 14 * TILE, x2: 11 * TILE, y2: 21 * TILE },
            { x1: 14 * TILE, y1: 14 * TILE, x2: 23 * TILE, y2: 21 * TILE },
            { x1: 26 * TILE, y1: 14 * TILE, x2: 36 * TILE, y2: 21 * TILE },
            { x1: 26 * TILE, y1: 2 * TILE, x2: 36 * TILE, y2: 9 * TILE },
        ];
        let blocked = false;
        for (const z of noPlace) {
            if (placeX > z.x1 && placeX < z.x2 && placeY > z.y1 && placeY < z.y2) {
                blocked = true; break;
            }
        }
        if (blocked) {
            showMessage("Can't place there!", 60);
        } else {
            state.decorations.push({ id: state.placing.id, x: placeX, y: placeY });
            showMessage(`Placed ${state.placing.name}!`, 60);
            state.placing = null;
        }
        mouse.clicked = false;
    }
});
canvas.addEventListener('mouseup', () => {
    mouse.down = false;
    if (state.draggingDeco) state.draggingDeco = false;
});
canvas.addEventListener('contextmenu', e => {
    e.preventDefault();
    if (state.editMode && state.scene === 'zoo') {
        const wx = mouse.x + camera.x;
        const wy = mouse.y + camera.y;
        for (let di = state.decorations.length - 1; di >= 0; di--) {
            const dd = state.decorations[di];
            if (Math.sqrt((wx - dd.x) ** 2 + (wy - dd.y) ** 2) < 32) {
                state.decorations.splice(di, 1);
                state.selectedDeco = -1;
                showMessage('Decoration removed!', 60);
                break;
            }
        }
    }
});

// --- Camera ---
const camera = { x: 0, y: 0 };

function updateCamera(target, worldW, worldH) {
    camera.x = target.x - CANVAS_W / 2;
    camera.y = target.y - CANVAS_H / 2;
    camera.x = Math.max(0, Math.min(camera.x, worldW - CANVAS_W));
    camera.y = Math.max(0, Math.min(camera.y, worldH - CANVAS_H));
}

// --- Player ---
const player = {
    x: 18 * 32, y: 6 * 32,
    w: 24, h: 24,
    color: '#4FC3F7',
    facing: { x: 0, y: 1 },
};

function updatePlayer(worldW, worldH) {
    if (state.shopOpen || state.foodMenuOpen || state.biomeMenuOpen) return;
    let dx = 0, dy = 0;
    if (keys['w'] || keys['arrowup']) dy = -1;
    if (keys['s'] || keys['arrowdown']) dy = 1;
    if (keys['a'] || keys['arrowleft']) dx = -1;
    if (keys['d'] || keys['arrowright']) dx = 1;

    if (dx !== 0 || dy !== 0) {
        const len = Math.sqrt(dx * dx + dy * dy);
        dx /= len; dy /= len;
        player.facing.x = dx;
        player.facing.y = dy;
    }

    const nx = player.x + dx * PLAYER_SPEED;
    const ny = player.y + dy * PLAYER_SPEED;

    // Collision with world bounds
    player.x = Math.max(player.w / 2, Math.min(nx, worldW - player.w / 2));
    player.y = Math.max(player.h / 2, Math.min(ny, worldH - player.h / 2));
}

function drawPlayer() {
    const sx = player.x - camera.x;
    const sy = player.y - camera.y;

    // Body
    ctx.fillStyle = player.color;
    ctx.beginPath();
    ctx.arc(sx, sy, player.w / 2, 0, Math.PI * 2);
    ctx.fill();

    // Direction indicator
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(
        sx + player.facing.x * 8,
        sy + player.facing.y * 8,
        4, 0, Math.PI * 2
    );
    ctx.fill();
}

// ============================================================
// NET (throwable projectile with arc physics)
// ============================================================

let activeNet = null;

function throwNet() {
    if (activeNet) return;
    if (state.inventory.length >= INVENTORY_MAX) return;

    // Target = exactly where the mouse is in world coords
    const targetX = mouse.x + camera.x;
    const targetY = mouse.y + camera.y;

    const dx = targetX - player.x;
    const dy = targetY - player.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist === 0) return;

    // Calculate flight time based on distance (farther = longer arc)
    const flightFrames = Math.max(15, Math.min(dist / 4, 50));

    activeNet = {
        x: player.x,
        y: player.y,
        targetX,
        targetY,
        startX: player.x,
        startY: player.y,
        progress: 0,
        flightFrames,
        z: 0,
        radius: 16,
        landed: false,
        landTimer: 0,
        catchRadius: 28,
    };
}

function updateNet() {
    if (!activeNet) return;

    if (!activeNet.landed) {
        activeNet.progress++;
        const t = activeNet.progress / activeNet.flightFrames;

        // Lerp position toward target
        activeNet.x = activeNet.startX + (activeNet.targetX - activeNet.startX) * t;
        activeNet.y = activeNet.startY + (activeNet.targetY - activeNet.startY) * t;

        // Arc height (parabola: peaks at t=0.5)
        activeNet.z = Math.sin(t * Math.PI) * 40;

        // Land when we reach the target
        if (t >= 1.0) {
            activeNet.x = activeNet.targetX;
            activeNet.y = activeNet.targetY;
            activeNet.z = 0;
            activeNet.landed = true;
            activeNet.landTimer = 30;
            checkNetCatch();
        }
    } else {
        activeNet.landTimer--;
        if (activeNet.landTimer <= 0) {
            activeNet = null;
        }
    }
}

function drawNet() {
    if (!activeNet) return;

    const sx = activeNet.x - camera.x;
    const sy = activeNet.y - camera.y - activeNet.z;

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(activeNet.x - camera.x, activeNet.y - camera.y, 10, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Net
    ctx.strokeStyle = activeNet.landed ? '#aaa' : '#fff';
    ctx.lineWidth = 2;

    if (activeNet.landed) {
        // Spread net on ground
        ctx.beginPath();
        ctx.arc(sx, sy, activeNet.catchRadius, 0, Math.PI * 2);
        ctx.stroke();
        // Grid lines
        ctx.beginPath();
        ctx.moveTo(sx - activeNet.catchRadius, sy);
        ctx.lineTo(sx + activeNet.catchRadius, sy);
        ctx.moveTo(sx, sy - activeNet.catchRadius);
        ctx.lineTo(sx, sy + activeNet.catchRadius);
        ctx.stroke();
    } else {
        // Flying net bundle
        ctx.fillStyle = '#E0E0E0';
        ctx.beginPath();
        ctx.arc(sx, sy, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
    }
}

// --- Aiming crosshair ---
function drawAimLine() {
    if (activeNet) return;
    if (state.scene === 'zoo') return;
    if (state.inventory.length >= INVENTORY_MAX) return;

    const sx = player.x - camera.x;
    const sy = player.y - camera.y;

    // Dotted line from player to mouse
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(mouse.x, mouse.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // Crosshair at mouse position (where net will land)
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 1.5;
    const cr = 12;
    ctx.beginPath();
    ctx.arc(mouse.x, mouse.y, cr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(mouse.x - cr - 4, mouse.y);
    ctx.lineTo(mouse.x - cr + 6, mouse.y);
    ctx.moveTo(mouse.x + cr - 6, mouse.y);
    ctx.lineTo(mouse.x + cr + 4, mouse.y);
    ctx.moveTo(mouse.x, mouse.y - cr - 4);
    ctx.lineTo(mouse.x, mouse.y - cr + 6);
    ctx.moveTo(mouse.x, mouse.y + cr - 6);
    ctx.lineTo(mouse.x, mouse.y + cr + 4);
    ctx.stroke();
}

// ============================================================
// ANIMALS
// ============================================================

const ANIMAL_DEFS = {
    rabbit: {
        name: 'Rabbit', color: '#A0522D', size: 10, speed: 2.5, rarity: 'common',
        behavior: 'skittish', // hops, freezes, bolts
        biome: 'forest',
    },
    deer: {
        name: 'Deer', color: '#C4915E', size: 16, speed: 2.0, rarity: 'common',
        behavior: 'grazer', // grazes, lifts head, flees
        biome: 'forest',
    },
    raccoon: {
        name: 'Raccoon', color: '#696969', size: 12, speed: 1.2, rarity: 'common',
        behavior: 'curious', // slow, approaches, then runs
        biome: 'forest',
    },
    fox: {
        name: 'Fox', color: '#D2691E', size: 12, speed: 2.8, rarity: 'uncommon',
        behavior: 'stalker', // edges, quick escape
        biome: 'forest',
    },
    squirrel: {
        name: 'Squirrel', color: '#8B6914', size: 8, speed: 3.0, rarity: 'common',
        behavior: 'darty', // darts between trees
        biome: 'forest',
    },
    owl: {
        name: 'Owl', color: '#8B7D6B', size: 14, speed: 1.5, rarity: 'uncommon',
        behavior: 'percher', // sits, flies to new spot
        biome: 'forest',
    },
    bear: {
        name: 'Bear', color: '#5C4033', size: 22, speed: 0.8, rarity: 'uncommon',
        behavior: 'lumbering', // slow, doesn't flee easily
        biome: 'forest',
    },
    wolf: {
        name: 'Wolf', color: '#778899', size: 16, speed: 2.2, rarity: 'rare',
        behavior: 'pacer', // paces in patterns
        biome: 'forest',
    },
    moose: {
        name: 'Moose', color: '#4A3728', size: 24, speed: 0.6, rarity: 'rare',
        behavior: 'lumbering', // slow, stands ground
        biome: 'forest',
    },
    beaver: {
        name: 'Beaver', color: '#6B4423', size: 14, speed: 1.0, rarity: 'rare',
        behavior: 'swimmer', // near water, dives
        biome: 'forest',
    },
    // === SAVANNA ===
    meerkat: { name: 'Meerkat', color: '#C4A060', size: 8, speed: 2.0, rarity: 'common', behavior: 'darty', biome: 'savanna' },
    flamingo: { name: 'Flamingo', color: '#FF69B4', size: 14, speed: 1.0, rarity: 'common', behavior: 'grazer', biome: 'savanna' },
    zebra: { name: 'Zebra', color: '#333', size: 18, speed: 2.5, rarity: 'common', behavior: 'skittish', biome: 'savanna' },
    ostrich: { name: 'Ostrich', color: '#444', size: 16, speed: 3.2, rarity: 'common', behavior: 'skittish', biome: 'savanna' },
    giraffe: { name: 'Giraffe', color: '#DAA520', size: 22, speed: 1.5, rarity: 'uncommon', behavior: 'grazer', biome: 'savanna' },
    elephant: { name: 'Elephant', color: '#808080', size: 26, speed: 0.7, rarity: 'uncommon', behavior: 'lumbering', biome: 'savanna' },
    hippo: { name: 'Hippo', color: '#7A6B8A', size: 22, speed: 0.6, rarity: 'uncommon', behavior: 'swimmer', biome: 'savanna' },
    cheetah: { name: 'Cheetah', color: '#DAA520', size: 14, speed: 4.0, rarity: 'rare', behavior: 'stalker', biome: 'savanna' },
    rhino: { name: 'Rhino', color: '#6B6B6B', size: 24, speed: 0.8, rarity: 'rare', behavior: 'lumbering', biome: 'savanna' },
    lion: { name: 'Lion', color: '#C4915E', size: 20, speed: 1.8, rarity: 'rare', behavior: 'pacer', biome: 'savanna' },
    // === RAINFOREST ===
    parrot: { name: 'Parrot', color: '#FF4040', size: 10, speed: 2.5, rarity: 'common', behavior: 'percher', biome: 'rainforest' },
    monkey: { name: 'Monkey', color: '#8B6914', size: 12, speed: 3.0, rarity: 'common', behavior: 'darty', biome: 'rainforest' },
    frog: { name: 'Frog', color: '#00CC44', size: 6, speed: 2.0, rarity: 'common', behavior: 'skittish', biome: 'rainforest' },
    capybara: { name: 'Capybara', color: '#8B6B4A', size: 16, speed: 0.8, rarity: 'common', behavior: 'curious', biome: 'rainforest' },
    toucan: { name: 'Toucan', color: '#222', size: 12, speed: 2.0, rarity: 'uncommon', behavior: 'percher', biome: 'rainforest' },
    snake: { name: 'Snake', color: '#2E8B57', size: 10, speed: 1.2, rarity: 'uncommon', behavior: 'stalker', biome: 'rainforest' },
    sloth: { name: 'Sloth', color: '#8B7D6B', size: 14, speed: 0.3, rarity: 'uncommon', behavior: 'lumbering', biome: 'rainforest' },
    jaguar: { name: 'Jaguar', color: '#DAA520', size: 18, speed: 3.0, rarity: 'rare', behavior: 'stalker', biome: 'rainforest' },
    iguana: { name: 'Iguana', color: '#4A8040', size: 12, speed: 2.2, rarity: 'rare', behavior: 'darty', biome: 'rainforest' },
    butterfly: { name: 'Butterfly', color: '#FF8C00', size: 6, speed: 1.5, rarity: 'rare', behavior: 'percher', biome: 'rainforest' },
    // === SNOWFIELDS ===
    arcticHare: { name: 'Arctic Hare', color: '#F0F0F0', size: 10, speed: 2.8, rarity: 'common', behavior: 'skittish', biome: 'snowfields' },
    penguin: { name: 'Penguin', color: '#222', size: 12, speed: 1.2, rarity: 'common', behavior: 'curious', biome: 'snowfields' },
    seal: { name: 'Seal', color: '#708090', size: 14, speed: 0.8, rarity: 'common', behavior: 'swimmer', biome: 'snowfields' },
    snowyOwl: { name: 'Snowy Owl', color: '#F5F5F5', size: 14, speed: 1.5, rarity: 'common', behavior: 'percher', biome: 'snowfields' },
    arcticFox: { name: 'Arctic Fox', color: '#E8E8E8', size: 12, speed: 2.8, rarity: 'uncommon', behavior: 'stalker', biome: 'snowfields' },
    reindeer: { name: 'Reindeer', color: '#8B6B4A', size: 18, speed: 2.0, rarity: 'uncommon', behavior: 'grazer', biome: 'snowfields' },
    walrus: { name: 'Walrus', color: '#8B6B5A', size: 24, speed: 0.4, rarity: 'uncommon', behavior: 'lumbering', biome: 'snowfields' },
    snowLeopard: { name: 'Snow Leopard', color: '#C0C0C0', size: 16, speed: 3.0, rarity: 'rare', behavior: 'stalker', biome: 'snowfields' },
    polarBear: { name: 'Polar Bear', color: '#F0F0E0', size: 24, speed: 0.9, rarity: 'rare', behavior: 'lumbering', biome: 'snowfields' },
    narwhal: { name: 'Narwhal', color: '#6A8A9A', size: 18, speed: 1.0, rarity: 'rare', behavior: 'swimmer', biome: 'snowfields' },
    // === ASIA ===
    panda: { name: 'Giant Panda', color: '#F5F5F5', size: 20, speed: 0.8, rarity: 'rare', behavior: 'lumbering', biome: 'asia' },
    tiger: { name: 'Tiger', color: '#E8820C', size: 18, speed: 2.8, rarity: 'rare', behavior: 'stalker', biome: 'asia' },
    redPanda: { name: 'Red Panda', color: '#CC4400', size: 12, speed: 1.8, rarity: 'uncommon', behavior: 'darty', biome: 'asia' },
    crane: { name: 'Crane', color: '#F5F5F5', size: 14, speed: 1.2, rarity: 'uncommon', behavior: 'grazer', biome: 'asia' },
    tanuki: { name: 'Tanuki', color: '#7A5A3A', size: 12, speed: 1.5, rarity: 'common', behavior: 'curious', biome: 'asia' },
    macaque: { name: 'Macaque', color: '#AA8866', size: 12, speed: 2.2, rarity: 'common', behavior: 'darty', biome: 'asia' },
    pangolin: { name: 'Pangolin', color: '#8B7355', size: 10, speed: 0.7, rarity: 'uncommon', behavior: 'lumbering', biome: 'asia' },
    koi: { name: 'Koi Fish', color: '#FF6347', size: 10, speed: 1.0, rarity: 'common', behavior: 'swimmer', biome: 'asia' },
    peacock: { name: 'Peacock', color: '#1E90FF', size: 14, speed: 1.3, rarity: 'common', behavior: 'grazer', biome: 'asia' },
    cobra: { name: 'King Cobra', color: '#2E4A1E', size: 12, speed: 1.5, rarity: 'rare', behavior: 'stalker', biome: 'asia' },
};

let biomeAnimals = []; // animals in current biome
let currentBiome = 'forest';

const BIOME_INFO = {
    forest: { name: 'Forest', color: '#4a7c3f', unlock: 0 },
    savanna: { name: 'Savanna', color: '#C4A060', unlock: 5 },
    rainforest: { name: 'Rainforest', color: '#2a6a30', unlock: 15 },
    snowfields: { name: 'Snowfields', color: '#B0C4DE', unlock: 25 },
    asia: { name: 'Asian Forest', color: '#4A8A5A', unlock: 35 },
};

function spawnBiomeAnimals(biome) {
    biomeAnimals = [];
    const types = Object.keys(ANIMAL_DEFS).filter(t => ANIMAL_DEFS[t].biome === biome);
    for (const type of types) {
        const def = ANIMAL_DEFS[type];
        const count = def.rarity === 'common' ? 4 : def.rarity === 'uncommon' ? 2 : 1;
        for (let i = 0; i < count; i++) {
            biomeAnimals.push(createAnimal(type, def));
        }
    }
}

function getActiveMap() {
    if (currentBiome === 'forest') return forestMap;
    if (currentBiome === 'savanna') return savannaMap;
    if (currentBiome === 'rainforest') return rainforestMap;
    if (currentBiome === 'snowfields') return snowfieldsMap;
    if (currentBiome === 'asia') return asiaMap;
    return forestMap;
}

function createAnimal(type, def) {
    const map = getActiveMap();
    const margin = 80;
    return {
        type,
        def,
        x: margin + Math.random() * (map.w * TILE - margin * 2),
        y: margin + Math.random() * (map.h * TILE - margin * 2),
        vx: 0,
        vy: 0,
        state: 'idle',     // idle, moving, fleeing, alert
        stateTimer: 60 + Math.random() * 120,
        alertRadius: def.behavior === 'curious' ? 60 : 120,
        fleeRadius: def.behavior === 'lumbering' ? 40 : 80,
        caught: false,
    };
}

function updateAnimal(a) {
    if (a.caught) return;

    const dx = player.x - a.x;
    const dy = player.y - a.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    a.stateTimer--;

    switch (a.def.behavior) {
        case 'skittish': // rabbit
            if (dist < a.fleeRadius) {
                a.state = 'fleeing';
                a.stateTimer = 40;
            } else if (dist < a.alertRadius) {
                a.state = 'alert'; // freeze
                a.vx = 0; a.vy = 0;
            } else if (a.stateTimer <= 0) {
                if (a.state === 'idle') {
                    a.state = 'moving';
                    const angle = Math.random() * Math.PI * 2;
                    a.vx = Math.cos(angle) * a.def.speed;
                    a.vy = Math.sin(angle) * a.def.speed;
                    a.stateTimer = 20 + Math.random() * 30;
                } else {
                    a.state = 'idle';
                    a.vx = 0; a.vy = 0;
                    a.stateTimer = 30 + Math.random() * 60;
                }
            }
            break;

        case 'grazer': // deer
            if (dist < a.fleeRadius) {
                a.state = 'fleeing';
                a.stateTimer = 50;
            } else if (dist < a.alertRadius) {
                a.state = 'alert';
                a.vx = 0; a.vy = 0;
                if (a.stateTimer <= 0) {
                    a.state = 'fleeing';
                    a.stateTimer = 40;
                }
            } else if (a.stateTimer <= 0) {
                a.state = a.state === 'idle' ? 'moving' : 'idle';
                if (a.state === 'moving') {
                    const angle = Math.random() * Math.PI * 2;
                    a.vx = Math.cos(angle) * a.def.speed * 0.5;
                    a.vy = Math.sin(angle) * a.def.speed * 0.5;
                }  else { a.vx = 0; a.vy = 0; }
                a.stateTimer = 40 + Math.random() * 80;
            }
            break;

        case 'curious': // raccoon
            if (dist < a.fleeRadius) {
                a.state = 'fleeing';
                a.stateTimer = 30;
            } else if (dist < a.alertRadius && dist > a.fleeRadius + 20) {
                // Approach player
                a.state = 'moving';
                const len = dist || 1;
                a.vx = (dx / len) * a.def.speed * 0.5;
                a.vy = (dy / len) * a.def.speed * 0.5;
            } else if (a.stateTimer <= 0) {
                a.state = a.state === 'idle' ? 'moving' : 'idle';
                if (a.state === 'moving') {
                    const angle = Math.random() * Math.PI * 2;
                    a.vx = Math.cos(angle) * a.def.speed;
                    a.vy = Math.sin(angle) * a.def.speed;
                } else { a.vx = 0; a.vy = 0; }
                a.stateTimer = 50 + Math.random() * 100;
            }
            break;

        case 'stalker': // fox
            if (dist < a.fleeRadius) {
                a.state = 'fleeing';
                a.stateTimer = 35;
            } else if (a.stateTimer <= 0) {
                a.state = a.state === 'idle' ? 'moving' : 'idle';
                if (a.state === 'moving') {
                    // Move along edges
                    const angle = Math.random() * Math.PI * 2;
                    a.vx = Math.cos(angle) * a.def.speed;
                    a.vy = Math.sin(angle) * a.def.speed;
                } else { a.vx = 0; a.vy = 0; }
                a.stateTimer = 30 + Math.random() * 50;
            }
            break;

        case 'darty': // squirrel
            if (dist < a.fleeRadius) {
                a.state = 'fleeing';
                a.stateTimer = 25;
            } else if (a.stateTimer <= 0) {
                // Quick burst movement
                a.state = a.state === 'idle' ? 'moving' : 'idle';
                if (a.state === 'moving') {
                    const angle = Math.random() * Math.PI * 2;
                    a.vx = Math.cos(angle) * a.def.speed;
                    a.vy = Math.sin(angle) * a.def.speed;
                    a.stateTimer = 10 + Math.random() * 15; // short bursts
                } else {
                    a.vx = 0; a.vy = 0;
                    a.stateTimer = 20 + Math.random() * 40;
                }
            }
            break;

        case 'percher': // owl
            if (dist < a.fleeRadius) {
                // Fly to new spot
                a.state = 'fleeing';
                a.stateTimer = 20;
                // Pick a random far spot
                const angle = Math.random() * Math.PI * 2;
                a.vx = Math.cos(angle) * a.def.speed * 3;
                a.vy = Math.sin(angle) * a.def.speed * 3;
            } else {
                a.state = 'idle';
                a.vx = 0; a.vy = 0;
            }
            break;

        case 'lumbering': // bear, moose
            if (dist < a.fleeRadius * 0.5) {
                a.state = 'fleeing';
                a.stateTimer = 20;
            } else if (a.stateTimer <= 0) {
                a.state = a.state === 'idle' ? 'moving' : 'idle';
                if (a.state === 'moving') {
                    const angle = Math.random() * Math.PI * 2;
                    a.vx = Math.cos(angle) * a.def.speed;
                    a.vy = Math.sin(angle) * a.def.speed;
                } else { a.vx = 0; a.vy = 0; }
                a.stateTimer = 60 + Math.random() * 120;
            }
            break;

        case 'pacer': // wolf
            if (dist < a.fleeRadius) {
                a.state = 'fleeing';
                a.stateTimer = 40;
            } else if (a.stateTimer <= 0) {
                // Pacing: move in a direction, then reverse
                a.state = 'moving';
                if (a.vx === 0 && a.vy === 0) {
                    const angle = Math.random() * Math.PI * 2;
                    a.vx = Math.cos(angle) * a.def.speed;
                    a.vy = Math.sin(angle) * a.def.speed;
                } else {
                    a.vx = -a.vx;
                    a.vy = -a.vy;
                }
                a.stateTimer = 40 + Math.random() * 40;
            }
            break;

        case 'swimmer': // beaver
            if (dist < a.fleeRadius) {
                a.state = 'fleeing';
                a.stateTimer = 30;
            } else if (a.stateTimer <= 0) {
                a.state = a.state === 'idle' ? 'moving' : 'idle';
                if (a.state === 'moving') {
                    const angle = Math.random() * Math.PI * 2;
                    a.vx = Math.cos(angle) * a.def.speed;
                    a.vy = Math.sin(angle) * a.def.speed;
                } else { a.vx = 0; a.vy = 0; }
                a.stateTimer = 40 + Math.random() * 80;
            }
            break;
    }

    // Fleeing: move away from player
    if (a.state === 'fleeing') {
        const len = dist || 1;
        a.vx = (-dx / len) * a.def.speed * 1.5;
        a.vy = (-dy / len) * a.def.speed * 1.5;
    }

    // Apply velocity
    a.x += a.vx;
    a.y += a.vy;

    // Keep in bounds
    const margin = 20;
    const aMap = getActiveMap();
    const worldW = aMap.w * TILE;
    const worldH = aMap.h * TILE;
    if (a.x < margin) { a.x = margin; a.vx = Math.abs(a.vx); }
    if (a.x > worldW - margin) { a.x = worldW - margin; a.vx = -Math.abs(a.vx); }
    if (a.y < margin) { a.y = margin; a.vy = Math.abs(a.vy); }
    if (a.y > worldH - margin) { a.y = worldH - margin; a.vy = -Math.abs(a.vy); }
}

function drawAnimalShape(type, sx, sy, size, facing) {
    const s = size; // shorthand
    ctx.save();

    switch (type) {
        case 'rabbit':
            // Body
            ctx.fillStyle = '#A0522D';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 0.8, s, 0, 0, Math.PI * 2);
            ctx.fill();
            // Ears (two tall ovals)
            ctx.fillStyle = '#C4835A';
            ctx.beginPath();
            ctx.ellipse(sx - 4, sy - s - 6, 3, 8, -0.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.ellipse(sx + 4, sy - s - 6, 3, 8, 0.2, 0, Math.PI * 2);
            ctx.fill();
            // Inner ears
            ctx.fillStyle = '#E8A0A0';
            ctx.beginPath();
            ctx.ellipse(sx - 4, sy - s - 6, 1.5, 5, -0.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.ellipse(sx + 4, sy - s - 6, 1.5, 5, 0.2, 0, Math.PI * 2);
            ctx.fill();
            // Tail (white puff)
            ctx.fillStyle = '#fff';
            ctx.beginPath();
            ctx.arc(sx, sy + s, 4, 0, Math.PI * 2);
            ctx.fill();
            // Eyes
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx - 3, sy - 3, 1.5, 0, Math.PI * 2);
            ctx.arc(sx + 3, sy - 3, 1.5, 0, Math.PI * 2);
            ctx.fill();
            break;

        case 'deer':
            // Body (horizontal oval)
            ctx.fillStyle = '#C4915E';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 1.2, s * 0.7, 0, 0, Math.PI * 2);
            ctx.fill();
            // Head
            ctx.fillStyle = '#B07A4A';
            ctx.beginPath();
            ctx.ellipse(sx + s * 0.8, sy - s * 0.3, s * 0.4, s * 0.35, 0, 0, Math.PI * 2);
            ctx.fill();
            // Antlers
            ctx.strokeStyle = '#8B6914';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(sx + s * 0.8, sy - s * 0.6);
            ctx.lineTo(sx + s * 0.6, sy - s * 1.2);
            ctx.lineTo(sx + s * 0.3, sy - s * 1.3);
            ctx.moveTo(sx + s * 0.6, sy - s * 1.0);
            ctx.lineTo(sx + s * 0.8, sy - s * 1.3);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(sx + s * 1.0, sy - s * 0.6);
            ctx.lineTo(sx + s * 1.2, sy - s * 1.1);
            ctx.lineTo(sx + s * 1.4, sy - s * 1.0);
            ctx.stroke();
            // Spots
            ctx.fillStyle = '#D4A76E';
            ctx.beginPath();
            ctx.arc(sx - 4, sy - 2, 2, 0, Math.PI * 2);
            ctx.arc(sx + 2, sy + 3, 2, 0, Math.PI * 2);
            ctx.arc(sx - 6, sy + 4, 1.5, 0, Math.PI * 2);
            ctx.fill();
            // Legs
            ctx.fillStyle = '#9A6A3A';
            ctx.fillRect(sx - s * 0.7, sy + s * 0.5, 3, s * 0.5);
            ctx.fillRect(sx - s * 0.3, sy + s * 0.5, 3, s * 0.5);
            ctx.fillRect(sx + s * 0.3, sy + s * 0.5, 3, s * 0.5);
            ctx.fillRect(sx + s * 0.7, sy + s * 0.5, 3, s * 0.5);
            // Eye
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx + s * 0.9, sy - s * 0.35, 1.5, 0, Math.PI * 2);
            ctx.fill();
            break;

        case 'raccoon':
            // Body
            ctx.fillStyle = '#696969';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 0.9, s, 0, 0, Math.PI * 2);
            ctx.fill();
            // Face mask (dark band across eyes)
            ctx.fillStyle = '#333';
            ctx.fillRect(sx - s * 0.6, sy - s * 0.4, s * 1.2, s * 0.3);
            // Eyes in mask
            ctx.fillStyle = '#fff';
            ctx.beginPath();
            ctx.arc(sx - 4, sy - s * 0.3, 2.5, 0, Math.PI * 2);
            ctx.arc(sx + 4, sy - s * 0.3, 2.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx - 4, sy - s * 0.3, 1.2, 0, Math.PI * 2);
            ctx.arc(sx + 4, sy - s * 0.3, 1.2, 0, Math.PI * 2);
            ctx.fill();
            // Ears
            ctx.fillStyle = '#555';
            ctx.beginPath();
            ctx.arc(sx - 5, sy - s, 4, 0, Math.PI * 2);
            ctx.arc(sx + 5, sy - s, 4, 0, Math.PI * 2);
            ctx.fill();
            // Striped tail
            ctx.fillStyle = '#696969';
            ctx.beginPath();
            ctx.ellipse(sx, sy + s + 4, 4, 7, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#333';
            ctx.fillRect(sx - 3, sy + s, 6, 2);
            ctx.fillRect(sx - 3, sy + s + 4, 6, 2);
            ctx.fillRect(sx - 3, sy + s + 8, 6, 2);
            break;

        case 'fox':
            // Body
            ctx.fillStyle = '#D2691E';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 1.0, s * 0.7, 0, 0, Math.PI * 2);
            ctx.fill();
            // White belly
            ctx.fillStyle = '#FFF5E0';
            ctx.beginPath();
            ctx.ellipse(sx, sy + s * 0.2, s * 0.5, s * 0.4, 0, 0, Math.PI * 2);
            ctx.fill();
            // Head (triangle-ish)
            ctx.fillStyle = '#D2691E';
            ctx.beginPath();
            ctx.ellipse(sx + s * 0.7, sy - s * 0.2, s * 0.45, s * 0.35, 0, 0, Math.PI * 2);
            ctx.fill();
            // Snout
            ctx.fillStyle = '#FFF5E0';
            ctx.beginPath();
            ctx.ellipse(sx + s * 1.0, sy - s * 0.1, s * 0.2, s * 0.15, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx + s * 1.1, sy - s * 0.15, 2, 0, Math.PI * 2);
            ctx.fill();
            // Ears (pointy triangles)
            ctx.fillStyle = '#D2691E';
            ctx.beginPath();
            ctx.moveTo(sx + s * 0.5, sy - s * 0.5);
            ctx.lineTo(sx + s * 0.4, sy - s * 1.0);
            ctx.lineTo(sx + s * 0.7, sy - s * 0.5);
            ctx.fill();
            ctx.beginPath();
            ctx.moveTo(sx + s * 0.8, sy - s * 0.5);
            ctx.lineTo(sx + s * 0.9, sy - s * 1.0);
            ctx.lineTo(sx + s * 1.1, sy - s * 0.5);
            ctx.fill();
            // Big fluffy tail
            ctx.fillStyle = '#D2691E';
            ctx.beginPath();
            ctx.ellipse(sx - s * 0.9, sy, s * 0.5, s * 0.3, -0.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#FFF5E0';
            ctx.beginPath();
            ctx.arc(sx - s * 1.2, sy - 2, 4, 0, Math.PI * 2);
            ctx.fill();
            // Eye
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx + s * 0.7, sy - s * 0.3, 1.5, 0, Math.PI * 2);
            ctx.fill();
            break;

        case 'squirrel':
            // Body
            ctx.fillStyle = '#8B6914';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 0.7, s * 0.9, 0, 0, Math.PI * 2);
            ctx.fill();
            // Big fluffy tail (curves up)
            ctx.fillStyle = '#A07818';
            ctx.beginPath();
            ctx.ellipse(sx - 2, sy - s * 0.8, s * 0.5, s * 0.9, -0.3, 0, Math.PI * 2);
            ctx.fill();
            // Head
            ctx.fillStyle = '#8B6914';
            ctx.beginPath();
            ctx.arc(sx, sy - s * 0.5, s * 0.5, 0, Math.PI * 2);
            ctx.fill();
            // Ears (tiny tufts)
            ctx.beginPath();
            ctx.moveTo(sx - 4, sy - s);
            ctx.lineTo(sx - 2, sy - s - 5);
            ctx.lineTo(sx, sy - s);
            ctx.fill();
            ctx.beginPath();
            ctx.moveTo(sx + 1, sy - s);
            ctx.lineTo(sx + 3, sy - s - 5);
            ctx.lineTo(sx + 5, sy - s);
            ctx.fill();
            // Eyes
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx - 2, sy - s * 0.55, 1.2, 0, Math.PI * 2);
            ctx.arc(sx + 2, sy - s * 0.55, 1.2, 0, Math.PI * 2);
            ctx.fill();
            // White belly
            ctx.fillStyle = '#D4C090';
            ctx.beginPath();
            ctx.ellipse(sx, sy + 2, s * 0.35, s * 0.5, 0, 0, Math.PI * 2);
            ctx.fill();
            break;

        case 'owl':
            // Body (round)
            ctx.fillStyle = '#8B7D6B';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 0.8, s, 0, 0, Math.PI * 2);
            ctx.fill();
            // Chest feathers
            ctx.fillStyle = '#C4B49A';
            ctx.beginPath();
            ctx.ellipse(sx, sy + 2, s * 0.5, s * 0.6, 0, 0, Math.PI * 2);
            ctx.fill();
            // Feather tufts (horns)
            ctx.fillStyle = '#7A6C5A';
            ctx.beginPath();
            ctx.moveTo(sx - 6, sy - s * 0.7);
            ctx.lineTo(sx - 4, sy - s * 1.3);
            ctx.lineTo(sx - 1, sy - s * 0.7);
            ctx.fill();
            ctx.beginPath();
            ctx.moveTo(sx + 1, sy - s * 0.7);
            ctx.lineTo(sx + 4, sy - s * 1.3);
            ctx.lineTo(sx + 6, sy - s * 0.7);
            ctx.fill();
            // Big round eyes
            ctx.fillStyle = '#FFD700';
            ctx.beginPath();
            ctx.arc(sx - 4, sy - s * 0.3, 4, 0, Math.PI * 2);
            ctx.arc(sx + 4, sy - s * 0.3, 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx - 4, sy - s * 0.3, 2, 0, Math.PI * 2);
            ctx.arc(sx + 4, sy - s * 0.3, 2, 0, Math.PI * 2);
            ctx.fill();
            // Beak
            ctx.fillStyle = '#DAA520';
            ctx.beginPath();
            ctx.moveTo(sx, sy - s * 0.1);
            ctx.lineTo(sx - 2, sy + 2);
            ctx.lineTo(sx + 2, sy + 2);
            ctx.fill();
            break;

        case 'bear':
            // Big round body
            ctx.fillStyle = '#5C4033';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 1.0, s * 0.9, 0, 0, Math.PI * 2);
            ctx.fill();
            // Head
            ctx.fillStyle = '#5C4033';
            ctx.beginPath();
            ctx.arc(sx, sy - s * 0.7, s * 0.55, 0, Math.PI * 2);
            ctx.fill();
            // Round ears
            ctx.beginPath();
            ctx.arc(sx - s * 0.4, sy - s * 1.1, s * 0.2, 0, Math.PI * 2);
            ctx.arc(sx + s * 0.4, sy - s * 1.1, s * 0.2, 0, Math.PI * 2);
            ctx.fill();
            // Inner ears
            ctx.fillStyle = '#7A5A43';
            ctx.beginPath();
            ctx.arc(sx - s * 0.4, sy - s * 1.1, s * 0.12, 0, Math.PI * 2);
            ctx.arc(sx + s * 0.4, sy - s * 1.1, s * 0.12, 0, Math.PI * 2);
            ctx.fill();
            // Snout
            ctx.fillStyle = '#7A5A43';
            ctx.beginPath();
            ctx.ellipse(sx, sy - s * 0.5, s * 0.25, s * 0.18, 0, 0, Math.PI * 2);
            ctx.fill();
            // Nose
            ctx.fillStyle = '#222';
            ctx.beginPath();
            ctx.ellipse(sx, sy - s * 0.55, 3, 2, 0, 0, Math.PI * 2);
            ctx.fill();
            // Eyes
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx - 5, sy - s * 0.75, 2, 0, Math.PI * 2);
            ctx.arc(sx + 5, sy - s * 0.75, 2, 0, Math.PI * 2);
            ctx.fill();
            // Legs
            ctx.fillStyle = '#4A3020';
            ctx.fillRect(sx - s * 0.7, sy + s * 0.6, s * 0.35, s * 0.4);
            ctx.fillRect(sx + s * 0.35, sy + s * 0.6, s * 0.35, s * 0.4);
            break;

        case 'wolf':
            // Body
            ctx.fillStyle = '#778899';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 1.1, s * 0.65, 0, 0, Math.PI * 2);
            ctx.fill();
            // Head
            ctx.fillStyle = '#6A7B8A';
            ctx.beginPath();
            ctx.ellipse(sx + s * 0.7, sy - s * 0.2, s * 0.45, s * 0.38, 0, 0, Math.PI * 2);
            ctx.fill();
            // Pointed ears
            ctx.fillStyle = '#6A7B8A';
            ctx.beginPath();
            ctx.moveTo(sx + s * 0.4, sy - s * 0.5);
            ctx.lineTo(sx + s * 0.5, sy - s * 1.1);
            ctx.lineTo(sx + s * 0.7, sy - s * 0.5);
            ctx.fill();
            ctx.beginPath();
            ctx.moveTo(sx + s * 0.7, sy - s * 0.5);
            ctx.lineTo(sx + s * 0.9, sy - s * 1.1);
            ctx.lineTo(sx + s * 1.0, sy - s * 0.5);
            ctx.fill();
            // Snout
            ctx.fillStyle = '#8899AA';
            ctx.beginPath();
            ctx.ellipse(sx + s * 1.05, sy - s * 0.1, s * 0.2, s * 0.15, 0, 0, Math.PI * 2);
            ctx.fill();
            // Nose
            ctx.fillStyle = '#222';
            ctx.beginPath();
            ctx.arc(sx + s * 1.15, sy - s * 0.15, 2, 0, Math.PI * 2);
            ctx.fill();
            // Eye
            ctx.fillStyle = '#FFD700';
            ctx.beginPath();
            ctx.arc(sx + s * 0.65, sy - s * 0.3, 2.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx + s * 0.65, sy - s * 0.3, 1.2, 0, Math.PI * 2);
            ctx.fill();
            // Tail
            ctx.fillStyle = '#778899';
            ctx.beginPath();
            ctx.ellipse(sx - s * 1.0, sy - s * 0.1, s * 0.4, s * 0.15, -0.4, 0, Math.PI * 2);
            ctx.fill();
            // Legs
            ctx.fillStyle = '#667788';
            ctx.fillRect(sx - s * 0.6, sy + s * 0.4, 3, s * 0.5);
            ctx.fillRect(sx - s * 0.2, sy + s * 0.4, 3, s * 0.5);
            ctx.fillRect(sx + s * 0.3, sy + s * 0.4, 3, s * 0.5);
            ctx.fillRect(sx + s * 0.7, sy + s * 0.4, 3, s * 0.5);
            break;

        case 'moose':
            // Big body
            ctx.fillStyle = '#4A3728';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 1.3, s * 0.8, 0, 0, Math.PI * 2);
            ctx.fill();
            // Head
            ctx.fillStyle = '#3D2D1F';
            ctx.beginPath();
            ctx.ellipse(sx + s, sy - s * 0.4, s * 0.5, s * 0.4, 0, 0, Math.PI * 2);
            ctx.fill();
            // Big antlers (palmate)
            ctx.fillStyle = '#6B5B4B';
            ctx.beginPath();
            ctx.moveTo(sx + s * 0.7, sy - s * 0.7);
            ctx.lineTo(sx + s * 0.3, sy - s * 1.6);
            ctx.lineTo(sx + s * 0.7, sy - s * 1.4);
            ctx.lineTo(sx + s * 0.5, sy - s * 1.8);
            ctx.lineTo(sx + s * 0.9, sy - s * 1.2);
            ctx.fill();
            ctx.beginPath();
            ctx.moveTo(sx + s * 1.2, sy - s * 0.7);
            ctx.lineTo(sx + s * 1.6, sy - s * 1.6);
            ctx.lineTo(sx + s * 1.2, sy - s * 1.4);
            ctx.lineTo(sx + s * 1.4, sy - s * 1.8);
            ctx.lineTo(sx + s * 1.0, sy - s * 1.2);
            ctx.fill();
            // Snout / bell
            ctx.fillStyle = '#3D2D1F';
            ctx.beginPath();
            ctx.ellipse(sx + s * 1.3, sy - s * 0.2, s * 0.25, s * 0.2, 0, 0, Math.PI * 2);
            ctx.fill();
            // Eye
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx + s * 0.9, sy - s * 0.5, 2, 0, Math.PI * 2);
            ctx.fill();
            // Legs
            ctx.fillStyle = '#3A2818';
            ctx.fillRect(sx - s * 0.8, sy + s * 0.5, 4, s * 0.7);
            ctx.fillRect(sx - s * 0.3, sy + s * 0.5, 4, s * 0.7);
            ctx.fillRect(sx + s * 0.3, sy + s * 0.5, 4, s * 0.7);
            ctx.fillRect(sx + s * 0.7, sy + s * 0.5, 4, s * 0.7);
            break;

        case 'beaver':
            // Body
            ctx.fillStyle = '#6B4423';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 0.9, s * 0.8, 0, 0, Math.PI * 2);
            ctx.fill();
            // Head
            ctx.fillStyle = '#5A3818';
            ctx.beginPath();
            ctx.arc(sx + s * 0.5, sy - s * 0.3, s * 0.4, 0, Math.PI * 2);
            ctx.fill();
            // Flat tail
            ctx.fillStyle = '#4A3015';
            ctx.beginPath();
            ctx.ellipse(sx - s * 0.9, sy + s * 0.2, s * 0.6, s * 0.25, 0.3, 0, Math.PI * 2);
            ctx.fill();
            // Tail scales pattern
            ctx.strokeStyle = '#3A2510';
            ctx.lineWidth = 0.5;
            for (let i = 0; i < 3; i++) {
                ctx.beginPath();
                ctx.moveTo(sx - s * 0.6 - i * 4, sy + s * 0.1);
                ctx.lineTo(sx - s * 0.6 - i * 4, sy + s * 0.4);
                ctx.stroke();
            }
            // Buck teeth
            ctx.fillStyle = '#FFF5E0';
            ctx.fillRect(sx + s * 0.7, sy - s * 0.1, 2, 4);
            ctx.fillRect(sx + s * 0.75, sy - s * 0.1, 2, 4);
            // Small ears
            ctx.fillStyle = '#5A3818';
            ctx.beginPath();
            ctx.arc(sx + s * 0.3, sy - s * 0.6, 3, 0, Math.PI * 2);
            ctx.arc(sx + s * 0.6, sy - s * 0.6, 3, 0, Math.PI * 2);
            ctx.fill();
            // Eye
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx + s * 0.55, sy - s * 0.35, 1.5, 0, Math.PI * 2);
            ctx.fill();
            break;

        // === SAVANNA ===
        case 'zebra':
            ctx.fillStyle = '#F5F5F5';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 1.1, s * 0.7, 0, 0, Math.PI * 2);
            ctx.fill();
            // Stripes
            ctx.fillStyle = '#222';
            for (let st = 0; st < 5; st++) {
                ctx.fillRect(sx - s + st * s * 0.45, sy - s * 0.5, 3, s);
            }
            // Head
            ctx.fillStyle = '#F5F5F5';
            ctx.beginPath();
            ctx.ellipse(sx + s * 0.8, sy - s * 0.2, s * 0.35, s * 0.3, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx + s * 0.9, sy - s * 0.3, 1.5, 0, Math.PI * 2);
            ctx.fill();
            // Mane
            ctx.fillStyle = '#333';
            ctx.fillRect(sx + s * 0.3, sy - s * 0.6, s * 0.5, 3);
            break;

        case 'giraffe':
            // Long neck + body
            ctx.fillStyle = '#DAA520';
            ctx.beginPath();
            ctx.ellipse(sx, sy + s * 0.3, s * 0.8, s * 0.5, 0, 0, Math.PI * 2);
            ctx.fill();
            // Neck
            ctx.fillRect(sx + s * 0.3, sy - s * 1.2, s * 0.3, s * 1.4);
            // Head
            ctx.beginPath();
            ctx.ellipse(sx + s * 0.45, sy - s * 1.3, s * 0.25, s * 0.2, 0, 0, Math.PI * 2);
            ctx.fill();
            // Spots
            ctx.fillStyle = '#8B6914';
            const spots = [[0,-2],[4,3],[-5,2],[2,6],[-3,-1],[6,0]];
            for (const sp of spots) {
                ctx.beginPath();
                ctx.arc(sx + sp[0], sy + sp[1], 3, 0, Math.PI * 2);
                ctx.fill();
            }
            // Eye
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx + s * 0.5, sy - s * 1.35, 1.5, 0, Math.PI * 2);
            ctx.fill();
            // Legs
            ctx.fillStyle = '#C49518';
            ctx.fillRect(sx - s * 0.5, sy + s * 0.6, 3, s * 0.6);
            ctx.fillRect(sx + s * 0.3, sy + s * 0.6, 3, s * 0.6);
            break;

        case 'elephant':
            // Big gray body
            ctx.fillStyle = '#808080';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 1.1, s * 0.9, 0, 0, Math.PI * 2);
            ctx.fill();
            // Head
            ctx.beginPath();
            ctx.arc(sx + s * 0.7, sy - s * 0.2, s * 0.5, 0, Math.PI * 2);
            ctx.fill();
            // Trunk
            ctx.fillStyle = '#707070';
            ctx.beginPath();
            ctx.moveTo(sx + s * 1.0, sy);
            ctx.quadraticCurveTo(sx + s * 1.4, sy + s * 0.3, sx + s * 1.1, sy + s * 0.8);
            ctx.lineWidth = 4;
            ctx.strokeStyle = '#707070';
            ctx.stroke();
            // Ear
            ctx.fillStyle = '#6A6A6A';
            ctx.beginPath();
            ctx.ellipse(sx + s * 0.3, sy - s * 0.3, s * 0.35, s * 0.5, -0.3, 0, Math.PI * 2);
            ctx.fill();
            // Eye
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx + s * 0.8, sy - s * 0.35, 2, 0, Math.PI * 2);
            ctx.fill();
            // Tusk
            ctx.fillStyle = '#FFFFF0';
            ctx.beginPath();
            ctx.moveTo(sx + s * 0.9, sy + s * 0.1);
            ctx.lineTo(sx + s * 1.2, sy + s * 0.5);
            ctx.lineWidth = 2;
            ctx.strokeStyle = '#FFFFF0';
            ctx.stroke();
            break;

        case 'lion':
            // Body
            ctx.fillStyle = '#C4915E';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 1.0, s * 0.7, 0, 0, Math.PI * 2);
            ctx.fill();
            // Mane
            ctx.fillStyle = '#8B6914';
            ctx.beginPath();
            ctx.arc(sx + s * 0.5, sy - s * 0.1, s * 0.65, 0, Math.PI * 2);
            ctx.fill();
            // Face
            ctx.fillStyle = '#C4915E';
            ctx.beginPath();
            ctx.arc(sx + s * 0.6, sy - s * 0.1, s * 0.35, 0, Math.PI * 2);
            ctx.fill();
            // Eyes
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx + s * 0.5, sy - s * 0.25, 1.5, 0, Math.PI * 2);
            ctx.arc(sx + s * 0.7, sy - s * 0.25, 1.5, 0, Math.PI * 2);
            ctx.fill();
            // Nose
            ctx.fillStyle = '#5A3A20';
            ctx.beginPath();
            ctx.arc(sx + s * 0.6, sy - s * 0.05, 2, 0, Math.PI * 2);
            ctx.fill();
            break;

        case 'flamingo':
            // Body (pink oval)
            ctx.fillStyle = '#FF69B4';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 0.6, s * 0.5, 0, 0, Math.PI * 2);
            ctx.fill();
            // Long neck (curved)
            ctx.strokeStyle = '#FF69B4';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(sx, sy - s * 0.3);
            ctx.quadraticCurveTo(sx + s * 0.3, sy - s * 1.2, sx - s * 0.1, sy - s * 1.0);
            ctx.stroke();
            // Head
            ctx.fillStyle = '#FF69B4';
            ctx.beginPath();
            ctx.arc(sx - s * 0.1, sy - s * 1.0, 4, 0, Math.PI * 2);
            ctx.fill();
            // Beak
            ctx.fillStyle = '#333';
            ctx.beginPath();
            ctx.moveTo(sx - s * 0.1, sy - s * 1.0);
            ctx.lineTo(sx + s * 0.2, sy - s * 1.05);
            ctx.lineTo(sx - s * 0.1, sy - s * 0.9);
            ctx.fill();
            // Legs
            ctx.strokeStyle = '#FF8090';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(sx - 3, sy + s * 0.4);
            ctx.lineTo(sx - 3, sy + s * 1.0);
            ctx.moveTo(sx + 3, sy + s * 0.4);
            ctx.lineTo(sx + 3, sy + s * 1.0);
            ctx.stroke();
            break;

        case 'penguin':
            // Body
            ctx.fillStyle = '#222';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 0.7, s, 0, 0, Math.PI * 2);
            ctx.fill();
            // White belly
            ctx.fillStyle = '#F5F5F5';
            ctx.beginPath();
            ctx.ellipse(sx, sy + 2, s * 0.45, s * 0.7, 0, 0, Math.PI * 2);
            ctx.fill();
            // Eyes
            ctx.fillStyle = '#FFF';
            ctx.beginPath();
            ctx.arc(sx - 3, sy - s * 0.4, 2.5, 0, Math.PI * 2);
            ctx.arc(sx + 3, sy - s * 0.4, 2.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx - 3, sy - s * 0.4, 1.2, 0, Math.PI * 2);
            ctx.arc(sx + 3, sy - s * 0.4, 1.2, 0, Math.PI * 2);
            ctx.fill();
            // Beak
            ctx.fillStyle = '#FF8C00';
            ctx.beginPath();
            ctx.moveTo(sx, sy - s * 0.2);
            ctx.lineTo(sx - 3, sy);
            ctx.lineTo(sx + 3, sy);
            ctx.fill();
            // Feet
            ctx.fillStyle = '#FF8C00';
            ctx.beginPath();
            ctx.ellipse(sx - 4, sy + s, 4, 2, 0, 0, Math.PI * 2);
            ctx.ellipse(sx + 4, sy + s, 4, 2, 0, 0, Math.PI * 2);
            ctx.fill();
            break;

        case 'polarBear':
            // Like bear but white
            ctx.fillStyle = '#F0F0E0';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 1.0, s * 0.9, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(sx, sy - s * 0.7, s * 0.55, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(sx - s * 0.4, sy - s * 1.1, s * 0.2, 0, Math.PI * 2);
            ctx.arc(sx + s * 0.4, sy - s * 1.1, s * 0.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#222';
            ctx.beginPath();
            ctx.ellipse(sx, sy - s * 0.55, 3, 2, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(sx - 5, sy - s * 0.75, 2, 0, Math.PI * 2);
            ctx.arc(sx + 5, sy - s * 0.75, 2, 0, Math.PI * 2);
            ctx.fill();
            break;

        case 'monkey':
            // Body
            ctx.fillStyle = '#8B6914';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 0.7, s * 0.9, 0, 0, Math.PI * 2);
            ctx.fill();
            // Face
            ctx.fillStyle = '#FFDAB9';
            ctx.beginPath();
            ctx.arc(sx, sy - s * 0.3, s * 0.45, 0, Math.PI * 2);
            ctx.fill();
            // Eyes
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx - 3, sy - s * 0.4, 1.5, 0, Math.PI * 2);
            ctx.arc(sx + 3, sy - s * 0.4, 1.5, 0, Math.PI * 2);
            ctx.fill();
            // Ears
            ctx.fillStyle = '#8B6914';
            ctx.beginPath();
            ctx.arc(sx - s * 0.5, sy - s * 0.3, 4, 0, Math.PI * 2);
            ctx.arc(sx + s * 0.5, sy - s * 0.3, 4, 0, Math.PI * 2);
            ctx.fill();
            // Tail (curly)
            ctx.strokeStyle = '#8B6914';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(sx - s * 0.5, sy + s * 0.5, s * 0.5, -0.5, Math.PI);
            ctx.stroke();
            break;

        case 'parrot':
            // Body (red)
            ctx.fillStyle = '#FF4040';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 0.6, s * 0.8, 0, 0, Math.PI * 2);
            ctx.fill();
            // Wing (blue/green)
            ctx.fillStyle = '#2E8B57';
            ctx.beginPath();
            ctx.ellipse(sx + 3, sy + 2, s * 0.5, s * 0.6, 0.3, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#4169E1';
            ctx.beginPath();
            ctx.ellipse(sx + 4, sy + 4, s * 0.3, s * 0.45, 0.3, 0, Math.PI * 2);
            ctx.fill();
            // Head
            ctx.fillStyle = '#FF4040';
            ctx.beginPath();
            ctx.arc(sx, sy - s * 0.6, s * 0.35, 0, Math.PI * 2);
            ctx.fill();
            // Beak (curved)
            ctx.fillStyle = '#FFD700';
            ctx.beginPath();
            ctx.moveTo(sx + s * 0.2, sy - s * 0.6);
            ctx.lineTo(sx + s * 0.5, sy - s * 0.5);
            ctx.lineTo(sx + s * 0.2, sy - s * 0.4);
            ctx.fill();
            // Eye
            ctx.fillStyle = '#FFF';
            ctx.beginPath();
            ctx.arc(sx + 2, sy - s * 0.65, 2.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx + 2, sy - s * 0.65, 1.2, 0, Math.PI * 2);
            ctx.fill();
            // Tail feathers
            ctx.fillStyle = '#FF6347';
            ctx.fillRect(sx - 2, sy + s * 0.6, 2, s * 0.5);
            ctx.fillStyle = '#4169E1';
            ctx.fillRect(sx, sy + s * 0.6, 2, s * 0.6);
            ctx.fillStyle = '#FFD700';
            ctx.fillRect(sx + 2, sy + s * 0.6, 2, s * 0.4);
            break;

        case 'butterfly':
            // Wings (animated flutter)
            const flutter = Math.sin(Date.now() / 150) * 0.3;
            ctx.fillStyle = '#FF8C00';
            ctx.beginPath();
            ctx.ellipse(sx - 5, sy, 6, 8, -0.3 + flutter, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.ellipse(sx + 5, sy, 6, 8, 0.3 - flutter, 0, Math.PI * 2);
            ctx.fill();
            // Wing patterns
            ctx.fillStyle = '#FFD700';
            ctx.beginPath();
            ctx.arc(sx - 5, sy - 2, 3, 0, Math.PI * 2);
            ctx.arc(sx + 5, sy - 2, 3, 0, Math.PI * 2);
            ctx.fill();
            // Body
            ctx.fillStyle = '#333';
            ctx.fillRect(sx - 1, sy - 5, 2, 10);
            // Antennae
            ctx.strokeStyle = '#333';
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(sx, sy - 5);
            ctx.lineTo(sx - 4, sy - 9);
            ctx.moveTo(sx, sy - 5);
            ctx.lineTo(sx + 4, sy - 9);
            ctx.stroke();
            break;

        case 'capybara':
            // Big round body
            ctx.fillStyle = '#8B6B4A';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 1.1, s * 0.8, 0, 0, Math.PI * 2);
            ctx.fill();
            // Head (boxy snout)
            ctx.fillStyle = '#7A5B3A';
            ctx.beginPath();
            ctx.ellipse(sx + s * 0.7, sy - s * 0.1, s * 0.5, s * 0.45, 0, 0, Math.PI * 2);
            ctx.fill();
            // Snout (flat, wide)
            ctx.fillStyle = '#9A7B5A';
            ctx.beginPath();
            ctx.ellipse(sx + s * 1.05, sy + s * 0.05, s * 0.25, s * 0.2, 0, 0, Math.PI * 2);
            ctx.fill();
            // Nostrils
            ctx.fillStyle = '#5A3B1A';
            ctx.beginPath();
            ctx.arc(sx + s * 1.1, sy - 0.5, 1.5, 0, Math.PI * 2);
            ctx.arc(sx + s * 1.15, sy + 2, 1.5, 0, Math.PI * 2);
            ctx.fill();
            // Small round ears
            ctx.fillStyle = '#6A4B2A';
            ctx.beginPath();
            ctx.arc(sx + s * 0.4, sy - s * 0.5, 4, 0, Math.PI * 2);
            ctx.arc(sx + s * 0.7, sy - s * 0.5, 4, 0, Math.PI * 2);
            ctx.fill();
            // Eyes (small, high on head)
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx + s * 0.6, sy - s * 0.3, 2, 0, Math.PI * 2);
            ctx.fill();
            // Short stubby legs
            ctx.fillStyle = '#6A4B2A';
            ctx.fillRect(sx - s * 0.6, sy + s * 0.5, 5, s * 0.4);
            ctx.fillRect(sx - s * 0.1, sy + s * 0.5, 5, s * 0.4);
            ctx.fillRect(sx + s * 0.4, sy + s * 0.5, 5, s * 0.4);
            ctx.fillRect(sx + s * 0.8, sy + s * 0.5, 5, s * 0.4);
            break;

        case 'ostrich':
            // Body (big round feathery)
            ctx.fillStyle = '#444';
            ctx.beginPath();
            ctx.ellipse(sx, sy + s * 0.2, s * 0.9, s * 0.7, 0, 0, Math.PI * 2);
            ctx.fill();
            // Wing feathers
            ctx.fillStyle = '#333';
            ctx.beginPath();
            ctx.ellipse(sx + s * 0.3, sy + s * 0.1, s * 0.7, s * 0.5, 0.3, 0, Math.PI * 2);
            ctx.fill();
            // White tail feathers
            ctx.fillStyle = '#E8E8E8';
            ctx.beginPath();
            ctx.ellipse(sx - s * 0.7, sy + s * 0.1, s * 0.4, s * 0.3, -0.3, 0, Math.PI * 2);
            ctx.fill();
            // Long neck
            ctx.strokeStyle = '#FFDAB9';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(sx + s * 0.3, sy - s * 0.3);
            ctx.quadraticCurveTo(sx + s * 0.5, sy - s * 1.5, sx + s * 0.3, sy - s * 1.6);
            ctx.stroke();
            // Head
            ctx.fillStyle = '#FFDAB9';
            ctx.beginPath();
            ctx.ellipse(sx + s * 0.3, sy - s * 1.7, s * 0.2, s * 0.18, 0, 0, Math.PI * 2);
            ctx.fill();
            // Beak (flat)
            ctx.fillStyle = '#DAA520';
            ctx.beginPath();
            ctx.moveTo(sx + s * 0.45, sy - s * 1.7);
            ctx.lineTo(sx + s * 0.7, sy - s * 1.65);
            ctx.lineTo(sx + s * 0.45, sy - s * 1.6);
            ctx.fill();
            // Eye
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx + s * 0.35, sy - s * 1.75, 2, 0, Math.PI * 2);
            ctx.fill();
            // Big eye ring
            ctx.strokeStyle = '#000';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(sx + s * 0.35, sy - s * 1.75, 3, 0, Math.PI * 2);
            ctx.stroke();
            // Long legs
            ctx.strokeStyle = '#DABAD0';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(sx - s * 0.2, sy + s * 0.7);
            ctx.lineTo(sx - s * 0.3, sy + s * 1.5);
            ctx.moveTo(sx + s * 0.2, sy + s * 0.7);
            ctx.lineTo(sx + s * 0.1, sy + s * 1.5);
            ctx.stroke();
            // Feet
            ctx.fillStyle = '#DABAD0';
            ctx.beginPath();
            ctx.ellipse(sx - s * 0.35, sy + s * 1.5, 5, 3, 0, 0, Math.PI * 2);
            ctx.ellipse(sx + s * 0.05, sy + s * 1.5, 5, 3, 0, 0, Math.PI * 2);
            ctx.fill();
            break;

        case 'frog':
            // Body (bright green, squat)
            ctx.fillStyle = '#00CC44';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 1.2, s * 0.9, 0, 0, Math.PI * 2);
            ctx.fill();
            // Lighter belly
            ctx.fillStyle = '#80E880';
            ctx.beginPath();
            ctx.ellipse(sx, sy + s * 0.2, s * 0.7, s * 0.5, 0, 0, Math.PI * 2);
            ctx.fill();
            // Big bulging eyes (on top of head)
            ctx.fillStyle = '#00AA30';
            ctx.beginPath();
            ctx.arc(sx - s * 0.5, sy - s * 0.7, s * 0.45, 0, Math.PI * 2);
            ctx.arc(sx + s * 0.5, sy - s * 0.7, s * 0.45, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#FFD700';
            ctx.beginPath();
            ctx.arc(sx - s * 0.5, sy - s * 0.7, s * 0.35, 0, Math.PI * 2);
            ctx.arc(sx + s * 0.5, sy - s * 0.7, s * 0.35, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.ellipse(sx - s * 0.5, sy - s * 0.7, s * 0.12, s * 0.25, 0, 0, Math.PI * 2);
            ctx.ellipse(sx + s * 0.5, sy - s * 0.7, s * 0.12, s * 0.25, 0, 0, Math.PI * 2);
            ctx.fill();
            // Mouth line (wide smile)
            ctx.strokeStyle = '#008820';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(sx, sy - s * 0.1, s * 0.6, 0.2, Math.PI - 0.2);
            ctx.stroke();
            // Front legs (bent)
            ctx.fillStyle = '#00BB40';
            ctx.beginPath();
            ctx.ellipse(sx - s * 0.9, sy + s * 0.2, s * 0.3, s * 0.2, -0.3, 0, Math.PI * 2);
            ctx.ellipse(sx + s * 0.9, sy + s * 0.2, s * 0.3, s * 0.2, 0.3, 0, Math.PI * 2);
            ctx.fill();
            // Back legs (folded)
            ctx.beginPath();
            ctx.ellipse(sx - s * 0.7, sy + s * 0.6, s * 0.5, s * 0.25, -0.5, 0, Math.PI * 2);
            ctx.ellipse(sx + s * 0.7, sy + s * 0.6, s * 0.5, s * 0.25, 0.5, 0, Math.PI * 2);
            ctx.fill();
            // Toe pads
            ctx.fillStyle = '#00DD50';
            for (let ti = 0; ti < 3; ti++) {
                ctx.beginPath();
                ctx.arc(sx - s * 1.1 + ti * 3, sy + s * 0.3, 1.5, 0, Math.PI * 2);
                ctx.arc(sx + s * 0.7 + ti * 3, sy + s * 0.3, 1.5, 0, Math.PI * 2);
                ctx.fill();
            }
            break;

        case 'meerkat':
            ctx.fillStyle = '#C4A060';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 0.6, s * 1.0, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#D4B070';
            ctx.beginPath();
            ctx.ellipse(sx, sy + 2, s * 0.35, s * 0.6, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#B09050';
            ctx.beginPath();
            ctx.arc(sx, sy - s * 0.8, s * 0.4, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#333';
            ctx.beginPath();
            ctx.ellipse(sx - 2, sy - s * 0.85, 3, 4, 0, 0, Math.PI * 2);
            ctx.ellipse(sx + 2, sy - s * 0.85, 3, 4, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#FFF';
            ctx.beginPath();
            ctx.arc(sx - 2, sy - s * 0.9, 1.8, 0, Math.PI * 2);
            ctx.arc(sx + 2, sy - s * 0.9, 1.8, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx - 2, sy - s * 0.9, 1, 0, Math.PI * 2);
            ctx.arc(sx + 2, sy - s * 0.9, 1, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#5A3A1A';
            ctx.beginPath();
            ctx.ellipse(sx, sy - s * 0.65, 2, 1.5, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#A08040';
            ctx.beginPath();
            ctx.arc(sx - s * 0.35, sy - s * 1.05, 3, 0, Math.PI * 2);
            ctx.arc(sx + s * 0.35, sy - s * 1.05, 3, 0, Math.PI * 2);
            ctx.fill();
            break;

        case 'hippo':
            ctx.fillStyle = '#7A6B8A';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 1.1, s * 0.9, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#8A7B9A';
            ctx.beginPath();
            ctx.ellipse(sx + s * 0.6, sy - s * 0.1, s * 0.6, s * 0.5, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#9A8BAA';
            ctx.beginPath();
            ctx.ellipse(sx + s * 0.9, sy + s * 0.1, s * 0.35, s * 0.25, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#5A4B6A';
            ctx.beginPath();
            ctx.arc(sx + s * 0.85, sy - 0.5, 2, 0, Math.PI * 2);
            ctx.arc(sx + s * 0.95, sy + 1, 2, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#FFF';
            ctx.beginPath();
            ctx.arc(sx + s * 0.5, sy - s * 0.3, 3, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx + s * 0.5, sy - s * 0.3, 1.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(sx + s * 0.35, sy - s * 0.45, s * 0.15, 0, Math.PI * 2);
            ctx.arc(sx + s * 0.6, sy - s * 0.45, s * 0.15, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#6A5B7A';
            ctx.fillRect(sx - s * 0.7, sy + s * 0.6, 6, s * 0.4);
            ctx.fillRect(sx + s * 0.3, sy + s * 0.6, 6, s * 0.4);
            break;

        case 'cheetah':
            ctx.fillStyle = '#DAA520';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 1.1, s * 0.6, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#333';
            for (let sp = 0; sp < 8; sp++) {
                ctx.beginPath();
                ctx.arc(sx - s + sp * s * 0.28, sy - 2 + (sp % 2) * 4, 1.5, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.fillStyle = '#C49510';
            ctx.beginPath();
            ctx.ellipse(sx + s * 0.7, sy - s * 0.2, s * 0.35, s * 0.3, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.moveTo(sx + s * 0.8, sy - s * 0.15);
            ctx.lineTo(sx + s * 0.9, sy + s * 0.15);
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = '#000';
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(sx + s * 0.75, sy - s * 0.3, 1.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#C49510';
            ctx.fillRect(sx - s * 0.6, sy + s * 0.35, 2, s * 0.5);
            ctx.fillRect(sx + s * 0.4, sy + s * 0.35, 2, s * 0.5);
            ctx.strokeStyle = '#DAA520';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(sx - s * 0.9, sy);
            ctx.quadraticCurveTo(sx - s * 1.3, sy - s * 0.4, sx - s * 1.1, sy - s * 0.6);
            ctx.stroke();
            break;

        case 'rhino':
            ctx.fillStyle = '#6B6B6B';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 1.2, s * 0.8, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#5B5B5B';
            ctx.beginPath();
            ctx.ellipse(sx + s * 0.8, sy - s * 0.1, s * 0.5, s * 0.45, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#7B7B7B';
            ctx.beginPath();
            ctx.moveTo(sx + s * 1.1, sy - s * 0.15);
            ctx.lineTo(sx + s * 1.0, sy - s * 0.7);
            ctx.lineTo(sx + s * 0.9, sy - s * 0.15);
            ctx.fill();
            ctx.beginPath();
            ctx.moveTo(sx + s * 0.85, sy - s * 0.2);
            ctx.lineTo(sx + s * 0.8, sy - s * 0.45);
            ctx.lineTo(sx + s * 0.75, sy - s * 0.2);
            ctx.fill();
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx + s * 0.65, sy - s * 0.25, 2, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#5B5B5B';
            ctx.fillRect(sx - s * 0.8, sy + s * 0.5, 7, s * 0.5);
            ctx.fillRect(sx + s * 0.3, sy + s * 0.5, 7, s * 0.5);
            break;

        case 'toucan':
            ctx.fillStyle = '#222';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 0.7, s * 0.9, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#222';
            ctx.beginPath();
            ctx.arc(sx, sy - s * 0.6, s * 0.4, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#FF8C00';
            ctx.beginPath();
            ctx.moveTo(sx + s * 0.3, sy - s * 0.6);
            ctx.quadraticCurveTo(sx + s * 1.2, sy - s * 0.5, sx + s * 1.0, sy - s * 0.3);
            ctx.lineTo(sx + s * 0.3, sy - s * 0.4);
            ctx.fill();
            ctx.fillStyle = '#FF4500';
            ctx.beginPath();
            ctx.moveTo(sx + s * 0.5, sy - s * 0.55);
            ctx.quadraticCurveTo(sx + s * 0.9, sy - s * 0.45, sx + s * 0.8, sy - s * 0.35);
            ctx.lineTo(sx + s * 0.5, sy - s * 0.42);
            ctx.fill();
            ctx.fillStyle = '#FFF';
            ctx.beginPath();
            ctx.arc(sx + s * 0.15, sy - s * 0.7, 3, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx + s * 0.15, sy - s * 0.7, 1.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#FFD700';
            ctx.beginPath();
            ctx.ellipse(sx, sy + s * 0.4, s * 0.4, s * 0.3, 0, 0, Math.PI * 2);
            ctx.fill();
            break;

        case 'snake':
            ctx.strokeStyle = '#2E8B57';
            ctx.lineWidth = s * 0.5;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(sx - s * 1.2, sy);
            ctx.quadraticCurveTo(sx - s * 0.5, sy - s * 0.8, sx, sy);
            ctx.quadraticCurveTo(sx + s * 0.5, sy + s * 0.8, sx + s * 1.0, sy);
            ctx.stroke();
            ctx.fillStyle = '#3E9B67';
            ctx.beginPath();
            ctx.ellipse(sx + s * 1.0, sy - 1, s * 0.3, s * 0.25, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx + s * 1.05, sy - 3, 1.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#F00';
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(sx + s * 1.2, sy - 1);
            ctx.lineTo(sx + s * 1.4, sy - 3);
            ctx.lineTo(sx + s * 1.4, sy + 1);
            ctx.stroke();
            ctx.strokeStyle = '#1E7B47';
            ctx.lineWidth = 1;
            for (let si = 0; si < 4; si++) {
                const stripX = sx - s * 0.8 + si * s * 0.5;
                ctx.beginPath();
                ctx.moveTo(stripX, sy - s * 0.2);
                ctx.lineTo(stripX + 3, sy + s * 0.2);
                ctx.stroke();
            }
            ctx.lineCap = 'butt';
            break;

        case 'sloth':
            ctx.fillStyle = '#8B7D6B';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 0.8, s * 1.0, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#7A6C5A';
            ctx.beginPath();
            ctx.arc(sx, sy - s * 0.7, s * 0.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#C4B49A';
            ctx.beginPath();
            ctx.ellipse(sx, sy - s * 0.65, s * 0.3, s * 0.25, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#333';
            ctx.beginPath();
            ctx.arc(sx - 3, sy - s * 0.7, 2, 0, Math.PI * 2);
            ctx.arc(sx + 3, sy - s * 0.7, 2, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#333';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(sx, sy - s * 0.55, 3, 0.2, Math.PI - 0.2);
            ctx.stroke();
            ctx.fillStyle = '#5A3A1A';
            ctx.beginPath();
            ctx.ellipse(sx, sy - s * 0.6, 2, 1.5, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#7A6C5A';
            ctx.beginPath();
            ctx.ellipse(sx - s * 0.7, sy - s * 0.2, s * 0.2, s * 0.5, -0.3, 0, Math.PI * 2);
            ctx.ellipse(sx + s * 0.7, sy - s * 0.2, s * 0.2, s * 0.5, 0.3, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#5A4C3A';
            for (let cl = 0; cl < 3; cl++) {
                ctx.fillRect(sx - s * 0.85 + cl * 3, sy - s * 0.5, 1.5, 4);
                ctx.fillRect(sx + s * 0.55 + cl * 3, sy - s * 0.5, 1.5, 4);
            }
            break;

        case 'jaguar':
            ctx.fillStyle = '#DAA520';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 1.1, s * 0.65, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#222';
            for (let ri = 0; ri < 6; ri++) {
                const rx = sx - s * 0.7 + ri * s * 0.3;
                const ry = sy - 3 + (ri % 2) * 5;
                ctx.beginPath();
                ctx.arc(rx, ry, 2.5, 0, Math.PI * 2);
                ctx.stroke();
            }
            ctx.strokeStyle = '#8B6914';
            ctx.lineWidth = 1;
            ctx.fillStyle = '#C49510';
            ctx.beginPath();
            ctx.ellipse(sx + s * 0.7, sy - s * 0.2, s * 0.4, s * 0.35, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx + s * 0.7, sy - s * 0.3, 1.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#FFF5E0';
            ctx.beginPath();
            ctx.ellipse(sx + s * 0.85, sy - s * 0.1, s * 0.15, s * 0.1, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#C49510';
            ctx.beginPath();
            ctx.moveTo(sx + s * 0.5, sy - s * 0.5);
            ctx.lineTo(sx + s * 0.45, sy - s * 0.85);
            ctx.lineTo(sx + s * 0.6, sy - s * 0.5);
            ctx.fill();
            ctx.beginPath();
            ctx.moveTo(sx + s * 0.7, sy - s * 0.5);
            ctx.lineTo(sx + s * 0.8, sy - s * 0.85);
            ctx.lineTo(sx + s * 0.9, sy - s * 0.5);
            ctx.fill();
            break;

        case 'iguana':
            ctx.fillStyle = '#4A8040';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 1.0, s * 0.5, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#3A7030';
            ctx.beginPath();
            ctx.ellipse(sx + s * 0.7, sy - s * 0.15, s * 0.35, s * 0.3, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#5A9050';
            for (let sp = 0; sp < 6; sp++) {
                ctx.beginPath();
                ctx.moveTo(sx - s * 0.5 + sp * s * 0.25, sy - s * 0.4);
                ctx.lineTo(sx - s * 0.4 + sp * s * 0.25, sy - s * 0.7);
                ctx.lineTo(sx - s * 0.3 + sp * s * 0.25, sy - s * 0.4);
                ctx.fill();
            }
            ctx.fillStyle = '#FFD700';
            ctx.beginPath();
            ctx.arc(sx + s * 0.75, sy - s * 0.25, 2, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx + s * 0.75, sy - s * 0.25, 1, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#4A8040';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(sx - s * 0.9, sy);
            ctx.quadraticCurveTo(sx - s * 1.4, sy - s * 0.3, sx - s * 1.5, sy + s * 0.2);
            ctx.stroke();
            ctx.fillStyle = '#3A7030';
            ctx.fillRect(sx - s * 0.5, sy + s * 0.3, 3, s * 0.4);
            ctx.fillRect(sx + s * 0.3, sy + s * 0.3, 3, s * 0.4);
            break;

        case 'arcticHare':
            ctx.fillStyle = '#F0F0F0';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 0.8, s, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#E8E8E8';
            ctx.beginPath();
            ctx.ellipse(sx - 4, sy - s - 5, 2.5, 7, -0.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.ellipse(sx + 4, sy - s - 5, 2.5, 7, 0.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#FFB6C1';
            ctx.beginPath();
            ctx.ellipse(sx - 4, sy - s - 5, 1.2, 4, -0.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.ellipse(sx + 4, sy - s - 5, 1.2, 4, 0.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#F8F8F8';
            ctx.beginPath();
            ctx.arc(sx, sy + s, 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx - 3, sy - 3, 1.5, 0, Math.PI * 2);
            ctx.arc(sx + 3, sy - 3, 1.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#FFB6C1';
            ctx.beginPath();
            ctx.ellipse(sx, sy, 2, 1.5, 0, 0, Math.PI * 2);
            ctx.fill();
            break;

        case 'seal':
            ctx.fillStyle = '#708090';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 1.2, s * 0.6, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#607080';
            ctx.beginPath();
            ctx.ellipse(sx + s * 0.8, sy - s * 0.2, s * 0.4, s * 0.35, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#809090';
            ctx.beginPath();
            ctx.ellipse(sx + s * 0.95, sy + s * 0.05, s * 0.15, s * 0.1, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx + s * 0.95, sy + s * 0.03, 2, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx + s * 0.7, sy - s * 0.3, 2.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#555';
            ctx.lineWidth = 0.5;
            ctx.strokeStyle = '#555';
            for (let w = 0; w < 3; w++) {
                ctx.beginPath();
                ctx.moveTo(sx + s * 1.0, sy + w * 2 - 2);
                ctx.lineTo(sx + s * 1.2, sy + w * 3 - 4);
                ctx.stroke();
            }
            ctx.fillStyle = '#607080';
            ctx.beginPath();
            ctx.ellipse(sx - s * 0.9, sy + s * 0.2, s * 0.4, s * 0.2, 0.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.ellipse(sx - s * 1.0, sy + s * 0.3, s * 0.35, s * 0.15, -0.3, 0, Math.PI * 2);
            ctx.fill();
            break;

        case 'snowyOwl':
            ctx.fillStyle = '#F5F5F5';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 0.8, s, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#E0E0E0';
            ctx.beginPath();
            ctx.ellipse(sx, sy + 2, s * 0.5, s * 0.6, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#DDD';
            for (let sp = 0; sp < 5; sp++) {
                ctx.beginPath();
                ctx.arc(sx - 6 + sp * 3, sy + sp % 2 * 4, 1.5, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.fillStyle = '#FFD700';
            ctx.beginPath();
            ctx.arc(sx - 4, sy - s * 0.3, 4, 0, Math.PI * 2);
            ctx.arc(sx + 4, sy - s * 0.3, 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx - 4, sy - s * 0.3, 2, 0, Math.PI * 2);
            ctx.arc(sx + 4, sy - s * 0.3, 2, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#333';
            ctx.beginPath();
            ctx.moveTo(sx, sy - s * 0.1);
            ctx.lineTo(sx - 2, sy + 2);
            ctx.lineTo(sx + 2, sy + 2);
            ctx.fill();
            break;

        case 'arcticFox':
            ctx.fillStyle = '#E8E8E8';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 1.0, s * 0.65, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#F0F0F0';
            ctx.beginPath();
            ctx.ellipse(sx, sy + s * 0.2, s * 0.5, s * 0.35, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#E8E8E8';
            ctx.beginPath();
            ctx.ellipse(sx + s * 0.7, sy - s * 0.2, s * 0.4, s * 0.3, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.moveTo(sx + s * 0.5, sy - s * 0.45);
            ctx.lineTo(sx + s * 0.45, sy - s * 0.9);
            ctx.lineTo(sx + s * 0.65, sy - s * 0.45);
            ctx.fill();
            ctx.beginPath();
            ctx.moveTo(sx + s * 0.7, sy - s * 0.45);
            ctx.lineTo(sx + s * 0.8, sy - s * 0.9);
            ctx.lineTo(sx + s * 0.95, sy - s * 0.45);
            ctx.fill();
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx + s * 0.65, sy - s * 0.3, 1.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.ellipse(sx + s * 0.85, sy - s * 0.1, 2, 1.5, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#E0E0E0';
            ctx.beginPath();
            ctx.ellipse(sx - s * 0.8, sy, s * 0.4, s * 0.2, -0.3, 0, Math.PI * 2);
            ctx.fill();
            break;

        case 'reindeer':
            ctx.fillStyle = '#8B6B4A';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 1.1, s * 0.7, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#7A5B3A';
            ctx.beginPath();
            ctx.ellipse(sx + s * 0.8, sy - s * 0.3, s * 0.4, s * 0.35, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#6B5B4B';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(sx + s * 0.6, sy - s * 0.6);
            ctx.lineTo(sx + s * 0.4, sy - s * 1.2);
            ctx.lineTo(sx + s * 0.2, sy - s * 1.0);
            ctx.moveTo(sx + s * 0.4, sy - s * 1.0);
            ctx.lineTo(sx + s * 0.5, sy - s * 1.3);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(sx + s * 0.9, sy - s * 0.6);
            ctx.lineTo(sx + s * 1.1, sy - s * 1.1);
            ctx.lineTo(sx + s * 1.3, sy - s * 0.9);
            ctx.moveTo(sx + s * 1.1, sy - s * 0.9);
            ctx.lineTo(sx + s * 1.0, sy - s * 1.2);
            ctx.stroke();
            ctx.fillStyle = '#C41010';
            ctx.beginPath();
            ctx.arc(sx + s * 0.95, sy - s * 0.2, 3, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx + s * 0.7, sy - s * 0.4, 1.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#6A4B2A';
            ctx.fillRect(sx - s * 0.6, sy + s * 0.45, 3, s * 0.5);
            ctx.fillRect(sx + s * 0.4, sy + s * 0.45, 3, s * 0.5);
            break;

        case 'walrus':
            ctx.fillStyle = '#8B6B5A';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 1.1, s * 0.9, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#7A5B4A';
            ctx.beginPath();
            ctx.arc(sx + s * 0.5, sy - s * 0.3, s * 0.55, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#9A7B6A';
            ctx.beginPath();
            ctx.ellipse(sx + s * 0.7, sy + s * 0.05, s * 0.3, s * 0.2, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#FFFFF0';
            ctx.fillRect(sx + s * 0.45, sy + s * 0.1, 2.5, s * 0.5);
            ctx.fillRect(sx + s * 0.6, sy + s * 0.1, 2.5, s * 0.5);
            ctx.fillStyle = '#555';
            for (let w = 0; w < 4; w++) {
                ctx.beginPath();
                ctx.arc(sx + s * 0.7 + (w - 1.5) * 3, sy + 1, 1, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx + s * 0.4, sy - s * 0.45, 2.5, 0, Math.PI * 2);
            ctx.fill();
            break;

        case 'snowLeopard':
            ctx.fillStyle = '#C0C0C0';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 1.1, s * 0.6, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#888';
            for (let ri = 0; ri < 7; ri++) {
                ctx.beginPath();
                ctx.arc(sx - s * 0.7 + ri * s * 0.25, sy - 2 + (ri % 2) * 4, 2, 0, Math.PI * 2);
                ctx.stroke();
            }
            ctx.fillStyle = '#B0B0B0';
            ctx.beginPath();
            ctx.ellipse(sx + s * 0.7, sy - s * 0.2, s * 0.4, s * 0.35, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#D0D0D0';
            ctx.beginPath();
            ctx.ellipse(sx + s * 0.85, sy - s * 0.1, s * 0.15, s * 0.1, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#90D090';
            ctx.beginPath();
            ctx.arc(sx + s * 0.65, sy - s * 0.3, 2.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx + s * 0.65, sy - s * 0.3, 1.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#C0C0C0';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(sx - s * 0.9, sy);
            ctx.quadraticCurveTo(sx - s * 1.4, sy - s * 0.5, sx - s * 1.2, sy - s * 0.8);
            ctx.stroke();
            break;

        case 'narwhal':
            ctx.fillStyle = '#6A8A9A';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 1.2, s * 0.5, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#5A7A8A';
            ctx.beginPath();
            ctx.ellipse(sx + s * 0.8, sy - s * 0.05, s * 0.4, s * 0.3, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#FFFFF0';
            ctx.beginPath();
            ctx.moveTo(sx + s * 1.1, sy - s * 0.05);
            ctx.lineTo(sx + s * 2.0, sy - s * 0.3);
            ctx.lineTo(sx + s * 1.1, sy + s * 0.05);
            ctx.fill();
            ctx.strokeStyle = '#E8E8D0';
            ctx.lineWidth = 0.5;
            for (let sp = 0; sp < 3; sp++) {
                ctx.beginPath();
                ctx.moveTo(sx + s * 1.2 + sp * s * 0.25, sy - s * 0.15);
                ctx.lineTo(sx + s * 1.3 + sp * s * 0.25, sy + s * 0.05);
                ctx.stroke();
            }
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx + s * 0.7, sy - s * 0.15, 2, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#7A9AAA';
            ctx.beginPath();
            ctx.ellipse(sx + s * 0.1, sy + s * 0.3, s * 0.2, s * 0.1, 0.3, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#5A7A8A';
            ctx.beginPath();
            ctx.moveTo(sx - s * 1.0, sy - s * 0.1);
            ctx.lineTo(sx - s * 1.4, sy - s * 0.4);
            ctx.lineTo(sx - s * 1.0, sy + s * 0.1);
            ctx.fill();
            break;

        case 'panda':
            // Body
            ctx.fillStyle = '#F5F5F5';
            ctx.beginPath(); ctx.ellipse(sx, sy, s * 1.0, s * 0.85, 0, 0, Math.PI * 2); ctx.fill();
            // Head
            ctx.beginPath(); ctx.arc(sx, sy - s * 0.7, s * 0.55, 0, Math.PI * 2); ctx.fill();
            // Black ears
            ctx.fillStyle = '#222';
            ctx.beginPath(); ctx.arc(sx - s * 0.4, sy - s * 1.1, s * 0.22, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.arc(sx + s * 0.4, sy - s * 1.1, s * 0.22, 0, Math.PI * 2); ctx.fill();
            // Eye patches (black)
            ctx.beginPath(); ctx.ellipse(sx - 5, sy - s * 0.7, 5, 4, -0.2, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.ellipse(sx + 5, sy - s * 0.7, 5, 4, 0.2, 0, Math.PI * 2); ctx.fill();
            // Eyes (white dot in black)
            ctx.fillStyle = '#FFF';
            ctx.beginPath(); ctx.arc(sx - 4, sy - s * 0.72, 2, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.arc(sx + 4, sy - s * 0.72, 2, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#000';
            ctx.beginPath(); ctx.arc(sx - 4, sy - s * 0.72, 1, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.arc(sx + 4, sy - s * 0.72, 1, 0, Math.PI * 2); ctx.fill();
            // Nose
            ctx.beginPath(); ctx.ellipse(sx, sy - s * 0.55, 3, 2, 0, 0, Math.PI * 2); ctx.fill();
            // Black arms and legs
            ctx.fillStyle = '#222';
            ctx.beginPath(); ctx.ellipse(sx - s * 0.7, sy - s * 0.1, s * 0.25, s * 0.4, -0.3, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.ellipse(sx + s * 0.7, sy - s * 0.1, s * 0.25, s * 0.4, 0.3, 0, Math.PI * 2); ctx.fill();
            ctx.fillRect(sx - s * 0.5, sy + s * 0.55, s * 0.35, s * 0.35);
            ctx.fillRect(sx + s * 0.15, sy + s * 0.55, s * 0.35, s * 0.35);
            break;

        case 'tiger':
            // Body (orange)
            ctx.fillStyle = '#E8820C';
            ctx.beginPath(); ctx.ellipse(sx, sy, s * 1.1, s * 0.65, 0, 0, Math.PI * 2); ctx.fill();
            // Stripes
            ctx.fillStyle = '#222';
            for (let ti = 0; ti < 5; ti++) {
                ctx.fillRect(sx - s * 0.7 + ti * s * 0.35, sy - s * 0.4, 2, s * 0.7);
            }
            // White belly
            ctx.fillStyle = '#FFF5E0';
            ctx.beginPath(); ctx.ellipse(sx, sy + s * 0.2, s * 0.5, s * 0.3, 0, 0, Math.PI * 2); ctx.fill();
            // Head
            ctx.fillStyle = '#E8820C';
            ctx.beginPath(); ctx.ellipse(sx + s * 0.7, sy - s * 0.2, s * 0.45, s * 0.4, 0, 0, Math.PI * 2); ctx.fill();
            // Face stripes
            ctx.fillStyle = '#222';
            ctx.fillRect(sx + s * 0.55, sy - s * 0.4, 2, s * 0.25);
            ctx.fillRect(sx + s * 0.8, sy - s * 0.4, 2, s * 0.25);
            // Ears
            ctx.fillStyle = '#E8820C';
            ctx.beginPath(); ctx.arc(sx + s * 0.5, sy - s * 0.55, 4, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.arc(sx + s * 0.85, sy - s * 0.55, 4, 0, Math.PI * 2); ctx.fill();
            // White snout
            ctx.fillStyle = '#FFF';
            ctx.beginPath(); ctx.ellipse(sx + s * 0.9, sy - s * 0.1, s * 0.15, s * 0.12, 0, 0, Math.PI * 2); ctx.fill();
            // Nose
            ctx.fillStyle = '#FF6666';
            ctx.beginPath(); ctx.ellipse(sx + s * 0.9, sy - s * 0.15, 2.5, 2, 0, 0, Math.PI * 2); ctx.fill();
            // Eyes
            ctx.fillStyle = '#FFD700';
            ctx.beginPath(); ctx.arc(sx + s * 0.65, sy - s * 0.3, 2.5, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#000';
            ctx.beginPath(); ctx.arc(sx + s * 0.65, sy - s * 0.3, 1.2, 0, Math.PI * 2); ctx.fill();
            // Tail
            ctx.strokeStyle = '#E8820C'; ctx.lineWidth = 3;
            ctx.beginPath(); ctx.moveTo(sx - s * 0.9, sy); ctx.quadraticCurveTo(sx - s * 1.3, sy - s * 0.5, sx - s * 1.1, sy - s * 0.7); ctx.stroke();
            break;

        case 'redPanda':
            // Body (reddish-brown)
            ctx.fillStyle = '#CC4400';
            ctx.beginPath(); ctx.ellipse(sx, sy, s * 0.8, s * 0.7, 0, 0, Math.PI * 2); ctx.fill();
            // Head
            ctx.fillStyle = '#CC4400';
            ctx.beginPath(); ctx.arc(sx + s * 0.4, sy - s * 0.4, s * 0.4, 0, Math.PI * 2); ctx.fill();
            // White face markings
            ctx.fillStyle = '#FFF';
            ctx.beginPath(); ctx.ellipse(sx + s * 0.45, sy - s * 0.3, s * 0.2, s * 0.15, 0, 0, Math.PI * 2); ctx.fill();
            // Ears
            ctx.fillStyle = '#CC4400';
            ctx.beginPath(); ctx.arc(sx + s * 0.2, sy - s * 0.75, 4, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.arc(sx + s * 0.6, sy - s * 0.75, 4, 0, Math.PI * 2); ctx.fill();
            // Eyes/nose
            ctx.fillStyle = '#000';
            ctx.beginPath(); ctx.arc(sx + s * 0.35, sy - s * 0.4, 1.5, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.arc(sx + s * 0.55, sy - s * 0.4, 1.5, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.arc(sx + s * 0.45, sy - s * 0.25, 2, 0, Math.PI * 2); ctx.fill();
            // Bushy striped tail
            ctx.fillStyle = '#CC4400';
            ctx.beginPath(); ctx.ellipse(sx - s * 0.7, sy + s * 0.1, s * 0.45, s * 0.25, 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#8B3300';
            ctx.fillRect(sx - s * 0.9, sy, s * 0.15, s * 0.2);
            ctx.fillRect(sx - s * 0.6, sy, s * 0.15, s * 0.2);
            break;

        case 'peacock':
            // Body
            ctx.fillStyle = '#1E90FF';
            ctx.beginPath(); ctx.ellipse(sx, sy, s * 0.7, s * 0.8, 0, 0, Math.PI * 2); ctx.fill();
            // Tail fan (spread behind)
            ctx.fillStyle = '#0A5A0A';
            ctx.beginPath(); ctx.ellipse(sx, sy + s * 0.5, s * 1.8, s * 1.2, 0, Math.PI + 0.3, -0.3); ctx.fill();
            // Eye spots on tail
            const eyeColors = ['#FFD700', '#1E90FF', '#00CED1'];
            for (let ei = 0; ei < 7; ei++) {
                const ea = Math.PI + 0.3 + (ei / 7) * (Math.PI - 0.6);
                const ex = sx + Math.cos(ea) * s * 1.4;
                const ey = sy + s * 0.5 + Math.sin(ea) * s * 0.9;
                ctx.fillStyle = eyeColors[ei % 3];
                ctx.beginPath(); ctx.arc(ex, ey, 3, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = '#000';
                ctx.beginPath(); ctx.arc(ex, ey, 1.5, 0, Math.PI * 2); ctx.fill();
            }
            // Body on top
            ctx.fillStyle = '#1E90FF';
            ctx.beginPath(); ctx.ellipse(sx, sy, s * 0.6, s * 0.7, 0, 0, Math.PI * 2); ctx.fill();
            // Head
            ctx.beginPath(); ctx.arc(sx, sy - s * 0.6, s * 0.3, 0, Math.PI * 2); ctx.fill();
            // Crest
            ctx.fillStyle = '#1E90FF';
            for (let ci = 0; ci < 3; ci++) {
                ctx.beginPath(); ctx.moveTo(sx - 2 + ci * 2, sy - s * 0.85); ctx.lineTo(sx - 1 + ci * 2, sy - s * 1.2); ctx.lineTo(sx + ci * 2, sy - s * 0.85); ctx.fill();
            }
            ctx.fillStyle = '#FFD700';
            for (let ci = 0; ci < 3; ci++) { ctx.beginPath(); ctx.arc(sx - 1 + ci * 2, sy - s * 1.2, 1.5, 0, Math.PI * 2); ctx.fill(); }
            // Eye + beak
            ctx.fillStyle = '#000';
            ctx.beginPath(); ctx.arc(sx + 2, sy - s * 0.65, 1.5, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#DAA520';
            ctx.beginPath(); ctx.moveTo(sx + s * 0.25, sy - s * 0.6); ctx.lineTo(sx + s * 0.4, sy - s * 0.55); ctx.lineTo(sx + s * 0.25, sy - s * 0.5); ctx.fill();
            break;

        default:
            // Generic animal with species color, body, head, eyes
            const defData = ANIMAL_DEFS[type];
            const c = defData ? defData.color : '#888';
            ctx.fillStyle = c;
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 0.9, s * 0.7, 0, 0, Math.PI * 2);
            ctx.fill();
            // Head
            ctx.beginPath();
            ctx.arc(sx + s * 0.5, sy - s * 0.2, s * 0.35, 0, Math.PI * 2);
            ctx.fill();
            // Eyes
            ctx.fillStyle = '#FFF';
            ctx.beginPath();
            ctx.arc(sx + s * 0.5, sy - s * 0.3, 2.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx + s * 0.5, sy - s * 0.3, 1.2, 0, Math.PI * 2);
            ctx.fill();
    }

    ctx.restore();
}

function drawAnimal(a) {
    if (a.caught) return;

    const sx = a.x - camera.x;
    const sy = a.y - camera.y;

    // Skip if off screen
    if (sx < -50 || sx > CANVAS_W + 50 || sy < -50 || sy > CANVAS_H + 50) return;

    drawAnimalShape(a.type, sx, sy, a.def.size, a.facing);

    // Alert indicator
    if (a.state === 'alert') {
        ctx.fillStyle = '#FFD700';
        ctx.font = '14px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('!', sx, sy - a.def.size - 5);
    }

    // Name label
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(a.def.name, sx, sy + a.def.size + 14);
}

function checkNetCatch() {
    if (!activeNet || !activeNet.landed) return;

    for (const a of biomeAnimals) {
        if (a.caught) continue;
        const dx = a.x - activeNet.x;
        const dy = a.y - activeNet.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist < activeNet.catchRadius + a.def.size) {
            if (state.inventory.length < INVENTORY_MAX) {
                a.caught = true;
                state.inventory.push({ type: a.type, name: a.def.name });
                showMessage(`Caught a ${a.def.name}!`, 90);
            }
        }
    }
}

// ============================================================
// MESSAGES
// ============================================================

let messageText = '';
let messageTimer = 0;

function showMessage(text, duration = 120) {
    messageText = text;
    messageTimer = duration;
}

function drawMessage() {
    if (messageTimer <= 0) return;
    messageTimer--;

    const alpha = messageTimer < 30 ? messageTimer / 30 : 1;
    ctx.fillStyle = `rgba(0,0,0,${0.7 * alpha})`;
    ctx.fillRect(CANVAS_W / 2 - 150, CANVAS_H - 80, 300, 40);
    ctx.fillStyle = `rgba(255,255,255,${alpha})`;
    ctx.font = '16px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(messageText, CANVAS_W / 2, CANVAS_H - 55);
}

// ============================================================
// MAPS
// ============================================================

// Forest map - tile types: 0=grass, 1=tree, 2=water, 3=path
const forestMap = {
    w: 40, h: 30,
    tiles: [],
};

function generateForestMap() {
    forestMap.tiles = [];
    for (let y = 0; y < forestMap.h; y++) {
        const row = [];
        for (let x = 0; x < forestMap.w; x++) {
            // Border trees
            if (x === 0 || x === forestMap.w - 1 || y === 0 || y === forestMap.h - 1) {
                row.push(1);
            }
            // Random trees (20%)
            else if (Math.random() < 0.15) {
                row.push(1);
            }
            // Pond area
            else if (x > 25 && x < 32 && y > 18 && y < 24 && Math.random() < 0.7) {
                row.push(2);
            }
            // Path from entrance
            else if (x >= 19 && x <= 21 && y >= forestMap.h - 4) {
                row.push(3);
            }
            else {
                row.push(0);
            }
        }
        forestMap.tiles.push(row);
    }

    // Clear spawn area
    for (let y = forestMap.h - 4; y < forestMap.h - 1; y++) {
        for (let x = 18; x <= 22; x++) {
            forestMap.tiles[y][x] = 3;
        }
    }
}

// Savanna map - tile types: 0=grass(dry), 1=acacia tree, 2=water, 3=path, 9=tall grass, 10=rock
const savannaMap = { w: 40, h: 30, tiles: [] };

function generateSavannaMap() {
    savannaMap.tiles = [];
    for (let y = 0; y < savannaMap.h; y++) {
        const row = [];
        for (let x = 0; x < savannaMap.w; x++) {
            if (x === 0 || x === savannaMap.w - 1 || y === 0 || y === savannaMap.h - 1) {
                row.push(10); // rock border
            } else if (Math.random() < 0.04) {
                row.push(1); // sparse acacia
            } else if (x > 28 && x < 36 && y > 10 && y < 18 && Math.random() < 0.6) {
                row.push(2); // watering hole
            } else if (Math.random() < 0.12) {
                row.push(9); // tall grass
            } else if (x >= 19 && x <= 21 && y >= savannaMap.h - 4) {
                row.push(3);
            } else {
                row.push(0);
            }
        }
        savannaMap.tiles.push(row);
    }
    for (let y = savannaMap.h - 4; y < savannaMap.h - 1; y++) {
        for (let x = 18; x <= 22; x++) { savannaMap.tiles[y][x] = 3; }
    }
}

// Rainforest map
const rainforestMap = { w: 40, h: 30, tiles: [] };

function generateRainforestMap() {
    rainforestMap.tiles = [];
    for (let y = 0; y < rainforestMap.h; y++) {
        const row = [];
        for (let x = 0; x < rainforestMap.w; x++) {
            if (x === 0 || x === rainforestMap.w - 1 || y === 0 || y === rainforestMap.h - 1) {
                row.push(1); // dense trees border
            } else if (Math.random() < 0.25) {
                row.push(1); // lots of trees
            } else if (x > 5 && x < 12 && y > 8 && y < 20 && Math.random() < 0.5) {
                row.push(2); // river
            } else if (Math.random() < 0.08) {
                row.push(11); // vine/bush
            } else if (x >= 19 && x <= 21 && y >= rainforestMap.h - 4) {
                row.push(3);
            } else {
                row.push(0);
            }
        }
        rainforestMap.tiles.push(row);
    }
    for (let y = rainforestMap.h - 4; y < rainforestMap.h - 1; y++) {
        for (let x = 18; x <= 22; x++) { rainforestMap.tiles[y][x] = 3; }
    }
}

// Snowfields map
const snowfieldsMap = { w: 40, h: 30, tiles: [] };

function generateSnowfieldsMap() {
    snowfieldsMap.tiles = [];
    for (let y = 0; y < snowfieldsMap.h; y++) {
        const row = [];
        for (let x = 0; x < snowfieldsMap.w; x++) {
            if (x === 0 || x === snowfieldsMap.w - 1 || y === 0 || y === snowfieldsMap.h - 1) {
                row.push(12); // ice wall
            } else if (x > 20 && x < 30 && y > 5 && y < 15 && Math.random() < 0.6) {
                row.push(13); // frozen pond
            } else if (Math.random() < 0.12) {
                row.push(14); // snow-covered tree
            } else if (Math.random() < 0.06) {
                row.push(10); // rock
            } else if (x >= 19 && x <= 21 && y >= snowfieldsMap.h - 4) {
                row.push(3);
            } else {
                row.push(15); // snow ground
            }
        }
        snowfieldsMap.tiles.push(row);
    }
    for (let y = snowfieldsMap.h - 4; y < snowfieldsMap.h - 1; y++) {
        for (let x = 18; x <= 22; x++) { snowfieldsMap.tiles[y][x] = 3; }
    }
}

// Asian Forest map
const asiaMap = { w: 40, h: 30, tiles: [] };

function generateAsiaMap() {
    asiaMap.tiles = [];
    for (let y = 0; y < asiaMap.h; y++) {
        const row = [];
        for (let x = 0; x < asiaMap.w; x++) {
            if (x === 0 || x === asiaMap.w - 1 || y === 0 || y === asiaMap.h - 1) {
                row.push(1); // bamboo/tree border
            } else if (Math.random() < 0.18) {
                row.push(1); // bamboo/trees
            } else if (x > 15 && x < 25 && y > 12 && y < 20 && Math.random() < 0.6) {
                row.push(2); // pond with koi
            } else if (Math.random() < 0.05) {
                row.push(10); // rock (zen garden rocks)
            } else if (x >= 19 && x <= 21 && y >= asiaMap.h - 4) {
                row.push(3);
            } else {
                row.push(0);
            }
        }
        asiaMap.tiles.push(row);
    }
    for (let y = asiaMap.h - 4; y < asiaMap.h - 1; y++) {
        for (let x = 18; x <= 22; x++) { asiaMap.tiles[y][x] = 3; }
    }
}

// Zoo map - bigger to fit habitats + building
const zooMap = {
    w: 38, h: 36,
    tiles: [],
};

function generateZooMap() {
    zooMap.tiles = [];
    for (let y = 0; y < zooMap.h; y++) {
        const row = [];
        for (let x = 0; x < zooMap.w; x++) {
            if (x === 0 || x === zooMap.w - 1 || y === 0 || y === zooMap.h - 1) {
                row.push(5); // fence
            } else if (y === 0 && x >= 17 && x <= 19) {
                row.push(6); // gate
            }
            // 4 Habitats in a 2x2 grid
            else if (x >= 2 && x <= 10 && y >= 2 && y <= 8) {
                row.push(7); // forest habitat (top-left)
            } else if (x >= 14 && x <= 22 && y >= 2 && y <= 8) {
                row.push(16); // savanna habitat (top-right)
            } else if (x >= 2 && x <= 10 && y >= 14 && y <= 20) {
                row.push(17); // rainforest habitat (bottom-left)
            } else if (x >= 14 && x <= 22 && y >= 14 && y <= 20) {
                row.push(18); // snow habitat (bottom-right)
            }
            // Asian habitat (bottom center)
            else if (x >= 2 && x <= 10 && y >= 24 && y <= 30) {
                row.push(20); // asian habitat
            }
            // Greenhouse
            else if (x >= 26 && x <= 35 && y >= 2 && y <= 8) {
                row.push(19); // greenhouse
            }
            // Building
            else if (x >= 26 && x <= 35 && y >= 14 && y <= 20) {
                row.push(8); // building
            }
            // Main paths
            else if (y >= 10 && y <= 12 && x >= 2 && x <= 35) {
                row.push(3); // horizontal main path
            } else if (x >= 17 && x <= 19 && y <= 10) {
                row.push(3); // path to gate
            } else if (x >= 5 && x <= 7 && (y >= 8 && y <= 14)) {
                row.push(3); // left vertical connector
            } else if (x >= 17 && x <= 19 && (y >= 12 && y <= 14)) {
                row.push(3); // mid vertical connector
            } else if (x >= 29 && x <= 31 && y >= 12 && y <= 14) {
                row.push(3); // path to building
            } else if (x >= 29 && x <= 31 && y >= 8 && y <= 10) {
                row.push(3); // path to greenhouse
            } else if (x >= 5 && x <= 7 && y >= 20 && y <= 24) {
                row.push(3); // path to asian habitat
            } else {
                row.push(4); // zoo ground
            }
        }
        zooMap.tiles.push(row);
    }
    // Fix gate
    zooMap.tiles[0][17] = 6;
    zooMap.tiles[0][18] = 6;
    zooMap.tiles[0][19] = 6;
}

// Habitat decorations (trees, water, plants inside each habitat)
function drawHabitatFeatures() {
    // Forest habitat (2-10, 2-8) - trees and bushes
    const fhx = 2 * TILE - camera.x;
    const fhy = 2 * TILE - camera.y;
    if (fhx < CANVAS_W + 50 && fhx + 9 * TILE > -50) {
        // Trees
        ctx.fillStyle = '#5a3a1a';
        ctx.fillRect(fhx + 20, fhy + 20, 6, 14);
        ctx.fillStyle = '#2d7a27';
        ctx.beginPath(); ctx.arc(fhx + 23, fhy + 16, 12, 0, Math.PI * 2); ctx.fill();

        ctx.fillStyle = '#5a3a1a';
        ctx.fillRect(fhx + 240, fhy + 30, 6, 14);
        ctx.fillStyle = '#2d7a27';
        ctx.beginPath(); ctx.arc(fhx + 243, fhy + 26, 10, 0, Math.PI * 2); ctx.fill();

        // Bushes
        ctx.fillStyle = '#3a8a3a';
        ctx.beginPath(); ctx.arc(fhx + 80, fhy + 180, 8, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(fhx + 200, fhy + 50, 7, 0, Math.PI * 2); ctx.fill();

        // Small pond
        ctx.fillStyle = '#3a7ca5';
        ctx.beginPath(); ctx.ellipse(fhx + 140, fhy + 160, 20, 12, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.15)';
        ctx.beginPath(); ctx.ellipse(fhx + 136, fhy + 157, 8, 4, 0, 0, Math.PI * 2); ctx.fill();
    }

    // Savanna habitat (14-22, 2-8) - acacia, dry grass, watering hole
    const shx = 14 * TILE - camera.x;
    const shy = 2 * TILE - camera.y;
    if (shx < CANVAS_W + 50 && shx + 9 * TILE > -50) {
        // Acacia tree
        ctx.fillStyle = '#6a4a2a';
        ctx.fillRect(shx + 60, shy + 40, 4, 20);
        ctx.fillStyle = '#5a8a3a';
        ctx.beginPath(); ctx.ellipse(shx + 62, shy + 38, 16, 5, 0, 0, Math.PI * 2); ctx.fill();

        ctx.fillStyle = '#6a4a2a';
        ctx.fillRect(shx + 220, shy + 30, 4, 18);
        ctx.fillStyle = '#5a8a3a';
        ctx.beginPath(); ctx.ellipse(shx + 222, shy + 28, 14, 5, 0, 0, Math.PI * 2); ctx.fill();

        // Watering hole
        ctx.fillStyle = '#3a7ca5';
        ctx.beginPath(); ctx.ellipse(shx + 150, shy + 150, 24, 14, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.beginPath(); ctx.ellipse(shx + 145, shy + 147, 10, 5, 0, 0, Math.PI * 2); ctx.fill();

        // Tall grass patches
        ctx.fillStyle = '#8B8B3A';
        for (let g = 0; g < 3; g++) {
            ctx.beginPath(); ctx.ellipse(shx + 30 + g * 80, shy + 100 + g * 30, 12, 6, 0, 0, Math.PI * 2); ctx.fill();
        }

        // Rocks
        ctx.fillStyle = '#8A8A7A';
        ctx.beginPath(); ctx.ellipse(shx + 240, shy + 170, 10, 7, 0, 0, Math.PI * 2); ctx.fill();
    }

    // Rainforest habitat (2-10, 14-20) - dense plants, water
    const totalAnimals = state.zooAnimals.length;
    if (totalAnimals >= 15) {
        const rhx = 2 * TILE - camera.x;
        const rhy = 14 * TILE - camera.y;
        if (rhx < CANVAS_W + 50 && rhx + 9 * TILE > -50) {
            // Dense trees
            ctx.fillStyle = '#3a2a1a';
            ctx.fillRect(rhx + 30, rhy + 20, 8, 18);
            ctx.fillStyle = '#1a5a1a';
            ctx.beginPath(); ctx.arc(rhx + 34, rhy + 14, 14, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#2a7a2a';
            ctx.beginPath(); ctx.arc(rhx + 30, rhy + 18, 10, 0, Math.PI * 2); ctx.fill();

            ctx.fillStyle = '#3a2a1a';
            ctx.fillRect(rhx + 230, rhy + 40, 8, 16);
            ctx.fillStyle = '#1a5a1a';
            ctx.beginPath(); ctx.arc(rhx + 234, rhy + 36, 12, 0, Math.PI * 2); ctx.fill();

            // River
            ctx.fillStyle = '#3a7ca5';
            ctx.beginPath();
            ctx.moveTo(rhx + 100, rhy);
            ctx.quadraticCurveTo(rhx + 120, rhy + 80, rhx + 90, rhy + 160);
            ctx.quadraticCurveTo(rhx + 80, rhy + 200, rhx + 110, rhy + 224);
            ctx.lineWidth = 18;
            ctx.strokeStyle = '#3a7ca5';
            ctx.stroke();
            ctx.lineWidth = 14;
            ctx.strokeStyle = '#4a8cb5';
            ctx.stroke();

            // Vines/bushes
            ctx.fillStyle = '#2a6a2a';
            ctx.beginPath(); ctx.arc(rhx + 180, rhy + 60, 10, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#FF69B4';
            ctx.beginPath(); ctx.arc(rhx + 183, rhy + 56, 3, 0, Math.PI * 2); ctx.fill();
        }
    }

    // Snow habitat (14-22, 14-20) - ice, snow trees, frozen pond
    if (totalAnimals >= 25) {
        const nhx = 14 * TILE - camera.x;
        const nhy = 14 * TILE - camera.y;
        if (nhx < CANVAS_W + 50 && nhx + 9 * TILE > -50) {
            // Frozen pond (for narwhal!)
            ctx.fillStyle = '#8AB8D0';
            ctx.beginPath(); ctx.ellipse(nhx + 140, nhy + 120, 30, 18, 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,0.2)';
            ctx.beginPath(); ctx.ellipse(nhx + 135, nhy + 115, 12, 6, 0, 0, Math.PI * 2); ctx.fill();

            // Snow trees
            ctx.fillStyle = '#5a3a1a';
            ctx.fillRect(nhx + 30, nhy + 30, 6, 14);
            ctx.fillStyle = '#3a5a3a';
            ctx.beginPath(); ctx.arc(nhx + 33, nhy + 26, 10, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#E8E8F0';
            ctx.beginPath(); ctx.arc(nhx + 33, nhy + 22, 7, 0, Math.PI * 2); ctx.fill();

            ctx.fillStyle = '#5a3a1a';
            ctx.fillRect(nhx + 240, nhy + 50, 6, 12);
            ctx.fillStyle = '#3a5a3a';
            ctx.beginPath(); ctx.arc(nhx + 243, nhy + 46, 9, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#E8E8F0';
            ctx.beginPath(); ctx.arc(nhx + 243, nhy + 42, 6, 0, Math.PI * 2); ctx.fill();

            // Ice rocks
            ctx.fillStyle = '#A0C0D0';
            ctx.beginPath(); ctx.ellipse(nhx + 200, nhy + 170, 12, 8, 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#B0D0E0';
            ctx.beginPath(); ctx.ellipse(nhx + 60, nhy + 160, 8, 6, 0, 0, Math.PI * 2); ctx.fill();
        }
    }

    // Asian habitat (2-10, 24-30) - bamboo, pond, zen rocks
    if (totalAnimals >= 35) {
        const ahx = 2 * TILE - camera.x;
        const ahy = 24 * TILE - camera.y;
        if (ahx < CANVAS_W + 50 && ahx + 9 * TILE > -50) {
            // Bamboo stalks
            ctx.fillStyle = '#5A8A3A';
            for (let b = 0; b < 4; b++) {
                const bx2 = ahx + 20 + b * 12;
                ctx.fillRect(bx2, ahy + 10, 3, 60);
                ctx.fillStyle = '#6A9A4A';
                ctx.beginPath(); ctx.ellipse(bx2 + 6, ahy + 20 + b * 8, 8, 4, 0.5, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = '#5A8A3A';
            }
            // Koi pond
            ctx.fillStyle = '#3a7ca5';
            ctx.beginPath(); ctx.ellipse(ahx + 150, ahy + 130, 26, 16, 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,0.12)';
            ctx.beginPath(); ctx.ellipse(ahx + 145, ahy + 126, 10, 5, 0, 0, Math.PI * 2); ctx.fill();
            // Koi fish in pond
            ctx.fillStyle = '#FF6347';
            ctx.beginPath(); ctx.ellipse(ahx + 145, ahy + 132, 4, 2, 0.3, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#FFD700';
            ctx.beginPath(); ctx.ellipse(ahx + 155, ahy + 128, 3, 1.5, -0.2, 0, Math.PI * 2); ctx.fill();
            // Zen rock
            ctx.fillStyle = '#8A8A7A';
            ctx.beginPath(); ctx.ellipse(ahx + 220, ahy + 60, 12, 8, 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#9A9A8A';
            ctx.beginPath(); ctx.ellipse(ahx + 218, ahy + 56, 7, 5, 0, 0, Math.PI * 2); ctx.fill();
            // Cherry blossom tree
            ctx.fillStyle = '#5a3a1a';
            ctx.fillRect(ahx + 200, ahy + 30, 6, 20);
            ctx.fillStyle = '#FFB6C1';
            ctx.beginPath(); ctx.arc(ahx + 203, ahy + 24, 14, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#FF8CAA';
            ctx.beginPath(); ctx.arc(ahx + 198, ahy + 20, 8, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.arc(ahx + 210, ahy + 22, 7, 0, Math.PI * 2); ctx.fill();
        }
    }
}

const TILE_COLORS = {
    0: '#4a7c3f', // grass
    1: '#2d5a27', // tree
    2: '#3a7ca5', // water
    3: '#c4a76c', // path
    4: '#5a8f4e', // zoo ground
    5: '#8B7355', // fence
    6: '#DAA520', // gate
    7: '#3d6b35', // habitat
    8: '#7A6655', // building floor
    9: '#8B8B3A', // tall grass (savanna)
    10: '#6B6B6B', // rock
    11: '#1a5a1a', // vine/bush (rainforest)
    12: '#A0C0D0', // ice wall
    13: '#8AB8D0', // frozen pond
    14: '#E8E8F0', // snow tree (base is snow)
    15: '#E8E8F0', // snow ground
    16: '#5a9a45', // savanna habitat
    17: '#2a5a2a', // rainforest habitat
    18: '#C0D0E0', // snow habitat
    19: '#2a5a2a', // greenhouse floor
    20: '#3a6a3a', // asian habitat
};

function drawMap(map) {
    for (let y = 0; y < map.h; y++) {
        for (let x = 0; x < map.w; x++) {
            const sx = x * TILE - camera.x;
            const sy = y * TILE - camera.y;

            if (sx > CANVAS_W || sy > CANVAS_H || sx + TILE < 0 || sy + TILE < 0) continue;

            const tile = map.tiles[y] ? map.tiles[y][x] : 0;
            // Biome-specific ground color
            if (tile === 0) {
                if (map === savannaMap) ctx.fillStyle = '#A09040';
                else if (map === rainforestMap) ctx.fillStyle = '#2a6a2a';
                else if (map === greenhouseMap) ctx.fillStyle = '#3a7a3a';
                else if (map === asiaMap) ctx.fillStyle = '#3a7a3f';
                else ctx.fillStyle = '#4a7c3f';
            } else {
                ctx.fillStyle = TILE_COLORS[tile] || '#333';
            }
            ctx.fillRect(sx, sy, TILE, TILE);

            // Tree trunk + canopy (biome-specific)
            if (tile === 1) {
                if (map === savannaMap) {
                    // Acacia tree - flat top
                    ctx.fillStyle = '#6a4a2a';
                    ctx.fillRect(sx + 14, sy + 8, 4, 24);
                    ctx.fillStyle = '#4a7a2a';
                    ctx.beginPath();
                    ctx.ellipse(sx + 16, sy + 8, 16, 6, 0, 0, Math.PI * 2);
                    ctx.fill();
                } else if (map === rainforestMap) {
                    // Thick jungle tree
                    ctx.fillStyle = '#3a2a1a';
                    ctx.fillRect(sx + 10, sy + 10, 12, 22);
                    ctx.fillStyle = '#1a5a1a';
                    ctx.beginPath();
                    ctx.arc(sx + 16, sy + 8, 16, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.fillStyle = '#2a7a2a';
                    ctx.beginPath();
                    ctx.arc(sx + 12, sy + 12, 10, 0, Math.PI * 2);
                    ctx.fill();
                } else if (map === asiaMap) {
                    // Bamboo
                    ctx.fillStyle = '#5A8A3A';
                    ctx.fillRect(sx + 14, sy + 2, 3, 30);
                    ctx.fillStyle = '#4A7A2A';
                    ctx.fillRect(sx + 14, sy + 10, 3, 2);
                    ctx.fillRect(sx + 14, sy + 20, 3, 2);
                    // Bamboo leaves
                    ctx.fillStyle = '#6A9A4A';
                    ctx.beginPath();
                    ctx.ellipse(sx + 20, sy + 8, 8, 3, 0.5, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.beginPath();
                    ctx.ellipse(sx + 8, sy + 16, 7, 2.5, -0.4, 0, Math.PI * 2);
                    ctx.fill();
                } else {
                    // Normal forest tree
                    ctx.fillStyle = '#5a3a1a';
                    ctx.fillRect(sx + 12, sy + 16, 8, 16);
                    ctx.fillStyle = '#2d7a27';
                    ctx.beginPath();
                    ctx.arc(sx + 16, sy + 12, 14, 0, Math.PI * 2);
                    ctx.fill();
                }
            }

            // Water shimmer
            if (tile === 2) {
                ctx.fillStyle = 'rgba(255,255,255,0.1)';
                ctx.fillRect(sx + 4, sy + 8, 12, 2);
                ctx.fillRect(sx + 16, sy + 18, 10, 2);
            }

            // Fence posts
            if (tile === 5) {
                ctx.fillStyle = '#6B5B45';
                ctx.fillRect(sx + 2, sy + 2, TILE - 4, TILE - 4);
                ctx.fillStyle = '#8B7B65';
                ctx.fillRect(sx + 4, sy + 14, TILE - 8, 4);
            }

            // Gate
            if (tile === 6) {
                ctx.fillStyle = '#FFD700';
                ctx.fillRect(sx + 2, sy, TILE - 4, TILE);
                ctx.fillStyle = '#DAA520';
                ctx.fillRect(sx + 8, sy + 4, TILE - 16, TILE - 8);
            }

            // Habitat areas
            if (tile === 7 || tile === 16 || tile === 17 || tile === 18 || tile === 20) {
                const hColors = { 7: '#3d7035', 16: '#6a8a40', 17: '#2a5a2a', 18: '#C8D8E8', 20: '#3a6a3a' };
                ctx.fillStyle = hColors[tile];
                ctx.fillRect(sx, sy, TILE, TILE);
            }

            // Tall grass (savanna)
            if (tile === 9) {
                ctx.fillStyle = '#9B9B3A';
                ctx.fillRect(sx, sy, TILE, TILE);
                ctx.strokeStyle = '#7A7A2A';
                ctx.lineWidth = 1;
                for (let g = 0; g < 4; g++) {
                    ctx.beginPath();
                    ctx.moveTo(sx + 4 + g * 8, sy + TILE);
                    ctx.lineTo(sx + 6 + g * 8, sy + 6);
                    ctx.stroke();
                }
            }

            // Rock
            if (tile === 10) {
                ctx.fillStyle = '#7A7A7A';
                ctx.beginPath();
                ctx.ellipse(sx + 16, sy + 16, 14, 12, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#8A8A8A';
                ctx.beginPath();
                ctx.ellipse(sx + 14, sy + 12, 8, 6, 0, 0, Math.PI * 2);
                ctx.fill();
            }

            // Vine/bush (rainforest)
            if (tile === 11) {
                ctx.fillStyle = '#1a5a1a';
                ctx.beginPath();
                ctx.arc(sx + 16, sy + 16, 12, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#2a7a2a';
                ctx.beginPath();
                ctx.arc(sx + 12, sy + 12, 8, 0, Math.PI * 2);
                ctx.fill();
                // Tiny flowers
                ctx.fillStyle = '#FF69B4';
                ctx.beginPath();
                ctx.arc(sx + 20, sy + 10, 2, 0, Math.PI * 2);
                ctx.fill();
            }

            // Ice wall
            if (tile === 12) {
                ctx.fillStyle = '#90B0C8';
                ctx.fillRect(sx, sy, TILE, TILE);
                ctx.fillStyle = '#A0C0D8';
                ctx.fillRect(sx + 4, sy + 4, TILE - 8, TILE - 8);
            }

            // Frozen pond
            if (tile === 13) {
                ctx.fillStyle = '#8AB8D0';
                ctx.fillRect(sx, sy, TILE, TILE);
                ctx.fillStyle = 'rgba(255,255,255,0.2)';
                ctx.fillRect(sx + 6, sy + 4, 14, 3);
                ctx.fillRect(sx + 12, sy + 20, 10, 2);
            }

            // Snow-covered tree
            if (tile === 14) {
                ctx.fillStyle = '#5a3a1a';
                ctx.fillRect(sx + 12, sy + 18, 8, 14);
                ctx.fillStyle = '#3a5a3a';
                ctx.beginPath();
                ctx.arc(sx + 16, sy + 14, 12, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#E8E8F0';
                ctx.beginPath();
                ctx.arc(sx + 16, sy + 10, 8, 0, Math.PI * 2);
                ctx.fill();
            }

            // Snow ground
            if (tile === 15) {
                ctx.fillStyle = '#E8E8F0';
                ctx.fillRect(sx, sy, TILE, TILE);
            }

            // Greenhouse floor
            if (tile === 19) {
                ctx.fillStyle = '#2a5a2a';
                ctx.fillRect(sx, sy, TILE, TILE);
            }

            // Building tiles
            if (tile === 8) {
                // Floor
                ctx.fillStyle = '#8A7565';
                ctx.fillRect(sx, sy, TILE, TILE);
                // Tile pattern
                ctx.strokeStyle = '#7A6555';
                ctx.lineWidth = 0.5;
                ctx.strokeRect(sx, sy, TILE, TILE);
            }
        }
    }

    // Draw building roof and walls on top (only in zoo)
    if (map === zooMap) {
        drawBuilding();
        drawGreenhouse();
    }
}

function drawBuilding() {
    const bx = 26 * TILE - camera.x;
    const by = 14 * TILE - camera.y;
    const bw = 10 * TILE;
    const bh = 7 * TILE;

    // Wall outline
    ctx.fillStyle = '#6B5B4B';
    ctx.fillRect(bx, by, bw, bh);

    // Inner floor
    ctx.fillStyle = '#8A7A6A';
    ctx.fillRect(bx + 4, by + 4, bw - 8, bh - 8);

    // Roof (darker, extends slightly past walls)
    ctx.fillStyle = '#5A3A2A';
    ctx.beginPath();
    ctx.moveTo(bx - 8, by);
    ctx.lineTo(bx + bw / 2, by - 28);
    ctx.lineTo(bx + bw + 8, by);
    ctx.closePath();
    ctx.fill();

    // Roof highlight
    ctx.fillStyle = '#6A4A3A';
    ctx.beginPath();
    ctx.moveTo(bx - 4, by);
    ctx.lineTo(bx + bw / 2, by - 24);
    ctx.lineTo(bx + bw / 2, by);
    ctx.closePath();
    ctx.fill();

    // Door
    ctx.fillStyle = '#4A3020';
    ctx.fillRect(bx + bw / 2 - 12, by - 4, 24, 20);
    ctx.fillStyle = '#DAA520';
    ctx.beginPath();
    ctx.arc(bx + bw / 2 + 6, by + 6, 2, 0, Math.PI * 2);
    ctx.fill();

    // Windows
    ctx.fillStyle = '#A0D4E8';
    // Left window
    ctx.fillRect(bx + 20, by + 10, 20, 16);
    ctx.fillRect(bx + 20, by + 40, 20, 16);
    // Right window
    ctx.fillRect(bx + bw - 40, by + 10, 20, 16);
    ctx.fillRect(bx + bw - 40, by + 40, 20, 16);
    // Window frames
    ctx.strokeStyle = '#5A4A3A';
    ctx.lineWidth = 1;
    ctx.strokeRect(bx + 20, by + 10, 20, 16);
    ctx.strokeRect(bx + 20, by + 40, 20, 16);
    ctx.strokeRect(bx + bw - 40, by + 10, 20, 16);
    ctx.strokeRect(bx + bw - 40, by + 40, 20, 16);
    // Window crosses
    ctx.beginPath();
    ctx.moveTo(bx + 30, by + 10); ctx.lineTo(bx + 30, by + 26);
    ctx.moveTo(bx + 20, by + 18); ctx.lineTo(bx + 40, by + 18);
    ctx.moveTo(bx + 30, by + 40); ctx.lineTo(bx + 30, by + 56);
    ctx.moveTo(bx + 20, by + 48); ctx.lineTo(bx + 40, by + 48);
    ctx.moveTo(bx + bw - 30, by + 10); ctx.lineTo(bx + bw - 30, by + 26);
    ctx.moveTo(bx + bw - 40, by + 18); ctx.lineTo(bx + bw - 20, by + 18);
    ctx.moveTo(bx + bw - 30, by + 40); ctx.lineTo(bx + bw - 30, by + 56);
    ctx.moveTo(bx + bw - 40, by + 48); ctx.lineTo(bx + bw - 20, by + 48);
    ctx.stroke();

    // Sign above door
    ctx.fillStyle = '#DAA520';
    ctx.fillRect(bx + bw / 2 - 30, by - 20, 60, 14);
    ctx.fillStyle = '#3A2010';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ZOO QUEST', bx + bw / 2, by - 10);
}

function drawGreenhouse() {
    const gx = 26 * TILE - camera.x;
    const gy = 2 * TILE - camera.y;
    const gw = 10 * TILE;
    const gh = 7 * TILE;

    // Skip if off screen
    if (gx + gw < -20 || gx > CANVAS_W + 20 || gy + gh < -20 || gy > CANVAS_H + 20) return;

    // Glass walls (semi-transparent green-tinted)
    ctx.fillStyle = 'rgba(180, 230, 180, 0.3)';
    ctx.fillRect(gx, gy, gw, gh);

    // Metal frame
    ctx.strokeStyle = '#90A090';
    ctx.lineWidth = 2;
    ctx.strokeRect(gx, gy, gw, gh);
    // Vertical frame bars
    for (let i = 1; i < 5; i++) {
        ctx.beginPath();
        ctx.moveTo(gx + i * (gw / 5), gy);
        ctx.lineTo(gx + i * (gw / 5), gy + gh);
        ctx.stroke();
    }
    // Horizontal bar
    ctx.beginPath();
    ctx.moveTo(gx, gy + gh / 2);
    ctx.lineTo(gx + gw, gy + gh / 2);
    ctx.stroke();

    // Curved glass roof
    ctx.fillStyle = 'rgba(200, 240, 210, 0.35)';
    ctx.beginPath();
    ctx.moveTo(gx - 4, gy);
    ctx.quadraticCurveTo(gx + gw / 2, gy - 30, gx + gw + 4, gy);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#90A090';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(gx - 4, gy);
    ctx.quadraticCurveTo(gx + gw / 2, gy - 30, gx + gw + 4, gy);
    ctx.stroke();
    // Roof frame ribs
    for (let i = 1; i < 5; i++) {
        const t = i / 5;
        const ribX = gx + gw * t;
        const ribY = gy - Math.sin(t * Math.PI) * 28;
        ctx.beginPath();
        ctx.moveTo(ribX, gy);
        ctx.lineTo(ribX, ribY);
        ctx.stroke();
    }

    // Palm trees inside
    // Left palm
    ctx.fillStyle = '#5a3a1a';
    ctx.fillRect(gx + 20, gy + 30, 6, gh - 40);
    ctx.fillStyle = '#228B22';
    for (let l = 0; l < 5; l++) {
        const la = (l / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.ellipse(gx + 23, gy + 25, 4, 18, la, 0, Math.PI * 2);
        ctx.fill();
    }

    // Right palm
    ctx.fillStyle = '#5a3a1a';
    ctx.fillRect(gx + gw - 26, gy + 20, 6, gh - 30);
    ctx.fillStyle = '#228B22';
    for (let l = 0; l < 5; l++) {
        const la = (l / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.ellipse(gx + gw - 23, gy + 16, 4, 20, la, 0, Math.PI * 2);
        ctx.fill();
    }

    // Big green bush/tree in center
    ctx.fillStyle = '#1a6a1a';
    ctx.beginPath();
    ctx.arc(gx + gw / 2, gy + gh / 2, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2a8a2a';
    ctx.beginPath();
    ctx.arc(gx + gw / 2 - 8, gy + gh / 2 - 6, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(gx + gw / 2 + 10, gy + gh / 2 + 4, 12, 0, Math.PI * 2);
    ctx.fill();

    // Small plants
    ctx.fillStyle = '#2d7a27';
    ctx.beginPath();
    ctx.arc(gx + 60, gy + gh - 30, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(gx + gw - 60, gy + gh - 25, 8, 0, Math.PI * 2);
    ctx.fill();

    // Draw insects inside
    drawGreenhouseInsects(gx, gy, gw, gh);

    // Door at bottom center
    ctx.fillStyle = '#4A6A4A';
    ctx.fillRect(gx + gw / 2 - 12, gy + gh - 4, 24, 6);
    ctx.fillStyle = '#6A8A6A';
    ctx.fillRect(gx + gw / 2 - 10, gy + gh - 2, 20, 4);
    // Door handle
    ctx.fillStyle = '#DAA520';
    ctx.beginPath();
    ctx.arc(gx + gw / 2 + 6, gy + gh, 2, 0, Math.PI * 2);
    ctx.fill();

    // Sign
    ctx.fillStyle = '#2A5A2A';
    ctx.fillRect(gx + gw / 2 - 40, gy + gh + 4, 80, 14);
    ctx.fillStyle = '#88DD88';
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GREENHOUSE', gx + gw / 2, gy + gh + 14);
}

// Insects that live in the greenhouse
const GREENHOUSE_INSECTS = [
    { type: 'butterfly_gh', x: 0.3, y: 0.3, color: '#FF8C00', name: 'Monarch Butterfly' },
    { type: 'butterfly_gh', x: 0.7, y: 0.4, color: '#4169E1', name: 'Blue Morpho' },
    { type: 'beetle', x: 0.5, y: 0.7, color: '#228B22', name: 'Beetle' },
    { type: 'spider', x: 0.2, y: 0.2, color: '#333', name: 'Spider' },
    { type: 'ant', x: 0.6, y: 0.8, color: '#8B0000', name: 'Fire Ant' },
    { type: 'ant', x: 0.65, y: 0.82, color: '#8B0000', name: 'Fire Ant' },
    { type: 'ant', x: 0.62, y: 0.78, color: '#8B0000', name: 'Fire Ant' },
    { type: 'hornet', x: 0.8, y: 0.25, color: '#DAA520', name: 'Hornet' },
    { type: 'grasshopper', x: 0.4, y: 0.6, color: '#32CD32', name: 'Grasshopper' },
    { type: 'bee', x: 0.25, y: 0.5, color: '#FFD700', name: 'Honeybee' },
    { type: 'bee', x: 0.75, y: 0.55, color: '#FFD700', name: 'Honeybee' },
];

function drawGreenhouseInsects(gx, gy, gw, gh) {
    const t = Date.now() / 1000;

    for (const bug of GREENHOUSE_INSECTS) {
        // Subtle movement
        const bx = gx + gw * bug.x + Math.sin(t * 1.5 + bug.x * 10) * 8;
        const by = gy + gh * bug.y + Math.cos(t * 1.2 + bug.y * 10) * 5;

        switch (bug.type) {
            case 'butterfly_gh':
                const fl = Math.sin(t * 5 + bug.x * 20) * 0.4;
                ctx.fillStyle = bug.color;
                ctx.beginPath();
                ctx.ellipse(bx - 4, by, 4, 6, -0.3 + fl, 0, Math.PI * 2);
                ctx.fill();
                ctx.beginPath();
                ctx.ellipse(bx + 4, by, 4, 6, 0.3 - fl, 0, Math.PI * 2);
                ctx.fill();
                // Wing spots
                ctx.fillStyle = '#FFF';
                ctx.beginPath();
                ctx.arc(bx - 4, by - 1, 1.5, 0, Math.PI * 2);
                ctx.arc(bx + 4, by - 1, 1.5, 0, Math.PI * 2);
                ctx.fill();
                // Body
                ctx.fillStyle = '#333';
                ctx.fillRect(bx - 0.5, by - 4, 1.5, 8);
                break;

            case 'beetle':
                // Shell
                ctx.fillStyle = bug.color;
                ctx.beginPath();
                ctx.ellipse(bx, by, 5, 6, 0, 0, Math.PI * 2);
                ctx.fill();
                // Shell line
                ctx.strokeStyle = '#1a5a1a';
                ctx.lineWidth = 0.5;
                ctx.beginPath();
                ctx.moveTo(bx, by - 6);
                ctx.lineTo(bx, by + 6);
                ctx.stroke();
                // Head
                ctx.fillStyle = '#1a3a1a';
                ctx.beginPath();
                ctx.arc(bx, by - 7, 3, 0, Math.PI * 2);
                ctx.fill();
                // Legs
                ctx.strokeStyle = '#1a3a1a';
                ctx.lineWidth = 0.8;
                for (let li = 0; li < 3; li++) {
                    ctx.beginPath();
                    ctx.moveTo(bx - 5, by - 3 + li * 4);
                    ctx.lineTo(bx - 9, by - 5 + li * 4);
                    ctx.moveTo(bx + 5, by - 3 + li * 4);
                    ctx.lineTo(bx + 9, by - 5 + li * 4);
                    ctx.stroke();
                }
                break;

            case 'spider':
                // Body
                ctx.fillStyle = bug.color;
                ctx.beginPath();
                ctx.arc(bx, by, 3, 0, Math.PI * 2);
                ctx.fill();
                ctx.beginPath();
                ctx.arc(bx, by + 5, 4, 0, Math.PI * 2);
                ctx.fill();
                // 8 legs
                ctx.strokeStyle = '#333';
                ctx.lineWidth = 0.7;
                for (let li = 0; li < 4; li++) {
                    const ly = by + li * 2;
                    ctx.beginPath();
                    ctx.moveTo(bx - 3, ly);
                    ctx.quadraticCurveTo(bx - 8, ly - 3, bx - 10, ly + 2);
                    ctx.moveTo(bx + 3, ly);
                    ctx.quadraticCurveTo(bx + 8, ly - 3, bx + 10, ly + 2);
                    ctx.stroke();
                }
                // Eyes
                ctx.fillStyle = '#F00';
                ctx.beginPath();
                ctx.arc(bx - 1, by - 2, 1, 0, Math.PI * 2);
                ctx.arc(bx + 1, by - 2, 1, 0, Math.PI * 2);
                ctx.fill();
                // Web line
                ctx.strokeStyle = 'rgba(200,200,200,0.3)';
                ctx.lineWidth = 0.3;
                ctx.beginPath();
                ctx.moveTo(bx, by - 3);
                ctx.lineTo(bx, by - 20);
                ctx.stroke();
                break;

            case 'ant':
                // Three body segments
                ctx.fillStyle = bug.color;
                ctx.beginPath();
                ctx.arc(bx - 3, by, 2, 0, Math.PI * 2);
                ctx.arc(bx, by, 2.5, 0, Math.PI * 2);
                ctx.arc(bx + 4, by, 2, 0, Math.PI * 2);
                ctx.fill();
                // Legs
                ctx.strokeStyle = bug.color;
                ctx.lineWidth = 0.5;
                for (let li = 0; li < 3; li++) {
                    ctx.beginPath();
                    ctx.moveTo(bx - 2 + li * 2, by + 2);
                    ctx.lineTo(bx - 4 + li * 2, by + 5);
                    ctx.moveTo(bx - 2 + li * 2, by - 2);
                    ctx.lineTo(bx - 4 + li * 2, by - 5);
                    ctx.stroke();
                }
                // Antennae
                ctx.beginPath();
                ctx.moveTo(bx + 5, by - 1);
                ctx.lineTo(bx + 8, by - 4);
                ctx.moveTo(bx + 5, by + 1);
                ctx.lineTo(bx + 8, by + 2);
                ctx.stroke();
                break;

            case 'hornet':
                // Body (yellow/black stripes)
                ctx.fillStyle = '#DAA520';
                ctx.beginPath();
                ctx.ellipse(bx, by, 4, 7, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#222';
                ctx.fillRect(bx - 4, by - 2, 8, 2);
                ctx.fillRect(bx - 3, by + 2, 6, 2);
                // Head
                ctx.fillStyle = '#DAA520';
                ctx.beginPath();
                ctx.arc(bx, by - 8, 3, 0, Math.PI * 2);
                ctx.fill();
                // Wings
                ctx.fillStyle = 'rgba(200,220,255,0.4)';
                const wfl = Math.sin(t * 8 + bug.x * 30) * 0.3;
                ctx.beginPath();
                ctx.ellipse(bx - 4, by - 3, 3, 8, -0.5 + wfl, 0, Math.PI * 2);
                ctx.fill();
                ctx.beginPath();
                ctx.ellipse(bx + 4, by - 3, 3, 8, 0.5 - wfl, 0, Math.PI * 2);
                ctx.fill();
                // Stinger
                ctx.fillStyle = '#222';
                ctx.beginPath();
                ctx.moveTo(bx - 1, by + 7);
                ctx.lineTo(bx, by + 10);
                ctx.lineTo(bx + 1, by + 7);
                ctx.fill();
                break;

            case 'grasshopper':
                // Body
                ctx.fillStyle = bug.color;
                ctx.beginPath();
                ctx.ellipse(bx, by, 5, 3, 0, 0, Math.PI * 2);
                ctx.fill();
                // Head
                ctx.beginPath();
                ctx.arc(bx + 5, by - 1, 3, 0, Math.PI * 2);
                ctx.fill();
                // Eye
                ctx.fillStyle = '#000';
                ctx.beginPath();
                ctx.arc(bx + 6, by - 2, 1, 0, Math.PI * 2);
                ctx.fill();
                // Big back legs (bent)
                ctx.strokeStyle = '#2aaa2a';
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.moveTo(bx - 3, by + 2);
                ctx.lineTo(bx - 6, by - 5);
                ctx.lineTo(bx - 10, by + 5);
                ctx.stroke();
                ctx.beginPath();
                ctx.moveTo(bx - 1, by + 2);
                ctx.lineTo(bx - 3, by - 4);
                ctx.lineTo(bx - 7, by + 4);
                ctx.stroke();
                // Antennae
                ctx.strokeStyle = '#2a8a2a';
                ctx.lineWidth = 0.5;
                ctx.beginPath();
                ctx.moveTo(bx + 7, by - 3);
                ctx.lineTo(bx + 12, by - 7);
                ctx.stroke();
                break;

            case 'bee':
                // Body
                ctx.fillStyle = '#FFD700';
                ctx.beginPath();
                ctx.ellipse(bx, by, 4, 5, 0, 0, Math.PI * 2);
                ctx.fill();
                // Stripes
                ctx.fillStyle = '#222';
                ctx.fillRect(bx - 4, by - 1, 8, 2);
                ctx.fillRect(bx - 3, by + 2, 6, 1.5);
                // Head
                ctx.fillStyle = '#222';
                ctx.beginPath();
                ctx.arc(bx, by - 6, 2.5, 0, Math.PI * 2);
                ctx.fill();
                // Wings (buzzing)
                ctx.fillStyle = 'rgba(200,220,255,0.4)';
                const bf = Math.sin(t * 10 + bug.x * 40) * 0.4;
                ctx.beginPath();
                ctx.ellipse(bx - 3, by - 3, 2.5, 6, -0.4 + bf, 0, Math.PI * 2);
                ctx.fill();
                ctx.beginPath();
                ctx.ellipse(bx + 3, by - 3, 2.5, 6, 0.4 - bf, 0, Math.PI * 2);
                ctx.fill();
                break;
        }
    }
}

// ============================================================
// HABITAT FENCE
// ============================================================

function drawOneFence(tileX, tileY, tileW, tileH, label) {
    const fx = tileX * TILE - camera.x;
    const fy = tileY * TILE - camera.y;
    const fw = tileW * TILE;
    const fh = tileH * TILE;

    // Skip if off screen
    if (fx + fw < -20 || fx > CANVAS_W + 20 || fy + fh < -20 || fy > CANVAS_H + 20) return;

    const postSpacing = 16;
    ctx.fillStyle = '#A09070';
    ctx.fillRect(fx, fy - 2, fw, 4);
    ctx.fillRect(fx, fy + 8, fw, 3);
    ctx.fillRect(fx, fy + fh - 2, fw, 4);
    ctx.fillRect(fx, fy + fh + 8, fw, 3);
    ctx.fillRect(fx - 2, fy, 4, fh);
    ctx.fillRect(fx + 8, fy, 3, fh);
    ctx.fillRect(fx + fw - 2, fy, 4, fh);
    ctx.fillRect(fx + fw + 8, fy, 3, fh);

    ctx.fillStyle = '#7A6345';
    for (let i = 0; i <= fw; i += postSpacing) {
        ctx.fillRect(fx + i - 2, fy - 6, 6, 20);
        ctx.fillRect(fx + i - 2, fy + fh - 6, 6, 20);
    }
    for (let i = 0; i <= fh; i += postSpacing) {
        ctx.fillRect(fx - 6, fy + i - 2, 20, 6);
        ctx.fillRect(fx + fw - 6, fy + i - 2, 20, 6);
    }

    ctx.fillStyle = '#5A3A1A';
    ctx.fillRect(fx + fw / 2 - 45, fy - 16, 90, 14);
    ctx.fillStyle = '#FFD700';
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, fx + fw / 2, fy - 6);
}

function drawHabitatFence() {
    drawOneFence(2, 2, 9, 7, 'FOREST HABITAT');

    const totalAnimals = state.zooAnimals.length;
    if (totalAnimals >= 5) drawOneFence(14, 2, 9, 7, 'SAVANNA HABITAT');
    if (totalAnimals >= 15) drawOneFence(2, 14, 9, 7, 'RAINFOREST HABITAT');
    if (totalAnimals >= 25) drawOneFence(14, 14, 9, 7, 'SNOW HABITAT');
    if (totalAnimals >= 35) drawOneFence(2, 24, 9, 7, 'ASIAN HABITAT');
}

// ============================================================
// DECORATIONS
// ============================================================

function drawDecorations() {
    for (const d of state.decorations) {
        const sx = d.x - camera.x;
        const sy = d.y - camera.y;
        if (sx < -40 || sx > CANVAS_W + 40 || sy < -40 || sy > CANVAS_H + 40) continue;

        const did = d.id.startsWith('food_cart') ? 'food_cart' : d.id;
        switch (did) {
            case 'flowers':
                // Flower bed border (stone edge)
                ctx.fillStyle = '#8A7A6A';
                ctx.beginPath();
                ctx.ellipse(sx, sy, 18, 12, 0, 0, Math.PI * 2);
                ctx.fill();
                // Dirt
                ctx.fillStyle = '#5A3A1A';
                ctx.beginPath();
                ctx.ellipse(sx, sy, 15, 9, 0, 0, Math.PI * 2);
                ctx.fill();
                // Green leaves/foliage
                ctx.fillStyle = '#2d7a27';
                ctx.beginPath();
                ctx.ellipse(sx - 6, sy - 1, 5, 4, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#3a8a35';
                ctx.beginPath();
                ctx.ellipse(sx + 5, sy + 1, 5, 4, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#258020';
                ctx.beginPath();
                ctx.ellipse(sx, sy - 3, 4, 3, 0, 0, Math.PI * 2);
                ctx.fill();
                // Flowers with realistic petals
                const flowerData = [
                    { x: -8, y: -2, petals: 5, r: 4, color: '#FF2040', petalColor: '#FF5070', type: 'rose' },
                    { x: 7, y: 0, petals: 8, r: 3.5, color: '#FFD700', petalColor: '#FFF080', type: 'daisy' },
                    { x: -1, y: -5, petals: 6, r: 3.5, color: '#9932CC', petalColor: '#CC70E8', type: 'normal' },
                    { x: -5, y: 4, petals: 5, r: 3, color: '#FF6600', petalColor: '#FF9940', type: 'normal' },
                    { x: 9, y: -3, petals: 5, r: 4, color: '#FF1493', petalColor: '#FF70B0', type: 'rose' },
                    { x: 2, y: 5, petals: 6, r: 3, color: '#FF4500', petalColor: '#FF7040', type: 'normal' },
                    { x: -10, y: 2, petals: 8, r: 3, color: '#FFA500', petalColor: '#FFCC60', type: 'daisy' },
                ];
                for (const f of flowerData) {
                    const fx = sx + f.x;
                    const fy = sy + f.y;
                    // Stem
                    ctx.strokeStyle = '#2a6a1a';
                    ctx.lineWidth = 1.5;
                    ctx.beginPath();
                    ctx.moveTo(fx, fy + f.r + 2);
                    ctx.quadraticCurveTo(fx + 1, fy + f.r + 5, fx - 1, fy + f.r + 8);
                    ctx.stroke();
                    // Leaf on stem
                    ctx.fillStyle = '#3a8a2a';
                    ctx.beginPath();
                    ctx.ellipse(fx + 3, fy + f.r + 4, 3, 1.5, 0.5, 0, Math.PI * 2);
                    ctx.fill();

                    if (f.type === 'rose') {
                        // Rose: layered petals spiraling inward
                        for (let layer = 0; layer < 3; layer++) {
                            const lr = f.r - layer * 0.8;
                            ctx.fillStyle = layer === 0 ? f.petalColor : f.color;
                            for (let p = 0; p < f.petals; p++) {
                                const pa = (p / f.petals) * Math.PI * 2 + layer * 0.3;
                                ctx.beginPath();
                                ctx.ellipse(fx + Math.cos(pa) * lr * 0.6, fy + Math.sin(pa) * lr * 0.6, lr * 0.7, lr * 0.4, pa, 0, Math.PI * 2);
                                ctx.fill();
                            }
                        }
                    } else if (f.type === 'daisy') {
                        // Daisy: thin elongated petals
                        ctx.fillStyle = f.petalColor;
                        for (let p = 0; p < f.petals; p++) {
                            const pa = (p / f.petals) * Math.PI * 2;
                            ctx.beginPath();
                            ctx.ellipse(fx + Math.cos(pa) * f.r * 0.6, fy + Math.sin(pa) * f.r * 0.6, f.r * 0.7, f.r * 0.25, pa, 0, Math.PI * 2);
                            ctx.fill();
                        }
                    } else {
                        // Normal: rounded petals
                        ctx.fillStyle = f.petalColor;
                        for (let p = 0; p < f.petals; p++) {
                            const pa = (p / f.petals) * Math.PI * 2;
                            ctx.beginPath();
                            ctx.arc(fx + Math.cos(pa) * f.r * 0.55, fy + Math.sin(pa) * f.r * 0.55, f.r * 0.5, 0, Math.PI * 2);
                            ctx.fill();
                        }
                    }
                    // Center (all types)
                    ctx.fillStyle = f.color;
                    ctx.beginPath();
                    ctx.arc(fx, fy, f.r * 0.3, 0, Math.PI * 2);
                    ctx.fill();
                }
                break;

            case 'bench':
                // Bench legs (wooden, angled)
                ctx.fillStyle = '#5A4510';
                ctx.fillRect(sx - 16, sy + 4, 4, 10);
                ctx.fillRect(sx - 4, sy + 4, 4, 10);
                ctx.fillRect(sx + 6, sy + 4, 4, 10);
                ctx.fillRect(sx + 14, sy + 4, 4, 10);
                // Bench seat (wooden planks)
                ctx.fillStyle = '#8B6914';
                ctx.fillRect(sx - 18, sy - 2, 38, 4);
                ctx.fillStyle = '#9A7820';
                ctx.fillRect(sx - 18, sy + 2, 38, 3);
                // Back rest (two horizontal slats)
                ctx.fillStyle = '#7A5A10';
                ctx.fillRect(sx - 18, sy - 10, 38, 3);
                ctx.fillStyle = '#8B6914';
                ctx.fillRect(sx - 18, sy - 6, 38, 3);
                // Arm rests
                ctx.fillStyle = '#6A4A08';
                ctx.fillRect(sx - 18, sy - 10, 4, 12);
                ctx.fillRect(sx + 16, sy - 10, 4, 12);
                break;

            case 'fountain':
                // Base
                ctx.fillStyle = '#808080';
                ctx.beginPath();
                ctx.ellipse(sx, sy + 4, 18, 10, 0, 0, Math.PI * 2);
                ctx.fill();
                // Water
                ctx.fillStyle = '#5BAAD4';
                ctx.beginPath();
                ctx.ellipse(sx, sy + 4, 14, 7, 0, 0, Math.PI * 2);
                ctx.fill();
                // Center pillar
                ctx.fillStyle = '#909090';
                ctx.fillRect(sx - 3, sy - 12, 6, 16);
                // Water spray (animated)
                ctx.fillStyle = 'rgba(100,180,230,0.6)';
                const t = Date.now() / 300;
                for (let i = 0; i < 5; i++) {
                    const a = (i / 5) * Math.PI * 2 + t;
                    const r = 6 + Math.sin(t + i) * 2;
                    ctx.beginPath();
                    ctx.arc(sx + Math.cos(a) * r, sy - 14 + Math.sin(a) * 3, 2, 0, Math.PI * 2);
                    ctx.fill();
                }
                break;

            case 'food_cart': {
                // Cuisine-specific colors and labels
                const cuisine = d.id.replace('food_cart_', '') || 'american';
                const cartColors = {
                    american: { main: '#CC3333', stripe: '#EEEEEE', label: 'BURGERS & FRIES' },
                    italian: { main: '#228B22', stripe: '#FFFFFF', label: 'PIZZA & PASTA' },
                    japanese: { main: '#CC2222', stripe: '#FFFFFF', label: 'SUSHI & RAMEN' },
                    chinese: { main: '#CC0000', stripe: '#FFD700', label: 'DUMPLINGS & BAO' },
                };
                const cc = cartColors[cuisine] || cartColors.american;
                // Cart body
                ctx.fillStyle = cc.main;
                ctx.fillRect(sx - 22, sy - 14, 44, 30);
                ctx.fillStyle = cc.main.replace('CC', 'AA');
                ctx.fillRect(sx - 22, sy + 8, 44, 8);
                // Awning
                ctx.fillStyle = cc.main;
                ctx.fillRect(sx - 26, sy - 24, 52, 12);
                ctx.fillStyle = cc.stripe;
                for (let stripe = 0; stripe < 5; stripe++) {
                    ctx.fillRect(sx - 26 + stripe * 20, sy - 24, 10, 12);
                }
                ctx.fillStyle = cc.main;
                for (let sc = 0; sc < 7; sc++) {
                    ctx.beginPath();
                    ctx.arc(sx - 22 + sc * 7.5, sy - 12, 4, 0, Math.PI);
                    ctx.fill();
                }
                // Window
                ctx.fillStyle = '#FFE4B5';
                ctx.fillRect(sx - 16, sy - 8, 32, 14);
                ctx.strokeStyle = '#8B4513';
                ctx.lineWidth = 1;
                ctx.strokeRect(sx - 16, sy - 8, 32, 14);
                // Sign
                ctx.fillStyle = '#FFF8DC';
                ctx.fillRect(sx - 20, sy - 22, 40, 8);
                ctx.fillStyle = '#333';
                ctx.font = 'bold 5px sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(cc.label, sx, sy - 16);
                // Food on counter (cuisine-specific)
                if (cuisine === 'american') {
                    // Burger
                    ctx.fillStyle = '#DEB887';
                    ctx.beginPath(); ctx.ellipse(sx - 8, sy - 3, 4, 2.5, 0, Math.PI, 0); ctx.fill();
                    ctx.fillStyle = '#8B4513'; ctx.fillRect(sx - 12, sy - 2, 8, 2);
                    ctx.fillStyle = '#228B22'; ctx.fillRect(sx - 12, sy - 1, 8, 1);
                    ctx.fillStyle = '#DEB887';
                    ctx.beginPath(); ctx.ellipse(sx - 8, sy, 4, 2, 0, 0, Math.PI); ctx.fill();
                    // Fries
                    ctx.fillStyle = '#FF0000'; ctx.fillRect(sx + 4, sy - 4, 8, 7);
                    ctx.fillStyle = '#FFD700';
                    ctx.fillRect(sx + 5, sy - 7, 2, 5); ctx.fillRect(sx + 8, sy - 6, 2, 4); ctx.fillRect(sx + 10, sy - 5, 2, 3);
                } else if (cuisine === 'italian') {
                    // Pizza
                    ctx.fillStyle = '#FFD700';
                    ctx.beginPath(); ctx.moveTo(sx - 12, sy + 2); ctx.lineTo(sx - 8, sy - 5); ctx.lineTo(sx - 4, sy + 2); ctx.closePath(); ctx.fill();
                    ctx.fillStyle = '#FF4500';
                    ctx.beginPath(); ctx.arc(sx - 9, sy - 1, 1.5, 0, Math.PI * 2); ctx.arc(sx - 6, sy - 2, 1.5, 0, Math.PI * 2); ctx.fill();
                    // Pasta bowl
                    ctx.fillStyle = '#F5F5DC'; ctx.beginPath(); ctx.ellipse(sx + 8, sy, 6, 4, 0, 0, Math.PI * 2); ctx.fill();
                    ctx.strokeStyle = '#DAA520'; ctx.lineWidth = 1;
                    for (let p = 0; p < 4; p++) { ctx.beginPath(); ctx.arc(sx + 6 + p * 2, sy - 1, 2, 0, Math.PI); ctx.stroke(); }
                    ctx.fillStyle = '#CC2222'; ctx.beginPath(); ctx.arc(sx + 8, sy - 1, 3, 0, Math.PI * 2); ctx.fill();
                } else if (cuisine === 'japanese') {
                    // Sushi plate
                    ctx.fillStyle = '#333'; ctx.fillRect(sx - 13, sy - 3, 12, 6);
                    ctx.fillStyle = '#FFF'; ctx.fillRect(sx - 12, sy - 2, 3, 4); ctx.fillRect(sx - 8, sy - 2, 3, 4);
                    ctx.fillStyle = '#FF4500'; ctx.fillRect(sx - 12, sy - 3, 3, 2); ctx.fillRect(sx - 8, sy - 3, 3, 2);
                    // Ramen bowl
                    ctx.fillStyle = '#E8D8C8'; ctx.beginPath(); ctx.ellipse(sx + 8, sy, 7, 5, 0, 0, Math.PI * 2); ctx.fill();
                    ctx.fillStyle = '#DAA520';
                    for (let n = 0; n < 3; n++) { ctx.beginPath(); ctx.arc(sx + 5 + n * 3, sy, 2, 0, Math.PI); ctx.stroke(); }
                    // Egg
                    ctx.fillStyle = '#FFF'; ctx.beginPath(); ctx.ellipse(sx + 10, sy - 2, 2, 1.5, 0, 0, Math.PI * 2); ctx.fill();
                    ctx.fillStyle = '#FFD700'; ctx.beginPath(); ctx.arc(sx + 10, sy - 2, 1, 0, Math.PI * 2); ctx.fill();
                } else if (cuisine === 'chinese') {
                    // Dumplings
                    ctx.fillStyle = '#F5E6D0';
                    for (let dm = 0; dm < 3; dm++) {
                        ctx.beginPath(); ctx.ellipse(sx - 10 + dm * 5, sy - 1, 3, 2, 0, 0, Math.PI * 2); ctx.fill();
                        ctx.strokeStyle = '#D4C6B0'; ctx.lineWidth = 0.5;
                        ctx.beginPath(); ctx.arc(sx - 10 + dm * 5, sy - 2, 2, Math.PI, 0); ctx.stroke();
                    }
                    // Steamer basket
                    ctx.strokeStyle = '#8B6914'; ctx.lineWidth = 1;
                    ctx.beginPath(); ctx.ellipse(sx + 8, sy, 7, 5, 0, 0, Math.PI * 2); ctx.stroke();
                    ctx.fillStyle = '#F5E6D0';
                    ctx.beginPath(); ctx.ellipse(sx + 6, sy - 1, 2.5, 2, 0, 0, Math.PI * 2); ctx.fill();
                    ctx.beginPath(); ctx.ellipse(sx + 10, sy - 1, 2.5, 2, 0, 0, Math.PI * 2); ctx.fill();
                    // Steam
                    ctx.strokeStyle = 'rgba(200,200,200,0.4)'; ctx.lineWidth = 1;
                    for (let st = 0; st < 3; st++) {
                        ctx.beginPath(); ctx.moveTo(sx + 6 + st * 3, sy - 4); ctx.quadraticCurveTo(sx + 7 + st * 3, sy - 8, sx + 5 + st * 3, sy - 10); ctx.stroke();
                    }
                }
                // Wheels
                ctx.fillStyle = '#333';
                ctx.beginPath(); ctx.arc(sx - 16, sy + 18, 5, 0, Math.PI * 2); ctx.arc(sx + 16, sy + 18, 5, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = '#666';
                ctx.beginPath(); ctx.arc(sx - 16, sy + 18, 2, 0, Math.PI * 2); ctx.arc(sx + 16, sy + 18, 2, 0, Math.PI * 2); ctx.fill();
                break;
            }

            case 'statue': {
                // Pedestal
                ctx.fillStyle = '#909090';
                ctx.fillRect(sx - 12, sy + 4, 24, 8);
                ctx.fillStyle = '#A0A0A0';
                ctx.fillRect(sx - 14, sy + 10, 28, 6);
                ctx.fillStyle = '#B0B0B0';
                ctx.fillRect(sx - 10, sy - 2, 20, 8);
                // Pick animal based on position (deterministic per decoration)
                const statueType = Math.abs(Math.floor((d.x * 7 + d.y * 13) % 5));
                ctx.fillStyle = '#C0B090'; // bronze color
                if (statueType === 0) {
                    // Lion statue
                    ctx.beginPath();
                    ctx.ellipse(sx, sy - 8, 8, 5, 0, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.beginPath();
                    ctx.arc(sx + 6, sy - 13, 6, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.fillStyle = '#A09070';
                    ctx.beginPath();
                    ctx.arc(sx + 6, sy - 13, 4, 0, Math.PI * 2);
                    ctx.fill();
                    // Tail
                    ctx.strokeStyle = '#C0B090'; ctx.lineWidth = 2;
                    ctx.beginPath(); ctx.quadraticCurveTo(sx - 12, sy - 14, sx - 10, sy - 18); ctx.moveTo(sx - 8, sy - 6); ctx.stroke();
                } else if (statueType === 1) {
                    // Elephant statue
                    ctx.beginPath();
                    ctx.ellipse(sx, sy - 8, 10, 7, 0, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.beginPath();
                    ctx.arc(sx + 7, sy - 11, 5, 0, Math.PI * 2);
                    ctx.fill();
                    // Trunk
                    ctx.strokeStyle = '#C0B090'; ctx.lineWidth = 3;
                    ctx.beginPath();
                    ctx.moveTo(sx + 10, sy - 9);
                    ctx.quadraticCurveTo(sx + 16, sy - 5, sx + 12, sy - 2);
                    ctx.stroke();
                    // Tusk
                    ctx.fillStyle = '#E0D8C0';
                    ctx.fillRect(sx + 9, sy - 7, 2, 5);
                } else if (statueType === 2) {
                    // Bear statue (rearing up)
                    ctx.beginPath();
                    ctx.ellipse(sx, sy - 6, 8, 10, 0, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.beginPath();
                    ctx.arc(sx, sy - 16, 6, 0, Math.PI * 2);
                    ctx.fill();
                    // Arms up
                    ctx.fillStyle = '#B0A080';
                    ctx.beginPath();
                    ctx.ellipse(sx - 8, sy - 10, 3, 6, -0.3, 0, Math.PI * 2);
                    ctx.ellipse(sx + 8, sy - 10, 3, 6, 0.3, 0, Math.PI * 2);
                    ctx.fill();
                } else if (statueType === 3) {
                    // Eagle statue (wings spread)
                    ctx.beginPath();
                    ctx.ellipse(sx, sy - 8, 5, 6, 0, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.beginPath();
                    ctx.arc(sx, sy - 15, 4, 0, Math.PI * 2);
                    ctx.fill();
                    // Wings
                    ctx.fillStyle = '#B0A080';
                    ctx.beginPath();
                    ctx.moveTo(sx - 4, sy - 10);
                    ctx.lineTo(sx - 16, sy - 18);
                    ctx.lineTo(sx - 14, sy - 8);
                    ctx.fill();
                    ctx.beginPath();
                    ctx.moveTo(sx + 4, sy - 10);
                    ctx.lineTo(sx + 16, sy - 18);
                    ctx.lineTo(sx + 14, sy - 8);
                    ctx.fill();
                    // Beak
                    ctx.fillStyle = '#DAA520';
                    ctx.beginPath();
                    ctx.moveTo(sx, sy - 14);
                    ctx.lineTo(sx + 3, sy - 12);
                    ctx.lineTo(sx, sy - 11);
                    ctx.fill();
                } else {
                    // Giraffe statue
                    ctx.beginPath();
                    ctx.ellipse(sx - 2, sy - 4, 7, 5, 0, 0, Math.PI * 2);
                    ctx.fill();
                    // Long neck
                    ctx.fillRect(sx + 3, sy - 22, 4, 16);
                    ctx.beginPath();
                    ctx.arc(sx + 5, sy - 23, 3, 0, Math.PI * 2);
                    ctx.fill();
                    // Spots
                    ctx.fillStyle = '#A09060';
                    ctx.beginPath();
                    ctx.arc(sx - 4, sy - 5, 2, 0, Math.PI * 2);
                    ctx.arc(sx + 1, sy - 2, 2, 0, Math.PI * 2);
                    ctx.fill();
                }
                // Plaque
                ctx.fillStyle = '#8B7355';
                ctx.fillRect(sx - 8, sy + 12, 16, 4);
                break;
            }

            case 'bathroom':
                // Building
                ctx.fillStyle = '#8A8A8A';
                ctx.fillRect(sx - 18, sy - 14, 36, 28);
                // Roof
                ctx.fillStyle = '#6A6A6A';
                ctx.fillRect(sx - 20, sy - 18, 40, 6);
                // Door
                ctx.fillStyle = '#5A5A5A';
                ctx.fillRect(sx - 6, sy - 4, 12, 18);
                ctx.fillStyle = '#DAA520';
                ctx.beginPath();
                ctx.arc(sx + 3, sy + 4, 1.5, 0, Math.PI * 2);
                ctx.fill();
                // Restroom sign
                ctx.fillStyle = '#4A7ACC';
                ctx.fillRect(sx - 14, sy - 12, 10, 10);
                ctx.fillStyle = '#CC4A7A';
                ctx.fillRect(sx + 4, sy - 12, 10, 10);
                // Stick figures
                ctx.fillStyle = '#FFF';
                ctx.font = '8px sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText('\u2642', sx - 9, sy - 4);
                ctx.fillText('\u2640', sx + 9, sy - 4);
                // "WC" label
                ctx.fillStyle = '#FFF';
                ctx.font = 'bold 8px sans-serif';
                ctx.fillText('WC', sx, sy - 20);
                break;

            case 'garden':
                // Garden plot
                ctx.fillStyle = '#5A3A1A';
                ctx.fillRect(sx - 16, sy - 12, 32, 24);
                // Plants
                ctx.fillStyle = '#2d7a27';
                for (let i = 0; i < 6; i++) {
                    const gx = sx - 10 + (i % 3) * 10;
                    const gy = sy - 6 + Math.floor(i / 3) * 12;
                    ctx.beginPath();
                    ctx.arc(gx, gy, 5, 0, Math.PI * 2);
                    ctx.fill();
                }
                // Tiny flowers
                ctx.fillStyle = '#FF6B8A';
                ctx.beginPath();
                ctx.arc(sx - 8, sy - 8, 2, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#FFD700';
                ctx.beginPath();
                ctx.arc(sx + 4, sy + 2, 2, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#DA70D6';
                ctx.beginPath();
                ctx.arc(sx - 2, sy + 6, 2, 0, Math.PI * 2);
                ctx.fill();
                break;
        }
    }
}

// Predefined decoration positions in the zoo (on the ground, not on paths/habitats/building)
const DECO_POSITIONS = [
    { x: 12 * TILE, y: 5 * TILE },
    { x: 12 * TILE, y: 8 * TILE },
    { x: 24 * TILE, y: 5 * TILE },
    { x: 24 * TILE, y: 8 * TILE },
    { x: 12 * TILE, y: 16 * TILE },
    { x: 12 * TILE, y: 19 * TILE },
    { x: 24 * TILE, y: 16 * TILE },
    { x: 24 * TILE, y: 19 * TILE },
    { x: 28 * TILE, y: 10 * TILE },
    { x: 32 * TILE, y: 10 * TILE },
    { x: 5 * TILE, y: 11 * TILE },
    { x: 9 * TILE, y: 11 * TILE },
    { x: 16 * TILE, y: 11 * TILE },
    { x: 20 * TILE, y: 11 * TILE },
    { x: 34 * TILE, y: 5 * TILE },
    { x: 34 * TILE, y: 8 * TILE },
];

function getNextDecoPosition() {
    const used = state.decorations.length;
    if (used < DECO_POSITIONS.length) return DECO_POSITIONS[used];
    // Fallback: random spot
    return { x: (3 + Math.random() * 18) * TILE, y: (3 + Math.random() * 14) * TILE };
}

// ============================================================
// SHOP
// ============================================================

function drawShop() {
    if (!state.shopOpen) return;

    // Darken background
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Shop panel
    const pw = 500, ph = 560;
    const px = (CANVAS_W - pw) / 2;
    const py = (CANVAS_H - ph) / 2;

    ctx.fillStyle = '#2A1F14';
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = '#DAA520';
    ctx.lineWidth = 3;
    ctx.strokeRect(px, py, pw, ph);

    // Title
    ctx.fillStyle = '#FFD700';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ZOO SHOP', px + pw / 2, py + 30);

    // Coins display
    ctx.fillStyle = '#FFD700';
    ctx.font = '14px sans-serif';
    ctx.fillText(`Your coins: ${state.coins}`, px + pw / 2, py + 50);

    // Current multiplier
    ctx.fillStyle = '#aaa';
    ctx.font = '11px sans-serif';
    ctx.fillText(`Coin multiplier: x${getCoinMultiplier().toFixed(2)}`, px + pw / 2, py + 66);

    // Items
    ctx.textAlign = 'left';
    for (let i = 0; i < SHOP_ITEMS.length; i++) {
        const item = SHOP_ITEMS[i];
        const iy = py + 85 + i * 38;
        const owned = item.isWorker ? state.workers : state.decorations.filter(d => d.id === item.id).length;

        // Item row background
        const canAfford = state.coins >= item.cost;
        ctx.fillStyle = canAfford ? 'rgba(100,80,50,0.5)' : 'rgba(60,50,40,0.3)';
        ctx.fillRect(px + 15, iy, pw - 30, 34);
        ctx.strokeStyle = canAfford ? '#8A7A5A' : '#4A4030';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 15, iy, pw - 30, 34);

        // Name
        ctx.fillStyle = canAfford ? '#FFD700' : '#666';
        ctx.font = 'bold 14px sans-serif';
        ctx.fillText(item.name, px + 25, iy + 18);

        // Description
        ctx.fillStyle = canAfford ? '#bbb' : '#555';
        ctx.font = '11px sans-serif';
        ctx.fillText(item.desc, px + 25, iy + 33);

        // Owned count
        if (owned > 0) {
            ctx.fillStyle = '#8C8';
            ctx.fillText(`Owned: ${owned}`, px + 280, iy + 18);
        }

        // Price + buy button
        ctx.fillStyle = canAfford ? '#4A8' : '#555';
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(`${item.cost} coins`, px + pw - 25, iy + 25);
        ctx.textAlign = 'left';

        // Store button bounds for click detection
        item._btnY = iy;
        item._btnX = px + 15;
        item._btnW = pw - 30;
        item._btnH = 34;
    }

    // Close hint
    ctx.fillStyle = '#888';
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Press ESC or click outside to close', px + pw / 2, py + ph - 12);
}

function handleShopClick() {
    if (!state.shopOpen) return false;

    const pw = 500, ph = 560;
    const px = (CANVAS_W - pw) / 2;
    const py = (CANVAS_H - ph) / 2;

    // Check if click is outside shop panel
    if (mouse.x < px || mouse.x > px + pw || mouse.y < py || mouse.y > py + ph) {
        state.shopOpen = false;
        return true;
    }

    for (const item of SHOP_ITEMS) {
        if (item._btnY === undefined) continue;
        if (mouse.x >= item._btnX && mouse.x <= item._btnX + item._btnW &&
            mouse.y >= item._btnY && mouse.y <= item._btnY + item._btnH) {
            if (state.coins >= item.cost) {
                state.coins -= item.cost;
                if (item.isWorker) {
                    state.workers++;
                    showMessage(`Hired a Zoo Worker! (${state.workers} total)`, 120);
                    state.shopOpen = false;
                } else {
                    state.shopOpen = false;
                    state.placing = { id: item.id, name: item.name };
                    showMessage(`Click where you want to place the ${item.name}!`, 180);
                }
            } else {
                showMessage('Not enough coins!', 60);
            }
            return true;
        }
    }
    return true;
}

// ============================================================
// FOOD MENU
// ============================================================

const CUISINE_MENUS = {
    american: [
        { id: 'hamburger', name: 'Hamburger', cost: 3 },
        { id: 'hotdog', name: 'Hot Dog', cost: 2 },
        { id: 'fries', name: 'French Fries', cost: 1 },
        { id: 'milkshake', name: 'Milkshake', cost: 2 },
    ],
    italian: [
        { id: 'pizza', name: 'Pizza Slice', cost: 2 },
        { id: 'pasta', name: 'Spaghetti', cost: 3 },
        { id: 'gelato', name: 'Gelato', cost: 2 },
        { id: 'bruschetta', name: 'Bruschetta', cost: 1 },
    ],
    japanese: [
        { id: 'sushi', name: 'Sushi Roll', cost: 3 },
        { id: 'ramen', name: 'Ramen Bowl', cost: 3 },
        { id: 'takoyaki', name: 'Takoyaki', cost: 2 },
        { id: 'mochi', name: 'Mochi', cost: 1 },
    ],
    chinese: [
        { id: 'dumplings', name: 'Dumplings', cost: 2 },
        { id: 'noodles', name: 'Lo Mein', cost: 3 },
        { id: 'bao', name: 'Steamed Bao', cost: 2 },
        { id: 'eggroll', name: 'Egg Roll', cost: 1 },
    ],
};

function drawFoodMenu() {
    if (!state.foodMenuOpen) return;

    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    const pw = 260, ph = 230;
    const px = (CANVAS_W - pw) / 2;
    const py = (CANVAS_H - ph) / 2;

    // Panel
    ctx.fillStyle = '#CC3333';
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = '#FFD700';
    ctx.lineWidth = 3;
    ctx.strokeRect(px, py, pw, ph);

    // Title
    const cuisineNames = { american: 'AMERICAN FOOD', italian: 'ITALIAN FOOD', japanese: 'JAPANESE FOOD', chinese: 'CHINESE FOOD' };
    ctx.fillStyle = '#FFF';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(cuisineNames[state.activeCuisine] || 'FOOD CART', px + pw / 2, py + 28);
    ctx.fillStyle = '#FFD700';
    ctx.font = '12px sans-serif';
    ctx.fillText(`Your coins: ${state.coins}`, px + pw / 2, py + 46);

    // Items
    const currentMenu = CUISINE_MENUS[state.activeCuisine] || CUISINE_MENUS.american;
    ctx.textAlign = 'left';
    for (let i = 0; i < currentMenu.length; i++) {
        const item = currentMenu[i];
        const iy = py + 60 + i * 38;
        const canAfford = state.coins >= item.cost;

        ctx.fillStyle = canAfford ? 'rgba(180,50,50,0.6)' : 'rgba(100,30,30,0.4)';
        ctx.fillRect(px + 12, iy, pw - 24, 32);
        ctx.strokeStyle = canAfford ? '#FF8888' : '#663333';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 12, iy, pw - 24, 32);

        // Draw tiny food icon
        const ix = px + 30;
        const icy = iy + 16;
        drawFoodIcon(item.id, ix, icy);

        // Name
        ctx.fillStyle = canAfford ? '#FFF' : '#888';
        ctx.font = 'bold 13px sans-serif';
        ctx.fillText(item.name, px + 50, iy + 14);

        // Price
        ctx.fillStyle = canAfford ? '#FFD700' : '#666';
        ctx.font = '12px sans-serif';
        ctx.fillText(`${item.cost} coins`, px + 50, iy + 27);

        // Store bounds
        item._btnX = px + 12;
        item._btnY = iy;
        item._btnW = pw - 24;
        item._btnH = 32;
    }

    ctx.fillStyle = '#aaa';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Press ESC to close', px + pw / 2, py + ph - 10);
}

function drawFoodIcon(type, x, y) {
    switch (type) {
        case 'pizza':
            ctx.fillStyle = '#FFD700';
            ctx.beginPath();
            ctx.moveTo(x - 5, y + 4);
            ctx.lineTo(x, y - 5);
            ctx.lineTo(x + 5, y + 4);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#FF4500';
            ctx.beginPath();
            ctx.arc(x - 1, y, 1.5, 0, Math.PI * 2);
            ctx.arc(x + 2, y + 1, 1.5, 0, Math.PI * 2);
            ctx.fill();
            break;
        case 'hotdog':
            ctx.fillStyle = '#DEB887';
            ctx.beginPath();
            ctx.ellipse(x, y, 7, 3, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#CD5C5C';
            ctx.beginPath();
            ctx.ellipse(x, y, 5, 1.5, 0, 0, Math.PI * 2);
            ctx.fill();
            break;
        case 'hamburger':
            ctx.fillStyle = '#DEB887';
            ctx.beginPath();
            ctx.ellipse(x, y - 2, 5, 3, 0, Math.PI, 0);
            ctx.fill();
            ctx.fillStyle = '#8B4513';
            ctx.fillRect(x - 5, y - 1, 10, 2);
            ctx.fillStyle = '#228B22';
            ctx.fillRect(x - 5, y, 10, 1);
            ctx.fillStyle = '#DEB887';
            ctx.beginPath();
            ctx.ellipse(x, y + 2, 5, 2, 0, 0, Math.PI);
            ctx.fill();
            break;
        case 'fries':
            ctx.fillStyle = '#FF0000';
            ctx.fillRect(x - 4, y - 1, 8, 6);
            ctx.fillStyle = '#FFD700';
            ctx.fillRect(x - 3, y - 5, 2, 6);
            ctx.fillRect(x, y - 4, 2, 5);
            ctx.fillRect(x + 2, y - 3, 2, 4);
            break;
        case 'sushi':
            ctx.fillStyle = '#1a1a1a'; ctx.fillRect(x - 5, y - 3, 10, 6);
            ctx.fillStyle = '#FFF'; ctx.fillRect(x - 4, y - 2, 3, 4);
            ctx.fillStyle = '#FF4500'; ctx.fillRect(x - 4, y - 3, 3, 2);
            ctx.fillStyle = '#FFF'; ctx.fillRect(x + 1, y - 2, 3, 4);
            ctx.fillStyle = '#FF6347'; ctx.fillRect(x + 1, y - 3, 3, 2);
            break;
        case 'ramen':
            ctx.fillStyle = '#E8D8C8'; ctx.beginPath(); ctx.ellipse(x, y, 6, 4, 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#DAA520'; ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI); ctx.stroke();
            break;
        case 'dumplings':
            ctx.fillStyle = '#F5E6D0';
            ctx.beginPath(); ctx.ellipse(x - 3, y, 3, 2, 0, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.ellipse(x + 3, y, 3, 2, 0, 0, Math.PI * 2); ctx.fill();
            break;
        case 'noodles':
            ctx.fillStyle = '#E8D8C8'; ctx.beginPath(); ctx.ellipse(x, y, 6, 4, 0, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = '#DAA520'; ctx.lineWidth = 0.8;
            for (let n = 0; n < 3; n++) { ctx.beginPath(); ctx.arc(x - 3 + n * 3, y, 2, 0, Math.PI); ctx.stroke(); }
            break;
        case 'pasta':
            ctx.fillStyle = '#F5F5DC'; ctx.beginPath(); ctx.ellipse(x, y, 5, 4, 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#CC2222'; ctx.beginPath(); ctx.arc(x, y - 1, 3, 0, Math.PI * 2); ctx.fill();
            break;
        case 'gelato':
            ctx.fillStyle = '#DEB887'; ctx.beginPath(); ctx.moveTo(x - 3, y - 2); ctx.lineTo(x, y + 5); ctx.lineTo(x + 3, y - 2); ctx.fill();
            ctx.fillStyle = '#FFB6C1'; ctx.beginPath(); ctx.arc(x, y - 3, 4, 0, Math.PI * 2); ctx.fill();
            break;
        case 'milkshake':
            ctx.fillStyle = '#FFF'; ctx.fillRect(x - 3, y - 3, 6, 8);
            ctx.fillStyle = '#FFB6C1'; ctx.beginPath(); ctx.arc(x, y - 4, 4, 0, Math.PI * 2); ctx.fill();
            break;
        default:
            // Generic food circle
            ctx.fillStyle = '#DAA520'; ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
            break;
    }
}

function handleFoodClick() {
    if (!state.foodMenuOpen) return false;

    const pw = 260, ph = 230;
    const px = (CANVAS_W - pw) / 2;
    const py = (CANVAS_H - ph) / 2;

    if (mouse.x < px || mouse.x > px + pw || mouse.y < py || mouse.y > py + ph) {
        state.foodMenuOpen = false;
        return true;
    }

    const currentMenu = CUISINE_MENUS[state.activeCuisine] || CUISINE_MENUS.american;
    for (const item of currentMenu) {
        if (item._btnY === undefined) continue;
        if (mouse.x >= item._btnX && mouse.x <= item._btnX + item._btnW &&
            mouse.y >= item._btnY && mouse.y <= item._btnY + item._btnH) {
            if (state.coins >= item.cost) {
                state.coins -= item.cost;
                state.holdingFood = { type: item.id, timer: 300 };
                state.foodMenuOpen = false;
                showMessage(`Yum! Got a ${item.name}!`, 60);
            } else {
                showMessage('Not enough coins!', 60);
            }
            return true;
        }
    }
    return true;
}

function drawPlayerFood() {
    if (!state.holdingFood) return;

    state.holdingFood.timer--;
    if (state.holdingFood.timer <= 0) {
        state.holdingFood = null;
        return;
    }

    const sx = player.x - camera.x + 10;
    const sy = player.y - camera.y - 8;
    drawFoodIcon(state.holdingFood.type, sx, sy);

    // Eating animation when timer is low
    if (state.holdingFood.timer < 60 && state.holdingFood.timer % 20 < 10) {
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.font = '8px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('nom', sx, sy - 8);
    }
}

// ============================================================
// BIOME MENU
// ============================================================

const _biomeMenuBtns = [];

function drawBiomeMenu() {
    if (!state.biomeMenuOpen) return;

    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    const pw = 340, ph = 340;
    const px = (CANVAS_W - pw) / 2;
    const py = (CANVAS_H - ph) / 2;

    ctx.fillStyle = '#2A3A2A';
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = '#4A8A4A';
    ctx.lineWidth = 3;
    ctx.strokeRect(px, py, pw, ph);

    ctx.fillStyle = '#88CC88';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CHOOSE A BIOME', px + pw / 2, py + 28);

    const totalAnimals = state.zooAnimals.length;
    _biomeMenuBtns.length = 0;

    const biomes = ['forest', 'savanna', 'rainforest', 'snowfields', 'asia'];
    for (let i = 0; i < biomes.length; i++) {
        const b = biomes[i];
        const info = BIOME_INFO[b];
        const unlocked = totalAnimals >= info.unlock;
        const iy = py + 45 + i * 52;

        ctx.fillStyle = unlocked ? 'rgba(60,100,60,0.6)' : 'rgba(40,40,40,0.5)';
        ctx.fillRect(px + 15, iy, pw - 30, 44);
        ctx.strokeStyle = unlocked ? '#6B9B6B' : '#444';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 15, iy, pw - 30, 44);

        // Color dot
        ctx.fillStyle = unlocked ? info.color : '#444';
        ctx.beginPath();
        ctx.arc(px + 35, iy + 22, 10, 0, Math.PI * 2);
        ctx.fill();

        // Name
        ctx.fillStyle = unlocked ? '#FFF' : '#666';
        ctx.font = 'bold 15px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(info.name, px + 55, iy + 20);

        // Unlock text
        ctx.fillStyle = unlocked ? '#8C8' : '#886';
        ctx.font = '11px sans-serif';
        if (unlocked) {
            const biomAnimals = state.zooAnimals.filter(a => ANIMAL_DEFS[a.type] && ANIMAL_DEFS[a.type].biome === b).length;
            ctx.fillText(`${biomAnimals}/10 animals collected`, px + 55, iy + 35);
        } else {
            ctx.fillText(`Unlock at ${info.unlock} total animals (you have ${totalAnimals})`, px + 55, iy + 35);
        }

        if (unlocked) {
            _biomeMenuBtns.push({ biome: b, x: px + 15, y: iy, w: pw - 30, h: 44 });
        }
    }

    ctx.fillStyle = '#888';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Press ESC to close', px + pw / 2, py + ph - 10);
}

function handleBiomeClick() {
    if (!state.biomeMenuOpen) return false;

    const pw = 340, ph = 340;
    const px = (CANVAS_W - pw) / 2;
    const py = (CANVAS_H - ph) / 2;

    if (mouse.x < px || mouse.x > px + pw || mouse.y < py || mouse.y > py + ph) {
        state.biomeMenuOpen = false;
        return true;
    }

    for (const btn of _biomeMenuBtns) {
        if (mouse.x >= btn.x && mouse.x <= btn.x + btn.w &&
            mouse.y >= btn.y && mouse.y <= btn.y + btn.h) {
            enterBiome(btn.biome);
            return true;
        }
    }
    return true;
}

// ============================================================
// ZOO SCENE
// ============================================================

function drawZooAnimals() {
    for (const za of state.zooAnimals) {
        const sx = za.x - camera.x;
        const sy = za.y - camera.y;
        if (sx < -50 || sx > CANVAS_W + 50 || sy < -50 || sy > CANVAS_H + 50) continue;

        const def = ANIMAL_DEFS[za.type];
        drawAnimalShape(za.type, sx, sy, def.size);

        // Label
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.font = '10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(def.name, sx, sy + def.size + 14);
    }

    // Update zoo animal wandering
    for (const za of state.zooAnimals) {
        za.timer--;
        if (za.timer <= 0) {
            const angle = Math.random() * Math.PI * 2;
            za.vx = Math.cos(angle) * 0.5;
            za.vy = Math.sin(angle) * 0.5;
            za.timer = 60 + Math.random() * 120;
        }
        za.x += za.vx;
        za.y += za.vy;

        // Keep in their biome's habitat bounds
        const def = ANIMAL_DEFS[za.type];
        const bounds = HABITAT_BOUNDS[def ? def.biome : 'forest'] || HABITAT_BOUNDS.forest;
        const hx1 = bounds.x1 * TILE + 20;
        const hy1 = bounds.y1 * TILE + 20;
        const hx2 = bounds.x2 * TILE - 20;
        const hy2 = bounds.y2 * TILE - 20;
        if (za.x < hx1) { za.x = hx1; za.vx = Math.abs(za.vx); }
        if (za.x > hx2) { za.x = hx2; za.vx = -Math.abs(za.vx); }
        if (za.y < hy1) { za.y = hy1; za.vy = Math.abs(za.vy); }
        if (za.y > hy2) { za.y = hy2; za.vy = -Math.abs(za.vy); }
    }
}

// ============================================================
// VISITORS
// ============================================================

function spawnVisitor() {
    if (state.zooAnimals.length === 0) return;
    if (state.visitors.length >= Math.max(5, state.zooAnimals.length * 3)) return;

    state.visitors.push({
        x: 18 * TILE,
        y: 1 * TILE,
        vx: 0,
        vy: 0.5,
        timer: 60,
        color: `hsl(${Math.random() * 360}, 60%, 60%)`,
        coinTimer: 180 + Math.random() * 120,
        life: 600 + Math.random() * 400,
        sitting: false,
        sitTimer: 0,
        admiring: false,
        admireTimer: 0,
        inGreenhouse: false,
        greenhouseTimer: 0,
        inBathroom: false,
        bathroomTimer: 0,
    });
}

function updateVisitors() {
    for (let i = state.visitors.length - 1; i >= 0; i--) {
        const v = state.visitors[i];

        v.timer--;
        v.life--;
        v.coinTimer--;

        // If sitting on bench, stay put
        if (v.sitting) {
            v.vx = 0;
            v.vy = 0;
            v.sitTimer--;
            if (v.sitTimer <= 0) {
                v.sitting = false;
                v.timer = 10;
            }
        }
        // If admiring flowers, stay put
        else if (v.admiring) {
            v.vx = 0;
            v.vy = 0;
            v.admireTimer--;
            if (v.admireTimer <= 0) {
                v.admiring = false;
                v.timer = 10;
            }
        }
        // In greenhouse - hidden, just counting down
        else if (v.inGreenhouse) {
            v.vx = 0; v.vy = 0;
            v.x = 30.5 * TILE; v.y = 5 * TILE; // inside greenhouse
            v.greenhouseTimer--;
            if (v.greenhouseTimer <= 0) {
                v.inGreenhouse = false;
                v.x = 30.5 * TILE; v.y = 10 * TILE; // exit to path
                v.timer = 10;
            }
        }
        // In bathroom
        else if (v.inBathroom) {
            v.vx = 0; v.vy = 0;
            v.bathroomTimer--;
            if (v.bathroomTimer <= 0) {
                v.inBathroom = false;
                v.timer = 10;
            }
        }
        else if (v.timer <= 0) {
            const roll = Math.random();

            if (roll < 0.10) {
                // Visit greenhouse
                const ghDist = Math.sqrt((v.x - 30.5 * TILE) ** 2 + (v.y - 9 * TILE) ** 2);
                if (ghDist < 40) {
                    v.inGreenhouse = true;
                    v.greenhouseTimer = 150 + Math.random() * 150;
                    v.timer = 999;
                } else {
                    v.vx = ((30.5 * TILE) - v.x) / (ghDist || 1) * 1.5;
                    v.vy = ((9 * TILE) - v.y) / (ghDist || 1) * 1.5;
                    v.timer = Math.min(ghDist / 1.5, 60);
                }
            } else if (roll < 0.15) {
                // Visit bathroom
                const br = state.decorations.find(dd => dd.id === 'bathroom');
                if (br) {
                    const brDist = Math.sqrt((v.x - br.x) ** 2 + (v.y - br.y) ** 2);
                    if (brDist < 30) {
                        v.inBathroom = true;
                        v.bathroomTimer = 60 + Math.random() * 60;
                        v.x = br.x; v.y = br.y;
                        v.timer = 999;
                    } else {
                        v.vx = (br.x - v.x) / (brDist || 1) * 1.5;
                        v.vy = (br.y - v.y) / (brDist || 1) * 1.5;
                        v.timer = Math.min(brDist / 1.5, 60);
                    }
                } else {
                    v.timer = 5; // no bathroom, try again soon
                }
            } else if (roll < 0.30 && state.decorations.length > 0) {
                // Walk toward a bench or flower bed
                const interactable = state.decorations.filter(dd => dd.id === 'bench' || dd.id === 'flowers');
                if (interactable.length > 0) {
                    const targetDeco = interactable[Math.floor(Math.random() * interactable.length)];
                    const tdx = targetDeco.x - v.x;
                    const tdy = targetDeco.y - v.y;
                    const tdist = Math.sqrt(tdx * tdx + tdy * tdy);
                    if (tdist < 20) {
                        if (targetDeco.id === 'bench') {
                            v.sitting = true;
                            v.sitTimer = 80 + Math.random() * 80;
                            v.x = targetDeco.x + (Math.random() * 16 - 8);
                            v.y = targetDeco.y;
                        } else {
                            v.admiring = true;
                            v.admireTimer = 60 + Math.random() * 60;
                            v.x = targetDeco.x + (Math.random() > 0.5 ? 20 : -20);
                            v.y = targetDeco.y;
                        }
                    } else {
                        v.vx = (tdx / tdist) * 1.5;
                        v.vy = (tdy / tdist) * 1.5;
                        v.timer = Math.min(tdist / 1.5, 50);
                    }
                } else {
                    v.timer = 5;
                }
            } else {
                // Random walk -- pick a random point in the zoo and walk toward it
                const targetX = (3 + Math.random() * 32) * TILE;
                const targetY = (2 + Math.random() * (zooMap.h - 4)) * TILE;
                const tdx = targetX - v.x;
                const tdy = targetY - v.y;
                const tdist = Math.sqrt(tdx * tdx + tdy * tdy);
                v.vx = (tdx / (tdist || 1)) * 1.2;
                v.vy = (tdy / (tdist || 1)) * 1.2;
                v.timer = 30 + Math.random() * 40;
            }
        }

        v.x += v.vx;
        v.y += v.vy;

        // Keep in zoo (but not in habitat or building)
        const margin = 2 * TILE;
        const maxX = (zooMap.w - 2) * TILE;
        const maxY = (zooMap.h - 2) * TILE;
        if (v.x < margin) { v.x = margin; v.vx = Math.abs(v.vx); }
        if (v.x > maxX) { v.x = maxX; v.vx = -Math.abs(v.vx); }
        if (v.y < margin) { v.y = margin; v.vy = Math.abs(v.vy); }
        if (v.y > maxY) { v.y = maxY; v.vy = -Math.abs(v.vy); }

        // Keep visitors out of the shop building only
        if (!v.sitting && !v.admiring) {
            const noGoZones = [
                { x1: 26 * TILE, y1: 14 * TILE, x2: 36 * TILE, y2: 21 * TILE },  // building
            ];
            for (const z of noGoZones) {
                if (v.x > z.x1 && v.x < z.x2 && v.y > z.y1 && v.y < z.y2) {
                    const dL = v.x - z.x1, dR = z.x2 - v.x, dT = v.y - z.y1, dB = z.y2 - v.y;
                    const m = Math.min(dL, dR, dT, dB);
                    if (m === dL) { v.x = z.x1 - 4; v.vx = -Math.abs(v.vx); }
                    else if (m === dR) { v.x = z.x2 + 4; v.vx = Math.abs(v.vx); }
                    else if (m === dT) { v.y = z.y1 - 4; v.vy = -Math.abs(v.vy); }
                    else { v.y = z.y2 + 4; v.vy = Math.abs(v.vy); }
                    break;
                }
            }
        }

        // Drop coin - auto-collect, amount based on animal rarity + decorations
        if (v.coinTimer <= 0) {
            v.coinTimer = 180 + Math.random() * 120;
            const baseValue = Math.max(1, Math.floor(getAnimalValue() / 3));
            const amount = Math.max(1, Math.floor(baseValue * getCoinMultiplier()));
            state.coins += amount;
            coinPopups.push({ x: v.x, y: v.y, timer: 45, amount });
        }

        // Despawn
        if (v.life <= 0) {
            state.visitors.splice(i, 1);
        }
    }
}

function drawVisitors() {
    for (const v of state.visitors) {
        // Don't draw if inside greenhouse or bathroom
        if (v.inGreenhouse || v.inBathroom) continue;

        const sx = v.x - camera.x;
        const sy = v.y - camera.y;
        if (sx < -30 || sx > CANVAS_W + 30 || sy < -30 || sy > CANVAS_H + 30) continue;

        if (v.sitting) {
            // Sitting ON the bench -- body at bench seat level (sy ~ bench y - 2)
            // Legs dangling forward from seat
            ctx.fillStyle = '#555';
            ctx.fillRect(sx - 4, sy + 2, 3, 8);
            ctx.fillRect(sx + 1, sy + 2, 3, 8);
            // Shoes
            ctx.fillStyle = '#333';
            ctx.fillRect(sx - 5, sy + 9, 5, 3);
            ctx.fillRect(sx, sy + 9, 5, 3);
            // Body sitting on seat
            ctx.fillStyle = v.color;
            ctx.beginPath();
            ctx.arc(sx, sy - 4, 7, 0, Math.PI * 2);
            ctx.fill();
            // Arms resting
            ctx.fillStyle = '#FFDAB9';
            ctx.fillRect(sx - 9, sy - 4, 4, 3);
            ctx.fillRect(sx + 5, sy - 4, 4, 3);
            // Head
            ctx.fillStyle = '#FFDAB9';
            ctx.beginPath();
            ctx.arc(sx, sy - 12, 5, 0, Math.PI * 2);
            ctx.fill();
            // Happy eyes (closed arcs)
            ctx.strokeStyle = '#333';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(sx - 2, sy - 13, 1.5, 0, Math.PI);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(sx + 2, sy - 13, 1.5, 0, Math.PI);
            ctx.stroke();
            // Smile
            ctx.beginPath();
            ctx.arc(sx, sy - 10, 2, 0.1, Math.PI - 0.1);
            ctx.stroke();
        } else if (v.admiring) {
            // Standing still, looking at flowers
            ctx.fillStyle = v.color;
            ctx.beginPath();
            ctx.arc(sx, sy, 8, 0, Math.PI * 2);
            ctx.fill();
            // Head
            ctx.fillStyle = '#FFDAB9';
            ctx.beginPath();
            ctx.arc(sx, sy - 6, 5, 0, Math.PI * 2);
            ctx.fill();
            // Heart above head
            ctx.fillStyle = '#FF6B8A';
            ctx.font = '10px sans-serif';
            ctx.textAlign = 'center';
            const heartBounce = Math.sin(Date.now() / 400) * 2;
            ctx.fillText('\u2665', sx, sy - 16 + heartBounce);
        } else {
            // Normal walking
            ctx.fillStyle = v.color;
            ctx.beginPath();
            ctx.arc(sx, sy, 8, 0, Math.PI * 2);
            ctx.fill();
            // Head
            ctx.fillStyle = '#FFDAB9';
            ctx.beginPath();
            ctx.arc(sx, sy - 6, 5, 0, Math.PI * 2);
            ctx.fill();
        }
    }
}

// ============================================================
// COINS
// ============================================================

let coins = []; // kept for compatibility
let coinPopups = [];

function updateCoins() {
    // Update floating +1 popups
    for (let i = coinPopups.length - 1; i >= 0; i--) {
        coinPopups[i].timer--;
        coinPopups[i].y -= 1; // float upward
        if (coinPopups[i].timer <= 0) {
            coinPopups.splice(i, 1);
        }
    }
}

function drawCoins() {
    // Draw floating +1 popups
    for (const p of coinPopups) {
        const sx = p.x - camera.x;
        const sy = p.y - camera.y;
        if (sx < -30 || sx > CANVAS_W + 30 || sy < -30 || sy > CANVAS_H + 30) continue;

        const alpha = p.timer / 45;
        ctx.fillStyle = `rgba(255, 215, 0, ${alpha})`;
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`+${p.amount || 1}`, sx, sy);
    }
}

// ============================================================
// INTERACTIONS & SCENE TRANSITIONS
// ============================================================

function handleInteraction() {
    if (state.shopOpen || state.foodMenuOpen || state.biomeMenuOpen) return;

    if (state.scene === 'zoo') {
        // Check if near gate
        const gateX = 18 * TILE;
        const gateY = 1 * TILE;
        const dx = player.x - gateX;
        const dy = player.y - gateY;
        if (Math.sqrt(dx * dx + dy * dy) < 48) {
            state.biomeMenuOpen = true;
            return;
        }

        // Check if near building (shop)
        const shopX = 30 * TILE;
        const shopY = 14 * TILE;
        const sdx = player.x - shopX;
        const sdy = player.y - shopY;
        if (Math.sqrt(sdx * sdx + sdy * sdy) < 64) {
            state.shopOpen = true;
            return;
        }

        // Check if near greenhouse door
        const ghDoorX = 30.5 * TILE;
        const ghDoorY = 9 * TILE;
        const ghdx = player.x - ghDoorX;
        const ghdy = player.y - ghDoorY;
        if (Math.sqrt(ghdx * ghdx + ghdy * ghdy) < 48) {
            enterGreenhouse();
            return;
        }

        // Check if near any food cart
        for (const dd of state.decorations) {
            if (!dd.id.startsWith('food_cart')) continue;
            const fdx = player.x - dd.x;
            const fdy = player.y - dd.y;
            if (Math.sqrt(fdx * fdx + fdy * fdy) < 48) {
                state.foodMenuOpen = true;
                state.activeCuisine = dd.id.replace('food_cart_', '') || 'american';
                return;
            }
        }
    } else if (state.scene === 'biome') {
        // Check if near exit
        const exitX = 20 * TILE;
        const exitY = (getActiveMap().h - 2) * TILE;
        const dx = player.x - exitX;
        const dy = player.y - exitY;
        if (Math.sqrt(dx * dx + dy * dy) < 48) {
            returnToZoo();
        }
    } else if (state.scene === 'greenhouse') {
        // Exit near door
        const edx = player.x - 7.5 * TILE;
        const edy = player.y - (greenhouseMap.h - 1.5) * TILE;
        if (Math.sqrt(edx * edx + edy * edy) < 48) {
            exitGreenhouse();
        }
    }
}

// Greenhouse map (indoor)
const greenhouseMap = { w: 16, h: 12, tiles: [] };

function generateGreenhouseMap() {
    greenhouseMap.tiles = [];
    for (let y = 0; y < greenhouseMap.h; y++) {
        const row = [];
        for (let x = 0; x < greenhouseMap.w; x++) {
            if (x === 0 || x === greenhouseMap.w - 1 || y === 0 || y === greenhouseMap.h - 1) {
                row.push(19); // glass wall
            } else if ((x === 3 || x === 12) && y > 2 && y < greenhouseMap.h - 2) {
                row.push(1); // palm tree
            } else if (x >= 6 && x <= 9 && y >= 4 && y <= 7) {
                row.push(11); // central bush area
            } else {
                row.push(0); // green floor
            }
        }
        row.push();
        greenhouseMap.tiles.push(row);
    }
    // Door at bottom center
    greenhouseMap.tiles[greenhouseMap.h - 1][7] = 3;
    greenhouseMap.tiles[greenhouseMap.h - 1][8] = 3;
}

// Greenhouse insects (bigger, walkable)
let greenhouseInsects = [];

function spawnGreenhouseInsects() {
    greenhouseInsects = [];
    const types = [
        { type: 'gh_monarch', name: 'Monarch Butterfly', color: '#FF8C00', size: 8 },
        { type: 'gh_blue_morpho', name: 'Blue Morpho', color: '#4169E1', size: 8 },
        { type: 'gh_swallowtail', name: 'Swallowtail', color: '#FFD700', size: 7 },
        { type: 'gh_beetle', name: 'Rhinoceros Beetle', color: '#3A2A1A', size: 8 },
        { type: 'gh_spider', name: 'Garden Spider', color: '#444', size: 7 },
        { type: 'gh_ant', name: 'Leafcutter Ant', color: '#8B0000', size: 5 },
        { type: 'gh_ant', name: 'Leafcutter Ant', color: '#8B0000', size: 5 },
        { type: 'gh_ant', name: 'Leafcutter Ant', color: '#8B0000', size: 5 },
        { type: 'gh_hornet', name: 'Hornet', color: '#DAA520', size: 7 },
        { type: 'gh_grasshopper', name: 'Grasshopper', color: '#32CD32', size: 8 },
        { type: 'gh_bee', name: 'Honeybee', color: '#FFD700', size: 6 },
        { type: 'gh_bee', name: 'Honeybee', color: '#FFD700', size: 6 },
    ];
    for (const t of types) {
        greenhouseInsects.push({
            ...t,
            x: (2 + Math.random() * 12) * TILE,
            y: (2 + Math.random() * 8) * TILE,
            vx: (Math.random() - 0.5) * 0.8,
            vy: (Math.random() - 0.5) * 0.8,
            timer: 30 + Math.random() * 60,
        });
    }
}

function updateGreenhouseInsects() {
    for (const bug of greenhouseInsects) {
        bug.timer--;
        if (bug.timer <= 0) {
            bug.vx = (Math.random() - 0.5) * 0.8;
            bug.vy = (Math.random() - 0.5) * 0.8;
            bug.timer = 40 + Math.random() * 80;
        }
        bug.x += bug.vx;
        bug.y += bug.vy;
        // Bounds
        if (bug.x < TILE * 1.5) { bug.x = TILE * 1.5; bug.vx = Math.abs(bug.vx); }
        if (bug.x > (greenhouseMap.w - 1.5) * TILE) { bug.x = (greenhouseMap.w - 1.5) * TILE; bug.vx = -Math.abs(bug.vx); }
        if (bug.y < TILE * 1.5) { bug.y = TILE * 1.5; bug.vy = Math.abs(bug.vy); }
        if (bug.y > (greenhouseMap.h - 1.5) * TILE) { bug.y = (greenhouseMap.h - 1.5) * TILE; bug.vy = -Math.abs(bug.vy); }
    }
}

function drawGreenhouseInsect(bug) {
    const sx = bug.x - camera.x;
    const sy = bug.y - camera.y;
    if (sx < -30 || sx > CANVAS_W + 30 || sy < -30 || sy > CANVAS_H + 30) return;
    const s = bug.size;
    const t = Date.now() / 1000;

    switch (bug.type) {
        case 'gh_monarch':
        case 'gh_blue_morpho':
        case 'gh_swallowtail':
            const fl = Math.sin(t * 5 + bug.x * 0.1) * 0.4;
            ctx.fillStyle = bug.color;
            ctx.beginPath();
            ctx.ellipse(sx - s, sy, s * 0.8, s * 1.2, -0.3 + fl, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.ellipse(sx + s, sy, s * 0.8, s * 1.2, 0.3 - fl, 0, Math.PI * 2);
            ctx.fill();
            // Patterns
            ctx.fillStyle = bug.type === 'gh_monarch' ? '#222' : '#FFF';
            ctx.beginPath();
            ctx.arc(sx - s, sy - 2, 3, 0, Math.PI * 2);
            ctx.arc(sx + s, sy - 2, 3, 0, Math.PI * 2);
            ctx.fill();
            // Body
            ctx.fillStyle = '#222';
            ctx.fillRect(sx - 1, sy - s, 2, s * 2);
            // Antennae
            ctx.strokeStyle = '#222';
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(sx, sy - s);
            ctx.lineTo(sx - 4, sy - s - 6);
            ctx.moveTo(sx, sy - s);
            ctx.lineTo(sx + 4, sy - s - 6);
            ctx.stroke();
            break;

        case 'gh_beetle':
            ctx.fillStyle = bug.color;
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 0.9, s * 1.1, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#2a1a0a';
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(sx, sy - s);
            ctx.lineTo(sx, sy + s);
            ctx.stroke();
            // Horn
            ctx.fillStyle = '#2a1a0a';
            ctx.beginPath();
            ctx.moveTo(sx - 2, sy - s);
            ctx.lineTo(sx, sy - s - 6);
            ctx.lineTo(sx + 2, sy - s);
            ctx.fill();
            // Head
            ctx.fillStyle = '#1a0a00';
            ctx.beginPath();
            ctx.arc(sx, sy - s - 1, 4, 0, Math.PI * 2);
            ctx.fill();
            break;

        case 'gh_spider':
            ctx.fillStyle = bug.color;
            ctx.beginPath();
            ctx.arc(sx, sy - 2, 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(sx, sy + 5, 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#444';
            ctx.lineWidth = 1;
            for (let li = 0; li < 4; li++) {
                const ly = sy + li * 3 - 2;
                ctx.beginPath();
                ctx.moveTo(sx - 5, ly);
                ctx.quadraticCurveTo(sx - 12, ly - 4, sx - 14, ly + 3);
                ctx.moveTo(sx + 5, ly);
                ctx.quadraticCurveTo(sx + 12, ly - 4, sx + 14, ly + 3);
                ctx.stroke();
            }
            ctx.fillStyle = '#F00';
            ctx.beginPath();
            ctx.arc(sx - 2, sy - 4, 1.5, 0, Math.PI * 2);
            ctx.arc(sx + 2, sy - 4, 1.5, 0, Math.PI * 2);
            ctx.fill();
            break;

        case 'gh_ant':
            ctx.fillStyle = bug.color;
            ctx.beginPath();
            ctx.arc(sx - 4, sy, 3, 0, Math.PI * 2);
            ctx.arc(sx, sy, 3.5, 0, Math.PI * 2);
            ctx.arc(sx + 5, sy, 3, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = bug.color;
            ctx.lineWidth = 0.8;
            for (let li = 0; li < 3; li++) {
                ctx.beginPath();
                ctx.moveTo(sx - 3 + li * 3, sy + 3);
                ctx.lineTo(sx - 6 + li * 3, sy + 7);
                ctx.moveTo(sx - 3 + li * 3, sy - 3);
                ctx.lineTo(sx - 6 + li * 3, sy - 7);
                ctx.stroke();
            }
            // Leaf on back
            ctx.fillStyle = '#2a8a2a';
            ctx.beginPath();
            ctx.ellipse(sx, sy - 6, 3, 5, 0.3, 0, Math.PI * 2);
            ctx.fill();
            break;

        case 'gh_hornet':
            ctx.fillStyle = '#DAA520';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 0.7, s, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#222';
            ctx.fillRect(sx - s * 0.7, sy - 2, s * 1.4, 3);
            ctx.fillRect(sx - s * 0.5, sy + 3, s, 2);
            ctx.fillStyle = '#DAA520';
            ctx.beginPath();
            ctx.arc(sx, sy - s - 2, 4, 0, Math.PI * 2);
            ctx.fill();
            const wfl2 = Math.sin(t * 8 + bug.x * 0.1) * 0.3;
            ctx.fillStyle = 'rgba(200,220,255,0.4)';
            ctx.beginPath();
            ctx.ellipse(sx - 5, sy - 4, 4, s, -0.5 + wfl2, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.ellipse(sx + 5, sy - 4, 4, s, 0.5 - wfl2, 0, Math.PI * 2);
            ctx.fill();
            break;

        case 'gh_grasshopper':
            ctx.fillStyle = bug.color;
            ctx.beginPath();
            ctx.ellipse(sx, sy, s, s * 0.5, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(sx + s, sy - 2, 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#000';
            ctx.beginPath();
            ctx.arc(sx + s + 1, sy - 3, 1.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#2aaa2a';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(sx - 4, sy + 4);
            ctx.lineTo(sx - 8, sy - 8);
            ctx.lineTo(sx - 14, sy + 8);
            ctx.stroke();
            break;

        case 'gh_bee':
            ctx.fillStyle = '#FFD700';
            ctx.beginPath();
            ctx.ellipse(sx, sy, s * 0.7, s, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#222';
            ctx.fillRect(sx - s * 0.7, sy - 1, s * 1.4, 2);
            ctx.fillRect(sx - s * 0.5, sy + 3, s, 1.5);
            ctx.fillStyle = '#222';
            ctx.beginPath();
            ctx.arc(sx, sy - s - 1, 3, 0, Math.PI * 2);
            ctx.fill();
            const bf2 = Math.sin(t * 10 + bug.x * 0.1) * 0.4;
            ctx.fillStyle = 'rgba(200,220,255,0.4)';
            ctx.beginPath();
            ctx.ellipse(sx - 4, sy - 4, 3, s * 0.9, -0.4 + bf2, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.ellipse(sx + 4, sy - 4, 3, s * 0.9, 0.4 - bf2, 0, Math.PI * 2);
            ctx.fill();
            break;
    }

    // Name label
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = '9px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(bug.name, sx, sy + bug.size + 12);
}

function enterGreenhouse() {
    state.scene = 'greenhouse';
    generateGreenhouseMap();
    spawnGreenhouseInsects();
    player.x = 7.5 * TILE;
    player.y = (greenhouseMap.h - 2) * TILE;
    showMessage('Welcome to the Greenhouse!', 120);
}

function exitGreenhouse() {
    state.scene = 'zoo';
    player.x = 30.5 * TILE;
    player.y = 10 * TILE;
}

function enterBiome(biome) {
    currentBiome = biome;
    state.scene = 'biome';
    state.biomeMenuOpen = false;

    if (biome === 'forest') generateForestMap();
    else if (biome === 'savanna') generateSavannaMap();
    else if (biome === 'rainforest') generateRainforestMap();
    else if (biome === 'snowfields') generateSnowfieldsMap();
    else if (biome === 'asia') generateAsiaMap();

    spawnBiomeAnimals(biome);
    const map = getActiveMap();
    player.x = 20 * TILE;
    player.y = (map.h - 3) * TILE;
    activeNet = null;

    const info = BIOME_INFO[biome];
    showMessage(`Welcome to the ${info.name}! Click to throw your net.`, 150);
}

// Habitat bounds for each biome in the zoo
const HABITAT_BOUNDS = {
    forest:     { x1: 2, y1: 2, x2: 10, y2: 8 },
    savanna:    { x1: 14, y1: 2, x2: 22, y2: 8 },
    rainforest: { x1: 2, y1: 14, x2: 10, y2: 20 },
    snowfields: { x1: 14, y1: 14, x2: 22, y2: 20 },
    asia: { x1: 2, y1: 24, x2: 10, y2: 30 },
};

function returnToZoo() {
    state.scene = 'zoo';

    // Place caught animals in their biome's habitat
    for (const inv of state.inventory) {
        const def = ANIMAL_DEFS[inv.type];
        const bounds = HABITAT_BOUNDS[def.biome] || HABITAT_BOUNDS.forest;
        state.zooAnimals.push({
            type: inv.type,
            biome: def.biome,
            x: (bounds.x1 + 1 + Math.random() * (bounds.x2 - bounds.x1 - 2)) * TILE,
            y: (bounds.y1 + 1 + Math.random() * (bounds.y2 - bounds.y1 - 2)) * TILE,
            vx: 0, vy: 0,
            timer: 30,
        });
    }

    if (state.inventory.length > 0) {
        showMessage(`Placed ${state.inventory.length} animal(s) in the zoo!`, 120);
    }

    state.inventory = [];
    player.x = 18 * TILE;
    player.y = 3 * TILE;
    activeNet = null;
}

// ============================================================
// UI
// ============================================================

function updateUI() {
    document.getElementById('inventory-ui').textContent =
        `Inventory: ${state.inventory.length}/${INVENTORY_MAX}`;
    document.getElementById('coins-ui').textContent =
        `Coins: ${state.coins}`;
    document.getElementById('location-ui').textContent =
        state.scene === 'zoo' ? 'Zoo' : state.scene === 'greenhouse' ? 'Greenhouse' : (BIOME_INFO[currentBiome] ? BIOME_INFO[currentBiome].name : 'Exploring');
    const mult = getCoinMultiplier();
    document.getElementById('multiplier-ui').textContent =
        mult > 1 ? `x${mult.toFixed(2)}` : '';
    const workerEl = document.getElementById('worker-ui');
    if (workerEl) workerEl.textContent = state.workers > 0 ? `Workers: ${state.workers}` : '';
}

function drawPrompts() {
    if (state.scene === 'zoo') {
        // Gate prompt
        const gateX = 18 * TILE - camera.x;
        const gateY = 1 * TILE - camera.y;
        const dx = player.x - 18 * TILE;
        const dy = player.y - 1 * TILE;
        if (Math.sqrt(dx * dx + dy * dy) < 60) {
            ctx.fillStyle = 'rgba(0,0,0,0.6)';
            ctx.fillRect(gateX - 60, gateY - 30, 120, 24);
            ctx.fillStyle = '#FFD700';
            ctx.font = '12px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('Press E to explore!', gateX, gateY - 14);
        }

        // Shop/building prompt
        const shopX = 30 * TILE;
        const shopY = 14 * TILE;
        const sdx = player.x - shopX;
        const sdy = player.y - shopY;
        if (Math.sqrt(sdx * sdx + sdy * sdy) < 64 && !state.shopOpen) {
            const bsx = shopX - camera.x;
            const bsy = shopY - camera.y;
            ctx.fillStyle = 'rgba(0,0,0,0.6)';
            ctx.fillRect(bsx - 60, bsy - 30, 120, 24);
            ctx.fillStyle = '#FFD700';
            ctx.font = '12px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('Press E to shop!', bsx, bsy - 14);
        }

        // Greenhouse prompt
        const ghDoorX2 = 30.5 * TILE;
        const ghDoorY2 = 9 * TILE;
        const ghdx2 = player.x - ghDoorX2;
        const ghdy2 = player.y - ghDoorY2;
        if (Math.sqrt(ghdx2 * ghdx2 + ghdy2 * ghdy2) < 48) {
            const gsx = ghDoorX2 - camera.x;
            const gsy = ghDoorY2 - camera.y;
            ctx.fillStyle = 'rgba(0,0,0,0.6)';
            ctx.fillRect(gsx - 70, gsy - 24, 140, 20);
            ctx.fillStyle = '#88DD88';
            ctx.font = '12px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('Press E to enter Greenhouse', gsx, gsy - 10);
        }

        // Food cart prompt
        for (const d of state.decorations) {
            if (!d.id.startsWith('food_cart')) continue;
            const fdx = player.x - d.x;
            const fdy = player.y - d.y;
            if (Math.sqrt(fdx * fdx + fdy * fdy) < 48 && !state.foodMenuOpen) {
                const fsx = d.x - camera.x;
                const fsy = d.y - camera.y;
                ctx.fillStyle = 'rgba(0,0,0,0.6)';
                ctx.fillRect(fsx - 60, fsy - 40, 120, 24);
                ctx.fillStyle = '#FFD700';
                ctx.font = '12px sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText('Press E to buy food!', fsx, fsy - 24);
            }
        }

    } else if (state.scene === 'biome') {
        // Exit prompt
        const exitX = 20 * TILE - camera.x;
        const exitY = (getActiveMap().h - 2) * TILE - camera.y;
        const dx = player.x - 20 * TILE;
        const dy = player.y - (getActiveMap().h - 2) * TILE;
        if (Math.sqrt(dx * dx + dy * dy) < 60) {
            ctx.fillStyle = 'rgba(0,0,0,0.6)';
            ctx.fillRect(exitX - 70, exitY - 30, 140, 24);
            ctx.fillStyle = '#FFD700';
            ctx.font = '12px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('Press E to return to Zoo', exitX, exitY - 14);
        }

        // Inventory full warning
        if (state.inventory.length >= INVENTORY_MAX) {
            ctx.fillStyle = 'rgba(200,50,50,0.8)';
            ctx.font = '14px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('Inventory full! Return to Zoo.', CANVAS_W / 2, 30);
        }
    }
}

// ============================================================
// SAVE / LOAD
// ============================================================

const SAVE_VERSION = 3;

function saveGame() {
    const data = {
        version: SAVE_VERSION,
        coins: state.coins,
        zooAnimals: state.zooAnimals.map(a => ({ type: a.type, x: a.x, y: a.y })),
        decorations: state.decorations,
        workers: state.workers,
    };
    localStorage.setItem('zooquest_save', JSON.stringify(data));
}

function loadGame() {
    const raw = localStorage.getItem('zooquest_save');
    if (!raw) return;
    try {
        const data = JSON.parse(raw);
        // Clear old saves from before the zoo was resized
        if (!data.version || data.version < SAVE_VERSION) {
            localStorage.removeItem('zooquest_save');
            return;
        }
        state.coins = data.coins || 0;
        state.zooAnimals = (data.zooAnimals || []).map(a => ({
            ...a,
            vx: 0, vy: 0,
            timer: 30 + Math.random() * 60,
        }));
        state.decorations = data.decorations || [];
        state.workers = data.workers || 0;
    } catch (e) {
        console.warn('Failed to load save:', e);
    }
}

// Auto-save every 30 seconds
setInterval(saveGame, 30000);

// ============================================================
// GAME LOOP
// ============================================================

generateZooMap();
loadGame();

// Visitor spawn timer
let visitorSpawnTimer = 0;

function update() {
    const activeMap = state.scene === 'zoo' ? zooMap : state.scene === 'greenhouse' ? greenhouseMap : getActiveMap();
    const worldW = activeMap.w * TILE;
    const worldH = activeMap.h * TILE;

    updatePlayer(worldW, worldH);
    updateCamera(player, worldW, worldH);

    if (state.scene === 'biome') {
        // Throw net on click
        if (mouse.clicked) {
            throwNet();
        }
        updateNet();
        for (const a of biomeAnimals) {
            updateAnimal(a);
        }
    }

    if (state.scene === 'zoo') {
        // Spawn visitors
        visitorSpawnTimer--;
        if (visitorSpawnTimer <= 0) {
            spawnVisitor();
            visitorSpawnTimer = 40 + Math.random() * 60;
        }
        updateVisitors();
        updateCoins();

        // Workers auto-catch animals
        if (state.workers > 0) {
            state.workerTimer--;
            if (state.workerTimer <= 0) {
                state.workerTimer = Math.max(120, 600 - state.workers * 60); // faster with more workers
                // Get species the player has already caught
                const ownedTypes = [...new Set(state.zooAnimals.map(a => a.type))];
                if (ownedTypes.length > 0) {
                    const pickType = ownedTypes[Math.floor(Math.random() * ownedTypes.length)];
                    const def = ANIMAL_DEFS[pickType];
                    if (def) {
                        const bounds = HABITAT_BOUNDS[def.biome] || HABITAT_BOUNDS.forest;
                        state.zooAnimals.push({
                            type: pickType,
                            biome: def.biome,
                            x: (bounds.x1 + 1 + Math.random() * (bounds.x2 - bounds.x1 - 2)) * TILE,
                            y: (bounds.y1 + 1 + Math.random() * (bounds.y2 - bounds.y1 - 2)) * TILE,
                            vx: 0, vy: 0,
                            timer: 30,
                        });
                        showMessage(`Worker caught a ${def.name}!`, 90);
                    }
                }
            }
        }
    }

    if (state.scene === 'greenhouse') {
        updateGreenhouseInsects();
    }

    // Drag decorations in edit mode
    if (state.editMode && state.draggingDeco && state.selectedDeco >= 0 && mouse.down) {
        state.decorations[state.selectedDeco].x = mouse.x + camera.x;
        state.decorations[state.selectedDeco].y = mouse.y + camera.y;
    }

    updateUI();
    mouse.clicked = false;
}

function draw() {
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

    if (state.scene === 'zoo') {
        drawMap(zooMap);
        drawHabitatFeatures();
        drawHabitatFence();
        drawDecorations();
        drawZooAnimals();
        drawVisitors();
        drawCoins();
        drawPlayer();
        drawPrompts();
        drawPlayerFood();
        drawShop();
        drawFoodMenu();
        drawBiomeMenu();
        // Edit mode visuals
        if (state.editMode) {
            // Highlight all decorations
            for (let di = 0; di < state.decorations.length; di++) {
                const dd = state.decorations[di];
                const dsx = dd.x - camera.x;
                const dsy = dd.y - camera.y;
                ctx.strokeStyle = di === state.selectedDeco ? '#FF4444' : 'rgba(255,215,0,0.4)';
                ctx.lineWidth = di === state.selectedDeco ? 2 : 1;
                ctx.setLineDash([3, 3]);
                ctx.beginPath();
                ctx.arc(dsx, dsy, 20, 0, Math.PI * 2);
                ctx.stroke();
                ctx.setLineDash([]);
            }
            // Edit mode banner
            ctx.fillStyle = 'rgba(0,0,0,0.7)';
            ctx.fillRect(CANVAS_W / 2 - 120, 2, 240, 20);
            ctx.fillStyle = '#FF8888';
            ctx.font = 'bold 12px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('EDIT MODE: drag to move, right-click to delete, M to exit', CANVAS_W / 2, 16);
        }
        // Placement preview
        if (state.placing) {
            ctx.strokeStyle = 'rgba(255,215,0,0.6)';
            ctx.lineWidth = 2;
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.arc(mouse.x, mouse.y, 16, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = 'rgba(0,0,0,0.6)';
            ctx.fillRect(mouse.x - 50, mouse.y - 28, 100, 18);
            ctx.fillStyle = '#FFD700';
            ctx.font = '11px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(`Place ${state.placing.name}`, mouse.x, mouse.y - 15);
        }
    } else if (state.scene === 'biome') {
        drawMap(getActiveMap());
        for (const a of biomeAnimals) drawAnimal(a);
        drawAimLine();
        drawNet();
        drawPlayer();
        drawPrompts();
    } else if (state.scene === 'greenhouse') {
        // Draw greenhouse interior
        drawMap(greenhouseMap);
        // Glass wall tint overlay
        ctx.fillStyle = 'rgba(180, 240, 190, 0.08)';
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
        // Draw insects
        for (const bug of greenhouseInsects) drawGreenhouseInsect(bug);
        drawPlayer();
        // Exit prompt
        const exitX = 7.5 * TILE - camera.x;
        const exitY = (greenhouseMap.h - 1) * TILE - camera.y;
        const edx = player.x - 7.5 * TILE;
        const edy = player.y - (greenhouseMap.h - 1.5) * TILE;
        if (Math.sqrt(edx * edx + edy * edy) < 48) {
            ctx.fillStyle = 'rgba(0,0,0,0.6)';
            ctx.fillRect(exitX - 60, exitY - 24, 120, 20);
            ctx.fillStyle = '#88DD88';
            ctx.font = '12px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('Press E to exit', exitX, exitY - 10);
        }
    }

    drawMessage();
}

function gameLoop() {
    update();
    draw();
    requestAnimationFrame(gameLoop);
}

gameLoop();

// Initial message
showMessage('Welcome to Zoo Quest! Press E at the gate to explore.', 180);
