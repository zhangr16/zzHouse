export const PROFILE_STORAGE_KEY = "cloud-worship-profile-v1";

export const avatarPresets = {
  basketball: { icon: "🏀", label: "篮球", color: "#ffcb62" },
  zen: { icon: "🧘", label: "禅心", color: "#afd28c" },
  lotus: { icon: "🪷", label: "莲华", color: "#f3a8c0" },
  panda: { icon: "🐼", label: "山客", color: "#dce7e1" },
  fox: { icon: "🦊", label: "灵狐", color: "#ee9d68" },
  blossom: { icon: "🌸", label: "花间", color: "#f8bad0" }
};

const skinKeys = new Set(["caixukun", "monk", "layperson"]);
const avatarKeys = new Set(Object.keys(avatarPresets));

export function normalizeNickname(value, fallback = "香客") {
  const nickname = String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 16);
  return nickname || fallback;
}

export function normalizeAvatarKey(value) {
  const key = String(value ?? "").trim().toLowerCase();
  return avatarKeys.has(key) ? key : "basketball";
}

export function normalizeSkinKey(value) {
  const key = String(value ?? "").trim().toLowerCase();
  return skinKeys.has(key) ? key : "caixukun";
}

export function getAvatarPreset(key) {
  return avatarPresets[normalizeAvatarKey(key)];
}

export function makeGuestNickname() {
  return `香客${Math.floor(1000 + Math.random() * 9000)}`;
}

export function loadProfile() {
  let stored = {};
  let legacyNickname = "";
  let legacySkin = "";
  try {
    stored = JSON.parse(localStorage.getItem(PROFILE_STORAGE_KEY) || "{}") || {};
    legacyNickname = localStorage.getItem("cloud-worship-nickname") || "";
    legacySkin = localStorage.getItem("cloud-worship-skin-v2") || localStorage.getItem("cloud-worship-skin") || "";
  } catch {}
  return {
    nickname: normalizeNickname(stored.nickname || legacyNickname, ""),
    avatar: normalizeAvatarKey(stored.avatar),
    skin: normalizeSkinKey(stored.skin || legacySkin)
  };
}

export function saveProfile(profile) {
  const normalized = {
    nickname: normalizeNickname(profile?.nickname),
    avatar: normalizeAvatarKey(profile?.avatar),
    skin: normalizeSkinKey(profile?.skin)
  };
  try { localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(normalized)); } catch {}
  return normalized;
}

export function ensureProfile() {
  const profile = loadProfile();
  if (!profile.nickname) {
    profile.nickname = makeGuestNickname();
    saveProfile(profile);
  }
  return profile;
}
