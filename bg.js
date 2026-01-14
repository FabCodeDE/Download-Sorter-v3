// Manifest V3 background service worker

let defaultFolder = "default";
let rulesCache = [];
let settingsLoaded = false;
let settingsLoading = false;
let settingsWaiters = [];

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

  if (!Array.isArray(rulesCache)) rulesCache = [];
}

function ensureSettingsLoaded(callback) {
  if (settingsLoaded) {
    if (typeof callback === "function") callback();
    return false;
  }

  if (typeof callback === "function") settingsWaiters.push(callback);
  if (settingsLoading) return true;

  settingsLoading = true;
  chrome.storage.sync.get(["defaultFolder", "rules"], (items) => {
    settingsLoading = false;
    applyStorageSettings(items);
    settingsLoaded = true;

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

    for (let i = 0; i < rulesCache.length; i++) {
      const rule = rulesCache[i];
      if (rule && matches(rule.extension || "", originalFilename)) {
        folder = rule.foldername || defaultFolder;
        break;
      }
    }

    const safeFolder = normalizeRelativePath(folder);
    const safeFilename = normalizeRelativePath(originalFilename);
    const fallbackName = normalizeRelativePath(getBasename(originalFilename)) || "download";
    const finalFilename = safeFilename || fallbackName;
    const suggested = safeFolder ? safeFolder + "/" + finalFilename : finalFilename;
    suggest({ filename: suggested });
  };

  const isAsync = ensureSettingsLoaded(determineAndSuggest);
  if (isAsync) return true;
});

// Load settings at service worker start
ensureSettingsLoaded();
