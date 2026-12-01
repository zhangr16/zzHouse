import * as THREE from "three";
import { createTempleNetwork } from "./net.js?v=20261201profile";
import { detectQuality } from "./quality.js?v=20261201profile";
import { createTempleScene } from "./scene.js?v=20261201profile";
import { createAvatarSystem } from "./avatar.js?v=20261201profile";
import { createEffects } from "./effects.js?v=20261201profile";
import { createAudioSystem } from "./audio.js?v=20261201profile";
import { createUI } from "./ui.js?v=20261201profile";
import { createInteractions } from "./interactions.js?v=20261201profile";
import { createModelSystem } from "./models.js?v=20261201profile";
import { getTempleCalendar } from "./festivals.js?v=20261201profile";
import { ensureProfile } from "./profile.js?v=20261201profile";

const quality = detectQuality();
const templeCalendar = getTempleCalendar();
const profile = ensureProfile();
const ui = createUI();
const sceneApi = createTempleScene({
  canvas: ui.elements.canvas,
  quality,
  notify: ui.showToast
});
const models = createModelSystem({
  quality,
  notify: ui.showToast,
  exteriorGroup: sceneApi.exteriorGroup,
  interiorGroup: sceneApi.interiorGroup,
  groundLevel: sceneApi.groundLevel,
  surfaceLevel: sceneApi.surfaceLevel,
  colliders: sceneApi.colliders,
  targets: { bell: sceneApi.bell.body },
  fallbacks: sceneApi.glbFallbacks
});
let network = null;
const avatarApi = createAvatarSystem({
  scene: sceneApi.scene,
  groundLevel: sceneApi.groundLevel,
  quality,
  getPlayerId: () => network?.playerId,
  initialProfile: profile
});
const audio = createAudioSystem({
  musicButton: ui.elements.musicButton,
  notify: ui.showToast
});
const effects = createEffects({
  renderer: sceneApi.renderer,
  scene: sceneApi.scene,
  camera: sceneApi.camera,
  quality,
  flames: sceneApi.flames,
  bell: sceneApi.bell,
  windGroups: sceneApi.windGroups,
  koi: sceneApi.koi,
  groundLevel: sceneApi.groundLevel,
  interiorGroup: sceneApi.interiorGroup,
  exteriorGroup: sceneApi.exteriorGroup,
  notify: ui.showToast,
  petalColor: templeCalendar.petalColor
});
const interactions = createInteractions({
  elements: ui.elements,
  ui,
  sceneApi,
  avatarApi,
  effects,
  audio,
  models,
  getNetwork: () => network
});

function saveLocalValue(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

function connectToLobby() {
  const roomId = "lobby";
  saveLocalValue("cloud-worship-room", roomId);
  if (!network?.configured) return;
  network.connect({
    nickname: profile.nickname,
    avatar: profile.avatar,
    skin: profile.skin,
    roomId,
    x: interactions.position.x,
    z: interactions.position.z,
    heading: interactions.heading
  });
}

network = createTempleNetwork({
  onStatus: status => {
    ui.setNetworkStatus(status);
    if (status.state === "offline") avatarApi.clearRemotePlayers();
  },
  onWelcome: message => {
    ui.setNetworkStatus({ state: "connected", message: `房间 ${message.roomId}` });
    avatarApi.syncRemotePlayers(message.players || []);
    ui.renderChatHistory(message.messages || []);
  },
  onSnapshot: players => avatarApi.syncRemotePlayers(players),
  onPlayerJoin: player => {
    if (player.id === network.playerId) return;
    avatarApi.applyRemoteState(player);
  },
  onPlayerLeave: playerId => avatarApi.removeRemotePlayer(playerId),
  onAction: avatarApi.setRemoteAction,
  onChat: message => ui.appendChatMessage(message)
});

ui.bindChat(() => network, interactions.resetInput);
if (network.configured) connectToLobby();

addEventListener("resize", () => effects.resize());
effects.resize();

const clock = new THREE.Clock();
let lastNetworkMove = 0;
let firstFrame = true;

function animate() {
  requestAnimationFrame(animate);
  if (document.hidden) return;
  const delta = Math.min(clock.getDelta(), .05);
  const elapsed = clock.elapsedTime;
  interactions.update(delta);
  avatarApi.updateRemotePlayers(delta);
  effects.update(delta, elapsed, interactions.state.bellTimer);
  sceneApi.updatePond(delta, elapsed);
  ui.update(delta);

  const now = performance.now();
  if (now - lastNetworkMove >= 100) {
    lastNetworkMove = now;
    const moving = interactions.velocity.length() > .06 && !interactions.isBusy();
    network?.sendMove({
      x: interactions.position.x,
      z: interactions.position.z,
      heading: interactions.heading,
      animation: moving ? "walk" : "idle"
    });
  }
  effects.render();

  if (firstFrame) {
    firstFrame = false;
    requestAnimationFrame(() => {
      ui.elements.overlay.classList.add("hidden");
      sceneApi.schedulePbrWarmup();
      models.preloadArea(sceneApi.getTempleArea());
      ui.showToast("先沿石径进入大殿，再取香、上香。");
    });
  }
}

animate();
