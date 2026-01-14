function Rule(data) {
  var rulesTbody = $('#rules > tbody');
  this.node = $('#rule-template').clone();
  this.node.removeAttr('id');
  this.node.attr('class', 'rule');
  Rule.next_id++;
  this.node.find('.number').html(Rule.next_id);
  rulesTbody.append(this.node);

  if (data) {
    this.node.find('.number').text(Rule.next_id);
    this.node.find('.extension').val(data.extension);
    this.node.find('.foldername').val(data.foldername);
  }

  var self = this;
  this.node.find('.extension').on('keyup', function () {
    storeRules();
  });

  this.node.find('.foldername').on('keyup', function () {
    storeRules();
  });

  this.node.find('.remove').on('click', function () {
    var row = $(this).parent().parent();

    row.nextAll().find('.number').each(function (index, element) {
      var number = parseInt($(element).text(), 10);
      number--;
      $(element).text(number);
    });
    row.remove();
    Rule.next_id--;
    storeRules();
  });

  storeRules();
}

Rule.next_id = 0;

function loadRules() {
  chrome.storage.sync.get('rules', function (items) {
    try {
      var stored = items.rules;
      var list = [];
      if (typeof stored === 'string') {
        list = JSON.parse(stored);
      } else if (Array.isArray(stored)) {
        list = stored;
      }
      list.forEach(function (rule) { new Rule(rule); });
    } catch (e) {
      // ignore parse errors; start with empty list
    }
  });
}

function storeRules() {
  var array = [];

  $('.rule').each(function (index, element) {
    array.push({
      extension: $(element).find('.extension').val(),
      foldername: $(element).find('.foldername').val()
    });
  });

  chrome.storage.sync.set({ 'rules': JSON.stringify(array) });
}

function loadDebugLoggingSetting() {
  chrome.storage.sync.get({ debugLogging: false }, function (items) {
    $('#debugLogging').prop('checked', !!items.debugLogging);
  });
}

function storeDebugLoggingSetting() {
  chrome.storage.sync.set({ debugLogging: $('#debugLogging').is(':checked') });
}

function formatDebugLogEntry(entry) {
  try {
    var ts = entry && entry.ts ? new Date(entry.ts).toISOString() : '';
    var eventName = entry && entry.event ? String(entry.event) : 'log';
    var data = entry && entry.data ? JSON.stringify(entry.data) : '';
    return (ts ? ts + ' ' : '') + eventName + (data ? ' ' + data : '');
  } catch (e) {
    return String(entry);
  }
}

function loadDebugLogs() {
  chrome.storage.local.get({ debugLogs: [] }, function (items) {
    var logs = Array.isArray(items.debugLogs) ? items.debugLogs : [];
    var lines = logs.map(formatDebugLogEntry);
    $('#debugLogs').text(lines.join('\n'));
  });
}

function clearDebugLogs() {
  chrome.storage.local.remove('debugLogs', function () {
    loadDebugLogs();
  });
}

function init() {
  chrome.storage.sync.get('defaultFolder', function (items) {
    $('#defaultFolder').val(items.defaultFolder || 'default');
  });

  $('#defaultFolder').on('keyup', function () {
    chrome.storage.sync.set({ 'defaultFolder': $('#defaultFolder').val() });
  });

  loadDebugLoggingSetting();
  $('#debugLogging').on('change', function () {
    storeDebugLoggingSetting();
  });
  $('#refreshDebugLogs').on('click', function () {
    loadDebugLogs();
  });
  $('#clearDebugLogs').on('click', function () {
    clearDebugLogs();
  });

  chrome.storage.onChanged.addListener(function (changes, areaName) {
    if (areaName === 'sync' && changes.debugLogging) {
      $('#debugLogging').prop('checked', !!changes.debugLogging.newValue);
    }
    if (areaName === 'local' && changes.debugLogs) {
      loadDebugLogs();
    }
  });

  $('#new').on('click', function () {
    new Rule();
  });

  loadRules();
  loadDebugLogs();
}

window.onload = function () {
  init();
};
