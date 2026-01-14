// Manifest V3 background service worker

let defaultFolder = "default";
let rulesCache = [];
let settingsLoaded = false;
let settingsLoading = false;
let settingsWaiters = [];
let debugLogging = false;

const DEBUG_LOGS_KEY = "debugLogs";
const DEBUG_LOGS_MAX_ENTRIES = 200;

function parseRulesValue(value) {
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  return Array.isArray(value) ? value : [];
}

function applyStorageSettings(items) {
  if (items && typeof items.defaultFolder === "string") {
    defaultFolder = items.defaultFolder;
  }

  if (items && typeof items.rules !== "undefined") {
    rulesCache = parseRulesValue(items.rules);
  }

  if (items && typeof items.debugLogging === "boolean") {
    debugLogging = items.debugLogging;
  }

  if (!Array.isArray(rulesCache)) rulesCache = [];
}

function appendDebugLogEntry(entry) {
  if (!debugLogging) return;
  try {
    chrome.storage.local.get({ [DEBUG_LOGS_KEY]: [] }, (items) => {
      const logs = Array.isArray(items[DEBUG_LOGS_KEY]) ? items[DEBUG_LOGS_KEY] : [];
      logs.push(entry);
      if (logs.length > DEBUG_LOGS_MAX_ENTRIES) {
        logs.splice(0, logs.length - DEBUG_LOGS_MAX_ENTRIES);
      }
      chrome.storage.local.set({ [DEBUG_LOGS_KEY]: logs });
    });
  } catch (e) {
    // ignore logging/storage errors
  }
}

function debugLog(event, data) {
  if (!debugLogging) return;
  try {
    console.log("[Download Sorter]", event, data || "");
  } catch (e) {
    // ignore console errors
  }
  appendDebugLogEntry({
    ts: Date.now(),
    event: String(event || ""),
    data: data && typeof data === "object" ? data : data ? { value: data } : null
  });
}

function ensureSettingsLoaded(callback) {
  if (settingsLoaded) {
    if (typeof callback === "function") callback();
    return false;
  }

  if (typeof callback === "function") settingsWaiters.push(callback);
  if (settingsLoading) return true;

  settingsLoading = true;
  chrome.storage.sync.get(["defaultFolder", "rules", "debugLogging"], (items) => {
    settingsLoading = false;
    applyStorageSettings(items);
    settingsLoaded = true;

    debugLog("settings.loaded", {
      defaultFolder,
      rulesCount: Array.isArray(rulesCache) ? rulesCache.length : 0
    });

    const waiters = settingsWaiters;
    settingsWaiters = [];
    waiters.forEach((fn) => {
      try {
        fn();
      } catch (e) {
        // ignore callback errors; we must not break other waiters
      }
    });
  });

  return true;
}

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === "install") {
    chrome.storage.sync.get(["defaultFolder", "rules"], (items) => {
      const updates = {};
      if (typeof items.defaultFolder === "undefined") {
        updates.defaultFolder = "default";
        defaultFolder = "default";
      } else {
        defaultFolder = items.defaultFolder;
      }

      if (typeof items.rules === "undefined") {
        const defaultRules = [
          { extension: "jpg,jpeg,gif,png", foldername: "images" },
          { extension: "zip,7z,tar,gz", foldername: "compression" },
          { extension: "exe", foldername: "exe" },
          { extension: "pdf,hwp,doc,docx", foldername: "document" },
          { extension: "z*", foldername: "z_start_all_file" }
        ];
        updates.rules = JSON.stringify(defaultRules);
        rulesCache = defaultRules;
      } else {
        try {
          rulesCache = typeof items.rules === "string" ? JSON.parse(items.rules) : items.rules;
          if (!Array.isArray(rulesCache)) rulesCache = [];
        } catch (e) {
          rulesCache = [];
        }
      }

      if (Object.keys(updates).length > 0) {
        chrome.storage.sync.set(updates);
      }

      chrome.tabs.create({ url: "options.html" });
    });
  } else if (details.reason === "update") {
    settingsLoaded = false;
    ensureSettingsLoaded();
    chrome.tabs.create({ url: "options.html" });
  }
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "sync") return;
  if (changes.defaultFolder) {
    if (typeof changes.defaultFolder.newValue === "string") {
      defaultFolder = changes.defaultFolder.newValue;
    }
  }
  if (changes.rules) {
    try {
      const v = changes.rules.newValue;
      rulesCache = parseRulesValue(v);
    } catch (e) {
      rulesCache = [];
    }
  }
  if (changes.debugLogging) {
    debugLogging = !!changes.debugLogging.newValue;
  }

  settingsLoaded = true;
});

function normalizeRelativePath(path) {
  let clean = String(path || "");
  clean = clean.replace(/\\/g, "/").trim();

  // Drop drive letters (e.g. C:) and leading slashes to keep it relative.
  clean = clean.replace(/^[a-z]:/i, "");
  clean = clean.replace(/^\/+/, "");

  // Collapse duplicate slashes and remove unsafe segments.
  clean = clean.replace(/\/{2,}/g, "/");
  const parts = clean
    .split("/")
    .filter((part) => part && part !== "." && part !== "..");
  return parts.join("/");
}

function getBasename(path) {
  const normalized = String(path || "").replace(/\\/g, "/");
  const idx = normalized.lastIndexOf("/");
  return idx === -1 ? normalized : normalized.slice(idx + 1);
}

function matches(extension, filename) {
  if (!extension) return false;

  const base = getBasename(filename);
  let type = "";
  const dotIndex = base.lastIndexOf(".");
  if (dotIndex !== -1 && dotIndex < base.length - 1) {
    type = base.substring(dotIndex + 1);
  }

  // If Chrome hands us a temporary name, try the "real" extension too.
  if (type.toLowerCase() === "crdownload") {
    const withoutTemp = base.slice(0, -".crdownload".length);
    const dot = withoutTemp.lastIndexOf(".");
    if (dot !== -1 && dot < withoutTemp.length - 1) {
      type = withoutTemp.substring(dot + 1);
    } else {
      type = "";
    }
  }

  let spec = String(extension).toLowerCase().replace(/\s+/g, "");

  if (spec.includes("*") || spec.includes("|") || spec.includes(",")) {
    spec = spec.replace(/,/g, "|");
    const parts = spec.split("|").filter(Boolean);
    const source = parts
      .map((p) => "^" + p.replace(/\*/g, "[a-z0-9]*") + "$")
      .join("|");
    const re = new RegExp(source, "i");
    return re.test(type);
  }

  return type.toLowerCase() === spec;
}

chrome.downloads.onDeterminingFilename.addListener((item, suggest) => {
  const determineAndSuggest = () => {
    let folder = defaultFolder;
    if (!Array.isArray(rulesCache)) rulesCache = [];
    const originalFilename = item && item.filename ? String(item.filename) : "";
    let matchedRule = null;
    let matchedRuleIndex = -1;

    for (let i = 0; i < rulesCache.length; i++) {
      const rule = rulesCache[i];
      if (rule && matches(rule.extension || "", originalFilename)) {
        folder = rule.foldername || defaultFolder;
        matchedRule = rule;
        matchedRuleIndex = i;
        break;
      }
    }

    const safeFolder = normalizeRelativePath(folder);
    const safeFilename = normalizeRelativePath(originalFilename);
    const fallbackName = normalizeRelativePath(getBasename(originalFilename)) || "download";
    const finalFilename = safeFilename || fallbackName;
    const suggested = safeFolder ? safeFolder + "/" + finalFilename : finalFilename;
    debugLog("download.suggest", {
      id: item && typeof item.id !== "undefined" ? item.id : null,
      url: item && item.url ? item.url : null,
      originalFilename,
      folderRaw: folder,
      folderSafe: safeFolder,
      matchedRule: matchedRule
        ? {
            index: matchedRuleIndex,
            extension: matchedRule.extension || "",
            foldername: matchedRule.foldername || ""
          }
        : null,
      suggested
    });
    suggest({ filename: suggested });
  };

  const isAsync = ensureSettingsLoaded(determineAndSuggest);
  if (isAsync) {
    debugLog("download.deferredUntilSettingsLoaded", {
      id: item && typeof item.id !== "undefined" ? item.id : null,
      filename: item && item.filename ? item.filename : null
    });
    return true;
  }
});

// Load settings at service worker start
ensureSettingsLoaded();
