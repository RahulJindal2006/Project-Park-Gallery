import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Octree } from "three/addons/math/Octree.js";
import { Capsule } from "three/addons/math/Capsule.js";

/* ------------------ Scene Setup ------------------ */
const scene = new THREE.Scene();
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const canvas = document.getElementById("experience-canvas");
const sizes = { width: window.innerWidth, height: window.innerHeight };

/* ------------------ Player & Physics ------------------ */
const GRAVITY = 30;
const CAPSULE_RADIUS = 1.5;
const CAPSULE_HEIGHT = 3;
const JUMP_HEIGHT = 6;
const MOVE_SPEED = 25;

let character = { instance: null, isMoving: false, spawnPosition: new THREE.Vector3() };
let targetRotation = Math.PI / 2;

const colliderOctree = new Octree();
const playerCollider = new Capsule(
    new THREE.Vector3(0, CAPSULE_RADIUS, 0),
    new THREE.Vector3(0, CAPSULE_HEIGHT, 0),
    CAPSULE_RADIUS
);

let playerVelocity = new THREE.Vector3();
let playerOnFloor = false;

/* ------------------ Renderer ------------------ */
const renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true });
renderer.setSize(sizes.width, sizes.height);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.75;
renderer.setClearColor(0xa8e6a1);

/* ------------------ Camera & Controls ------------------ */
let FRUSTUM_SIZE = 200;
const aspect = sizes.width / sizes.height;
const camera = new THREE.OrthographicCamera(
    -(FRUSTUM_SIZE * aspect) / 2,
    (FRUSTUM_SIZE * aspect) / 2,
    FRUSTUM_SIZE / 2,
    -FRUSTUM_SIZE / 2,
    1,
    2000
);

const cameraOffset = new THREE.Vector3(300, 700, -650);
camera.position.copy(cameraOffset);
camera.lookAt(0, 0, 0);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.enabled = false;
controls.target.set(0, 0, 0);
controls.update();

/* ------------------ Lighting ------------------ */
const sun = new THREE.DirectionalLight(0xffffff, 1);
sun.position.set(75, 80, 0);
sun.target.position.set(40, 0, 0);
sun.castShadow = true;
sun.shadow.mapSize.width = 4096;
sun.shadow.mapSize.height = 4096;
sun.shadow.camera.left = -100;
sun.shadow.camera.right = 100;
sun.shadow.camera.top = 100;
sun.shadow.camera.bottom = -100;
sun.shadow.normalBias = 0.2;
scene.add(sun);

const ambientLight = new THREE.AmbientLight(0x404040, 3);
scene.add(ambientLight);

/* ------------------ Modal Content ------------------ */
const modalContent = {
    "Project_1": {
        title: "WEATHER APPLICATION",
        content: "Whether it's sunny, stormy, or somewhere in between, my weather app keeps you in the know. Using the OpenWeather API, users can check real-time weather, air quality, and a 5-day forecast for any location. I also added some interactive touches and polished the interface with React, Vite, and Figma to make the experience both functional and visually appealing",
        link: "https://www.loom.com/share/71a8b83c281448f8899eb5560a5a7b21?sid=711f46d4-d3db-4edb-ba88-a5f1274db810",
    },
    "Project_2": {
        title: "SUDOKU SOLVER",
        content: "Puzzles don't stand a chance here. My Sudoku solver tackles any board you throw at it, from simple backtracking to a faster AC3 algorithm that can speed up solving by up to 50%. Just input your numbers into the blank template, hit testBoard, and watch as the solver fills in the blanks—zeros included—turning an empty grid into a completed puzzle in no time.",
        link: "https://github.com/RahulJindal2006/SudokuSolver.git",
    },
    "Project_3": {
        title: "PERSONAL WEBSITE",
        content: "This is my little corner of the internet. Built with React (and a sprinkle of Java, HTML, and CSS), my personal website showcases my projects, achievements, and growth as a developer. I focused on creating a clean, responsive, and user-friendly design while troubleshooting and improving my back-end skills along the way—always learning, always updating.",
        link: "https://rahuljindal2006.github.io/portfolio/",
    },
};

/* ------------------ Modal DOM Elements ------------------ */
const modal = document.querySelector(".modal");
const modalTitle = document.querySelector(".modal-title");
const modalProjectDescription = document.querySelector(".modal-project-description");
const modalExitButton = document.querySelector(".modal-exit-button");
const modalVisitProjectButton = document.querySelector(".modal-project-visit-button");

/* ------------------ Modal Functions ------------------ */
function showModal(id) {
    const content = modalContent[id];
    if (!content) return;

    modalTitle.textContent = content.title;
    modalProjectDescription.textContent = content.content;

    if (content.link) {
        modalVisitProjectButton.href = content.link;
        modalVisitProjectButton.classList.remove('hidden');
    } else {
        modalVisitProjectButton.classList.add('hidden');
    }

    modal.classList.remove("hidden");
}

function hideModal() { modal.classList.add("hidden"); }

/* ------------------ GLTF Loader ------------------ */
const intersectObjects = [];
const intersectObjectsNames = ["Project_1", "Project_2", "Project_3"];
let intersectObject = "";

const loader = new GLTFLoader();
loader.load('./Portfolio_Showcaser.glb', (glb) => {
    glb.scene.traverse(child => {
        if (intersectObjectsNames.includes(child.name)) intersectObjects.push(child);
        if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
        }
        if (child.name === "Character") {
            character.spawnPosition.copy(child.position);
            character.instance = child;
            playerCollider.start.copy(child.position).add(new THREE.Vector3(0, CAPSULE_RADIUS, 0));
            playerCollider.end.copy(child.position).add(new THREE.Vector3(0, CAPSULE_HEIGHT, 0));
        }
        if (child.name === "Ground_Collider") {
            colliderOctree.fromGraphNode(child);
            child.visible = false;
        }
    });
    scene.add(glb.scene);
}, undefined, (error) => { console.error(error); });

/* ------------------ Player Functions ------------------ */
function respawnCharacter() {
    if (!character.instance) return;
    character.instance.position.copy(character.spawnPosition);
    playerCollider.start.copy(character.spawnPosition).add(new THREE.Vector3(0, CAPSULE_RADIUS, 0));
    playerCollider.end.copy(character.spawnPosition).add(new THREE.Vector3(0, CAPSULE_HEIGHT, 0));
    playerVelocity.set(0, 0, 0);
    character.isMoving = false;
}

function playerCollisions() {
    const result = colliderOctree.capsuleIntersect(playerCollider);
    playerOnFloor = false;
    if (result) {
        playerOnFloor = result.normal.y > 0;
        playerCollider.translate(result.normal.multiplyScalar(result.depth));
        if (playerOnFloor) {
            character.isMoving = false;
            playerVelocity.x = 0;
            playerVelocity.z = 0;
        }
    }
}

function updatePlayer() {
    if (!character.instance) return;

    if (character.instance.position.y < -20) {
        respawnCharacter();
        return;
    }

    if (!playerOnFloor) playerVelocity.y -= GRAVITY * 0.035;
    playerCollider.translate(playerVelocity.clone().multiplyScalar(0.035));
    playerCollisions();
    character.instance.position.copy(playerCollider.start);
    character.instance.position.y -= CAPSULE_RADIUS;

    const rotationDiff = ((((targetRotation - character.instance.rotation.y) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
    const finalRotation = character.instance.rotation.y + rotationDiff;
    character.instance.rotation.y = THREE.MathUtils.lerp(character.instance.rotation.y, finalRotation, 0.1);
}

/* ------------------ Event Handlers ------------------ */
function onKeyDown(event) {
    if (event.key.toLowerCase() === "r") { respawnCharacter(); return; }
    if (character.isMoving) return;

    switch (event.key.toLowerCase()) {
        case "w": case "arrowup": playerVelocity.z += MOVE_SPEED; targetRotation = 0; break;
        case "s": case "arrowdown": playerVelocity.z -= MOVE_SPEED; targetRotation = Math.PI; break;
        case "a": case "arrowleft": playerVelocity.x += MOVE_SPEED; targetRotation = Math.PI / 2; break;
        case "d": case "arrowright": playerVelocity.x -= MOVE_SPEED; targetRotation = -Math.PI / 2; break;
        default: return;
    }
    playerVelocity.y = JUMP_HEIGHT;
    character.isMoving = true;
}

function onResize() {
    sizes.width = window.innerWidth;
    sizes.height = window.innerHeight;
    const aspect = sizes.width / sizes.height;
    camera.left = -(FRUSTUM_SIZE * aspect) / 2;
    camera.right = (FRUSTUM_SIZE * aspect) / 2;
    camera.top = FRUSTUM_SIZE / 2;
    camera.bottom = -FRUSTUM_SIZE / 2;
    camera.updateProjectionMatrix();
    renderer.setSize(sizes.width, sizes.height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
}

function onClick() { if (intersectObject) showModal(intersectObject); }

function onPointerMove(event) {
    pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
    pointer.y = - (event.clientY / window.innerHeight) * 2 + 1;
}

/* ------------------ DOM Event Listeners ------------------ */
modalExitButton.addEventListener("click", hideModal);
window.addEventListener('resize', onResize);
window.addEventListener('click', onClick);
window.addEventListener('pointermove', onPointerMove);
window.addEventListener('keydown', onKeyDown);

/* ------------------ PARTICLES ------------------ */
const experience = document.getElementById('experience');
for (let i = 0; i < 20; i++) {
    const p = document.createElement('div');
    p.className = 'particle';
    p.style.top = `${Math.random() * 100}%`;
    p.style.left = `${Math.random() * 100}%`;
    p.style.animationDelay = `${Math.random() * 10}s`;
    experience.appendChild(p);
}

/* ------------------ Animation Loop ------------------ */
const cameraLerpSpeed = 0.12;
function animate() {
    updatePlayer();

    if (character.instance) {
        const desired = new THREE.Vector3(
            character.instance.position.x + cameraOffset.x,
            character.instance.position.y + cameraOffset.y,
            character.instance.position.z + cameraOffset.z
        );
        camera.position.lerp(desired, cameraLerpSpeed);
        camera.lookAt(character.instance.position);
        controls.target.lerp(character.instance.position, cameraLerpSpeed);
        controls.update();
    }

    raycaster.setFromCamera(pointer, camera);
    const intersects = raycaster.intersectObjects(intersectObjects, true);
    if (intersects.length > 0) {
        document.body.style.cursor = "pointer";
        intersectObject = intersects[0].object.parent?.name || intersects[0].object.name || "";
    } else {
        document.body.style.cursor = "default";
        intersectObject = "";
    }

    renderer.render(scene, camera);
}

renderer.setAnimationLoop(animate);
