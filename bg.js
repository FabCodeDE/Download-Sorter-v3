// Manifest V3 background service worker

let defaultFolder = "default";
let rulesCache = [];

function loadSettingsFromStorage() {
  chrome.storage.sync.get(["defaultFolder", "rules"], (items) => {
    if (typeof items.defaultFolder === "string") {
      defaultFolder = items.defaultFolder;
    }
    if (typeof items.rules !== "undefined") {
      try {
        rulesCache = typeof items.rules === "string" ? JSON.parse(items.rules) : items.rules;
        if (!Array.isArray(rulesCache)) rulesCache = [];
      } catch (e) {
        rulesCache = [];
      }
    }
  });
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
          { extension: "zip,z7,tar,gz", foldername: "compression" },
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
    loadSettingsFromStorage();
    chrome.tabs.create({ url: "options.html" });
  }
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "sync") return;
  if (changes.defaultFolder) {
    defaultFolder = changes.defaultFolder.newValue;
  }
  if (changes.rules) {
    try {
      const v = changes.rules.newValue;
      rulesCache = typeof v === "string" ? JSON.parse(v) : Array.isArray(v) ? v : [];
    } catch (e) {
      rulesCache = [];
    }
  }
});

function matches(extension, filename) {
  if (!extension) return false;

  const dotIndex = filename.lastIndexOf(".");
  const type = dotIndex !== -1 ? filename.substring(dotIndex + 1) : "";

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
  let folder = defaultFolder;
  if (!Array.isArray(rulesCache)) rulesCache = [];

  for (let i = 0; i < rulesCache.length; i++) {
    const rule = rulesCache[i];
    if (rule && matches(rule.extension || "", item.filename || "")) {
      folder = rule.foldername || defaultFolder;
      break;
    }
  }

  suggest({ filename: folder + "/" + item.filename });
});

// Load settings at service worker start
loadSettingsFromStorage();
