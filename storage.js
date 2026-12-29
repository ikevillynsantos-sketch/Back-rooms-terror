import { DEFAULT_AVATAR, DEFAULT_SETTINGS, detectDeviceLanguage } from './config.js';

const STORAGE_KEY = 'backrooms_terror_save_v2';

const DEFAULT_SAVE = {
  version: 2,
  settings: { ...DEFAULT_SETTINGS },
  avatar: { ...DEFAULT_AVATAR },
  progress: {
    unlockedStage: 1, // 1..9 (9 = Setor Infinito)
    completedStages: {},
    bestTimes: {},
    checkpoint: null
  },
  unlockedItems: ['flashlight', 'doc_welcome'],
  unlockedDocs: [],
  achievements: {},
  stats: {
    runsStarted: 0,
    escapes: 0,
    deaths: 0,
    itemsCollected: 0,
    docsRead: 0,
    doorsOpened: 0,
    entitiesStunned: 0,
    totalPlaySeconds: 0,
    distanceWalked: 0
  }
};

class StorageManager {
  constructor() {
    this.data = this.load();
  }

  deepMerge(base, patch) {
    const out = Array.isArray(base) ? [...base] : { ...base };
    if (!patch || typeof patch !== 'object') return out;
    for (const [k, v] of Object.entries(patch)) {
      if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object') {
        out[k] = this.deepMerge(base[k], v);
      } else {
        out[k] = v;
      }
    }
    return out;
  }

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const fresh = structuredClone(DEFAULT_SAVE);
        fresh.settings.language = detectDeviceLanguage();
        return fresh;
      }
      const parsed = JSON.parse(raw);
      const merged = this.deepMerge(structuredClone(DEFAULT_SAVE), parsed);
      if (!parsed?.settings?.languageManual) {
        merged.settings.language = detectDeviceLanguage();
      }
      const validModels = ['male', 'female'];
      if (!merged.avatar || !validModels.includes(merged.avatar.model)) {
        const fallback = merged.avatar?.gender === 'female' ? 'female' : 'male';
        merged.avatar = { ...merged.avatar, model: fallback, gender: fallback };
      } else {
        merged.avatar.gender = merged.avatar.model;
      }
      return merged;
    } catch {
      const fresh = structuredClone(DEFAULT_SAVE);
      fresh.settings.language = detectDeviceLanguage();
      return fresh;
    }
  }

  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
      return true;
    } catch {
      return false;
    }
  }

  getSettings() {
    return this.data.settings;
  }

  updateSettings(patch) {
    this.data.settings = { ...this.data.settings, ...patch };
    this.save();
    return this.data.settings;
  }

  getAvatar() {
    return this.data.avatar;
  }

  saveAvatar(avatar) {
    this.data.avatar = { ...this.data.avatar, ...avatar };
    this.unlockAchievement('stylish');
    this.save();
    return this.data.avatar;
  }

  unlockItem(id) {
    if (!this.data.unlockedItems.includes(id)) {
      this.data.unlockedItems.push(id);
      this.save();
    }
  }

  saveDoc(doc) {
    if (!doc?.id) return;
    if (!Array.isArray(this.data.unlockedDocs)) this.data.unlockedDocs = [];
    if (!this.data.unlockedDocs.some(d => d.id === doc.id)) {
      this.data.unlockedDocs.push({
        id: doc.id,
        stage: doc.stage || 1,
        title: doc.title || 'Documento',
        body: doc.body || ''
      });
      this.save();
    }
  }

  getDocs() {
    return Array.isArray(this.data.unlockedDocs) ? this.data.unlockedDocs : [];
  }

  unlockAchievement(id) {
    if (!this.data.achievements[id]) {
      this.data.achievements[id] = { unlockedAt: Date.now() };
      this.save();
      return true;
    }
    return false;
  }

  completeStage(stageNum, timeSeconds, damageTaken) {
    this.data.progress.completedStages[stageNum] = true;
    const prev = this.data.progress.bestTimes[stageNum];
    if (!prev || timeSeconds < prev) {
      this.data.progress.bestTimes[stageNum] = Math.round(timeSeconds);
    }
    if (stageNum >= this.data.progress.unlockedStage && stageNum < 9) {
      this.data.progress.unlockedStage = stageNum + 1;
    }
    this.data.progress.checkpoint = null;
    this.data.stats.escapes += 1;

    const newAchs = [];
    if (stageNum === 1 && this.unlockAchievement('first_escape')) newAchs.push('first_escape');
    if (stageNum === 1 && timeSeconds < 180 && this.unlockAchievement('speedrunner')) newAchs.push('speedrunner');
    if (stageNum === 4 && this.unlockAchievement('pool_survivor')) newAchs.push('pool_survivor');
    if (stageNum === 6 && this.unlockAchievement('listener_escaped')) newAchs.push('listener_escaped');
    if (stageNum === 8 && this.unlockAchievement('final_escape')) newAchs.push('final_escape');
    if (damageTaken === 0 && this.unlockAchievement('ghost')) newAchs.push('ghost');
    this.save();
    return newAchs;
  }

  saveCheckpoint(stageNum, snapshot) {
    this.data.progress.checkpoint = {
      stageNum,
      savedAt: Date.now(),
      ...snapshot
    };
    this.save();
  }

  clearCheckpoint() {
    this.data.progress.checkpoint = null;
    this.save();
  }

  getCheckpoint() {
    return this.data.progress.checkpoint;
  }

  bumpStat(key, amount = 1) {
    this.data.stats[key] = (this.data.stats[key] || 0) + amount;
    if (key === 'docsRead' && this.data.stats.docsRead >= 6) {
      this.unlockAchievement('collector');
    }
    if (key === 'entitiesStunned' && this.data.stats.entitiesStunned >= 1) {
      this.unlockAchievement('stunner');
    }
    this.save();
  }

  resetAll() {
    this.data = structuredClone(DEFAULT_SAVE);
    this.save();
  }
}

export const storage = new StorageManager();
