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

function init() {
  chrome.storage.sync.get('defaultFolder', function (items) {
    $('#defaultFolder').val(items.defaultFolder || 'default');
  });

  $('#defaultFolder').on('keyup', function () {
    chrome.storage.sync.set({ 'defaultFolder': $('#defaultFolder').val() });
  });

  $('#new').on('click', function () {
    new Rule();
  });

  loadRules();
}

window.onload = function () {
  init();
};
